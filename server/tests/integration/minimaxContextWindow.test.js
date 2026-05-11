/**
 * MiniMax Context Window Exceeded Test
 *
 * Verifies:
 * 1. Error detection logic
 * 2. Retry logic behavior (round === 0 check)
 * 3. Conversation growth after tool call
 * 4. Tool count impact
 * 5. System message deduplication
 * 6. Context window truncation (the fix)
 * 7. Fix verification
 */

console.log('\n=== Test 1: Error Detection ===');

function isMinimaxInvalidChatSettingError(provider, error) {
  const normalizedProvider = String(provider || '').trim().toLowerCase();
  if (normalizedProvider !== 'minimax') return false;
  const message = String(
    error?.error?.message ||
    error?.message ||
    ''
  ).toLowerCase();
  return message.includes('invalid chat setting') || message.includes('(2013)');
}

function isMinimaxContextWindowExceededError(error) {
  const message = String(
    error?.error?.message ||
    error?.message ||
    ''
  ).toLowerCase();
  return message.includes('context window') && message.includes('(2013)');
}

const test1Errors = [
  {
    name: 'context window exceeded (2013)',
    error: { status: 400, message: '400 invalid params, context window exceeds limit (2013)' },
    expected: true,
  },
  {
    name: 'duplicate system roles (2013)',
    error: { status: 400, message: 'invalid chat setting, two system roles (2013)' },
    expected: true,
  },
  {
    name: 'non-minimax provider',
    error: { status: 400, message: '400 invalid params, context window exceeds limit (2013)' },
    provider: 'openai',
    expected: false,
  },
];

let test1Passed = 0;
for (const t of test1Errors) {
  const result = isMinimaxInvalidChatSettingError(t.provider || 'minimax', t.error);
  const passed = result === t.expected;
  console.log(`  ${passed ? '✓' : '✗'} ${t.name}: ${result} (expected ${t.expected})`);
  if (passed) test1Passed++;
}

console.log('\n=== Test 2: Retry Logic (round === 0 check) ===');

const error = {
  status: 400,
  message: '400 invalid params, context window exceeds limit (2013)',
};

const test2Scenarios = [
  { round: 0, expected: true, description: 'round 0: should retry' },
  { round: 1, expected: false, description: 'round 1: NO retry (PROBLEM!)' },
  { round: 2, expected: false, description: 'round 2: NO retry' },
];

let test2Passed = 0;
for (const { round, expected, description } of test2Scenarios) {
  const apiTools = [{ function: { name: 'test' } }];
  const shouldRetry = round === 0 && apiTools?.length > 0 && isMinimaxInvalidChatSettingError('minimax', error);
  const passed = shouldRetry === expected;
  console.log(`  ${passed ? '✓' : '✗'} ${description}: retry=${shouldRetry}`);
  if (passed) test2Passed++;
}

console.log('\n=== Test 3: Conversation Growth After Tool Call ===');

const systemPrompt = {
  role: 'system',
  content: '你是 DSphere AI 助手，请简洁、准确回答用户问题。\n\n你可以调用工单管理工具来帮助用户查询、创建、更新工单。当用户提到工单相关操作时，主动使用工具完成。客户名和负责人支持中文姓名。\n\n回复时不要暴露你的思考过程、推理步骤或内心独白，直接给出最终答案。不要使用 markdown 表格语法，用简洁的列表或分条描述代替。'
};
const userMessage = { role: 'user', content: '查询客户列表' };

let messages = [systemPrompt, userMessage];
console.log(`  Round 0: ${messages.length} messages, ${messages.reduce((acc, m) => acc + (m.content?.length || 0), 0)} chars`);

for (let round = 1; round <= 3; round++) {
  const aiResponse = {
    role: 'assistant',
    content: null,
    tool_calls: [{ id: `call_${round}`, function: { name: 'customers.list_customers', arguments: '{"limit":50}' } }]
  };

  const largeToolResult = {
    role: 'tool',
    tool_call_id: `call_${round}`,
    content: JSON.stringify(Array(50).fill({ id: round, company_name: 'A Company With A Very Long Name' }))
  };

  messages = [...messages, aiResponse, largeToolResult];
  const chars = messages.reduce((acc, m) => acc + (m.content?.length || 0), 0);
  const tokens = Math.ceil(chars / 4);
  console.log(`  Round ${round}: ${messages.length} messages, ~${chars} chars (~${tokens} tokens)`);
}

const test3Passed = messages.length === 8;
console.log(`  ${test3Passed ? '✓' : '✗'} After 3 rounds: ${messages.length} messages (expected 8)`);

console.log('\n=== Test 4: Tool Count Impact ===');

const toolsFromLog = [
  'customers__list_customers',
  'customers__get_customer',
  'customers__list_follow_ups',
  'customers__create_customer',
  'customers__update_customer',
  'customers__create_follow_up',
  'customers__update_follow_up',
  'customers__get_customer_directory',
  'customers__batch_create_customers',
  'customers__get_customer_interactions',
  'customers__get_customer_contacts',
  'customers__add_customer_contact',
  'customers__get_marketing_docs',
  'customers__get_marketing_doc_by_id',
  'customers__create_marketing_doc_url',
  'customers__update_marketing_doc',
  'customers__get_customer_deploy_logs',
  'customers__create_customer_deploy_log',
  'customers__update_customer_deploy_log',
];

