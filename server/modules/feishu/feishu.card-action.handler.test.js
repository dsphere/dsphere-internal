/**
 * 飞书卡片按钮回调处理器单元测试
 */

import { describe, it, expect, jest } from '@jest/globals';

jest.mock('../../../database/index.js');

describe('feishu.card-action.handler', () => {
  it('should export handleCardAction function', async () => {
    const module = await import('./feishu.card-action.handler.js');
    expect(typeof module.handleCardAction).toBe('function');
  });

  it('should export findUserByOpenId function', async () => {
    const module = await import('./feishu.card-action.handler.js');
    expect(typeof module.findUserByOpenId).toBe('function');
  });

  it('should export getTicket function', async () => {
    const module = await import('./feishu.card-action.handler.js');
    expect(typeof module.getTicket).toBe('function');
  });

  it('should export formatTicketForCard function', async () => {
    const module = await import('./feishu.card-action.handler.js');
    expect(typeof module.formatTicketForCard).toBe('function');
  });

  it('should export default object with all functions', async () => {
    const module = await import('./feishu.card-action.handler.js');
    expect(module.default).toBeDefined();
    expect(typeof module.default.handleCardAction).toBe('function');
    expect(typeof module.default.findUserByOpenId).toBe('function');
    expect(typeof module.default.getTicket).toBe('function');
    expect(typeof module.default.formatTicketForCard).toBe('function');
  });

  describe('formatTicketForCard', () => {
    it('should format ticket object correctly', async () => {
      const { formatTicketForCard } = await import('./feishu.card-action.handler.js');
      
      const ticket = {
        id: 123,
        title: '测试工单',
        status: 'In_Progress',
        priority: 'P1',
        created_at: new Date('2026-03-23T10:00:00Z'),
        users_tickets_assigned_toTousers: { id: 1, name: '张三' },
        customers: { id: 1, company_name: 'ABC公司' }
      };
      
      const result = formatTicketForCard(ticket);
      
      expect(result.id).toBe(123);
      expect(result.title).toBe('测试工单');
      expect(result.status).toBe('In_Progress');
      expect(result.statusText).toBe('处理中');
      expect(result.assignedTo).toBe('张三');
      expect(result.customer).toBe('ABC公司');
      expect(result.priority).toBe('P1');
    });

    it('should handle null ticket', async () => {
      const { formatTicketForCard } = await import('./feishu.card-action.handler.js');
      
      expect(formatTicketForCard(null)).toBe(null);
    });

    it('should handle missing fields', async () => {
      const { formatTicketForCard } = await import('./feishu.card-action.handler.js');
      
      const ticket = {
        id: 123,
        status: 'Open'
      };
      
      const result = formatTicketForCard(ticket);
      
      expect(result.title).toBe('无标题');
      expect(result.statusText).toBe('待处理');
      expect(result.assignedTo).toBe('未分配');
      expect(result.customer).toBe('未知');
      expect(result.priority).toBe('Medium');
    });

    it('should map all status values', async () => {
      const { formatTicketForCard } = await import('./feishu.card-action.handler.js');
      
      const statuses = {
        'Open': '待处理',
        'In_Progress': '处理中',
        'Paused': '已暂停',
        'Resolved': '已解决',
        'Closed': '已关闭'
      };
      
      for (const [status, expected] of Object.entries(statuses)) {
        const ticket = { id: 1, status };
        const result = formatTicketForCard(ticket);
        expect(result.statusText).toBe(expected);
      }
    });
  });

  describe('handleCardAction', () => {
    it('should return null for invalid event', async () => {
      const { handleCardAction } = await import('./feishu.card-action.handler.js');
      
      const result = await handleCardAction(null);
      expect(result).toBe(null);
      
      const result2 = await handleCardAction({});
      expect(result2).toBe(null);
      
      const result3 = await handleCardAction({ action: {} });
      expect(result3).toBe(null);
    });

    it('should return null for cancel action', async () => {
      const { handleCardAction } = await import('./feishu.card-action.handler.js');
      
      const event = {
        action: { value: { action: 'cancel' } },
        open_id: 'ou_test'
      };
      
      const result = await handleCardAction(event);
      expect(result).toBe(null);
    });

    it('should return help card for help action', async () => {
      const { handleCardAction } = await import('./feishu.card-action.handler.js');
      
      const event = {
        action: { value: { action: 'help' } },
        open_id: 'ou_test'
      };
      
      const result = await handleCardAction(event);
      expect(result).toBeDefined();
      expect(result.type).toBe('interactive');
      expect(result.content.header.title.content).toContain('帮助');
    });
  });
});
