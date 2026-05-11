/**
 * feishu.project-weekly-ai.llm.service 单元测试
 */

import { jest } from '@jest/globals';

const mockBuildContext = jest.fn();
const mockIsEnabled = jest.fn();
const mockGetAiModelForModule = jest.fn();
const mockGetActiveAiModel = jest.fn();
const mockCallAiModel = jest.fn();

jest.unstable_mockModule('./feishu.project-weekly-ai.context.service.js', () => ({
    buildProjectWeeklyAiContext: mockBuildContext,
}));
jest.unstable_mockModule('./feishu.automation.config.service.js', () => ({
    isProjectAiWeeklyEnabled: mockIsEnabled,
}));
jest.unstable_mockModule('../../utils/aiModelHelper.js', () => ({
    getAiModelForModule: mockGetAiModelForModule,
    getActiveAiModel: mockGetActiveAiModel,
    callAiModel: mockCallAiModel,
}));
jest.unstable_mockModule('./feishu.logger.js', () => ({
    createFeishuLogger: () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }),
}));

const {
    computeAllowedEntityRefs,
    extractJsonObjectFromText,
    sanitizeWeeklyAiSections,
    generateProjectWeeklyAiDraft,
} = await import('./feishu.project-weekly-ai.llm.service.js');

describe('feishu.project-weekly-ai.llm.service', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('computeAllowedEntityRefs', () => {
        it('collects ids from window activity and risk items', () => {
            const ctx = {
                windowActivity: {
                    todosCompleted: [{ id: 1 }],
                    ticketsNew: [{ id: 100 }],
                    rdTasksUpdated: [{ id: 'task-uuid', task_no: 42 }],
                },
                progressSnapshot: {
                    riskItems: [
                        { entity: 'ticket', id: 200 },
                        { entity: 'todo', id: 2 },
                        { entity: 'task', idNum: 99 },
                    ],
                },
            };
            const a = computeAllowedEntityRefs(ctx);
            expect(a.todoIds.has(1)).toBe(true);
            expect(a.todoIds.has(2)).toBe(true);
            expect(a.ticketIds.has(100)).toBe(true);
            expect(a.ticketIds.has(200)).toBe(true);
            expect(a.taskNos.has(42)).toBe(true);
            expect(a.taskNos.has(99)).toBe(true);
            expect(a.rdTaskIds.has('task-uuid')).toBe(true);
        });
    });

    describe('extractJsonObjectFromText', () => {
        it('parses fenced json', () => {
            const o = extractJsonObjectFromText('```json\n{"a":1}\n```');
            expect(o.a).toBe(1);
        });

        it('parses object embedded in prose', () => {
            const o = extractJsonObjectFromText('here: {"x":2} done');
            expect(o.x).toBe(2);
        });
    });

    describe('sanitizeWeeklyAiSections', () => {
        it('drops ticket ids not in whitelist', () => {
            const allowed = {
                todoIds: new Set([1]),
                ticketIds: new Set([10]),
                taskNos: new Set(),
                rdTaskIds: new Set(),
            };
            const out = sanitizeWeeklyAiSections(
                {
                    tone: '平稳推进',
                    summary: 'ok',
                    highlights: [{ text: 'h', refs: { tickets: [10, 999] } }],
                },
                allowed
            );
            expect(out.highlights[0].refs.tickets).toEqual([10]);
        });
    });

    describe('generateProjectWeeklyAiDraft', () => {
        const baseCtx = {
            meta: { fridayYmd: '2026-04-10' },
            project: { id: 1, name: 'Demo' },
            windowActivity: {
                todosCompleted: [],
                todosUpdatedNonCompleted: [],
                projectEvents: [],
                ticketsNew: [],
                ticketsResolvedOrClosedInWindow: [],
                rdTasksUpdated: [],
            },
            progressSnapshot: {
                todoStats: { total: 1, completed: 0 },
                taskStats: { total: 0, completed: 0 },
                ticketStats: { total: 0, closed: 0 },
                riskItems: [],
            },
            iterationBurndown: [],
            iterationIdsInWindow: [],
        };

        it('returns fallback when AI weekly disabled', async () => {
            mockBuildContext.mockResolvedValue(baseCtx);
            mockIsEnabled.mockResolvedValue(false);

            const r = await generateProjectWeeklyAiDraft(1, new Date(), { skipLlm: false });

            expect(r.ok).toBe(true);
            expect(r.source).toBe('fallback');
            expect(r.reason).toBe('ai_weekly_disabled');
            expect(mockCallAiModel).not.toHaveBeenCalled();
        });

        it('uses LLM and sanitizes refs when enabled', async () => {
            mockBuildContext.mockResolvedValue({
                ...baseCtx,
                windowActivity: {
                    ...baseCtx.windowActivity,
                    ticketsNew: [{ id: 55 }],
                },
            });
            mockIsEnabled.mockResolvedValue(true);
            mockGetAiModelForModule.mockResolvedValue({
                model: { provider: 'openai', modelName: 'gpt-4o-mini', apiKey: 'k', baseURL: 'https://api.openai.com/v1' },
            });
            mockCallAiModel.mockResolvedValue(
                JSON.stringify({
                    tone: '风险高发',
                    summary: '本周需关注工单。',
                    highlights: [{ text: '新工单', refs: { tickets: [55, 9999] } }],
                    risks: [],
                    nextSteps: [],
                })
            );

            const r = await generateProjectWeeklyAiDraft(1, new Date());

            expect(r.ok).toBe(true);
            expect(r.source).toBe('llm');
            expect(r.draft.highlights[0].refs.tickets).toEqual([55]);
            expect(mockCallAiModel).toHaveBeenCalled();
        });

        it('falls back when LLM throws', async () => {
            mockBuildContext.mockResolvedValue(baseCtx);
            mockIsEnabled.mockResolvedValue(true);
            mockGetAiModelForModule.mockResolvedValue({
                model: { provider: 'x', modelName: 'm', apiKey: 'k', baseURL: 'https://x' },
            });
            mockCallAiModel.mockRejectedValue(new Error('timeout'));

            const r = await generateProjectWeeklyAiDraft(1, new Date());

            expect(r.ok).toBe(true);
            expect(r.source).toBe('fallback');
            expect(r.reason).toBe('llm_error');
        });

        it('does not throw when snapshot contains BigInt (prompt JSON must stringify)', async () => {
            mockBuildContext.mockResolvedValue({
                ...baseCtx,
                progressSnapshot: {
                    ...baseCtx.progressSnapshot,
                    _bigIntField: BigInt(99),
                },
            });
            mockIsEnabled.mockResolvedValue(true);
            mockGetAiModelForModule.mockResolvedValue({
                model: { provider: 'openai', modelName: 'gpt-4o-mini', apiKey: 'k', baseURL: 'https://api.openai.com/v1' },
            });
            mockCallAiModel.mockResolvedValue(
                JSON.stringify({
                    tone: '平稳',
                    summary: 'ok',
                    highlights: [],
                    risks: [],
                    nextSteps: [],
                })
            );

            const r = await generateProjectWeeklyAiDraft(1, new Date());

            expect(r.ok).toBe(true);
            expect(r.source).toBe('llm');
            expect(mockCallAiModel).toHaveBeenCalled();
        });
    });
});
