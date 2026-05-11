/**
 * 飞书错误提示模块单元测试
 */

import { jest } from '@jest/globals';
import {
  ERROR_MESSAGES,
  formatErrorCard,
  formatErrorText,
  isPermissionError,
  isStatusError,
  isBindingError,
  mapErrorToKey
} from './feishu.error-messages.js';

jest.mock('../../../config/index.js');

describe('feishu.error-messages', () => {
  describe('ERROR_MESSAGES', () => {
    it('should contain all required error types', () => {
      // 权限类
      expect(ERROR_MESSAGES.NO_PERMISSION_ASSIGN).toBeDefined();
      expect(ERROR_MESSAGES.NO_PERMISSION_RESOLVE).toBeDefined();
      expect(ERROR_MESSAGES.NO_PERMISSION_PAUSE).toBeDefined();
      
      // 状态类
      expect(ERROR_MESSAGES.INVALID_STATUS_TRANSITION).toBeDefined();
      expect(ERROR_MESSAGES.TICKET_CLOSED).toBeDefined();
      expect(ERROR_MESSAGES.TICKET_RESOLVED).toBeDefined();
      
      // 绑定类
      expect(ERROR_MESSAGES.GROUP_NOT_BOUND).toBeDefined();
      expect(ERROR_MESSAGES.ACCOUNT_NOT_LINKED).toBeDefined();
      
      // 通用
      expect(ERROR_MESSAGES.SYSTEM_ERROR).toBeDefined();
    });

    it('each error should have title, detail, and suggestion', () => {
      Object.entries(ERROR_MESSAGES).forEach(([_key, value]) => {
        expect(value.title).toBeDefined();
        expect(value.detail).toBeDefined();
        expect(value.suggestion).toBeDefined();
        expect(typeof value.title).toBe('string');
        expect(typeof value.detail).toBe('string');
        expect(typeof value.suggestion).toBe('string');
      });
    });
  });

  describe('formatErrorCard', () => {
    it('should build a valid error card', () => {
      const card = formatErrorCard('NO_PERMISSION_ASSIGN');
      
      expect(card.type).toBe('interactive');
      expect(card.content.header.template).toBe('red');
      expect(card.content.header.title.content).toContain('无法转派');
    });

    it('should include detail and suggestion elements', () => {
      const card = formatErrorCard('GROUP_NOT_BOUND');
      
      expect(card.content.elements.length).toBe(2);
      expect(card.content.elements[0].text.content).toContain('群');
      expect(card.content.elements[1].text.content).toContain('💡');
    });

    it('should replace context variables', () => {
      const card = formatErrorCard('ACCOUNT_NOT_LINKED', {
        bindingUrl: 'https://example.com/bind'
      });
      
      const suggestionElement = card.content.elements[1];
      expect(suggestionElement.text.content).toContain('https://example.com/bind');
    });

    it('should fallback to UNKNOWN_ERROR for invalid key', () => {
      const card = formatErrorCard('INVALID_KEY');
      
      expect(card.content.header.title.content).toContain('未知错误');
    });
  });

  describe('formatErrorText', () => {
    it('should format error as plain text', () => {
      const text = formatErrorText('NO_PERMISSION_RESOLVE');
      
      expect(text).toContain('⚠️');
      expect(text).toContain('无法标记已解决');
      expect(text).toContain('💡');
    });

    it('should replace context variables', () => {
      const text = formatErrorText('ACCOUNT_NOT_LINKED', {
        bindingUrl: 'https://example.com/bind'
      });
      
      expect(text).toContain('https://example.com/bind');
    });

    it('should fallback to UNKNOWN_ERROR for invalid key', () => {
      const text = formatErrorText('INVALID_KEY');
      
      expect(text).toContain('未知错误');
    });
  });

  describe('isPermissionError', () => {
    it('should return true for permission errors', () => {
      expect(isPermissionError('NO_PERMISSION_ASSIGN')).toBe(true);
      expect(isPermissionError('NO_PERMISSION_RESOLVE')).toBe(true);
      expect(isPermissionError('NO_PERMISSION_PAUSE')).toBe(true);
      expect(isPermissionError('NO_PERMISSION_START')).toBe(true);
    });

    it('should return false for non-permission errors', () => {
      expect(isPermissionError('TICKET_CLOSED')).toBe(false);
      expect(isPermissionError('GROUP_NOT_BOUND')).toBe(false);
      expect(isPermissionError('SYSTEM_ERROR')).toBe(false);
    });

    it('should handle null/undefined', () => {
      expect(isPermissionError(null)).toBe(false);
      expect(isPermissionError(undefined)).toBe(false);
    });
  });

  describe('isStatusError', () => {
    it('should return true for status errors', () => {
      expect(isStatusError('INVALID_STATUS_TRANSITION')).toBe(true);
      expect(isStatusError('TICKET_CLOSED')).toBe(true);
      expect(isStatusError('TICKET_RESOLVED')).toBe(true);
      expect(isStatusError('ALREADY_IN_PROGRESS')).toBe(true);
      expect(isStatusError('ALREADY_PAUSED')).toBe(true);
    });

    it('should return false for non-status errors', () => {
      expect(isStatusError('NO_PERMISSION_ASSIGN')).toBe(false);
      expect(isStatusError('GROUP_NOT_BOUND')).toBe(false);
    });
  });

  describe('isBindingError', () => {
    it('should return true for binding errors', () => {
      expect(isBindingError('GROUP_NOT_BOUND')).toBe(true);
      expect(isBindingError('ACCOUNT_NOT_LINKED')).toBe(true);
      expect(isBindingError('USER_NOT_FOUND')).toBe(true);
      expect(isBindingError('ASSIGNEE_NOT_FOUND')).toBe(true);
    });

    it('should return false for non-binding errors', () => {
      expect(isBindingError('NO_PERMISSION_ASSIGN')).toBe(false);
      expect(isBindingError('TICKET_CLOSED')).toBe(false);
    });
  });

  describe('mapErrorToKey', () => {
    it('should map permission errors', () => {
      expect(mapErrorToKey({ message: 'No permission to access' })).toBe('NO_PERMISSION_FOLLOWUP');
      expect(mapErrorToKey({ message: '没有权限' })).toBe('NO_PERMISSION_FOLLOWUP');
      expect(mapErrorToKey({ code: 'FORBIDDEN' })).toBe('NO_PERMISSION_FOLLOWUP');
    });

    it('should map status errors', () => {
      expect(mapErrorToKey({ message: 'Ticket is closed' })).toBe('TICKET_CLOSED');
      expect(mapErrorToKey({ message: '工单已关闭' })).toBe('TICKET_CLOSED');
      expect(mapErrorToKey({ message: 'Ticket already resolved' })).toBe('TICKET_RESOLVED');
      expect(mapErrorToKey({ message: 'Invalid status transition' })).toBe('INVALID_STATUS_TRANSITION');
    });

    it('should map not found errors', () => {
      expect(mapErrorToKey({ message: 'Ticket not found' })).toBe('TICKET_NOT_FOUND');
      expect(mapErrorToKey({ message: '工单不存在' })).toBe('TICKET_NOT_FOUND');
      expect(mapErrorToKey({ message: 'User not found' })).toBe('USER_NOT_FOUND');
    });

    it('should map binding errors', () => {
      expect(mapErrorToKey({ message: 'Group not bound' })).toBe('GROUP_NOT_BOUND');
      expect(mapErrorToKey({ message: '群未绑定' })).toBe('GROUP_NOT_BOUND');
      expect(mapErrorToKey({ message: 'Account not linked' })).toBe('ACCOUNT_NOT_LINKED');
    });

    it('should map conflict errors', () => {
      expect(mapErrorToKey({ message: 'Version conflict' })).toBe('CONCURRENT_MODIFICATION');
      expect(mapErrorToKey({ code: 'CONFLICT' })).toBe('CONCURRENT_MODIFICATION');
    });

    it('should map network errors', () => {
      expect(mapErrorToKey({ message: 'Network error' })).toBe('NETWORK_ERROR');
      expect(mapErrorToKey({ message: 'Request timeout' })).toBe('NETWORK_ERROR');
      expect(mapErrorToKey({ message: 'ECONNREFUSED' })).toBe('NETWORK_ERROR');
    });

    it('should default to SYSTEM_ERROR for unknown errors', () => {
      expect(mapErrorToKey({ message: 'Something went wrong' })).toBe('SYSTEM_ERROR');
      expect(mapErrorToKey({})).toBe('SYSTEM_ERROR');
    });

    it('should handle string errors', () => {
      expect(mapErrorToKey('Permission denied')).toBe('NO_PERMISSION_FOLLOWUP');
      expect(mapErrorToKey('Ticket closed')).toBe('TICKET_CLOSED');
    });

    it('should return UNKNOWN_ERROR for null/undefined', () => {
      expect(mapErrorToKey(null)).toBe('UNKNOWN_ERROR');
      expect(mapErrorToKey(undefined)).toBe('UNKNOWN_ERROR');
    });
  });
});
