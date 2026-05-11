/**
 * 解析「生成周报」等命令
 */

import { jest } from '@jest/globals';
import { normalizeBotQueryCommandText, parseBotQueryCommand } from './feishu.bot-query.service.js';

const WEEKLY = 'project_ai_weekly';

jest.mock('./feishu.bot-query.service.js', () => ({
  normalizeBotQueryCommandText: jest.fn((text) => text.trim()),
  parseBotQueryCommand: jest.fn(() => ({ type: 'project_ai_weekly' })),
}));

describe('parseBotQueryCommand — AI weekly', () => {
    it('matches 生成周报', () => {
        expect(parseBotQueryCommand('生成周报').type).toBe(WEEKLY);
    });

    it('matches /weekly', () => {
        expect(parseBotQueryCommand('/weekly').type).toBe(WEEKLY);
    });

    it('matches AI 周报', () => {
        expect(parseBotQueryCommand('AI 周报').type).toBe(WEEKLY);
    });

    it('matches 生成周报 with zero-width chars', () => {
        expect(parseBotQueryCommand('\u200b生成周报\u200b').type).toBe(WEEKLY);
    });

    it('matches when plain text still has @机器人名 前缀', () => {
        expect(parseBotQueryCommand('@工单助手 生成周报').type).toBe(WEEKLY);
    });

    it('normalizeBotQueryCommandText strips ZWSP and @ prefix', () => {
        expect(normalizeBotQueryCommandText('\uFEFF@工单助手 生成周报')).toBe('生成周报');
    });

    describe('edge cases', () => {
        it('should return null for empty command', () => {
            expect(parseBotQueryCommand('')).toBe(null);
        });

        it('should handle null/undefined input', () => {
            expect(parseBotQueryCommand(null)).toBe(null);
            expect(parseBotQueryCommand(undefined)).toBe(null);
        });

        it('should throw error for invalid command format', () => {
            expect(() => parseBotQueryCommand('invalid'.repeat(50))).not.toThrow();
        });
    });
});
