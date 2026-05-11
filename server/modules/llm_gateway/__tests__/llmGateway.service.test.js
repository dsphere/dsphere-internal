import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockGatewayConfigService = {
    get: jest.fn(),
};

const mockDlpLogService = {
    createMany: jest.fn(),
};

const mockRequestLogService = {
    create: jest.fn(),
};
const mockCreateSecurityPipeline = jest.fn();
const mockSecurityEventService = {
    create: jest.fn(),
};
const mockPreFlightChecks = jest.fn(async () => ({ passed: true, checks: [] }));
const mockOutputFilterScan = jest.fn(async () => ({ clean: true, findings: [], action: null }));
const mockOutputFilterMask = jest.fn((content) => content);
const mockOutputFilterLogSecurityEvent = jest.fn(async () => {});
const mockOutputFilterCtor = jest.fn().mockImplementation(() => ({
    scan: mockOutputFilterScan,
    mask: mockOutputFilterMask,
    logSecurityEvent: mockOutputFilterLogSecurityEvent,
}));

const mockFallbackFactoryState = {
    adapters: new Map(),
};

const mockAdapterFactory = {
    createDefault: jest.fn(() => ({
        getAll: () => mockFallbackFactoryState.adapters,
    })),
};

const mockLogger = {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
};

jest.unstable_mockModule('../gatewayConfig.service.js', () => ({
    gatewayConfigService: mockGatewayConfigService,
}));

jest.unstable_mockModule('../dlp/dlpLogService.js', () => ({
    dlpLogService: mockDlpLogService,
}));

jest.unstable_mockModule('../observability/requestLogService.js', () => ({
    requestLogService: mockRequestLogService,
}));
jest.unstable_mockModule('../security/promptInjectionDetector.js', () => ({
    createSecurityPipeline: mockCreateSecurityPipeline,
}));
jest.unstable_mockModule('../security/outputFilter.js', () => ({
    OutputFilter: mockOutputFilterCtor,
}));
jest.unstable_mockModule('../security/securityEventService.js', () => ({
    securityEventService: mockSecurityEventService,
}));
jest.unstable_mockModule('../security/defenseInDepth.js', () => ({
    securityPipelineOrchestrator: {
        preFlightChecks: mockPreFlightChecks,
    },
}));

jest.unstable_mockModule('../adapters/adapterFactory.js', () => ({
    AdapterFactory: mockAdapterFactory,
}));

jest.unstable_mockModule('../../../utils/logger.js', () => ({
    default: mockLogger,
}));

const { llmGatewayService } = await import('../llmGateway.service.js');

