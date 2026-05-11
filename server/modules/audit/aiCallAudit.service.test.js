/**
 * Unit tests for AI call audit service (document-prd/modules/external-calls/feishu-llm-numbered/034_llm_feishu_skills_technical_design.md §6.4).
 */
import { jest } from '@jest/globals';

const mockCreate = jest.fn();
const mockFindMany = jest.fn();
const mockCount = jest.fn();

jest.unstable_mockModule('../../utils/prisma.js', () => ({
  default: {
    ai_call_audit: {
      create: mockCreate,
      findMany: mockFindMany,
      count: mockCount,
    },
  },
}));

const { logInvocation, logChatTurn, getAiCallAuditLogs } = await import('./aiCallAudit.service.js');

describe('aiCallAudit.service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('logInvocation', () => {
    it('creates a record with provided fields', async () => {
      await logInvocation({
        requestId: 'req-1',
        skillName: 'tickets.list_my_tickets',
        userId: '1',
        userName: 'Alice',
        source: 'feishu',
        durationMs: 50,
        resultStatus: 'ok',
      });
      expect(mockCreate).toHaveBeenCalledWith({
        data: {
          request_id: 'req-1',
          skill_name: 'tickets.list_my_tickets',
          user_id: '1',
          user_name: 'Alice',
          source: 'feishu',
          session_or_trace_id: null,
          duration_ms: 50,
          result_status: 'ok',
          user_input: null,
          ai_output: null,
          request_params: null,
          response_summary: null,
        },
      });
    });

    it('handles missing optional fields', async () => {
      await logInvocation({ skillName: 'tickets.get_my_ticket_summary' });
      expect(mockCreate).toHaveBeenCalledWith({
        data: expect.objectContaining({
          skill_name: 'tickets.get_my_ticket_summary',
          request_id: null,
          user_id: null,
          user_name: null,
          source: null,
          result_status: null,
          user_input: null,
          ai_output: null,
          request_params: null,
          response_summary: null,
        }),
      });
    });

    it('stores requestParams and responseSummary for internal system calls', async () => {
      await logInvocation({
        skillName: 'tickets.search_tickets',
        requestParams: { query: 'bug', status: 'open' },
        responseSummary: 'ok',
      });
      expect(mockCreate).toHaveBeenCalledWith({
        data: expect.objectContaining({
          skill_name: 'tickets.search_tickets',
          request_params: '{"query":"bug","status":"open"}',
          response_summary: 'ok',
        }),
      });
    });

    it('logChatTurn creates a record with skill_name chat and user_input/ai_output', async () => {
      await logChatTurn({
        requestId: 'chat-req-1',
        userId: '1',
        userName: 'Alice',
        source: 'feishu',
        sessionOrTraceId: 's1',
        durationMs: 100,
        resultStatus: 'ok',
        userInput: 'Hello',
        aiOutput: 'Hi there!',
      });
      expect(mockCreate).toHaveBeenCalledWith({
        data: {
          request_id: 'chat-req-1',
          skill_name: 'chat',
          user_id: '1',
          user_name: 'Alice',
          source: 'feishu',
          session_or_trace_id: 's1',
          duration_ms: 100,
          result_status: 'ok',
          user_input: 'Hello',
          ai_output: 'Hi there!',
          request_params: null,
          response_summary: null,
        },
      });
    });
  });

  describe('getAiCallAuditLogs', () => {
    it('returns data and pagination', async () => {
      mockFindMany.mockResolvedValue([
        {
          id: 1,
          request_id: 'r1',
          skill_name: 'tickets.list_my_tickets',
          user_id: '1',
          user_name: 'Alice',
          source: 'feishu',
          session_or_trace_id: null,
          duration_ms: 10,
          result_status: 'ok',
          user_input: null,
          ai_output: null,
          request_params: null,
          response_summary: null,
          created_at: new Date('2026-03-18T12:00:00Z'),
        },
      ]);
      mockCount.mockResolvedValue(1);

      const result = await getAiCallAuditLogs({ page: 1, pageSize: 20 });
      expect(result.data).toHaveLength(1);
      expect(result.data[0]).toMatchObject({
        id: '1',
        requestId: 'r1',
        skillName: 'tickets.list_my_tickets',
        userId: '1',
        userName: 'Alice',
        source: 'feishu',
        durationMs: 10,
        resultStatus: 'ok',
        userInput: null,
        aiOutput: null,
        requestParams: null,
        responseSummary: null,
      });
      expect(result.pagination).toEqual({ page: 1, pageSize: 20, total: 1, totalPages: 1 });
    });

    it('applies filters when provided', async () => {
      mockFindMany.mockResolvedValue([]);
      mockCount.mockResolvedValue(0);
      await getAiCallAuditLogs({ userId: '2', skillName: 'tickets.get_my_ticket_summary', resultStatus: 'ok' });
      expect(mockFindMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            user_id: '2',
            skill_name: 'tickets.get_my_ticket_summary',
            result_status: 'ok',
          }),
        })
      );
    });
  });
});
