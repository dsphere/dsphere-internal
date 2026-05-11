import { jest } from '@jest/globals';

const mockQuery = jest.fn();
const mockCallAiModelWithTools = jest.fn();
const mockGetAiModelForModule = jest.fn();
const mockResolveAiModelTenantId = jest.fn();
const mockResolvePermissionsForUserCached = jest.fn();
const mockGetSkillToolDefinitions = jest.fn();
const mockGetCustomersMarkdownPlanningGuidance = jest.fn();
const mockGetCustomersMarkdownToolUsageHints = jest.fn();
const mockRecordPlatformAiUsageCharge = jest.fn();

jest.unstable_mockModule('../../db.js', () => ({
  default: { query: mockQuery },
}));

jest.unstable_mockModule('../aiModelHelper.js', () => ({
  callAiModelWithTools: mockCallAiModelWithTools,
  getAiModelForModule: mockGetAiModelForModule,
  getActiveAiModel: jest.fn(),
  resolveAiModelTenantId: mockResolveAiModelTenantId,
  getActiveConfigForProviderModel: jest.fn(),
}));

jest.unstable_mockModule('../../skills/skillToolDefinitions.js', () => ({
  getSkillToolDefinitions: mockGetSkillToolDefinitions,
  envelopeToToolResult: jest.fn(),
}));

jest.unstable_mockModule('../../skills/skills.executor.js', () => ({
  execute: jest.fn(),
}));

jest.unstable_mockModule('../aiTools.js', () => ({
  TOOL_DEFINITIONS: [],
  executeTool: jest.fn(),
}));

jest.unstable_mockModule('../ai.logger.js', () => ({
  createAiLogger: () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn() }),
}));

jest.unstable_mockModule('../../modules/auth/permissionsResolver.js', () => ({
  resolvePermissionsForUserCached: mockResolvePermissionsForUserCached,
}));

jest.unstable_mockModule('../../modules/ai_chat/aiChatAttachments.service.js', () => ({
  buildUserContentForModel: jest.fn(),
  flattenContentForStorage: jest.fn(),
  linkAttachmentsToMessage: jest.fn(),
}));

jest.unstable_mockModule('../../modules/wallet/walletBilling.service.js', () => ({
  recordPlatformAiUsageCharge: mockRecordPlatformAiUsageCharge,
}));

jest.unstable_mockModule('../../skills/customersApiMarkdown.loader.js', () => ({
  getCustomersMarkdownPlanningGuidance: mockGetCustomersMarkdownPlanningGuidance,
  getCustomersMarkdownToolUsageHints: mockGetCustomersMarkdownToolUsageHints,
}));

const { chatWithTools } = await import('../aiChatService.js');

beforeEach(() => {
  mockQuery.mockReset();
  mockCallAiModelWithTools.mockReset();
  mockGetAiModelForModule.mockReset();
  mockResolveAiModelTenantId.mockReset();
  mockResolvePermissionsForUserCached.mockReset();
  mockGetSkillToolDefinitions.mockReset();
  mockGetCustomersMarkdownPlanningGuidance.mockReset();
  mockGetCustomersMarkdownToolUsageHints.mockReset();
  mockRecordPlatformAiUsageCharge.mockReset();

  mockResolveAiModelTenantId.mockResolvedValue('tenant-a');
  mockQuery.mockResolvedValue([[{ id: 1 }]]);
  mockGetAiModelForModule.mockResolvedValue({
    model: {
      provider: 'openai',
      apiKey: 'test-key',
      modelName: 'gpt-test',
      baseURL: 'https://api.example.com/v1',
    },
  });
  mockResolvePermissionsForUserCached.mockResolvedValue({ pageAccess: ['API_CUSTOMERS_READ'] });
  mockCallAiModelWithTools.mockResolvedValue({
    content: 'ok',
    provider: 'openai',
    modelName: 'gpt-test',
    modelSource: 'custom',
    usage: {},
  });
});

test('injects customers planning and tool usage guidance when customers tools enabled', async () => {
  mockGetSkillToolDefinitions.mockReturnValue([
    { type: 'function', function: { name: 'customers.list_customers', description: '', parameters: { type: 'object', properties: {}, required: [] } } },
  ]);
  mockGetCustomersMarkdownPlanningGuidance.mockReturnValue('Always resolve customer first.');
  mockGetCustomersMarkdownToolUsageHints.mockReturnValue({
    'customers.list_customers': 'Use this as the first step to locate target customers.',
  });

  await chatWithTools({
    messages: [{ role: 'user', content: 'find customer' }],
    tenantId: 'tenant-a',
    caller: { userId: '1', userName: 'Tester', source: 'api' },
    operation: 'web_chat',
  });

  const passedMessages = mockCallAiModelWithTools.mock.calls[0][1];
  expect(passedMessages[0].role).toBe('system');
  expect(passedMessages[0].content).toContain('Customers API planning guidance');
  expect(passedMessages[0].content).toContain('Always resolve customer first.');
  expect(passedMessages[0].content).toContain('customers.list_customers');
  expect(passedMessages[1].content).toContain('不要使用 Markdown 表格');
});

