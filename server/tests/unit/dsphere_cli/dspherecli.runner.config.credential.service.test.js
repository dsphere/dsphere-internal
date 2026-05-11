/**
 * Unit tests for dspherecli.runner.service.js — getRunnerConfig
 *
 * Unit test: mocks pool + credential service to isolate config merge logic.
 * NOT an integration test — does NOT touch real database.
 *
 * This was previously at tests/integration/dspherecli.runner.config.credential.test.js
 * which was misnamed. Moved here as it is a true unit test.
 *
 * Run: npm test -- tests/unit/dsphere_cli/dspherecli.runner.config.credential.service.test.js
 */
import { jest, describe, it, expect, beforeEach } from '@jest/globals';

const mockPoolQuery = jest.fn();
const mockSelectClaudeCred = jest.fn();

jest.unstable_mockModule('../../../db.js', () => ({
    default: { query: mockPoolQuery }
}));
jest.unstable_mockModule(
    '../../../modules/dsphere_cli/runner/dspherecli.runner.credential.service.js',
    () => ({ selectClaudeRunnerCredential: mockSelectClaudeCred })
);

// Mock tenantScope so the test focuses on config merge logic, not tenant SQL
jest.unstable_mockModule('../../../utils/tenantScope.js', () => ({
    tenantWhere: () => ({ whereClause: '1 = 1', params: [] }),
    withTenantId: (x) => x,
    requireTenantId: (tenantId) => tenantId
}));

const { getRunnerConfig } = await import(
    '../../../modules/dsphere_cli/runner/dspherecli.runner.service.js'
);

// Canonical dsphere_cli_user_configs row shape (matches normalizeRunnerConfigRow)
const USER_ROW = {
    id: 11,
    user_id: 42,
    user_name: 'tester',
    host_os: 'macos',
    job_folder_path: '/tmp/test-jobfolder',
    user_role: 'developer',
    runner_settings_json: JSON.stringify({ pollIntervalMs: 5000 }),
    created_at: '2026-04-18T00:00:00Z',
    updated_at: '2026-04-20T00:00:00Z'
};

beforeEach(() => {
    mockPoolQuery.mockReset();
    mockSelectClaudeCred.mockReset();
});

describe('getRunnerConfig — unit', () => {
    it('injects claude credential fields when helper returns a row', async () => {
        mockPoolQuery.mockResolvedValueOnce([[USER_ROW]]);
        mockSelectClaudeCred.mockResolvedValueOnce({
            apiKey: 'sk-test-123',
            baseUrl: 'https://example/anthropic',
            model: 'test-model'
        });

        const payload = await getRunnerConfig(42, { hostOs: 'macos' }, null);

        expect(payload.settings.claudeApiKey).toBe('sk-test-123');
        expect(payload.settings.claudeBaseUrl).toBe('https://example/anthropic');
        expect(payload.settings.claudeModel).toBe('test-model');
        expect(payload.settings.pollIntervalMs).toBe(5000);
        expect(mockSelectClaudeCred).toHaveBeenCalledTimes(1);
        expect(mockSelectClaudeCred).toHaveBeenCalledWith(null);
    });

    it('forwards non-null tenantId to selectClaudeRunnerCredential', async () => {
        const TENANT = 'tenant-xyz-456';
        mockPoolQuery.mockResolvedValueOnce([[USER_ROW]]);
        mockSelectClaudeCred.mockResolvedValueOnce({
            apiKey: '***',
            baseUrl: 'https://example/anthropic',
            model: 'tenant-model'
        });

        const payload = await getRunnerConfig(42, { hostOs: 'macos' }, TENANT);

        expect(payload.settings.claudeApiKey).toBe('***');
        expect(mockSelectClaudeCred).toHaveBeenCalledWith(TENANT);
    });

    it('omits claude fields when credential helper returns null', async () => {
        mockPoolQuery.mockResolvedValueOnce([[USER_ROW]]);
        mockSelectClaudeCred.mockResolvedValueOnce(null);

        const payload = await getRunnerConfig(42, { hostOs: 'macos' }, null);

        expect(payload.settings).not.toHaveProperty('claudeApiKey');
        expect(payload.settings).not.toHaveProperty('claudeBaseUrl');
        expect(payload.settings).not.toHaveProperty('claudeModel');
        expect(payload.settings.pollIntervalMs).toBe(5000);
    });

    it('returns null without calling helper when no user row matches', async () => {
        mockPoolQuery.mockResolvedValueOnce([[]]);

        const payload = await getRunnerConfig(42, { hostOs: 'macos' }, null);

        expect(payload).toBeNull();
        expect(mockSelectClaudeCred).not.toHaveBeenCalled();
    });

    it('degrades gracefully when credential helper throws', async () => {
        mockPoolQuery.mockResolvedValueOnce([[USER_ROW]]);
        mockSelectClaudeCred.mockRejectedValueOnce(new Error('unexpected'));

        const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
        try {
            const payload = await getRunnerConfig(42, { hostOs: 'macos' }, null);

            expect(payload).not.toBeNull();
            expect(payload.settings).not.toHaveProperty('claudeApiKey');
            expect(warnSpy).toHaveBeenCalledWith(
                expect.stringMatching(/credential lookup threw unexpectedly/i)
            );
        } finally {
            warnSpy.mockRestore();
        }
    });
});