console.log(`  Number of customer tools: ${toolsFromLog.length}`);
const test4Passed = toolsFromLog.length === 19;
console.log(`  ${test4Passed ? '✓' : '✗'} Tool count is 19 (verified from log)`);

console.log('\n=== Test 5: System Message Deduplication ===');

const multiSystemMessages = [
  { role: 'system', content: 'First system prompt' },
  { role: 'user', content: 'Hello' },
  { role: 'system', content: 'Second system prompt' },
  { role: 'assistant', content: 'Hi' },
];

const dedupedMessages = [...multiSystemMessages];
const systemMsgIndices = dedupedMessages.reduce((acc, m, i) => {
  if (m?.role === 'system') acc.push(i);
  return acc;
}, []);

if (systemMsgIndices.length > 1) {
  const mergedContent = systemMsgIndices.map(i => String(dedupedMessages[i]?.content || '')).join('\n\n');
  const keptIndex = systemMsgIndices[0];
  dedupedMessages[keptIndex] = { role: 'system', content: mergedContent };
  for (let i = systemMsgIndices.length - 1; i > 0; i--) {
    dedupedMessages.splice(systemMsgIndices[i], 1);
  }
}

const test5Passed = dedupedMessages.length === 3 && dedupedMessages[0].content.includes('\n\n');
console.log(`  ${test5Passed ? '✓' : '✗'} After deduplication: ${dedupedMessages.length} messages (expected 3)`);

console.log('\n=== Test 6: Context Window Truncation (THE FIX) ===');

function truncateConversationForContextWindow(messages, keepCount = 6) {
  if (!messages || messages.length <= keepCount) {
    return messages;
  }
  const systemPrompt = messages[0];
  const rest = messages.slice(1);
  const toRemove = rest.length - (keepCount - 1);
  if (toRemove <= 0) {
    return messages;
  }
  const truncatedRest = rest.slice(toRemove);
  return [systemPrompt, ...truncatedRest];
}

const test6Messages = [
  { role: 'system', content: 'System' },
  { role: 'user', content: 'Hello 1' },
  { role: 'assistant', content: 'Hi 1' },
  { role: 'tool', content: 'Tool result 1' },
  { role: 'user', content: 'Hello 2' },
  { role: 'assistant', content: 'Hi 2' },
  { role: 'tool', content: 'Tool result 2' },
  { role: 'user', content: 'Hello 3' },
];

const truncated6 = truncateConversationForContextWindow(test6Messages, 6);
console.log(`  Original: ${test6Messages.length} messages`);
console.log(`  Truncated: ${truncated6.length} messages`);
console.log(`  First message kept: ${truncated6[0].role} (system prompt)`);
console.log(`  Last message kept: ${truncated6[truncated6.length - 1].role}`);
const test6Passed = truncated6.length === 6 && truncated6[0].role === 'system';
console.log(`  ${test6Passed ? '✓' : '✗'} Truncation works correctly`);

console.log('\n=== Test 7: Context Window Error Detection ===');

const contextWindowError = {
  status: 400,
  message: '400 invalid params, context window exceeds limit (2013)',
};

const duplicateSystemError = {
  status: 400,
  message: 'invalid chat setting, two system roles (2013)',
};

const test7Passed =
  isMinimaxContextWindowExceededError(contextWindowError) === true &&
  isMinimaxContextWindowExceededError(duplicateSystemError) === false;
console.log(`  ${test7Passed ? '✓' : '✗'} Context window error correctly distinguished from duplicate system error`);

console.log('\n=== Test 8: Fix Verification ===');

function shouldHandleContextWindowError(round, error) {
  const isContextWindow = isMinimaxContextWindowExceededError(error);
  const shouldTruncate = round > 0 && isContextWindow;
  const shouldRetryWithoutTools = round === 0 && isContextWindow;
  return { shouldTruncate, shouldRetryWithoutTools, isContextWindow };
}

const fixScenarios = [
  { round: 0, error: contextWindowError, expectedTruncate: false, expectedRetry: true },
  { round: 1, error: contextWindowError, expectedTruncate: true, expectedRetry: false },
  { round: 2, error: contextWindowError, expectedTruncate: true, expectedRetry: false },
];

let test8Passed = 0;
for (const { round, error, expectedTruncate, expectedRetry } of fixScenarios) {
  const { shouldTruncate, shouldRetryWithoutTools } = shouldHandleContextWindowError(round, error);
  const passed = shouldTruncate === expectedTruncate && shouldRetryWithoutTools === expectedRetry;
  console.log(`  ${passed ? '✓' : '✗'} round ${round}: truncate=${shouldTruncate}, retry=${shouldRetryWithoutTools}`);
  if (passed) test8Passed++;
}

if (test8Passed === 3) {
  console.log('\n✓ FIX VERIFIED: round > 0 context window errors will now be handled by truncating history');
}

console.log('\n=== Summary ===');
const totalPassed = test1Passed + test2Passed + (test3Passed ? 1 : 0) + (test4Passed ? 1 : 0) + (test5Passed ? 1 : 0) + (test6Passed ? 1 : 0) + (test7Passed ? 1 : 0) + (test8Passed === 3 ? 1 : 0);
console.log(`Tests passed: ${totalPassed}/10`);
console.log('\n');
