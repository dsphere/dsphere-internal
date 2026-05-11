import { describe, it, expect, jest } from '@jest/globals';
import {
  parseTicketContentCommand,
  splitUtf8TextIntoChunks,
  FEISHU_TICKET_TEXT_MESSAGE_MAX_BYTES
} from './feishu.ticket-content.commands.js';

jest.mock('../../../config/index.js');

describe('parseTicketContentCommand', () => {
  it('matches single-line exact commands', () => {
    expect(parseTicketContentCommand('工单内容')).toBe('ticket_body');
    expect(parseTicketContentCommand('工单全文')).toBe('ticket_body');
    expect(parseTicketContentCommand('跟进记录')).toBe('followups_5');
    expect(parseTicketContentCommand('所有跟进记录')).toBe('followups_all');
  });

  it('rejects multi-line or extra text', () => {
    expect(parseTicketContentCommand('工单内容\n更多')).toBe(null);
    expect(parseTicketContentCommand('跟进记录 说明')).toBe(null);
  });

  it('allows trailing newline only', () => {
    expect(parseTicketContentCommand('工单内容\n')).toBe('ticket_body');
  });

  it('trims whitespace', () => {
    expect(parseTicketContentCommand('  跟进记录  ')).toBe('followups_5');
  });
});

describe('splitUtf8TextIntoChunks', () => {
  it('returns single chunk for short text', () => {
    expect(splitUtf8TextIntoChunks('hello', 100)).toEqual(['hello']);
  });

  it('splits by utf-8 bytes without breaking mid-character', () => {
    const s = '中'.repeat(6000);
    const chunks = splitUtf8TextIntoChunks(s, 100);
    expect(chunks.length).toBeGreaterThan(1);
    const joined = chunks.join('');
    expect(joined).toBe(s);
  });

  it('respects max bytes constant scale', () => {
    const long = 'a'.repeat(FEISHU_TICKET_TEXT_MESSAGE_MAX_BYTES + 500);
    const chunks = splitUtf8TextIntoChunks(long, FEISHU_TICKET_TEXT_MESSAGE_MAX_BYTES);
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    expect(Buffer.byteLength(chunks[0], 'utf8')).toBeLessThanOrEqual(FEISHU_TICKET_TEXT_MESSAGE_MAX_BYTES);
  });
});
