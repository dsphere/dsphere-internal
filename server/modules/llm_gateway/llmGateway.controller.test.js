import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockInvoke = jest.fn();
const mockInvokeStream = jest.fn();
const mockGetGatewayConfig = jest.fn();
const mockUpdateGatewayConfig = jest.fn();
const mockHasApiPermissionFromReq = jest.fn(() => true);

jest.unstable_mockModule('./llmGateway.service.js', () => ({
    default: {
        invoke: mockInvoke,
        invokeStream: mockInvokeStream,
    },
}));
jest.unstable_mockModule('../../config/authz.js', () => ({
    hasApiPermissionFromReq: mockHasApiPermissionFromReq,
}));
jest.unstable_mockModule('./gatewayConfig.service.js', () => ({
    gatewayConfigService: {
        get: mockGetGatewayConfig,
        update: mockUpdateGatewayConfig,
    },
}));

const controller = (await import('./llmGateway.controller.js')).default;

describe('llmGatewayController authorization', () => {
    const buildReq = () => ({
        auth: { tenantId: 'tenant-1', userId: '42' },
        resolvedTenant: null,
        user: null,
        headers: {},
        body: {
            model: 'gpt-4o-mini',
            messages: [{ role: 'user', content: 'hello' }],
        },
    });
    const buildRes = () => ({
        status: jest.fn().mockReturnThis(),
        json: jest.fn().mockReturnThis(),
        setHeader: jest.fn(),
        write: jest.fn(),
        end: jest.fn(),
        headersSent: false,
    });

    beforeEach(() => {
        jest.clearAllMocks();
        mockHasApiPermissionFromReq.mockReturnValue(true);
        mockInvoke.mockResolvedValue({ content: 'ok' });
        mockGetGatewayConfig.mockResolvedValue({ enabled: true, dlpEnabled: true });
        mockUpdateGatewayConfig.mockResolvedValue({ enabled: true });
    });

    it('denies invoke without SETTINGS EDIT permission', async () => {
        mockHasApiPermissionFromReq.mockReturnValue(false);
        const req = buildReq();
        const res = buildRes();

        await controller.invoke(req, res);

        expect(res.status).toHaveBeenCalledWith(403);
        expect(res.json).toHaveBeenCalledWith({ error: 'Access denied. Settings edit permission required.' });
        expect(mockInvoke).not.toHaveBeenCalled();
    });

    it('denies stream invoke without SETTINGS EDIT permission', async () => {
        mockHasApiPermissionFromReq.mockReturnValue(false);
        const req = buildReq();
        const res = buildRes();

        await controller.invokeStream(req, res);

        expect(res.status).toHaveBeenCalledWith(403);
        expect(res.json).toHaveBeenCalledWith({ error: 'Access denied. Settings edit permission required.' });
        expect(mockInvokeStream).not.toHaveBeenCalled();
    });

    it('allows invoke with SETTINGS EDIT permission', async () => {
        const req = buildReq();
        const res = buildRes();

        await controller.invoke(req, res);

        expect(mockInvoke).toHaveBeenCalledTimes(1);
        expect(res.json).toHaveBeenCalledWith({ content: 'ok' });
    });
});
