import { cliLogTimestampConsolePrefix, formatCliLogTimestamp } from './cliLogTimestamp.js';
import util from 'util';

const ANSI_ESCAPE_PATTERN = /\u001B\[[0-?]*[ -/]*[@-~]/g;
const C1_ANSI_ESCAPE_PATTERN = /\u009B[0-?]*[ -/]*[@-~]/g;
const REPLACEMENT_PREFIX_ANSI_PATTERN = /\uFFFD\[[0-?]*[ -/]*[@-~]/g;
const OSC_ESCAPE_PATTERN = /\u001B\][^\u0007]*(?:\u0007|\u001B\\)/g;
const REPLACEMENT_PREFIX_OSC_PATTERN = /\uFFFD\][^\u0007]*(?:\u0007|\u001B\\)/g;

const normalizeMojibakeSymbols = (line = '') => String(line || '')
    .replaceAll('â€¢', '*')
    .replaceAll('â€”', '-')
    .replaceAll('â€“', '-')
    .replaceAll('â”€', '-')
    .replaceAll('â”‚', '|')
    .replaceAll('â†’', '->');

export const sanitizeLogLine = (line = '') =>
    normalizeMojibakeSymbols(
        String(line || '')
            .replace(OSC_ESCAPE_PATTERN, '')
            .replace(REPLACEMENT_PREFIX_OSC_PATTERN, '')
            .replace(ANSI_ESCAPE_PATTERN, '')
            .replace(C1_ANSI_ESCAPE_PATTERN, '')
            .replace(REPLACEMENT_PREFIX_ANSI_PATTERN, '')
    );

