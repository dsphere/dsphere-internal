import { jest, describe, test, expect, beforeEach } from '@jest/globals';

const callAiModelMock = jest.fn().mockResolvedValue(JSON.stringify({
    arrived: false,
    confidence: 0.92,
    nextAction: { type: 'click', candidateId: 'cand_1' },
    expectedOutcome: 'Open the customer drawer',
    reason: 'Use the grounded candidate'
}));

const callAiModelStreamMock = jest.fn();
const getAllActiveAiModelsMock = jest.fn().mockResolvedValue([
    {
        id: 1,
        provider: 'openai',
        apiKey: 'test-key',
        modelName: 'gpt-4o',
        baseURL: 'https://api.openai.com',
        isActive: true
    }
]);

const getAiModelForModuleMock = jest.fn().mockImplementation(async (_moduleKey, fallback) => {
    const model = await fallback();
    return { model, fromAssignment: false };
});
const getActiveAiModelMock = jest.fn().mockResolvedValue({
    id: 1,
    provider: 'openai',
    apiKey: 'test-key',
    modelName: 'gpt-4o',
    baseURL: 'https://api.openai.com',
    isActive: true
});

jest.unstable_mockModule('../../../utils/aiModelHelper.js', () => ({
    callAiModel: callAiModelMock,
    callAiModelStream: callAiModelStreamMock,
    getAllActiveAiModels: getAllActiveAiModelsMock,
    getAiModelForModule: getAiModelForModuleMock,
    getActiveAiModel: getActiveAiModelMock
}));

jest.unstable_mockModule('../../../utils/logger.js', () => ({
    default: {
        info: jest.fn(),
        warn: jest.fn(),
        error: jest.fn()
    }
}));

const { planNavigatorStep } = await import('../../../modules/dsphere_cli/planners/navigator/navigatorPlanner.service.js');
const TEST_TENANT_ID = 'tenant-test';

describe('navigatorPlanner.service', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        callAiModelMock.mockResolvedValue(JSON.stringify({
            arrived: false,
            confidence: 0.92,
            nextAction: { type: 'click', candidateId: 'cand_1' },
            expectedOutcome: 'Open the customer drawer',
            reason: 'Use the grounded candidate'
        }));
    });

    test('forwards normalized action candidates to the planner payload', async () => {
        await planNavigatorStep({
            target: 'Open customer drawer',
            pageContext: {
                url: 'https://example.com/customers',
                title: 'Customers',
                domHtml: '<button>Add Customer</button>',
                actionCandidates: [
                    {
                        candidateId: 'cand_1',
                        kind: 'click',
                        label: 'Add Customer',
                        selectorHint: '#add-customer',
                        confidence: 0.91,
                        centerX: 240,
                        centerY: 80
                    }
                ]
            },
            history: []
        }, TEST_TENANT_ID);

        expect(callAiModelMock).toHaveBeenCalledTimes(1);
        const [, messages] = callAiModelMock.mock.calls[0];
        const userMsg = messages.find((item) => item?.role === 'user');
        const raw = typeof userMsg?.content === 'string'
            ? userMsg.content
            : userMsg?.content?.find((part) => part?.type === 'text')?.text;
        const parsed = JSON.parse(String(raw || '{}'));
        expect(parsed.pageContext.actionCandidates).toEqual([
            expect.objectContaining({
                candidateId: 'cand_1',
                kind: 'click',
                label: 'Add Customer',
                selectorHint: '#add-customer',
                centerX: 240,
                centerY: 80
            })
        ]);
    });

    test('does not reuse cached plans across different candidate snapshots', async () => {
        const basePayload = {
            target: 'Open customer drawer cache test',
            pageContext: {
                url: 'https://example.com/customers',
                title: 'Customers',
                domHtml: '<button>Add Customer</button>'
            },
            history: []
        };

        await planNavigatorStep({
            ...basePayload,
            pageContext: {
                ...basePayload.pageContext,
                actionCandidates: [{ candidateId: 'cand_1', kind: 'click', label: 'Add Customer', selectorHint: '#add-customer' }]
            }
        }, TEST_TENANT_ID);
        await planNavigatorStep({
            ...basePayload,
            pageContext: {
                ...basePayload.pageContext,
                actionCandidates: [{ candidateId: 'cand_1', kind: 'click', label: 'Save Customer', selectorHint: '#save-customer' }]
            }
        }, TEST_TENANT_ID);

        expect(callAiModelMock).toHaveBeenCalledTimes(2);
    });

    test('handles empty action candidates array', async () => {
        callAiModelMock.mockClear();
        await planNavigatorStep({
            target: 'test with no candidates',
            pageContext: {
                url: 'https://example.com',
                title: 'Test',
                domHtml: '<div>test</div>',
                actionCandidates: []
            },
            history: []
        }, TEST_TENANT_ID);
        expect(callAiModelMock).toHaveBeenCalledTimes(1);
    });

    test('handles missing pageContext gracefully', async () => {
        await planNavigatorStep({
            target: 'test target',
            history: []
        }, TEST_TENANT_ID);
        expect(callAiModelMock).toHaveBeenCalled();
    });

    test('retries planner request with text-only payload when provider rejects image_url content', async () => {
        callAiModelMock
            .mockRejectedValueOnce(new Error('400 Failed to deserialize: unknown variant `image_url`, expected `text`'))
            .mockResolvedValueOnce(JSON.stringify({
                arrived: false,
                confidence: 0.7,
                nextAction: { type: 'wait', amount: 1000 },
                expectedOutcome: 'Page loads after retry',
                reason: 'Text-only retry works'
            }));

        const result = await planNavigatorStep({
            target: 'open customer page',
            useVision: true,
            imageInput: {
                dataBase64: 'ZmFrZS1iYXNlNjQ=',
                mimeType: 'image/png'
            },
            pageContext: {
                url: 'https://example.com/customers',
                title: 'Customers',
                domHtml: '<button>Customers</button>'
            },
            history: []
        }, TEST_TENANT_ID);

        expect(result.arrived).toBe(false);
        expect(result.nextAction?.type).toBe('wait');
        expect(callAiModelMock).toHaveBeenCalledTimes(2);
        const [, retryMessages] = callAiModelMock.mock.calls[1];
        const retryUserMessage = retryMessages.find((msg) => msg?.role === 'user');
        expect(typeof retryUserMessage?.content).toBe('string');
    });
});
