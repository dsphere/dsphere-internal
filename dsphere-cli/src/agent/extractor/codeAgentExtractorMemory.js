import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { config } from '../../config.js';
import { pushCacheEntry } from '../../memory/memoryCacheSync.js';

const normalize = (value) => String(value || '').trim();

const resolveWorkspaceRoot = (workspaceDir = '') => {
    const raw = normalize(workspaceDir) || normalize(config.workspaceDir);
    return raw || path.join(process.cwd(), '.runner-workspace');
};

const resolveMemoryDir = (workspaceDir = '') => path.join(
    resolveWorkspaceRoot(workspaceDir),
    '.dsphere',
    '.memory',
    'code-agent-memory'
);

const parseRequiredFieldsFromGoal = (goal = '') => {
    const text = normalize(goal);
    if (!text) return [];
    const m = text.match(/\b(?:find|extract)\s+all\s+(.+?)\s+\b(?:from|in)\b/i);
    if (!m?.[1]) return [];
    return m[1]
        .split(/,| and /i)
        .map((v) => normalize(v).toLowerCase())
        .filter(Boolean)
        .slice(0, 32);
};

const safeHostPath = (pageUrl = '') => {
    try {
        const u = new URL(String(pageUrl || ''));
        const host = normalize(u.host).toLowerCase() || 'unknown-host';
        const pathPrefix = normalize(u.pathname || '/').toLowerCase().replace(/\/+/g, '/').slice(0, 120) || '/';
        return { host, pathPrefix };
    } catch {
        return { host: 'unknown-host', pathPrefix: '/' };
    }
};

const buildMemoryKey = ({ pageUrl = '', goal = '' } = {}) => {
    const { host, pathPrefix } = safeHostPath(pageUrl);
    const fields = parseRequiredFieldsFromGoal(goal).join('|');
    const fingerprint = crypto.createHash('sha1')
        .update(`${host}|${pathPrefix}|${fields}`)
        .digest('hex')
        .slice(0, 12);
    return `${host.replace(/[^a-z0-9._-]/g, '_')}_${fingerprint}`;
};

export const readCodeAgentExtractorMemoryHint = ({ workspaceDir = '', pageUrl = '', goal = '' } = {}) => {
    const key = buildMemoryKey({ pageUrl, goal });
    const filePath = path.join(resolveMemoryDir(workspaceDir), `${key}.json`);
    if (!fs.existsSync(filePath)) return null;
    try {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        if (!parsed || typeof parsed !== 'object') return null;
        return {
            key,
            filePath,
            host: normalize(parsed.host),
            pathPrefix: normalize(parsed.pathPrefix),
            requiredFields: Array.isArray(parsed.requiredFields) ? parsed.requiredFields.slice(0, 32) : [],
            sampleColumns: Array.isArray(parsed.sampleColumns) ? parsed.sampleColumns.slice(0, 24) : [],
            rowCount: Number.isFinite(Number(parsed.rowCount)) ? Number(parsed.rowCount) : null,
            selectorHints: Array.isArray(parsed.selectorHints) ? parsed.selectorHints.slice(0, 16) : [],
            schema: parsed.schema && typeof parsed.schema === 'object' ? parsed.schema : null,
            selectors: parsed.selectors && typeof parsed.selectors === 'object' ? parsed.selectors : null,
            extractionDsl: parsed.extractionDsl && typeof parsed.extractionDsl === 'object' ? parsed.extractionDsl : null,
            lastValidation: parsed.lastValidation && typeof parsed.lastValidation === 'object' ? parsed.lastValidation : null,
            scriptExcerpt: normalize(parsed.scriptExcerpt).slice(0, 1800),
            updatedAt: normalize(parsed.updatedAt)
        };
    } catch {
        return null;
    }
};

const collectSelectorHints = (script = '') => {
    const text = String(script || '');
    if (!text) return [];
    const set = new Set();
    const re = /querySelector(?:All)?\(\s*['"`]([^'"`]{1,140})['"`]\s*\)/g;
    let m;
    while ((m = re.exec(text)) !== null) {
        const sel = normalize(m[1]);
        if (sel) set.add(sel);
        if (set.size >= 16) break;
    }
    return Array.from(set);
};

export const writeCodeAgentExtractorMemoryHint = ({
    workspaceDir = '',
    pageUrl = '',
    goal = '',
    columns = [],
    rowCount = 0,
    script = '',
    schema = null,
    selectors = null,
    extractionDsl = null,
    lastValidation = null
} = {}) => {
    const key = buildMemoryKey({ pageUrl, goal });
    const dir = resolveMemoryDir(workspaceDir);
    fs.mkdirSync(dir, { recursive: true });
    const { host, pathPrefix } = safeHostPath(pageUrl);
    const payload = {
        key,
        host,
        pathPrefix,
        requiredFields: parseRequiredFieldsFromGoal(goal),
        sampleColumns: Array.isArray(columns) ? columns.map((v) => normalize(v)).filter(Boolean).slice(0, 24) : [],
        rowCount: Number.isFinite(Number(rowCount)) ? Number(rowCount) : 0,
        selectorHints: collectSelectorHints(script),
        schema: schema && typeof schema === 'object' ? schema : null,
        selectors: selectors && typeof selectors === 'object' ? selectors : null,
        extractionDsl: extractionDsl && typeof extractionDsl === 'object' ? extractionDsl : null,
        lastValidation: lastValidation && typeof lastValidation === 'object' ? lastValidation : null,
        scriptExcerpt: normalize(script).slice(0, 1800),
        updatedAt: new Date().toISOString()
    };
    const filePath = path.join(dir, `${key}.json`);
    fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), 'utf8');
    void pushCacheEntry({
        cacheType: 'code-agent-memory',
        cacheKey: key,
        payloadJson: payload,
        sourceUrl: normalize(pageUrl) || null,
        targetLabel: normalize(goal)?.slice(0, 512) || null
    }).catch(() => null);
    return { key, filePath };
};