export const isDotenvNoiseLine = (line) => {
    const text = sanitizeLogLine(line).trim();
    if (!text) return false;
    return (
        /^\[dotenv@/i.test(text)
        || /dotenvx\.com/i.test(text)
        || /node_modules[\\/]+dotenv/i.test(text)
    );
};

export const splitLogLines = (rawText, { skipEmpty = true } = {}) => {
    const normalized = String(rawText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const lines = normalized.split('\n').map((line) => String(line || ''));
    if (!skipEmpty) return lines;
    return lines.filter((line) => line.trim().length > 0);
};

export const stripLeadingClockTimestamp = (line) =>
    String(line || '').replace(/^\[\d{2}:\d{2}:\d{2}\]\s+/, '');

const ANSI_RESET = '\x1b[0m';
const ANSI_BRIGHT_CYAN = '\x1b[96m';
const ANSI_BRIGHT_BLUE = '\x1b[94m';
const ANSI_BRIGHT_MAGENTA = '\x1b[95m';
const ANSI_BRIGHT_YELLOW = '\x1b[93m';
const ANSI_BRIGHT_GRAY = '\x1b[90m';
const ANSI_BRIGHT_GREEN = '\x1b[92m';

const supportsTagColor = () => {
    if (!process.stdout?.isTTY) return false;
    if (String(process.env.NO_COLOR || '').trim()) return false;
    return true;
};

const colorizeTag = (tag) => {
    const raw = String(tag || '').trim().toLowerCase() || 'event';
    if (!supportsTagColor()) return `[${raw}]`;
    const palette = {
        start: ANSI_BRIGHT_CYAN,
        sync: ANSI_BRIGHT_BLUE,
        archive: ANSI_BRIGHT_MAGENTA,
        warn: ANSI_BRIGHT_YELLOW,
        queue: ANSI_BRIGHT_GRAY,
        event: ANSI_BRIGHT_GREEN
    };
    const color = palette[raw] || ANSI_BRIGHT_GREEN;
    return `${color}[${raw}]${ANSI_RESET}`;
};

const capitalizeFirstVisibleLetter = (text) => {
    const value = String(text || '');
    if (!value) return value;
    const chars = Array.from(value);
    for (let i = 0; i < chars.length; i += 1) {
        const ch = chars[i];
        if (/[a-z]/.test(ch)) {
            chars[i] = ch.toUpperCase();
            return chars.join('');
        }
        if (/[A-Z]/.test(ch)) {
            return value;
        }
    }
    return value;
};

const normalizePreferredTerms = (text) => String(text || '')
    .replace(/\bdesktop\b/gi, 'desktop')
    .replace(/\brunner\b/gi, 'runner')
    .replace(/\bvibe\s+code-agent\b/gi, 'vibe code-agent');

const compactUrlForConsole = (rawUrl) => {
    const value = String(rawUrl || '').trim();
    if (!value) return value;
    try {
        const u = new URL(value);
        const base = `${u.origin}${u.pathname}`;
        const withQueryHint = u.search ? `${base}?…` : base;
        if (withQueryHint.length <= 96) return withQueryHint;
        return `${withQueryHint.slice(0, 92)}…`;
    } catch {
        if (value.length <= 96) return value;
        return `${value.slice(0, 92)}…`;
    }
};

const resolveRunnerEventTag = (text, level = 'log') => {
    const normalized = String(text || '').toLowerCase();
    if (level === 'warn' || level === 'error') return 'warn';
    if (/starting desktop runner|shutting down|received, shutting down/.test(normalized)) return 'start';
    if (/sync|heartbeat|config changed|config sync|poll loop started/.test(normalized)) return 'sync';
    if (/archive|archived page|crawl-html page/.test(normalized)) return 'archive';
    if (/failed|error|unable|skipped/.test(normalized)) return 'warn';
    if (/pending/.test(normalized)) return 'queue';
    return 'event';
};

const compactRunnerStream = (stream) => {
    const raw = String(stream || '').trim().toLowerCase();
    if (!raw) return '';
    if (raw === 'crawl-html') return 'crawl';
    if (raw === 'extension/info') return 'ext';
    if (raw.startsWith('extension/')) return `ext/${raw.slice('extension/'.length)}`;
    return raw;
};

const shouldRenderTag = (tag, stream) => {
    const normalizedTag = String(tag || '').trim().toLowerCase();
    const normalizedStream = String(stream || '').trim().toLowerCase();
    if (!normalizedTag) return false;
    if (normalizedTag === 'event') return false;
    if (normalizedTag === 'queue' && normalizedStream === 'crawl') return false;
    return true;
};

const runnerSampleState = new Map();

const parseBoolEnv = (value, fallback = true) => {
    const raw = String(value ?? '').trim().toLowerCase();
    if (!raw) return fallback;
    if (['0', 'false', 'no', 'off'].includes(raw)) return false;
    if (['1', 'true', 'yes', 'on'].includes(raw)) return true;
    return fallback;
};

const RUNNER_EXT_THROTTLE_ENABLED = parseBoolEnv(process.env.DSPHERE_CLI_LOG_THROTTLE_EXT, true);
const RUNNER_EXT_THROTTLE_WINDOW_MS = Math.max(
    100,
    Number.parseInt(String(process.env.DSPHERE_CLI_LOG_THROTTLE_EXT_MS || '1000'), 10) || 1000
);

const buildRunnerThrottleKey = (rawLine = '') => {
    const raw = String(rawLine || '').trim();
    if (!raw.includes('[Runner]')) return '';
    let text = raw.replace(/^\[Runner\]\s*/i, '').trim();
    let stream = '';
    const streamMatch = text.match(/^\[([^\]]+)\]\s*/);
    if (streamMatch) {
        stream = compactRunnerStream(String(streamMatch[1] || '').trim().toLowerCase());
        text = text.slice(streamMatch[0].length).trim();
    }
    if (!stream.startsWith('ext')) return '';
    const signature = text
        .toLowerCase()
        .replace(/https?:\/\/\S+/g, '<url>')
        .replace(/\b[0-9a-f]{8}-[0-9a-f-]{27,}\b/g, '<uuid>')
        .replace(/\b\d+\b/g, '<n>')
        .replace(/\s+/g, ' ')
        .trim();
    if (!signature) return '';
    return `runner:${stream}:${signature}`;
};

const shouldSkipBySampling = (rawLine = '') => {
    if (!RUNNER_EXT_THROTTLE_ENABLED) return false;
    const key = buildRunnerThrottleKey(rawLine);
    if (!key) return false;
    const now = Date.now();
    const last = Number(runnerSampleState.get(key) || 0);
    if (last > 0 && now - last < RUNNER_EXT_THROTTLE_WINDOW_MS) {
        return true;
    }
    runnerSampleState.set(key, now);
    if (runnerSampleState.size > 500) {
        const expireBefore = now - RUNNER_EXT_THROTTLE_WINDOW_MS * 4;
        for (const [k, ts] of runnerSampleState.entries()) {
            if (Number(ts) < expireBefore) runnerSampleState.delete(k);
        }
    }
    return false;
};

const prettifyRunnerLine = (line, { level = 'log' } = {}) => {
    const raw = String(line || '').trim();
    if (!raw.includes('[Runner]')) return raw;
    let text = raw.replace(/^\[Runner\]\s*/i, '').trim();
    let stream = '';
    const streamMatch = text.match(/^\[([^\]]+)\]\s*/);
    if (streamMatch) {
        stream = String(streamMatch[1] || '').trim().toLowerCase();
        text = text.slice(streamMatch[0].length).trim();
    }
    text = text.replace(/https?:\/\/\S+/gi, (url) => compactUrlForConsole(url));
    text = text
        .replace(/^\[DSphere\s+crawlHtml\]\s*/i, '')
        .replace(/^Starting Desktop Runner\.\.\.$/i, 'starting desktop runner')
        .replace(/^runnerAgentId=/i, 'runner agent: ')
        .replace(/^Poll loop started/i, 'poll loop started')
        .replace(/^Detected active crawl-html session:/i, 'crawl-html session:')
        .replace(/^Crawl-html page\s+(\d+)\s+archived:/i, 'archived page $1:')
        .replace(/^Config Changed:/i, 'config changed:')
        .replace(/^Vibe code-agent sync:/i, 'vibe code-agent sync:')
        .replace(/^Vibe code-agent sync skipped:/i, 'vibe code-agent sync skipped:')
        .replace(/^Vibe code-agent sync failed:/i, 'vibe code-agent sync failed:')
        .replace(/^Initial Heartbeat Failed/i, 'initial heartbeat failed');
    text = normalizePreferredTerms(capitalizeFirstVisibleLetter(text));
    const compactStream = compactRunnerStream(stream);
    const badge = compactStream ? `[runner/${compactStream}]` : '[runner]';
    const tag = resolveRunnerEventTag(text, level);
    const tagText = shouldRenderTag(tag, compactStream) ? colorizeTag(tag) : '';
    return `${badge}${tagText} ${text}`.replace(/\s{2,}/g, ' ').trim();
};

