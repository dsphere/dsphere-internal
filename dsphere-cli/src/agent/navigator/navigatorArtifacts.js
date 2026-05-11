import fs from 'node:fs';
import path from 'node:path';
import { resolveAutomationTaskDir } from '../../automation/taskWorkspacePaths.js';
import { resolveCrawlArtifactPaths } from '../../automation/executor/crawlWorkspace.js';

const NAVIGATION_SUBDIR = 'navigation';

const safeSlug = (url, maxLen = 80) => {
    try {
        const u = new URL(url);
        const seg = (u.pathname + (u.search || '')).replace(/[^a-zA-Z0-9._-]/g, '_');
        return seg.slice(0, maxLen) || 'page';
    } catch {
        return String(url || 'page').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, maxLen);
    }
};

const resolveStepDir = (taskSessionId, stepNum, workspaceDir) => {
    const taskDir = resolveAutomationTaskDir({ workspaceDir, taskSessionId });
    const dir = path.join(taskDir.absPath, NAVIGATION_SUBDIR, 'steps', `step-${String(stepNum).padStart(3, '0')}`);
    fs.mkdirSync(dir, { recursive: true });
    return dir;
};

const resolvePageArchiveDir = (taskSessionId, workspaceDir, url) => {
    const taskDir = resolveAutomationTaskDir({ workspaceDir, taskSessionId });
    const dir = path.join(taskDir.absPath, NAVIGATION_SUBDIR, 'pages', safeSlug(url || 'current'));
    fs.mkdirSync(dir, { recursive: true });
    return dir;
};

const mirrorNavigatorCaptureToCrawlArtifacts = ({
    sessionIds = [],
    workspaceDir,
    url,
    title,
    html,
    compiledMarkdown,
    navHtml,
    navCompiledMarkdown,
    captureSource
}) => {
    const uniqueIds = [...new Set((Array.isArray(sessionIds) ? sessionIds : [])
        .map((id) => String(id || '').trim())
        .filter(Boolean))];
    if (uniqueIds.length < 1 || !workspaceDir) return;

    const rawHtml = String(html || '');
    const markdown = String(compiledMarkdown || '');
    const rawNavHtml = String(navHtml || '');
    const navMarkdown = String(navCompiledMarkdown || '');
    const slug = safeSlug(url || 'current');
    const capturedAt = new Date().toISOString();

    for (const sessionId of uniqueIds) {
        try {
            const crawlPaths = resolveCrawlArtifactPaths({ workspaceDir, taskSessionId: sessionId });
            const pageDir = path.join(crawlPaths.artifactsDir, 'pages', slug);
            fs.mkdirSync(pageDir, { recursive: true });
            if (rawHtml) fs.writeFileSync(path.join(pageDir, 'raw.html'), rawHtml, 'utf8');
            if (markdown) fs.writeFileSync(path.join(pageDir, 'compiled.md'), markdown, 'utf8');
            if (rawNavHtml) fs.writeFileSync(path.join(pageDir, 'raw-nav.html'), rawNavHtml, 'utf8');
            if (navMarkdown) fs.writeFileSync(path.join(pageDir, 'compiled-nav.md'), navMarkdown, 'utf8');
            fs.writeFileSync(
                path.join(pageDir, 'page-meta.json'),
                JSON.stringify({
                    url: String(url || '').trim(),
                    pageTitle: String(title || '').trim(),
                    captureSource: String(captureSource || '').trim() || 'navigator_capture',
                    mirroredFrom: 'navigator.capturePageState',
                    mirroredSessionId: sessionId,
                    rawHtmlBytes: rawHtml.length,
                    compiledMarkdownBytes: markdown.length,
                    rawNavHtmlBytes: rawNavHtml.length,
                    navCompiledMarkdownBytes: navMarkdown.length,
                    archivedAt: capturedAt
                }, null, 2),
                'utf8'
            );
        } catch (err) {
            try { console.error(`[navigator] crawl mirror archive error (${sessionId}): ${err.message}`); } catch { /* ignore */ }
        }
    }
};

export const archiveCapturedPageArtifacts = ({
    taskSessionId,
    crawlSessionId,
    workspaceDir,
    url,
    title,
    html,
    compiledMarkdown,
    navHtml,
    navCompiledMarkdown,
    captureSource
}) => {
    try {
        if (!taskSessionId || !workspaceDir) return;
        const rawHtml = String(html || '');
        const markdown = String(compiledMarkdown || '');
        const rawNavHtml = String(navHtml || '');
        const navMarkdown = String(navCompiledMarkdown || '');
        if (!rawHtml && !markdown && !rawNavHtml && !navMarkdown) return;

        const dir = resolvePageArchiveDir(taskSessionId, workspaceDir, url);
        if (rawHtml) {
            fs.writeFileSync(path.join(dir, 'raw.html'), rawHtml, 'utf8');
        }
        if (markdown) {
            fs.writeFileSync(path.join(dir, 'compiled.md'), markdown, 'utf8');
        }
        if (rawNavHtml) {
            fs.writeFileSync(path.join(dir, 'raw-nav.html'), rawNavHtml, 'utf8');
        }
        if (navMarkdown) {
            fs.writeFileSync(path.join(dir, 'compiled-nav.md'), navMarkdown, 'utf8');
        }
        fs.writeFileSync(
            path.join(dir, 'capture-meta.json'),
            JSON.stringify({
                url: String(url || '').trim(),
                title: String(title || '').trim(),
                captureSource: String(captureSource || '').trim() || 'unknown',
                rawHtmlBytes: rawHtml.length,
                compiledMarkdownBytes: markdown.length,
                rawNavHtmlBytes: rawNavHtml.length,
                navCompiledMarkdownBytes: navMarkdown.length,
                capturedAt: new Date().toISOString()
            }, null, 2),
            'utf8'
        );

        mirrorNavigatorCaptureToCrawlArtifacts({
            sessionIds: [taskSessionId, crawlSessionId],
            workspaceDir,
            url,
            title,
            html: rawHtml,
            compiledMarkdown: markdown,
            navHtml: rawNavHtml,
            navCompiledMarkdown: navMarkdown,
            captureSource
        });
    } catch (err) {
        try { console.error(`[navigator] page archive error: ${err.message}`); } catch { /* ignore */ }
    }
};