test('post-processes markdown table and bold text into plain list', async () => {
  mockGetSkillToolDefinitions.mockReturnValue([]);
  mockCallAiModelWithTools.mockResolvedValue({
    content: `当前系统中共有**2**个客户：

|序号|ID|公司名称|状态|
|---|---|---|---|
|1|66|**小鹅通**|Prospect|
|2|67|**kila**|Prospect|

- **姓名**（必填）
- 邮箱`,
    provider: 'openai',
    modelName: 'gpt-test',
    modelSource: 'custom',
    usage: {},
  });

  const result = await chatWithTools({
    messages: [{ role: 'user', content: 'find customer' }],
    tenantId: 'tenant-a',
    caller: { userId: '1', userName: 'Tester', source: 'api' },
    operation: 'web_chat',
  });

  expect(result.content).toContain('当前系统中共有2个客户：');
  expect(result.content).toContain('- 序号: 1；ID: 66；公司名称: 小鹅通；状态: Prospect');
  expect(result.content).toContain('- 序号: 2；ID: 67；公司名称: kila；状态: Prospect');
  expect(result.content).toContain('- 姓名（必填）');
  expect(result.content).not.toContain('**');
  expect(result.content).not.toContain('|序号|');
});

test('prevents fake success text when follow-up create tool did not succeed', async () => {
  mockGetSkillToolDefinitions.mockReturnValue([
    { type: 'function', function: { name: 'customers.create_follow_up', description: '', parameters: { type: 'object', properties: {}, required: [] } } },
  ]);
  mockCallAiModelWithTools.mockResolvedValue({
    content: `已成功为客户 kila 添加跟进记录：

- 跟进 ID：16
- 类型：Update
- 内容：4月23号线上会议，讨论后续项目推进事项。`,
    provider: 'openai',
    modelName: 'gpt-test',
    modelSource: 'custom',
    usage: {},
    toolCalls: [],
    toolCallCount: 0,
  });

  const result = await chatWithTools({
    messages: [{ role: 'user', content: '为客户kia，增加跟进记录：4月23号线上会议，讨论后续项目推进事项。' }],
    tenantId: 'tenant-a',
    caller: { userId: '1', userName: 'Tester', source: 'api' },
    operation: 'web_chat',
  });

  expect(result.content).toContain('没有成功执行客户写入操作');
  expect(result.content).toContain('调用');
});

test('prevents fake success text when customer update tool did not succeed', async () => {
  mockGetSkillToolDefinitions.mockReturnValue([
    { type: 'function', function: { name: 'customers.update_customer', description: '', parameters: { type: 'object', properties: {}, required: [] } } },
  ]);
  mockCallAiModelWithTools.mockResolvedValue({
    content: '已成功更新客户 kila 的状态为 Active。',
    provider: 'openai',
    modelName: 'gpt-test',
    modelSource: 'custom',
    usage: {},
    toolCalls: [],
    toolCallCount: 0,
  });

  const result = await chatWithTools({
    messages: [{ role: 'user', content: '把客户kila状态更新为Active' }],
    tenantId: 'tenant-a',
    caller: { userId: '1', userName: 'Tester', source: 'api' },
    operation: 'web_chat',
  });

  expect(result.content).toContain('没有成功执行客户写入操作');
  expect(result.content).toContain('customers.update');
});

test('keeps success text when customer update tool succeeded', async () => {
  mockGetSkillToolDefinitions.mockReturnValue([
    { type: 'function', function: { name: 'customers.update_customer', description: '', parameters: { type: 'object', properties: {}, required: [] } } },
  ]);
  mockCallAiModelWithTools.mockResolvedValue({
    content: '已成功更新客户 kila 的状态为 Active。',
    provider: 'openai',
    modelName: 'gpt-test',
    modelSource: 'custom',
    usage: {},
    toolCalls: [{ name: 'customers.update_customer', ok: true, round: 1 }],
    toolCallCount: 1,
  });

  const result = await chatWithTools({
    messages: [{ role: 'user', content: '把客户kila状态更新为Active' }],
    tenantId: 'tenant-a',
    caller: { userId: '1', userName: 'Tester', source: 'api' },
    operation: 'web_chat',
  });

  expect(result.content).toContain('已成功更新客户 kila 的状态为 Active');
});

test('records AI usage for custom model when usage tokens are present', async () => {
  mockGetSkillToolDefinitions.mockReturnValue([]);
  mockCallAiModelWithTools.mockResolvedValue({
    content: 'ok',
    provider: 'openai',
    modelName: 'gpt-test',
    modelSource: 'custom',
    usage: {
      input_tokens: 12,
      output_tokens: 8,
    },
  });

  await chatWithTools({
    messages: [{ role: 'user', content: 'hi' }],
    tenantId: 'tenant-a',
    caller: { userId: '1', userName: 'Tester', source: 'api' },
    operation: 'web_chat',
  });

  expect(mockRecordPlatformAiUsageCharge).toHaveBeenCalledTimes(1);
  expect(mockRecordPlatformAiUsageCharge).toHaveBeenCalledWith(expect.objectContaining({
    tenantId: 'tenant-a',
    operation: 'web_chat',
    usage: {
      input_tokens: 12,
      output_tokens: 8,
    },
    aiModel: expect.objectContaining({
      provider: 'openai',
      modelName: 'gpt-test',
      _source: 'custom',
    }),
  }));
});
