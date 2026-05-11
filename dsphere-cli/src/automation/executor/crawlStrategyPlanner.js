import fs from 'node:fs';
import path from 'node:path';
import { compileDomCached } from '../../agent/dom-compiler/compileCache.js';

const VALID_CRAWL_STRATEGIES = new Set(['url-listing', 'listing-extract', 'detail-crawl']);
const MAX_LISTING_MARKDOWN_UTF8_BYTES = 24_000;
const MAX_SAMPLE_URLS = 12;
const DEFAULT_CRAWL_STRATEGY_TIMEOUT_MS = 90_000;

const normalize = (value) => String(value || '').trim();

const normalizeStrategy = (value) => {
    const strategy = normalize(value).toLowerCase();
    return VALID_CRAWL_STRATEGIES.has(strategy) ? strategy : '';
};

const clamp01 = (value) => {
    const n = Number(value);
    if (!Number.isFinite(n)) return null;
    return Math.max(0, Math.min(1, n));
};

const truncateUtf8 = (value, maxBytes) => {
    const raw = String(value || '');
    const enc = new TextEncoder();
    const fullLen = enc.encode(raw).length;
    if (fullLen <= maxBytes) {
        return { text: raw, truncated: false, byteLength: fullLen };
    }
    let lo = 0;
    let hi = raw.length;
    while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (enc.encode(raw.slice(0, mid)).length <= maxBytes) lo = mid;
        else hi = mid - 1;
    }
    const text = raw.slice(0, lo);
    return { text, truncated: true, byteLength: enc.encode(text).length };
};

const stripTagsForPrompt = (html) => String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const normalizeExtractionSchema = (schema = {}) => {
    const fields = Array.isArray(schema?.fields)
        ? schema.fields
            .map((field) => ({
                name: normalize(field?.name),
                required: field?.required === true
                    || String(field?.required || '').trim().toLowerCase() === 'true',
                type: normalize(field?.type)
            }))
            .filter((field) => field.name)
            .slice(0, 64)
        : [];
    const requiredFields = Array.isArray(schema?.requiredFields)
        ? schema.requiredFields.map((field) => normalize(field)).filter(Boolean).slice(0, 64)
        : [];
    return { fields, requiredFields };
};

const persistAiInteraction = (archiveDir, entry) => {
    if (!archiveDir || typeof archiveDir !== 'string') return;
    try {
        const aiDir = path.join(archiveDir, 'ai');
        fs.mkdirSync(aiDir, { recursive: true });
        const jsonl = path.join(aiDir, 'interactions.jsonl');
        fs.appendFileSync(jsonl, `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`, 'utf8');
    } catch { /* non-fatal */ }
};

