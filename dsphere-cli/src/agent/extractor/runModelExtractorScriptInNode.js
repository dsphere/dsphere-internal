/**
 * Run planner `extractor_script` (function body) against compiled markdown in Node (vm).
 *
 * When `config.isolatedExtractorEnabled` (DSPHERE_ISOLATED_EXTRACTOR=1), execution runs in a
 * `worker_threads` Worker with filesystem access limited to markdown/HTML artifact paths.
 *
 * Markdown source: prefer `domLlmMarkdownFilePath`; otherwise `contextPayload.domLlmMarkdownText`.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { normalizeExtractorScriptBodyForNewFunction } from '../browser-extension/src/task-runner/taskRunnerPlannerModel.js';
import { config } from '../../config.js';
import { resolveSandboxProvider } from './sandboxProvider.js';

const DEFAULT_TIMEOUT_MS = 25_000;
const MAX_DSL_ROWS = 10_000;
const normalize = (value) => String(value || '').trim();

const resolveMarkdownFromPayload = ({
    contextPayload,
    domLlmMarkdownFilePath,
    domHtmlFilePath
}) => {
    const payload = contextPayload && typeof contextPayload === 'object' ? contextPayload : {};
    const mdFileRaw = domLlmMarkdownFilePath != null ? String(domLlmMarkdownFilePath).trim() : '';
    let markdownText = String(payload.domLlmMarkdownText || '').trim();
    let markdownFilePath = '';
    if (mdFileRaw) {
        const resolved = path.resolve(mdFileRaw);
        if (fs.existsSync(resolved)) {
            markdownText = fs.readFileSync(resolved, 'utf8').trim() || markdownText;
            markdownFilePath = resolved;
        }
    }
    const htmlFileRaw = domHtmlFilePath != null ? String(domHtmlFilePath).trim() : '';
    let htmlFilePath = '';
    if (htmlFileRaw) {
        const resolved = path.resolve(htmlFileRaw);
        if (fs.existsSync(resolved)) htmlFilePath = resolved;
    }
    return {
        ok: true,
        markdownText,
        markdownFilePath,
        htmlFilePath,
        payload
    };
};

const runModelExtractorScriptInVmSync = ({
    extractorScript,
    contextPayload,
    domHtmlFilePath = null,
    domLlmMarkdownFilePath = null,
    timeoutMs = DEFAULT_TIMEOUT_MS
} = {}) => {
    try {
        const rawScript = String(extractorScript || '').trim();
        const script = normalizeExtractorScriptBodyForNewFunction(rawScript);
        if (!String(script || '').trim()) {
            return { ok: false, error: 'missing_extractor_script' };
        }
        const resolved = resolveMarkdownFromPayload({
            contextPayload,
            domLlmMarkdownFilePath,
            domHtmlFilePath
        });
        if (!resolved.ok) return { ok: false, error: resolved.error };
        const {
            payload,
            markdownText,
            markdownFilePath,
            htmlFilePath
        } = resolved;
        const requiredFields = Array.isArray(payload.requiredFields) ? payload.requiredFields : [];
        const context = {
            goal: String(payload.goal || ''),
            domLlmMarkdownText: markdownText,
            markdownText,
            domLlmMarkdownFilePath: markdownFilePath || '',
            domHtmlFilePath: htmlFilePath || '',
            url: String(payload.url || ''),
            title: String(payload.title || ''),
            extractor_relay_context: {
                requiredFields,
                pageUrl: String(payload.url || ''),
                pageTitle: String(payload.title || '')
            },
        };
        const sandboxRequire = (specifier) => {
            const id = String(specifier ?? '').trim();
            if (id === 'context') return context;
            if (id === 'fs') return fs;
            if (id === 'node:fs') return fs;
            if (id === 'path') return path;
            if (id === 'node:path') return path;
            throw new Error(
                `extractor_script require('${id}') is not supported — use global context for data access`
            );
        };
        const sandbox = vm.createContext({
            context,
            console,
            require: sandboxRequire,
            Buffer
        });
        const wrapped = `"use strict";\n(function () {\n${script}\n})()`;
        const vmTimeout = Math.max(1000, Math.min(120_000, Number.isFinite(timeoutMs) ? timeoutMs : DEFAULT_TIMEOUT_MS));
        const output = vm.runInNewContext(wrapped, sandbox, { timeout: vmTimeout });
        if (output && typeof output.then === 'function') {
            return { ok: false, error: 'extractor_script_must_be_sync' };
        }
        return { ok: true, output };
    } catch (err) {
        return { ok: false, error: String(err?.message || err || 'extractor_script_failed').slice(0, 500) };
    }
};

const workerFilename = fileURLToPath(new URL('./isolatedExtractorWorker.js', import.meta.url));

/**
 * @param {{
 *   extractorScript: string,
 *   contextPayload: object,
 *   domHtmlFilePath?: string | null,
 *   domLlmMarkdownFilePath?: string | null,
 *   domLlmStructuredFilePath?: string | null,
 *   timeoutMs?: number
 * }} opts
 * @returns {Promise<{ ok: true, output: object } | { ok: false, error: string }>}
 */
