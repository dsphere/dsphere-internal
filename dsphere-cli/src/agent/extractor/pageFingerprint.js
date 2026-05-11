/**
 * Page identity for extraction script cache: URL pattern, layout fingerprint, markdown structure.
 */
import crypto from 'node:crypto';
import { jaccardSimilarity } from '../dom-compiler/detection/similarity.js';

const normalize = (value) => String(value || '').trim();

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const UUID_ANY_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i;
const LONG_HEX_ANY_RE = /[0-9a-f]{12,}/i;
const LONG_NUM_ANY_RE = /\d{4,}/;

/**
 * Generalize a single path segment (numeric ids, UUIDs, long hex).
 * @param {string} seg
 * @returns {string}
 */
export const generalizePathSegment = (seg) => {
    let s = normalize(seg);
    try {
        s = decodeURIComponent(s);
    } catch { /* keep raw segment */ }
    if (!s) return '';
    if (/^\d+$/.test(s)) return ':num';
    if (UUID_RE.test(s)) return ':uuid';
    if (/^[0-9a-f]{12,}$/i.test(s)) return ':hex';
    const lower = s.toLowerCase();
    const extMatch = lower.match(/(\.[a-z0-9]{1,8})$/i);
    const ext = extMatch ? extMatch[1].toLowerCase() : '';
    const core = ext ? lower.slice(0, -ext.length) : lower;
    const embeddedMatch = core.match(UUID_ANY_RE) || core.match(LONG_HEX_ANY_RE) || core.match(LONG_NUM_ANY_RE);
    if (embeddedMatch) {
        const token = UUID_ANY_RE.test(embeddedMatch[0])
            ? ':uuid'
            : LONG_HEX_ANY_RE.test(embeddedMatch[0])
                ? ':hex'
                : ':num';
        let prefix = core.slice(0, embeddedMatch.index || 0);
        if (prefix.includes('.')) prefix = prefix.slice(0, prefix.indexOf('.'));
        prefix = prefix.replace(/[._-]+$/g, '').trim();
        if (!prefix) prefix = ':segment';
        return `${prefix}-${token}${ext}`;
    }
    return lower;
};

/**
 * Build URL pattern key: host + generalized path + sorted query param names (no values).
 * @param {string} pageUrl
 * @returns {string}
 */
export const buildUrlPattern = (pageUrl = '') => {
    try {
        const u = new URL(String(pageUrl || '').trim());
        const host = normalize(u.hostname).toLowerCase() || 'unknown-host';
        const rawPath = u.pathname || '/';
        const segments = rawPath.split('/').filter(Boolean).map(generalizePathSegment);
        const pathKey = segments.length > 0 ? `/${segments.join('/')}` : '/';
        const paramNames = [...u.searchParams.keys()]
            .map((k) => normalize(k).toLowerCase())
            .filter(Boolean)
            .sort();
        const q = paramNames.length > 0 ? paramNames.join(',') : '';
        return q ? `${host}|${pathKey}|${q}` : `${host}|${pathKey}`;
    } catch {
        return 'unknown-host|/';
    }
};

/**
 * Structural layout fingerprint from compiled DOM JSON + pipeline metadata.
 * @param {object} compiledJson — output of dom-compiler `json` (title, sections, metadata)
 * @param {object} [pipelineMeta] — `compileDom` top-level `metadata` (profile, etc.)
 * @returns {string} 32-char hex hash
 */
export const buildLayoutFingerprint = (compiledJson = {}, pipelineMeta = {}) => {
    const sections = Array.isArray(compiledJson.sections) ? compiledJson.sections : [];
    const seq = sections.slice(0, 20).map((s) => {
        const t = s && typeof s.type === 'string' ? s.type : '?';
        const tag = s && s.tag != null ? String(s.tag).toLowerCase() : '';
        return `${t}:${tag}`;
    }).join('>');
    const jm = compiledJson.metadata && typeof compiledJson.metadata === 'object' ? compiledJson.metadata : {};
    const profile = String(pipelineMeta.profile || jm.profile || 'balanced').toLowerCase();
    const parts = [
        profile,
        String(jm.blocksDetected ?? ''),
        String(jm.collectionsDetected ?? ''),
        String(pipelineMeta.tokensSaved ?? jm.tokensSaved ?? ''),
        seq
    ].join('|');
    return crypto.createHash('sha256').update(parts, 'utf8').digest('hex').slice(0, 32);
};

/**
 * Markdown structural signature (shape without full content).
 * @param {string} markdown
 * @returns {{ signature: string, headingSkeleton: string, tableRows: number, listItems: number, links: number, tokens: string[] }}
 */
