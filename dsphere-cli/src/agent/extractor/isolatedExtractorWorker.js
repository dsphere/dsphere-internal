/**
 * Worker thread: run extractor_script in an isolated V8 context with filesystem access
 * limited to explicit artifact paths (markdown / HTML) resolved by the parent process.
 */
import { parentPort, workerData } from 'node:worker_threads';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';

const { script, context, allowedReadPaths, timeoutMs } = workerData || {};

const allowed = new Set(
    (Array.isArray(allowedReadPaths) ? allowedReadPaths : [])
        .map((p) => path.resolve(String(p || '')))
        .filter(Boolean)
);

const restrictedFs = {
    readFileSync: (filePath, enc) => {
        const r = path.resolve(String(filePath || ''));
        if (!allowed.has(r)) {
            throw new Error('extractor_script fs.readFileSync denied for path outside allowlist');
        }
        return fs.readFileSync(r, enc);
    },
    existsSync: (filePath) => {
        const r = path.resolve(String(filePath || ''));
        return allowed.has(r) && fs.existsSync(r);
    }
};

const sandboxRequire = (specifier) => {
    const id = String(specifier ?? '').trim();
    if (id === 'context') return context;
    if (id === 'fs' || id === 'node:fs') return restrictedFs;
    if (id === 'path' || id === 'node:path') return path;
    throw new Error(
        `extractor_script require('${id}') is not supported — use global context for data access`
    );
};

try {
    const sandbox = vm.createContext({
        context,
        console,
        require: sandboxRequire,
        Buffer
    });
    const wrapped = `"use strict";\n(function () {\n${String(script || '')}\n})()`;
    const out = vm.runInNewContext(wrapped, sandbox, {
        timeout: Math.max(1000, Math.min(120_000, Number.isFinite(timeoutMs) ? timeoutMs : 25_000))
    });
    if (out && typeof out.then === 'function') {
        parentPort.postMessage({ ok: false, error: 'extractor_script_must_be_sync' });
    } else {
        parentPort.postMessage({ ok: true, output: out });
    }
} catch (err) {
    parentPort.postMessage({
        ok: false,
        error: String(err?.message || err || 'extractor_script_failed').slice(0, 500)
    });
}
