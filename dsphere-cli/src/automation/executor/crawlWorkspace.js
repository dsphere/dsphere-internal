/**
 * Filesystem layout for multi-page crawl: queue checkpoint, CSV, discovery + failure logs.
 */
import fs from 'node:fs';
import path from 'node:path';
import { resolveAutomationTaskDir } from '../taskWorkspacePaths.js';

const toCsvCell = (value) => {
    const raw = value == null ? '' : String(value);
    if (/["\n,]/.test(raw)) {
        return `"${raw.replace(/"/g, '""')}"`;
    }
    return raw;
};

/** Split one CSV line respecting quoted fields (RFC-style subset). */
export const parseCsvLine = (line) => {
    const out = [];
    let cur = '';
    let inQuote = false;
    const s = String(line || '');
    for (let i = 0; i < s.length; i++) {
        const c = s[i];
        if (inQuote) {
            if (c === '"') {
                if (s[i + 1] === '"') {
                    cur += '"';
                    i++;
                } else {
                    inQuote = false;
                }
            } else {
                cur += c;
            }
        } else if (c === '"') {
            inQuote = true;
        } else if (c === ',') {
            out.push(cur);
            cur = '';
        } else {
            cur += c;
        }
    }
    out.push(cur);
    return out;
};

export const CRAWL_REL_DIR = 'page-crawl';

/**
 * Resolve crawl filesystem paths (same layout as createCrawlWorkspace).
 * Archive-style outputs (listing snapshot, AI prompt logs) live directly under the page-crawl
 * folder ({@code absPath}), not under {@code artifacts/archive/<sessionId>}.
 * @param {{ workspaceDir: string, taskSessionId: string }} opts
 */
export const resolveCrawlArtifactPaths = ({ workspaceDir, taskSessionId }) => {
    const root = String(workspaceDir || '').trim();
    const { absPath: taskAbs, relPath } = resolveAutomationTaskDir({ workspaceDir: root, taskSessionId });
    const absPath = path.join(taskAbs, CRAWL_REL_DIR);
    const artifactsDir = path.join(absPath, 'artifacts');
    const archiveRoot = absPath;
    return { taskAbs, relPath, absPath, artifactsDir, archiveRoot };
};

/**
 * @param {{
 *   workspaceDir: string,
 *   taskSessionId: string,
 *   enableArtifactArchive?: boolean
 * }} opts
 */
export const createCrawlWorkspace = ({
    workspaceDir,
    taskSessionId,
    enableArtifactArchive = true
} = {}) => {
    const root = String(workspaceDir || '').trim();
    if (!root) throw new Error('workspaceDir required');
    const { absPath: taskAbs, relPath } = resolveAutomationTaskDir({ workspaceDir: root, taskSessionId });
    const absPath = path.join(taskAbs, CRAWL_REL_DIR);
    fs.mkdirSync(absPath, { recursive: true });

    const artifactsDir = path.join(absPath, 'artifacts');
    fs.mkdirSync(artifactsDir, { recursive: true });

    const archiveRoot = enableArtifactArchive ? absPath : null;
    if (archiveRoot) {
        fs.mkdirSync(archiveRoot, { recursive: true });
    }

    const writeArchive = (relativePath, content) => {
        if (!archiveRoot) return;
        const dest = path.join(archiveRoot, relativePath);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, String(content ?? ''), 'utf8');
    };

    const paths = {
        root: absPath,
        artifacts: artifactsDir,
        archiveRoot,
        discoveredUrls: path.join(absPath, 'discovered-urls.jsonl'),
        queueState: path.join(absPath, 'queue-state.json'),
        recordsCsv: path.join(absPath, 'records.csv'),
        failures: path.join(absPath, 'failures.jsonl'),
        coverageSummary: path.join(absPath, 'coverage-summary.json')
    };

    const appendJsonl = (filePath, obj) => {
        fs.appendFileSync(filePath, `${JSON.stringify(obj)}\n`, 'utf8');
    };

    const readQueueState = () => {
        if (!fs.existsSync(paths.queueState)) return null;
        try {
            const raw = fs.readFileSync(paths.queueState, 'utf8');
            const o = JSON.parse(raw);
            return o && typeof o === 'object' ? o : null;
        } catch {
            return null;
        }
    };

    const writeQueueState = (state) => {
        fs.writeFileSync(paths.queueState, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
    };

    /**
     * Rebuild committed URLs from CSV (SourceURL column) + queue-state (validated entries).
     * @returns {Set<string>}
     */
    const rebuildCommittedSourceUrls = () => {
        const set = new Set();
        if (fs.existsSync(paths.recordsCsv)) {
            try {
                const raw = fs.readFileSync(paths.recordsCsv, 'utf8');
                const lines = raw.split(/\r?\n/).filter((ln) => ln.length > 0);
                if (lines.length >= 2) {
                    const header = parseCsvLine(lines[0]).map((h) => String(h || '').trim());
                    const idx = header.findIndex((h) => h.toLowerCase() === 'sourceurl');
                    if (idx >= 0) {
                        for (let i = 1; i < lines.length; i++) {
                            const cells = parseCsvLine(lines[i]);
                            const u = String(cells[idx] || '').trim();
                            if (u) set.add(u);
                        }
                    }
                }
            } catch { /* ignore */ }
        }
        if (fs.existsSync(paths.queueState)) {
            try {
                const qs = JSON.parse(fs.readFileSync(paths.queueState, 'utf8'));
                if (qs?.urls && typeof qs.urls === 'object') {
                    for (const [url, entry] of Object.entries(qs.urls)) {
                        if (entry?.state === 'validated') set.add(url);
                    }
                }
            } catch { /* ignore */ }
        }
        return set;
    };

    const committedSourceUrls = rebuildCommittedSourceUrls();

    const writeDiscoveredBulk = (urls, { seedRows = [] } = {}) => {
        const seedByUrl = new Map();
        for (const row of seedRows) {
            if (row && typeof row === 'object' && row.SourceURL) {
                seedByUrl.set(String(row.SourceURL).trim(), row);
            }
        }
        const seen = new Set();
        if (fs.existsSync(paths.discoveredUrls)) {
            try {
                const raw = fs.readFileSync(paths.discoveredUrls, 'utf8');
                for (const line of raw.split('\n')) {
                    if (!line.trim()) continue;
                    try {
                        const o = JSON.parse(line);
                        if (o?.url) seen.add(String(o.url).trim());
                    } catch { /* skip */ }
                }
            } catch { /* ignore */ }
        }
        for (const u of urls) {
            const key = String(u || '').trim();
            if (!key || seen.has(key)) continue;
            seen.add(key);
            appendJsonl(paths.discoveredUrls, {
                url: key,
                seed: seedByUrl.get(key) || null,
                at: new Date().toISOString()
            });
        }
    };

    /**
     * @returns {{ appended: boolean }}
     */
    const appendCsvRecord = ({ columns, record }) => {
        const cols = Array.isArray(columns) ? columns : [];
        const su = String(record?.SourceURL ?? '').trim();
        if (su && committedSourceUrls.has(su)) {
            return { appended: false };
        }
        const vals = cols.map((c) => record[c] ?? '');
        const line = `${vals.map(toCsvCell).join(',')}\n`;
        if (!fs.existsSync(paths.recordsCsv) || fs.statSync(paths.recordsCsv).size <= 0) {
            const header = `${cols.map(toCsvCell).join(',')}\n`;
            fs.writeFileSync(paths.recordsCsv, header + line, 'utf8');
        } else {
            fs.appendFileSync(paths.recordsCsv, line, 'utf8');
        }
        if (su) committedSourceUrls.add(su);
        return { appended: true };
    };

    const appendFailure = (entry) => {
        appendJsonl(paths.failures, {
            at: new Date().toISOString(),
            ...(entry && typeof entry === 'object' ? entry : {})
        });
    };

    const writeCoverageSummary = (summary) => {
        fs.writeFileSync(paths.coverageSummary, `${JSON.stringify(summary, null, 2)}\n`, 'utf8');
    };

    const safeSlug = (url, maxLen = 80) => {
        try {
            const u = new URL(url);
            const seg = (u.pathname + (u.search || '')).replace(/[^a-zA-Z0-9._-]/g, '_');
            return seg.slice(0, maxLen) || 'page';
        } catch {
            return String(url || '').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, maxLen) || 'page';
        }
    };

    const writeListingHtml = (html) => {
        const body = String(html || '');
        const dest = path.join(artifactsDir, 'listing.html');
        fs.writeFileSync(dest, body, 'utf8');
        if (archiveRoot) {
            writeArchive('listing/listing.raw.html', body);
        }
    };

    /**
     * Persist listing compile outputs under artifacts/listing/ (runner workspace) even when top-level crawl archive is disabled.
     * @param {{ markdown?: string, json?: object|null, compileError?: string|null }} bundle
     */
    const writeListingCompiledBundle = ({ markdown = '', json = null, compileError = null } = {}) => {
        const listingDir = path.join(artifactsDir, 'listing');
        fs.mkdirSync(listingDir, { recursive: true });
        if (compileError) {
            fs.writeFileSync(
                path.join(listingDir, 'listing.compile-error.txt'),
                String(compileError),
                'utf8'
            );
            return;
        }
        fs.writeFileSync(path.join(listingDir, 'listing.compiled.md'), String(markdown || ''), 'utf8');
        fs.writeFileSync(
            path.join(listingDir, 'listing.compiled.json'),
            `${JSON.stringify(json ?? null, null, 2)}\n`,
            'utf8'
        );
        if (archiveRoot) {
            writeArchive('listing/listing.compiled.md', String(markdown || ''));
            writeArchive('listing/listing.compiled.json', `${JSON.stringify(json ?? null, null, 2)}\n`);
        }
    };

    const resolvePageArtifactAbsPath = (url, fileName) => {
        const slug = safeSlug(url);
        return path.join(artifactsDir, 'pages', slug, String(fileName || ''));
    };

    const writeUrlArtifact = (url, fileName, content) => {
        const slug = safeSlug(url);
        const dir = path.join(artifactsDir, 'pages', slug);
        fs.mkdirSync(dir, { recursive: true });
        const dest = path.join(dir, fileName);
        const str = String(content || '');
        fs.writeFileSync(dest, str, 'utf8');
        // Mirror per-page artifacts into crawl archive root so runner workspace keeps
        // the same raw/compiled page outputs alongside listing artifacts.
        if (archiveRoot) {
            writeArchive(path.join('pages', slug, String(fileName || '')), str);
        }
    };

    const readUrlArtifact = (url, fileName) => {
        const slug = safeSlug(url);
        const dest = path.join(artifactsDir, 'pages', slug, String(fileName || ''));
        if (!fs.existsSync(dest)) return null;
        try {
            return fs.readFileSync(dest, 'utf8');
        } catch {
            return null;
        }
    };

    const writeGoalAndSchema = ({ goal, extractionSchema, startUrl }) => {
        const dest = path.join(artifactsDir, 'crawl-config.json');
        fs.writeFileSync(dest, `${JSON.stringify({ goal, extractionSchema, startUrl, createdAt: new Date().toISOString() }, null, 2)}\n`, 'utf8');
    };

    const extractionConfigPath = path.join(artifactsDir, 'extraction-config.json');

    const writeExtractionConfig = (configObj) => {
        fs.writeFileSync(extractionConfigPath, `${JSON.stringify(configObj, null, 2)}\n`, 'utf8');
    };

    /** Shallow-merge patch into extraction-config.json (creates file if missing). */
    const patchExtractionConfig = (patch) => {
        if (!patch || typeof patch !== 'object') return;
        try {
            let cur = {};
            if (fs.existsSync(extractionConfigPath)) {
                cur = JSON.parse(fs.readFileSync(extractionConfigPath, 'utf8'));
                if (!cur || typeof cur !== 'object') cur = {};
            }
            Object.assign(cur, patch);
            fs.writeFileSync(extractionConfigPath, `${JSON.stringify(cur, null, 2)}\n`, 'utf8');
        } catch { /* non-fatal */ }
    };

    /**
     * Rebuild validated record objects from persisted extraction.json under artifacts/pages.
     * @returns {Record<string, unknown>[]}
     */
    const rebuildValidatedRecordsFromArtifacts = () => {
        const pagesRoot = path.join(artifactsDir, 'pages');
        if (!fs.existsSync(pagesRoot)) return [];
        const out = [];
        try {
            const dirs = fs.readdirSync(pagesRoot, { withFileTypes: true });
            for (const d of dirs) {
                if (!d.isDirectory()) continue;
                const ej = path.join(pagesRoot, d.name, 'extraction.json');
                if (!fs.existsSync(ej)) continue;
                try {
                    const parsed = JSON.parse(fs.readFileSync(ej, 'utf8'));
                    if (parsed?.record && typeof parsed.record === 'object') {
                        out.push(parsed.record);
                    }
                } catch { /* skip */ }
            }
        } catch { /* ignore */ }
        return out;
    };

    return {
        paths,
        relCrawlDir: `${relPath}/${CRAWL_REL_DIR}`,
        writeArchive,
        readQueueState,
        writeQueueState,
        writeDiscoveredBulk,
        appendCsvRecord,
        appendFailure,
        writeCoverageSummary,
        writeListingHtml,
        writeListingCompiledBundle,
        writeUrlArtifact,
        resolvePageArtifactAbsPath,
        readUrlArtifact,
        writeGoalAndSchema,
        writeExtractionConfig,
        patchExtractionConfig,
        rebuildCommittedSourceUrls,
        rebuildValidatedRecordsFromArtifacts,
        hasCommittedSourceUrl: (u) => committedSourceUrls.has(String(u || '').trim())
    };
};