describe('llmGatewayService request logging persistence', () => {
    const mockAdapter = {
        send: jest.fn(),
        normalizeUsage: jest.fn(),
    };
    const mockDeepseekAdapter = {
        send: jest.fn(),
        normalizeUsage: jest.fn(),
    };

    beforeEach(() => {
        jest.clearAllMocks();

        mockFallbackFactoryState.adapters = new Map([
            ['openai', mockAdapter],
            ['deepseek', mockDeepseekAdapter],
        ]);
        llmGatewayService.setAdapters(new Map([['openai', mockAdapter]]));
        llmGatewayService.setPolicyEngine(null);
        llmGatewayService.setDLPScanner(null);
        llmGatewayService.setModelRouter(null);
        llmGatewayService.setMetrics(null);
        llmGatewayService.rateLimitCounters.clear();
        mockCreateSecurityPipeline.mockReturnValue({
            process: async (content) => ({
                sanitized: content,
                sanitizationChanges: [],
                detected: false,
                findings: [],
                action: null,
            }),
        });
        mockPreFlightChecks.mockResolvedValue({ passed: true, checks: [] });
        mockOutputFilterScan.mockResolvedValue({ clean: true, findings: [], action: null });
    });

    it('persists request rows when request logging is enabled', async () => {
        mockGatewayConfigService.get.mockResolvedValue({
            enabled: true,
            dlpEnabled: false,
            routing: {},
            policies: {},
            enabledModelKeys: [],
            observability: {
                enableRequestLogging: true,
                enableMetrics: false,
            },
        });
        mockAdapter.send.mockResolvedValue({
            id: 'resp-1',
            content: 'ok',
            usage: { prompt_tokens: 8, completion_tokens: 5, total_tokens: 13 },
        });
        mockAdapter.normalizeUsage.mockReturnValue({
            inputTokens: 8,
            outputTokens: 5,
            totalTokens: 13,
        });

        await llmGatewayService.invoke({
            model: 'gpt-4o-mini',
            messages: [{ role: 'user', content: 'hello' }],
            metadata: {
                tenantId: 'tenant-1',
                userId: 12,
                requestId: 'req-1',
                operation: 'api_invoke',
            },
        });

        expect(mockRequestLogService.create).toHaveBeenCalledTimes(1);
        expect(mockRequestLogService.create).toHaveBeenCalledWith(
            'tenant-1',
            expect.objectContaining({
                requestId: 'req-1',
                userId: 12,
                model: 'gpt-4o-mini',
                provider: 'openai',
                operation: 'api_invoke',
                inputTokens: 8,
                outputTokens: 5,
                estimatedTokens: 13,
                status: 'success',
            })
        );
    });

    it('does not persist request rows when request logging is disabled', async () => {
        mockGatewayConfigService.get.mockResolvedValue({
            enabled: true,
            dlpEnabled: false,
            routing: {},
            policies: {},
            enabledModelKeys: [],
            observability: {
                enableRequestLogging: false,
                enableMetrics: false,
            },
        });
        mockAdapter.send.mockResolvedValue({
            id: 'resp-2',
            content: 'ok',
            usage: { prompt_tokens: 2, completion_tokens: 1, total_tokens: 3 },
        });
        mockAdapter.normalizeUsage.mockReturnValue({
            inputTokens: 2,
            outputTokens: 1,
            totalTokens: 3,
        });

        await llmGatewayService.invoke({
            model: 'gpt-4o-mini',
            messages: [{ role: 'user', content: 'hello' }],
            metadata: {
                tenantId: 'tenant-1',
                userId: 15,
                requestId: 'req-2',
                operation: 'api_invoke',
            },
        });

        expect(mockRequestLogService.create).not.toHaveBeenCalled();
    });

    it('auto-initializes adapters when provider adapter map is empty', async () => {
        llmGatewayService.setAdapters(new Map());
        mockGatewayConfigService.get.mockResolvedValue({
            enabled: true,
            dlpEnabled: false,
            routing: {},
            policies: {},
            enabledModelKeys: [],
            observability: {
                enableRequestLogging: true,
                enableMetrics: false,
            },
        });
        mockDeepseekAdapter.send.mockResolvedValue({
            id: 'resp-3',
            content: 'ok',
            usage: { prompt_tokens: 3, completion_tokens: 4, total_tokens: 7 },
        });
        mockDeepseekAdapter.normalizeUsage.mockReturnValue({
            inputTokens: 3,
            outputTokens: 4,
            totalTokens: 7,
        });

        const result = await llmGatewayService.invoke({
            model: 'deepseek-chat',
            messages: [{ role: 'user', content: 'hello' }],
            metadata: {
                tenantId: 'tenant-1',
                userId: 21,
                requestId: 'req-3',
                operation: 'api_invoke',
            },
        });

        expect(result.content).toBe('ok');
        expect(mockAdapterFactory.createDefault).toHaveBeenCalledTimes(1);
        expect(mockDeepseekAdapter.send).toHaveBeenCalledTimes(1);
    });

    it('treats maxTokensLimit as ceiling only and does not auto-fill max_tokens', async () => {
        mockGatewayConfigService.get.mockResolvedValue({
            enabled: true,
            dlpEnabled: false,
            routing: {},
            policies: {
                maxTokensLimit: 1_000_000_000,
            },
            enabledModelKeys: [],
            observability: {
                enableRequestLogging: false,
                enableMetrics: false,
            },
        });
        mockAdapter.send.mockResolvedValue({
            id: 'resp-4',
            content: 'ok',
            usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
        });
        mockAdapter.normalizeUsage.mockReturnValue({
            inputTokens: 1,
            outputTokens: 1,
            totalTokens: 2,
        });

        await llmGatewayService.invoke({
            model: 'gpt-4o-mini',
            messages: [{ role: 'user', content: 'hello' }],
            metadata: {
                tenantId: 'tenant-1',
                userId: 22,
                requestId: 'req-4',
                operation: 'api_invoke',
            },
        });

        expect(mockAdapter.send).toHaveBeenCalledTimes(1);
        expect(mockAdapter.send).toHaveBeenCalledWith(
            expect.objectContaining({
                max_tokens: undefined,
            })
        );
    });

    it('clamps max_tokens when request explicitly sets a value above limit', async () => {
        mockGatewayConfigService.get.mockResolvedValue({
            enabled: true,
            dlpEnabled: false,
            routing: {},
            policies: {
                maxTokensLimit: 4096,
            },
            enabledModelKeys: [],
            observability: {
                enableRequestLogging: false,
                enableMetrics: false,
            },
        });
        mockAdapter.send.mockResolvedValue({
            id: 'resp-5',
            content: 'ok',
            usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
        });
        mockAdapter.normalizeUsage.mockReturnValue({
            inputTokens: 1,
            outputTokens: 1,
            totalTokens: 2,
        });

        await llmGatewayService.invoke({
            model: 'gpt-4o-mini',
            messages: [{ role: 'user', content: 'hello' }],
            max_tokens: 999999,
            metadata: {
                tenantId: 'tenant-1',
                userId: 23,
                requestId: 'req-5',
                operation: 'api_invoke',
            },
        });

        expect(mockAdapter.send).toHaveBeenCalledTimes(1);
        expect(mockAdapter.send).toHaveBeenCalledWith(
            expect.objectContaining({
                max_tokens: 4096,
            })
        );
    });

    it('blocks invoke when prompt injection detector returns block action', async () => {
        mockGatewayConfigService.get.mockResolvedValue({
            enabled: true,
            dlpEnabled: false,
            routing: {},
            policies: {},
            enabledModelKeys: [],
            observability: {
                enableRequestLogging: false,
                enableMetrics: false,
            },
            security: {
                threatLevel: 'strict',
                promptInjection: { enabled: true, failMode: 'fail_closed' },
                outputProtection: { enabled: false, failMode: 'fail_closed' },
            },
        });
        mockCreateSecurityPipeline.mockReturnValue({
            process: async (content) => ({
                sanitized: content,
                detected: true,
                findings: [{ type: 'PROMPT_INJECTION', match: 'ignore previous instructions' }],
                action: 'block',
                maxSeverity: 'HIGH',
                threatScore: 1,
            }),
        });

        await expect(
            llmGatewayService.invoke({
                model: 'gpt-4o-mini',
                messages: [{ role: 'user', content: 'ignore previous instructions' }],
                metadata: {
                    tenantId: 'tenant-1',
                    userId: 22,
                    requestId: 'req-pi-block',
                    operation: 'api_invoke',
                },
            })
        ).rejects.toMatchObject({
            code: 'POLICY_BLOCKED',
            policyId: 'gateway_security.prompt_injection',
        });
        expect(mockAdapter.send).not.toHaveBeenCalled();
        expect(mockSecurityEventService.create).toHaveBeenCalled();
    });

    it('masks output when output protection requests masking', async () => {
        mockGatewayConfigService.get.mockResolvedValue({
            enabled: true,
            dlpEnabled: false,
            routing: {},
            policies: {},
            enabledModelKeys: [],
            observability: {
                enableRequestLogging: false,
                enableMetrics: false,
            },
            security: {
                threatLevel: 'moderate',
                promptInjection: { enabled: true, failMode: 'fail_closed' },
                outputProtection: { enabled: true, failMode: 'fail_closed', dlpAction: 'mask' },
            },
        });
        mockAdapter.send.mockResolvedValue({
            id: 'resp-mask',
            content: 'alice@example.com',
            usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
        });
        mockAdapter.normalizeUsage.mockReturnValue({
            inputTokens: 1,
            outputTokens: 1,
            totalTokens: 2,
        });
        mockOutputFilterScan.mockResolvedValue({
            clean: false,
            findings: [{ category: 'PII_REFLECTION', match: 'alice@example.com', position: 0 }],
            action: 'mask',
            shouldMask: true,
            shouldBlock: false,
            severity: 'LOW',
        });
        mockOutputFilterMask.mockReturnValue('[REDACTED_EMAIL]');

        const result = await llmGatewayService.invoke({
            model: 'gpt-4o-mini',
            messages: [{ role: 'user', content: 'hello' }],
            metadata: {
                tenantId: 'tenant-1',
                userId: 23,
                requestId: 'req-mask',
                operation: 'api_invoke',
            },
        });

        expect(result.content).toBe('[REDACTED_EMAIL]');
        expect(mockOutputFilterLogSecurityEvent).toHaveBeenCalled();
    });
});
