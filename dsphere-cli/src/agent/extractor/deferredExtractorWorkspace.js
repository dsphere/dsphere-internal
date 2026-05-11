/**
 * Persist markdown-first and optional debug DOM artifacts for deferred `extractor_script` under the
 * runner workspace (`config.workspaceDir` / job folder `.runner-workspace`).
 * `reviewMode` (like `debugMode`) requests raw/cleaned/structured/segment files for review/replay tooling.
 */
import fs from 'node:fs';
import path from 'node:path';
import { resolveAutomationTaskDir } from '../../automation/taskWorkspacePaths.js';

const resolveDeferredExtractorDir = (workspaceDir, taskSessionId) => {
    const resolved = resolveAutomationTaskDir({
        workspaceDir,
        taskSessionId
    });
    const root = resolved.root;
    const seg = resolved.taskSegment;
    const dir = resolved.absPath;
    fs.mkdirSync(dir, { recursive: true });
    return { root, seg, dir };
};

/**
 * @param {{ workspaceDir: string, taskSessionId: string, domHtml: string, meta?: object }} opts
 * @returns {{ absHtml: string, relHtml: string, absMeta: string, relMeta: string }}
 */
export const writeDeferredExtractorDomArtifact = ({
    workspaceDir,
    taskSessionId,
    domHtml,
    meta = null
}) => {
    const { root, seg, dir } = resolveDeferredExtractorDir(workspaceDir, taskSessionId);
    const absHtml = path.join(dir, 'planner-dom-cleaned.html');
    fs.writeFileSync(absHtml, String(domHtml ?? ''), 'utf8');
    const relHtml = path.join('automation', seg, 'planner-dom-cleaned.html')
        .split(path.sep)
        .join('/');

    let absMeta = null;
    let relMeta = null;
    if (meta != null && typeof meta === 'object') {
        absMeta = path.join(dir, 'planner-dom-clean-meta.json');
        fs.writeFileSync(absMeta, `${JSON.stringify(meta, null, 2)}\n`, 'utf8');
        relMeta = path.join('automation', seg, 'planner-dom-clean-meta.json')
            .split(path.sep)
            .join('/');
    }

    return { absHtml, relHtml, absMeta, relMeta };
};

/**
 * Persist comprehensive DOM artifacts for audit/replay.
 * @param {{
 *  workspaceDir: string,
 *  taskSessionId: string,
 *  rawDomHtml?: string,
 *  cleanedDomHtml?: string,
 *  llmMarkdownText?: string,
 *  llmStructuredText?: string,
 *  domSegments?: string[],
 *  meta?: object,
 *  debugMode?: boolean,
 *  reviewMode?: boolean
 * }} opts
 */
export const writeDeferredExtractorDomArtifactBundle = ({
    workspaceDir,
    taskSessionId,
    rawDomHtml = '',
    cleanedDomHtml = '',
    llmMarkdownText = '',
    llmStructuredText = '',
    domSegments = [],
    meta = null,
    debugMode = false,
    reviewMode = false
}) => {
    const writeHeavyArtifacts = Boolean(debugMode || reviewMode);
    const { seg, dir } = resolveDeferredExtractorDir(workspaceDir, taskSessionId);
    const rel = (name) => path.join('automation', seg, name).split(path.sep).join('/');
    const markdownFallback = String(llmMarkdownText || '').trim()
        || String(llmStructuredText || '').trim();
    const out = {};
    const writeText = (name, body) => {
        const text = String(body || '');
        if (!text.trim()) return;
        const abs = path.join(dir, name);
        fs.writeFileSync(abs, text, 'utf8');
        out[name] = { absPath: abs, relPath: rel(name) };
    };
    writeText('planner-dom-llm.md', markdownFallback);
    if (writeHeavyArtifacts) {
        writeText('planner-dom-raw.html', rawDomHtml);
        writeText('planner-dom-cleaned.html', cleanedDomHtml);
        writeText('planner-dom-structured.txt', llmStructuredText);
        if (Array.isArray(domSegments) && domSegments.length > 0) {
            const abs = path.join(dir, 'planner-dom-segments.json');
            fs.writeFileSync(abs, `${JSON.stringify(domSegments, null, 2)}\n`, 'utf8');
            out['planner-dom-segments.json'] = { absPath: abs, relPath: rel('planner-dom-segments.json') };
        }
    }
    if (meta && typeof meta === 'object') {
        const abs = path.join(dir, 'planner-dom-clean-meta.json');
        fs.writeFileSync(abs, `${JSON.stringify(meta, null, 2)}\n`, 'utf8');
        out['planner-dom-clean-meta.json'] = { absPath: abs, relPath: rel('planner-dom-clean-meta.json') };
    }
    return out;
};

/**
 * Persist deferred extractor intermediate text artifact under
 * runner-workspace/automation/<taskSessionId>/.
 *
 * @param {{ workspaceDir: string, taskSessionId: string, fileName: string, body: string }} opts
 * @returns {{ absPath: string, relPath: string }}
 */
export const writeDeferredExtractorTextArtifact = ({
    workspaceDir,
    taskSessionId,
    fileName,
    body
}) => {
    const { dir, seg } = resolveDeferredExtractorDir(workspaceDir, taskSessionId);
    const safeName = String(fileName || '').trim().replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 120) || 'artifact.txt';
    const absPath = path.join(dir, safeName);
    fs.writeFileSync(absPath, String(body ?? ''), 'utf8');
    const relPath = path.join('automation', seg, safeName)
        .split(path.sep)
        .join('/');
    return { absPath, relPath };
};

export const writeDeferredExtractorJsonArtifact = ({
    workspaceDir,
    taskSessionId,
    fileName,
    value
}) => {
    const safeNameRaw = String(fileName || '').trim().replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 120) || 'artifact.json';
    const safeName = safeNameRaw.toLowerCase().endsWith('.json') ? safeNameRaw : `${safeNameRaw}.json`;
    const { dir, seg } = resolveDeferredExtractorDir(workspaceDir, taskSessionId);
    const absPath = path.join(dir, safeName);
    fs.writeFileSync(absPath, `${JSON.stringify(value ?? null, null, 2)}\n`, 'utf8');
    const relPath = path.join('automation', seg, safeName).split(path.sep).join('/');
    return { absPath, relPath };
};
