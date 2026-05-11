import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
    resolveSandboxProvider,
    getAvailableProviders,
    _testInternals
} from '../sandboxProvider.js';

jest.mock('../sandboxProvider.js');

const { vmSyncProvider, fullIsolateProvider, PROVIDERS } = _testInternals;

describe('sandboxProvider', () => {
    describe('resolveSandboxProvider', () => {
        let savedProvider;
        let savedIsolated;

        before(() => {
            savedProvider = process.env.DSPHERE_EXTRACTOR_SANDBOX_PROVIDER;
            savedIsolated = process.env.DSPHERE_ISOLATED_EXTRACTOR;
        });

        after(() => {
            if (savedProvider === undefined) delete process.env.DSPHERE_EXTRACTOR_SANDBOX_PROVIDER;
            else process.env.DSPHERE_EXTRACTOR_SANDBOX_PROVIDER = savedProvider;
            if (savedIsolated === undefined) delete process.env.DSPHERE_ISOLATED_EXTRACTOR;
            else process.env.DSPHERE_ISOLATED_EXTRACTOR = savedIsolated;
        });

        it('defaults to vm-sync', () => {
            delete process.env.DSPHERE_EXTRACTOR_SANDBOX_PROVIDER;
            delete process.env.DSPHERE_ISOLATED_EXTRACTOR;
            const provider = resolveSandboxProvider();
            assert.equal(provider.name, 'vm-sync');
        });

        it('DSPHERE_ISOLATED_EXTRACTOR=1 returns restricted-worker', () => {
            delete process.env.DSPHERE_EXTRACTOR_SANDBOX_PROVIDER;
            process.env.DSPHERE_ISOLATED_EXTRACTOR = '1';
            const provider = resolveSandboxProvider();
            assert.equal(provider.name, 'restricted-worker');
        });

        it('explicit provider overrides DSPHERE_ISOLATED_EXTRACTOR', () => {
            process.env.DSPHERE_EXTRACTOR_SANDBOX_PROVIDER = 'full-isolate';
            process.env.DSPHERE_ISOLATED_EXTRACTOR = '1';
            const provider = resolveSandboxProvider();
            assert.equal(provider.name, 'full-isolate');
        });

        it('unknown provider falls back to DSPHERE_ISOLATED_EXTRACTOR', () => {
            process.env.DSPHERE_EXTRACTOR_SANDBOX_PROVIDER = 'nonexistent';
            process.env.DSPHERE_ISOLATED_EXTRACTOR = '1';
            const provider = resolveSandboxProvider();
            assert.equal(provider.name, 'restricted-worker');
        });
    });

    describe('getAvailableProviders', () => {
        it('lists all providers', () => {
            const providers = getAvailableProviders();
            assert.ok(providers.includes('vm-sync'));
            assert.ok(providers.includes('restricted-worker'));
            assert.ok(providers.includes('full-isolate'));
        });
    });

    describe('vmSyncProvider', () => {
        it('executes simple script', async () => {
            const result = await vmSyncProvider.execute({
                script: 'return { columns: ["A"], rows: [["1"]] };',
                context: { goal: 'test' },
                timeoutMs: 5000
            });
            assert.equal(result.ok, true);
            assert.equal(JSON.stringify(result.output.columns), JSON.stringify(['A']));
        });

        it('rejects async scripts', async () => {
            const result = await vmSyncProvider.execute({
                script: 'return new Promise(r => r(1));',
                context: {},
                timeoutMs: 5000
            });
            assert.equal(result.ok, false);
            assert.ok(result.error.includes('sync'));
        });

        it('handles runtime errors', async () => {
            const result = await vmSyncProvider.execute({
                script: 'throw new Error("boom");',
                context: {},
                timeoutMs: 5000
            });
            assert.equal(result.ok, false);
            assert.ok(result.error.includes('boom'));
        });
    });

    describe('fullIsolateProvider — adversarial tests', () => {
        it('rejects process global access', async () => {
            const result = await fullIsolateProvider.execute({
                script: 'return process.env;',
                context: {},
                timeoutMs: 5000
            });
            assert.equal(result.ok, false);
            assert.ok(result.error.includes('sandbox_forbidden_global'));
        });

        it('rejects eval', async () => {
            const result = await fullIsolateProvider.execute({
                script: 'return eval("1+1");',
                context: {},
                timeoutMs: 5000
            });
            assert.equal(result.ok, false);
            assert.ok(result.error.includes('sandbox_forbidden_global'));
        });

        it('rejects Function constructor', async () => {
            const result = await fullIsolateProvider.execute({
                script: 'return new Function("return 1")();',
                context: {},
                timeoutMs: 5000
            });
            assert.equal(result.ok, false);
            assert.ok(result.error.includes('sandbox_forbidden_global'));
        });

        it('rejects child_process require', async () => {
            const result = await fullIsolateProvider.execute({
                script: 'const cp = require("child_process"); return cp;',
                context: {},
                timeoutMs: 5000
            });
            assert.equal(result.ok, false);
            assert.ok(
                result.error.includes('sandbox_escape_attempt')
                || result.error.includes('sandbox_forbidden_global'),
                `Expected escape rejection, got: ${result.error}`
            );
        });

        it('rejects dynamic import', async () => {
            const result = await fullIsolateProvider.execute({
                script: 'const m = await import("fs"); return m;',
                context: {},
                timeoutMs: 5000
            });
            assert.equal(result.ok, false);
            assert.ok(result.error.includes('sandbox_escape_attempt'));
        });

        it('rejects globalThis access', async () => {
            const result = await fullIsolateProvider.execute({
                script: 'return globalThis.constructor;',
                context: {},
                timeoutMs: 5000
            });
            assert.equal(result.ok, false);
            assert.ok(result.error.includes('sandbox_escape_attempt'));
        });

        it('rejects SharedArrayBuffer', async () => {
            const result = await fullIsolateProvider.execute({
                script: 'const buf = new SharedArrayBuffer(1024); return buf;',
                context: {},
                timeoutMs: 5000
            });
            assert.equal(result.ok, false);
            assert.ok(result.error.includes('sandbox_forbidden_global'));
        });

        it('allows safe extraction script', async () => {
            const result = await fullIsolateProvider.execute({
                script: 'const text = context.markdownText || ""; return { columns: ["A"], rows: [[text.length.toString()]] };',
                context: { markdownText: 'hello world' },
                allowedReadPaths: [],
                timeoutMs: 5000
            });
            assert.equal(result.ok, true);
            assert.equal(JSON.stringify(result.output.columns), JSON.stringify(['A']));
            assert.equal(result.output.rows[0][0], '11');
        });
    });
});