export const runModelExtractorScriptIsolated = ({
    extractorScript,
    contextPayload,
    domHtmlFilePath = null,
    domLlmMarkdownFilePath = null,
    timeoutMs = DEFAULT_TIMEOUT_MS
} = {}) => new Promise((resolve) => {
    const rawScript = String(extractorScript || '').trim();
    const script = normalizeExtractorScriptBodyForNewFunction(rawScript);
    if (!String(script || '').trim()) {
        resolve({ ok: false, error: 'missing_extractor_script' });
        return;
    }
    const resolved = resolveMarkdownFromPayload({
        contextPayload,
        domLlmMarkdownFilePath,
        domHtmlFilePath
    });
    if (!resolved.ok) {
        resolve({ ok: false, error: resolved.error });
        return;
    }
    const {
        payload,
        markdownText,
        markdownFilePath,
        htmlFilePath
    } = resolved;
    const requiredFields = Array.isArray(payload.requiredFields) ? payload.requiredFields : [];
    const context = {
        goal: String(payload.goal || ''),
        domLlmMarkdownText: markdownText,
        markdownText,
        domLlmMarkdownFilePath: markdownFilePath || '',
        domHtmlFilePath: htmlFilePath || '',
        url: String(payload.url || ''),
        title: String(payload.title || ''),
        extractor_relay_context: {
            requiredFields,
            pageUrl: String(payload.url || ''),
            pageTitle: String(payload.title || '')
        },
    };
    const allowedReadPaths = [];
    if (markdownFilePath) allowedReadPaths.push(path.resolve(markdownFilePath));
    if (htmlFilePath) allowedReadPaths.push(path.resolve(htmlFilePath));
    const vmTimeout = Math.max(1000, Math.min(120_000, Number.isFinite(timeoutMs) ? timeoutMs : DEFAULT_TIMEOUT_MS));
    let settled = false;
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
        resolve({ ok: false, error: String(err?.message || err || 'extractor_worker_spawn_failed').slice(0, 500) });
        return;
    }
    const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        void worker.terminate();
        resolve({ ok: false, error: 'extractor_worker_timeout' });
    }, wallMs);
    const finish = (msg) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(msg);
    };
    worker.on('message', (msg) => {
        finish(msg && typeof msg === 'object' ? msg : { ok: false, error: 'extractor_worker_bad_message' });
    });
    worker.on('error', (err) => {
        finish({ ok: false, error: String(err?.message || err || 'extractor_worker_error').slice(0, 500) });
    });
    worker.on('exit', (code) => {
        if (code !== 0 && !settled) {
            finish({ ok: false, error: `extractor_worker_exit_${code}` });
        }
    });
});

/**
 * @param {{
 *   extractorScript: string,
 *   contextPayload: object,
 *   domHtmlFilePath?: string | null,
 *   domLlmMarkdownFilePath?: string | null,
 *   domLlmStructuredFilePath?: string | null,
 *   timeoutMs?: number
 * }} opts
 * @returns {Promise<{ ok: true, output: object } | { ok: false, error: string }>}
 */