const redactScreenshot = (ss) => ss
    ? { mimeType: ss.mimeType, width: ss.width, height: ss.height, dataBase64Length: ss.dataBase64?.length || 0 }
    : null;

export const archiveStepArtifacts = ({
    taskSessionId, stepNum, workspaceDir,
    beforeScreenshot, afterScreenshot,
    beforeHtml, afterHtml,
    beforeCompiledMarkdown, afterCompiledMarkdown,
    beforeNavHtml, afterNavHtml,
    beforeNavCompiledMarkdown, afterNavCompiledMarkdown,
    planPayload, planResponse,
    verifyPayload, verifyResponse,
    stepMeta
}) => {
    try {
        const dir = resolveStepDir(taskSessionId, stepNum, workspaceDir);

        if (beforeScreenshot?.dataBase64) {
            fs.writeFileSync(path.join(dir, 'before-screenshot.png'), Buffer.from(beforeScreenshot.dataBase64, 'base64'));
        }
        if (afterScreenshot?.dataBase64) {
            fs.writeFileSync(path.join(dir, 'after-screenshot.png'), Buffer.from(afterScreenshot.dataBase64, 'base64'));
        }
        if (beforeHtml) {
            fs.writeFileSync(path.join(dir, 'before-extraction-dom.html'), beforeHtml, 'utf8');
        }
        if (afterHtml) {
            fs.writeFileSync(path.join(dir, 'after-extraction-dom.html'), afterHtml, 'utf8');
        }
        if (beforeCompiledMarkdown) {
            fs.writeFileSync(path.join(dir, 'before-extraction-compiled.md'), beforeCompiledMarkdown, 'utf8');
        }
        if (afterCompiledMarkdown) {
            fs.writeFileSync(path.join(dir, 'after-extraction-compiled.md'), afterCompiledMarkdown, 'utf8');
        }
        if (beforeNavHtml) {
            fs.writeFileSync(path.join(dir, 'before-nav-dom.html'), beforeNavHtml, 'utf8');
        }
        if (afterNavHtml) {
            fs.writeFileSync(path.join(dir, 'after-nav-dom.html'), afterNavHtml, 'utf8');
        }
        if (beforeNavCompiledMarkdown) {
            fs.writeFileSync(path.join(dir, 'before-nav-compiled.md'), beforeNavCompiledMarkdown, 'utf8');
        }
        if (afterNavCompiledMarkdown) {
            fs.writeFileSync(path.join(dir, 'after-nav-compiled.md'), afterNavCompiledMarkdown, 'utf8');
        }

        if (planPayload) {
            const safe = { ...planPayload };
            if (safe.imageInput) safe.imageInput = redactScreenshot(safe.imageInput);
            if (safe.pageContext?.domHtml) {
                safe.pageContext = { ...safe.pageContext, domHtmlLength: safe.pageContext.domHtml.length, domHtml: undefined };
            }
            fs.writeFileSync(path.join(dir, 'plan-request.json'), JSON.stringify(safe, null, 2), 'utf8');
        }
        if (planResponse) {
            fs.writeFileSync(path.join(dir, 'plan-response.json'), JSON.stringify(planResponse, null, 2), 'utf8');
        }
        if (verifyPayload) {
            const safe = { ...verifyPayload };
            if (safe.beforeScreenshot) safe.beforeScreenshot = redactScreenshot(safe.beforeScreenshot);
            if (safe.afterScreenshot) safe.afterScreenshot = redactScreenshot(safe.afterScreenshot);
            fs.writeFileSync(path.join(dir, 'verify-request.json'), JSON.stringify(safe, null, 2), 'utf8');
        }
        if (verifyResponse) {
            fs.writeFileSync(path.join(dir, 'verify-response.json'), JSON.stringify(verifyResponse, null, 2), 'utf8');
        }
        if (stepMeta) {
            fs.writeFileSync(path.join(dir, 'step-meta.json'), JSON.stringify(stepMeta, null, 2), 'utf8');
        }
    } catch (err) {
        try { console.error(`[navigator] archive error (step ${stepNum}): ${err.message}`); } catch { /* ignore */ }
    }
};