export const createAiCrawlStrategyResolver = ({
    ws,
    timeoutMs = DEFAULT_CRAWL_STRATEGY_TIMEOUT_MS,
    onLog = () => {},
    archiveDir = null,
    onAiInteraction = null,
    compileProfile = 'balanced'
} = {}) => {
    const client = ws && typeof ws.request === 'function' ? ws : null;
    let connected = false;

    const ensureConnected = async () => {
        if (!client || typeof client.connect !== 'function' || connected) return;
        await client.connect();
        connected = true;
    };

    return async ({
        goal = '',
        startUrl = '',
        listingHtml = '',
        listingMarkdown: listingMarkdownPrecomputed = '',
        discoveredUrls = [],
        extractionSchema = {}
    } = {}) => {
        if (!client) return null;
        const html = normalize(listingHtml);
        const urls = Array.isArray(discoveredUrls)
            ? discoveredUrls.map((url) => normalize(url)).filter(Boolean).slice(0, MAX_SAMPLE_URLS)
            : [];
        if (!normalize(goal) || !html || urls.length <= 0) return null;

        const prof = ['minimal', 'balanced', 'aggressive'].includes(String(compileProfile || '').trim().toLowerCase())
            ? String(compileProfile).trim().toLowerCase()
            : 'balanced';
        let listingMarkdown = normalize(listingMarkdownPrecomputed);
        if (!listingMarkdown) {
            try {
                const compiled = await compileDomCached(html, { profile: prof });
                listingMarkdown = normalize(compiled?.markdown);
            } catch {
                listingMarkdown = '';
            }
        }
        if (!listingMarkdown) {
            listingMarkdown = stripTagsForPrompt(html);
        }
        const truncatedMarkdown = truncateUtf8(listingMarkdown, MAX_LISTING_MARKDOWN_UTF8_BYTES);

        const payload = {
            goal: normalize(goal),
            startUrl: normalize(startUrl),
            discoveredUrlCount: Array.isArray(discoveredUrls) ? discoveredUrls.length : urls.length,
            sampleUrls: urls,
            extractionSchema: normalizeExtractionSchema(extractionSchema),
            listingMarkdown: truncatedMarkdown.text,
            listingMarkdownTruncated: truncatedMarkdown.truncated,
            listingMarkdownUtf8Bytes: truncatedMarkdown.byteLength,
            listingMarkdownArtifactRel: archiveDir ? 'listing/listing.compiled.md' : null
        };

        const route = 'runner.cli.crawl.strategy';
        onAiInteraction?.({
            kind: 'crawl_strategy',
            phase: 'request',
            route,
            payload
        });
        persistAiInteraction(archiveDir, { phase: 'request', route, payload });

        if (archiveDir) {
            try {
                const aiDir = path.join(archiveDir, 'ai');
                fs.mkdirSync(aiDir, { recursive: true });
                fs.writeFileSync(
                    path.join(aiDir, 'prompt.crawl-strategy.request.json'),
                    `${JSON.stringify(payload, null, 2)}\n`,
                    'utf8'
                );
            } catch { /* non-fatal */ }
        }

        try {
            await ensureConnected();
            const result = await client.request(route, payload, timeoutMs);
            onAiInteraction?.({
                kind: 'crawl_strategy',
                phase: 'response',
                route,
                response: result
            });
            persistAiInteraction(archiveDir, { phase: 'response', route, response: result });

            if (archiveDir) {
                try {
                    const aiDir = path.join(archiveDir, 'ai');
                    fs.mkdirSync(aiDir, { recursive: true });
                    fs.writeFileSync(
                        path.join(aiDir, 'prompt.crawl-strategy.response.json'),
                        `${JSON.stringify(result, null, 2)}\n`,
                        'utf8'
                    );
                } catch { /* non-fatal */ }
            }

            const strategy = normalizeStrategy(result?.strategy);
            if (!strategy) return null;
            const confidence = clamp01(result?.confidence);
            const signals = Array.isArray(result?.signals)
                ? result.signals.map((item) => normalize(item)).filter(Boolean).slice(0, 8)
                : [];
            return {
                strategy,
                source: 'ai',
                reason: normalize(result?.reason),
                confidence,
                signals,
                aiWorker: result?.aiWorker && typeof result.aiWorker === 'object'
                    ? {
                        provider: normalize(result.aiWorker.provider) || null,
                        modelName: normalize(result.aiWorker.modelName) || null
                    }
                    : null
            };
        } catch (error) {
            const errMsg = String(error?.message || error);
            onAiInteraction?.({
                kind: 'crawl_strategy',
                phase: 'error',
                route,
                error: errMsg
            });
            persistAiInteraction(archiveDir, { phase: 'error', route, error: errMsg });
            if (archiveDir) {
                try {
                    const aiDir = path.join(archiveDir, 'ai');
                    fs.mkdirSync(aiDir, { recursive: true });
                    fs.writeFileSync(
                        path.join(aiDir, 'prompt.crawl-strategy.error.json'),
                        `${JSON.stringify({ error: errMsg, at: new Date().toISOString() }, null, 2)}\n`,
                        'utf8'
                    );
                } catch { /* non-fatal */ }
            }
            onLog(
                `[crawl] AI strategy planner failed: ${errMsg.slice(0, 240)}`
            );
            return null;
        }
    };
};

/**
 * Optional second-stage record extraction when the deterministic crawl pass is weak.
 * Reserved for a future server relay route; currently returns null (safe no-op).
 * @param {{ ws?: { request?: function }|null, onLog?: (s: string) => void }} opts
 * @returns {(ctx: Record<string, unknown>) => Promise<{ record?: object, strategy?: string }|null>}
 */
export const createCrawlRecordRelayExtractor = ({ ws = null, onLog = () => {} } = {}) => async () => {
    if (!ws || typeof ws.request !== 'function') {
        return null;
    }
    onLog('[crawl] record relay: server route not yet wired; skipping second pass');
    return null;
};