export const printNormalizedConsoleLines = (
    line,
    {
        preserveEmpty = true,
        stripClockTimestamp = true,
        transformLine = null
    } = {}
) => {
    const rows = splitLogLines(String(line || ''), { skipEmpty: false });
    if (rows.length <= 0) {
        if (preserveEmpty) console.log('');
        return;
    }
    for (const raw of rows) {
        const normalizedRaw = stripClockTimestamp ? stripLeadingClockTimestamp(raw) : String(raw || '');
        const normalized = sanitizeLogLine(normalizedRaw);
        if (!String(normalized || '').trim()) {
            if (preserveEmpty) console.log('');
            continue;
        }
        const rendered = typeof transformLine === 'function'
            ? transformLine(normalized)
            : normalized;
        if (!String(rendered || '').trim()) {
            if (preserveEmpty) console.log('');
            continue;
        }
        console.log(String(rendered));
    }
};

export const formatRelayLogChunk = (
    rawChunk,
    {
        includeTimestamp = true,
        includeRelayTag = true,
        timestamp = formatCliLogTimestamp(),
        skipDotenvNoise = true
    } = {}
) => {
    const lines = splitLogLines(rawChunk, { skipEmpty: true });
    const out = [];
    for (const rawLine of lines) {
        const cleanLine = stripLeadingClockTimestamp(sanitizeLogLine(rawLine));
        if (!cleanLine.trim()) continue;
        if (skipDotenvNoise && isDotenvNoiseLine(cleanLine)) continue;
        let prefix = '';
        if (includeTimestamp) prefix += `[${timestamp}] `;
        if (includeRelayTag && !/^\[relay\]\s+/i.test(cleanLine)) prefix += '[Relay] ';
        out.push(`${prefix}${cleanLine}`);
    }
    if (out.length <= 0) return '';
    return `${out.join('\n')}\n`;
};

export const installConsoleTimestamps = ({ enabled } = {}) => {
    if (!enabled) return;
    const methods = ['log', 'info', 'warn', 'error', 'debug'];
    for (const method of methods) {
        const original = console[method];
        if (typeof original !== 'function') continue;
        console[method] = (...args) => {
            if (args.length === 0 || (args.length === 1 && typeof args[0] === 'string' && args[0].trim() === '')) {
                original.call(console);
                return;
            }
            const merged = util.format(...args);
            const rows = splitLogLines(merged, { skipEmpty: false });
            const prefix = cliLogTimestampConsolePrefix();
            if (rows.length <= 0) {
                original.call(console, prefix);
                return;
            }
            for (const row of rows) {
                const normalized = stripLeadingClockTimestamp(String(row || ''));
                if (!normalized.trim()) {
                    original.call(console);
                    continue;
                }
                if (shouldSkipBySampling(normalized)) continue;
                const rendered = normalized.includes('[Runner]')
                    ? prettifyRunnerLine(normalized, { level: method })
                    : normalizePreferredTerms(capitalizeFirstVisibleLetter(normalized));
                original.call(console, prefix, rendered);
            }
        };
    }
};