export const buildMarkdownSignature = (markdown = '') => {
    const md = String(markdown || '');
    const headings = [];
    const re = /^(#{1,6})\s+(.+)$/gm;
    let m;
    while ((m = re.exec(md)) !== null && headings.length < 20) {
        const level = m[1].length;
        const text = normalize(m[2]).slice(0, 40).toLowerCase().replace(/\s+/g, ' ');
        headings.push(`h${level}:${text}`);
    }
    const tableRows = (md.match(/\n\|[^|\n]+\|/g) || []).length;
    const listItems = (md.match(/\n-\s+/g) || []).length;
    const links = (md.match(/\[([^\]]*)\]\(/g) || []).length;
    const headingSkeleton = headings.join('|');
    const sigStr = `${headingSkeleton}#t:${tableRows}#l:${listItems}#a:${links}`;
    const signature = crypto.createHash('sha256').update(sigStr, 'utf8').digest('hex').slice(0, 32);
    const tokens = headings.length > 0 ? headings : ['_no_headings_'];
    return {
        signature,
        headingSkeleton,
        tableRows,
        listItems,
        links,
        tokens
    };
};

/**
 * Jaccard similarity of markdown signature tokens (heading skeleton tokens).
 * @param {string[]|null|undefined} tokensA
 * @param {string[]|null|undefined} tokensB
 * @returns {number} 0..1
 */
export const computeMarkdownSimilarity = (tokensA, tokensB) => {
    const a = Array.isArray(tokensA) ? tokensA.filter(Boolean) : [];
    const b = Array.isArray(tokensB) ? tokensB.filter(Boolean) : [];
    if (a.length === 0 && b.length === 0) return 1;
    return jaccardSimilarity(a, b);
};

/**
 * Full fingerprint for cache key + fuzzy match metadata.
 * @param {string} url
 * @param {{ markdown?: string, json?: object, metadata?: object }} compiledResult — `compileDom` / `compileDomCached` result
 * @param {string} goal — extraction goal text
 * @returns {{
 *   urlPatternKey: string,
 *   layoutFingerprint: string,
 *   markdownSignature: string,
 *   markdownSigTokens: string[],
 *   goalHash: string
 * }}
 */
export const buildPageFingerprint = (url, compiledResult = {}, goal = '') => {
    const compiledJson = compiledResult.json && typeof compiledResult.json === 'object' ? compiledResult.json : {};
    const pipelineMeta = compiledResult.metadata && typeof compiledResult.metadata === 'object' ? compiledResult.metadata : {};
    const urlPatternKey = buildUrlPattern(url);
    const layoutFingerprint = buildLayoutFingerprint(compiledJson, pipelineMeta);
    const mdSig = buildMarkdownSignature(compiledResult.markdown || '');
    const goalHash = crypto.createHash('sha256').update(normalize(goal), 'utf8').digest('hex').slice(0, 16);
    return {
        urlPatternKey,
        layoutFingerprint,
        markdownSignature: mdSig.signature,
        markdownSigTokens: mdSig.tokens,
        goalHash
    };
};

/**
 * Content-structure layout fingerprint for non-HTML files (no compiled DOM).
 * Hashes structural metrics so files with the same shape produce the same key.
 * @param {string} content — raw file text
 * @param {string} contentType — 'markdown' | 'json' | 'csv' | 'text'
 * @returns {string} 32-char hex hash
 */
export const buildRawContentLayoutFingerprint = (content = '', contentType = 'text') => {
    const text = String(content || '');
    const lineCount = (text.match(/\r?\n/g) || []).length;
    const headingCount = (text.match(/^#{1,6}\s/gm) || []).length;
    const tableRows = (text.match(/\n\|[^|\n]+\|/g) || []).length;
    const listItems = (text.match(/\n-\s+/g) || []).length;
    const lineBucket = lineCount < 50 ? 'xs' : lineCount < 200 ? 'sm' : lineCount < 1000 ? 'md' : 'lg';
    const parts = [contentType, lineBucket, `h:${headingCount}`, `t:${tableRows}`, `l:${listItems}`].join('|');
    return crypto.createHash('sha256').update(parts, 'utf8').digest('hex').slice(0, 32);
};

/**
 * Build fingerprint for a local file (standalone extractor).
 * For HTML files with a compiled result, delegates to buildPageFingerprint.
 * For non-HTML files, builds a structure-based fingerprint from raw content.
 * @param {string} filePath — absolute local file path
 * @param {string} content — raw file content
 * @param {string} contentType — 'html' | 'markdown' | 'json' | 'csv' | 'text'
 * @param {{ markdown?: string, json?: object, metadata?: object }|null} compiledResult — compileDomCached result (HTML only)
 * @param {string} goal — extraction goal text
 */
export const buildLocalFileFingerprint = (filePath, content, contentType, compiledResult, goal = '') => {
    const fileUrl = `file:///${String(filePath || '').replace(/\\/g, '/')}`;
    if (compiledResult && contentType === 'html') {
        return buildPageFingerprint(fileUrl, compiledResult, goal);
    }
    const urlPatternKey = buildUrlPattern(fileUrl);
    const layoutFingerprint = buildRawContentLayoutFingerprint(content, contentType);
    const textForSig = String(content || '');
    const mdSig = buildMarkdownSignature(textForSig);
    const goalHash = crypto.createHash('sha256').update(normalize(goal), 'utf8').digest('hex').slice(0, 16);
    return {
        urlPatternKey,
        layoutFingerprint,
        markdownSignature: mdSig.signature,
        markdownSigTokens: mdSig.tokens,
        goalHash
    };
};
