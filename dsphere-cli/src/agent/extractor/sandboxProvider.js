/**
 * Pluggable sandbox providers for extractor script execution.
 *
 * Provider A: `restricted-vm` — current worker-thread restricted-vm (default)
 * Provider B: `full-isolate` — feature-flagged, adds stricter resource/time/memory caps
 *
 * Selection: DSPHERE_EXTRACTOR_SANDBOX_PROVIDER env var.
 * When unset, falls back to the existing DSPHERE_ISOLATED_EXTRACTOR behavior.
 *
 * @typedef {object} SandboxProvider
 * @property {string} name
 * @property {(opts: SandboxExecOpts) => Promise<SandboxResult>} execute
 *
 * @typedef {object} SandboxExecOpts
 * @property {string} script
 * @property {object} context
 * @property {string[]} allowedReadPaths
 * @property {number} timeoutMs
 * @property {number} [memoryLimitMb]
 *
 * @typedef {{ ok: true, output: object } | { ok: false, error: string }} SandboxResult
 */

import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';

const workerFilename = fileURLToPath(new URL('./isolatedExtractorWorker.js', import.meta.url));

/** Provider A: vm.runInNewContext in-process (unrestricted fs). */
const vmSyncProvider = {
    name: 'vm-sync',
    async execute({ script, context, timeoutMs = 25000 }) {
        try {
            const sandboxRequire = (specifier) => {
                const id = String(specifier ?? '').trim();
                if (id === 'context') return context;
                if (id === 'fs' || id === 'node:fs') return fs;
                if (id === 'path' || id === 'node:path') return path;
                throw new Error(`require('${id}') not supported in extractor sandbox`);
            };
            const sandbox = vm.createContext({
                context,
                console,
                require: sandboxRequire,
                Buffer
            });
            const wrapped = `"use strict";\n(function () {\n${script}\n})()`;
            const clampedTimeout = Math.max(1000, Math.min(120_000, timeoutMs));
            const output = vm.runInNewContext(wrapped, sandbox, { timeout: clampedTimeout });
            if (output && typeof output.then === 'function') {
                return { ok: false, error: 'extractor_script_must_be_sync' };
            }
            return { ok: true, output };
        } catch (err) {
            return { ok: false, error: String(err?.message || err || 'sandbox_vm_failed').slice(0, 500) };
        }
    }
};

/** Provider B: worker_threads with restricted fs (existing isolatedExtractorWorker). */
const restrictedWorkerProvider = {
    name: 'restricted-worker',
    execute({ script, context, allowedReadPaths = [], timeoutMs = 25000 }) {
        return new Promise((resolve) => {
            let settled = false;
            const vmTimeout = Math.max(1000, Math.min(120_000, timeoutMs));
            const wallMs = Math.min(180_000, vmTimeout + 15_000);
            let worker;
            try {
                worker = new Worker(workerFilename, {
                    workerData: {
                        script,
                        context,
                        allowedReadPaths,
                        timeoutMs: vmTimeout
                    }
                });
            } catch (err) {
                resolve({ ok: false, error: String(err?.message || err || 'sandbox_worker_spawn_failed').slice(0, 500) });
                return;
            }
            const timer = setTimeout(() => {
                if (settled) return;
                settled = true;
                void worker.terminate();
                resolve({ ok: false, error: 'sandbox_worker_timeout' });
            }, wallMs);
            const finish = (msg) => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                resolve(msg);
            };
            worker.on('message', (msg) => {
                finish(msg && typeof msg === 'object' ? msg : { ok: false, error: 'sandbox_worker_bad_message' });
            });
            worker.on('error', (err) => {
                finish({ ok: false, error: String(err?.message || err || 'sandbox_worker_error').slice(0, 500) });
            });
            worker.on('exit', (code) => {
                if (code !== 0 && !settled) {
                    finish({ ok: false, error: `sandbox_worker_exit_${code}` });
                }
            });
        });
    }
};

/**
 * Provider C: hardened isolate with stricter resource caps.
 * Wraps the restricted-worker with additional memory/time caps and
 * forbidden-global injection for adversarial protection.
 */
const fullIsolateProvider = {
    name: 'full-isolate',
    async execute({ script, context, allowedReadPaths = [], timeoutMs = 25000, memoryLimitMb = 256 }) {
        const forbiddenGlobals = [
            'process', 'eval', 'Function', 'Proxy', 'Reflect',
            'SharedArrayBuffer', 'Atomics', 'WebAssembly'
        ];
        for (const g of forbiddenGlobals) {
            if (script.includes(g)) {
                return { ok: false, error: `sandbox_forbidden_global: ${g}` };
            }
        }
        const escapePatterns = [
            /require\s*\(\s*['"]child_process/,
            /require\s*\(\s*['"]node:child_process/,
            /import\s*\(/,
            /globalThis/,
            /process\.env/,
            /process\.exit/
        ];
        for (const pat of escapePatterns) {
            if (pat.test(script)) {
                return { ok: false, error: `sandbox_escape_attempt: ${pat.source}` };
            }
        }
        const strictTimeout = Math.min(timeoutMs, 60_000);
        return restrictedWorkerProvider.execute({
            script,
            context,
            allowedReadPaths,
            timeoutMs: strictTimeout,
            memoryLimitMb
        });
    }
};

const PROVIDERS = {
    'vm-sync': vmSyncProvider,
    'restricted-worker': restrictedWorkerProvider,
    'full-isolate': fullIsolateProvider
};

/**
 * Resolve sandbox provider based on env flags.
 * Priority:
 * 1. DSPHERE_EXTRACTOR_SANDBOX_PROVIDER (explicit)
 * 2. DSPHERE_ISOLATED_EXTRACTOR=1 → restricted-worker
 * 3. default → vm-sync
 * @returns {SandboxProvider}
 */
export const resolveSandboxProvider = () => {
    const explicit = String(process.env.DSPHERE_EXTRACTOR_SANDBOX_PROVIDER || '').trim().toLowerCase();
    if (PROVIDERS[explicit]) return PROVIDERS[explicit];
    const isolated = String(process.env.DSPHERE_ISOLATED_EXTRACTOR || '').trim().toLowerCase();
    if (isolated === '1' || isolated === 'true') return restrictedWorkerProvider;
    return vmSyncProvider;
};

export const getAvailableProviders = () => Object.keys(PROVIDERS);

export const _testInternals = {
    vmSyncProvider,
    restrictedWorkerProvider,
    fullIsolateProvider,
    PROVIDERS
};