export const runModelExtractorScriptInNode = async ({
    extractorScript,
    contextPayload,
    domHtmlFilePath = null,
    domLlmMarkdownFilePath = null,
    domLlmStructuredFilePath: _domLlmStructuredFilePath = null,
    timeoutMs = DEFAULT_TIMEOUT_MS
} = {}) => {
    const provider = resolveSandboxProvider();
    if (provider.name === 'vm-sync' && !config.isolatedExtractorEnabled) {
        return runModelExtractorScriptInVmSync({
            extractorScript,
            contextPayload,
            domHtmlFilePath,
            domLlmMarkdownFilePath,
            timeoutMs
        });
    }
    if (provider.name === 'vm-sync' && config.isolatedExtractorEnabled) {
        return runModelExtractorScriptIsolated({
            extractorScript,
            contextPayload,
            domHtmlFilePath,
            domLlmMarkdownFilePath,
            timeoutMs
        });
    }
    const rawScript = String(extractorScript || '').trim();
    const script = normalizeExtractorScriptBodyForNewFunction(rawScript);
    if (!String(script || '').trim()) {
        return { ok: false, error: 'missing_extractor_script' };
    }
    const resolved = resolveMarkdownFromPayload({
        contextPayload,
        domLlmMarkdownFilePath,
        domHtmlFilePath
    });
    if (!resolved.ok) return { ok: false, error: resolved.error };
    const { payload, markdownText, markdownFilePath, htmlFilePath } = resolved;
    const requiredFields = Array.isArray(payload.requiredFields) ? payload.requiredFields : [];
    const context = {
        goal: String(payload.goal || ''),
        domLlmMarkdownText: markdownText,
        markdownText,
        domLlmMarkdownFilePath: markdownFilePath || '',
        domHtmlFilePath: htmlFilePath || '',
        url: String(payload.url || ''),
        title: String(payload.title || ''),
        extractor_relay_context: {
            requiredFields,
            pageUrl: String(payload.url || ''),
            pageTitle: String(payload.title || '')
        },
    };
    const allowedReadPaths = [];
    if (markdownFilePath) allowedReadPaths.push(path.resolve(markdownFilePath));
    if (htmlFilePath) allowedReadPaths.push(path.resolve(htmlFilePath));
    return provider.execute({
        script,
        context,
        allowedReadPaths,
        timeoutMs: Math.max(1000, Math.min(120_000, timeoutMs))
    });
};

/**
 * Deterministic extraction via regex-based DSL against compiled markdown.
 *
 * @param {{
 *   extractionDsl: { list?: string, fields?: Record<string,string> },
 *   contextPayload?: object,
 *   domLlmMarkdownFilePath?: string | null,
 *   domHtmlFilePath?: string | null
 * }} opts
 * @returns {{ ok: true, output: { columns: string[], rows: string[][] } } | { ok: false, error: string }}
 */
export const runModelExtractorDslInNode = ({
    extractionDsl,
    contextPayload,
    domLlmMarkdownFilePath = null,
    domHtmlFilePath = null
} = {}) => {
    try {
        const dsl = extractionDsl && typeof extractionDsl === 'object' ? extractionDsl : {};
        const listPattern = normalize(dsl.list);
        const fieldsObj = dsl.fields && typeof dsl.fields === 'object' ? dsl.fields : {};
        const fieldEntries = Object.entries(fieldsObj)
            .map(([k, v]) => [normalize(k), normalize(v)])
            .filter(([k, v]) => k && v);
        if (!listPattern) return { ok: false, error: 'extraction_dsl_list_missing' };
        if (fieldEntries.length <= 0) return { ok: false, error: 'extraction_dsl_fields_missing' };

        const resolved = resolveMarkdownFromPayload({
            contextPayload,
            domLlmMarkdownFilePath,
            domHtmlFilePath
        });
        if (!resolved.ok) return { ok: false, error: resolved.error };
        const { markdownText } = resolved;
        if (!markdownText) return { ok: false, error: 'markdown_text_empty' };

        let listRegex;
        try {
            listRegex = new RegExp(listPattern, 'gm');
        } catch (regexErr) {
            return { ok: false, error: `invalid_list_regex: ${regexErr.message}` };
        }

        const blocks = markdownText.split(listRegex).filter((b) => b.trim());
        if (blocks.length === 0) return { ok: false, error: 'no_blocks_found_from_list_separator' };

        const columns = fieldEntries.map(([field]) => field);
        const fieldRegexes = fieldEntries.map(([field, pattern]) => {
            try {
                return [field, new RegExp(pattern, 'm')];
            } catch {
                return [field, null];
            }
        });
        const rows = blocks.slice(0, MAX_DSL_ROWS).map((block) =>
            fieldRegexes.map(([, regex]) => {
                if (!regex) return '';
                const m = block.match(regex);
                return m?.[1] ? m[1].trim() : '';
            })
        );
        return { ok: true, output: { columns, rows } };
    } catch (err) {
        return { ok: false, error: String(err?.message || err || 'extractor_dsl_failed').slice(0, 500) };
    }
};
