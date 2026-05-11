import { jest } from '@jest/globals';

// mock prisma
const mockCreate = jest.fn();
const mockUpdate = jest.fn();
const mockTransaction = jest.fn(async (fn) => {
  await fn({
    project_events: { create: mockCreate },
    projects: { update: mockUpdate }
  });
});

jest.unstable_mockModule('../../../utils/prisma.js', () => ({
  default: {
    $transaction: mockTransaction
  }
}));

// 现在导入我们要测试的函数
const { stripHtml, truncateText, escapeHtml, getRequestActor, createProjectEventEntry } = await import('../../../modules/projects/projectEvent.helper.js');

// 我们先测试纯函数，不涉及prisma
describe('projectEvent.helper.js 纯函数测试', () => {
  describe('stripHtml', () => {
    it('应该去除HTML标签', () => {
      expect(stripHtml('<p>Hello <strong>World</strong></p>')).toBe('Hello World');
    });
    it('应该处理空值', () => {
      expect(stripHtml('')).toBe('');
      expect(stripHtml(null)).toBe('null');
    });
    it('应该处理多个空格', () => {
      expect(stripHtml('<div>  a  b  </div>')).toBe('a b');
    });
  });

  describe('truncateText', () => {
    it('应该截断过长的文本', () => {
      const longText = 'a'.repeat(200);
      const result = truncateText(longText);
      expect(result.length).toBeLessThanOrEqual(184); // 180 + '...'
    });
    it('应该返回短文本原样', () => {
      expect(truncateText('Hello World')).toBe('Hello World');
    });
    it('应该处理空值为"-"', () => {
      expect(truncateText('')).toBe('-');
    });
  });

  describe('escapeHtml', () => {
    it('应该转义特殊字符', () => {
      expect(escapeHtml('<script>alert("xss")</script>')).toContain('&lt;');
      expect(escapeHtml('a & b')).toContain('&amp;');
    });
  });

  describe('getRequestActor', () => {
    it('应该从x-user-name获取', () => {
      expect(getRequestActor({ headers: { 'x-user-name': 'Test User' } })).toBe('Test User');
    });
    it('应该从x-user-id获取', () => {
      expect(getRequestActor({ headers: { 'x-user-id': '123' } })).toBe('123');
    });
    it('应该默认返回System', () => {
      expect(getRequestActor({})).toBe('System');
    });
    it('应该处理数组类型的header值', () => {
      expect(getRequestActor({ headers: { 'x-user-name': ['User1', 'User2'] } })).toBe('User1');
    });
    it('应该处理URI编码的字符', () => {
      expect(getRequestActor({ headers: { 'x-user-name': '%E4%B8%AD%E5%9B%BD' } })).toBe('中国');
    });
  });

  describe('createProjectEventEntry', () => {
    beforeEach(() => {
      jest.clearAllMocks();
    });

    it('应该调用prisma.$transaction，创建事件并更新项目', async () => {
      const projectId = 123;
      const tenantId = 'test-tenant-123';
      const actor = 'Test User';
      const description = 'Test Description';
      const type = 'TestType';

      await createProjectEventEntry(projectId, { type, description, actor }, tenantId);

      expect(mockTransaction).toHaveBeenCalled();
      expect(mockCreate).toHaveBeenCalledWith({
        data: expect.objectContaining({
          project_id: 123,
          type,
          description,
          created_by: actor,
          tenant_id: tenantId
        })
      });
      expect(mockUpdate).toHaveBeenCalledWith({
        where: expect.objectContaining({
          id: 123,
          tenant_id: tenantId
        }),
        data: expect.objectContaining({
          updated_at: expect.any(Date)
        })
      });
    });

    it('应该使用默认值（type=Update，actor=System）', async () => {
      await createProjectEventEntry(456, { description: 'Minimal Test' }, 'tenant-456');

      expect(mockCreate).toHaveBeenCalledWith({
        data: expect.objectContaining({
          type: 'Update',
          created_by: 'System'
        })
      });
    });
  });
});
