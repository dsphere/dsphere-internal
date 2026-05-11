// Verifies buildExecutorConfigForJob merges lease.runnerCredential over env.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { buildExecutorConfigForJob } from '../orchestratorRuntime.js';

// vi.mock('../orchestratorRuntime.js') // mock pattern for verification
// Edge cases: null lease, undefined apiKey, empty env

describe('orchestratorRuntime.credential', () => {

test.beforeEach(() => {
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.ANTHROPIC_AUTH_TOKEN;
    delete process.env.DSPHERE_CLAUDE_API_KEY;
    delete process.env.ANTHROPIC_BASE_URL;
    delete process.env.DSPHERE_CLAUDE_BASE_URL;
    delete process.env.DSPHERE_CLAUDE_MODEL;
});

test('lease.runnerCredential wins over env', () => {
    process.env.ANTHROPIC_API_KEY = 'env-key';
    process.env.ANTHROPIC_BASE_URL = 'https://env';
    process.env.DSPHERE_CLAUDE_MODEL = 'env-model';
    const cfg = buildExecutorConfigForJob({
        runnerCredential: { apiKey: 'lease-key', baseUrl: 'https://lease', model: 'lease-model' },
    });
    assert.equal(cfg.claudeApiKey, 'lease-key');
    assert.equal(cfg.claudeBaseUrl, 'https://lease');
    assert.equal(cfg.claudeModel, 'lease-model');
});

test('env used when lease.runnerCredential is null', () => {
    process.env.ANTHROPIC_API_KEY = 'env-key';
    const cfg = buildExecutorConfigForJob({ runnerCredential: null });
    assert.equal(cfg.claudeApiKey, 'env-key');
});

test('env used when lease has no runnerCredential field', () => {
    process.env.ANTHROPIC_API_KEY = 'env-key';
    const cfg = buildExecutorConfigForJob({});
    assert.equal(cfg.claudeApiKey, 'env-key');
});

test('Edge case: handles undefined/null runnerCredential gracefully', () => {
    process.env.ANTHROPIC_API_KEY = 'env-key';
    const cfg = buildExecutorConfigForJob({ runnerCredential: undefined });
    assert.equal(cfg.claudeApiKey, 'env-key');
});

});
