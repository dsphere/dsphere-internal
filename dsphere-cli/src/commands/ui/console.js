import { spawn } from 'child_process';
import { cliLogTimestampLinePrefix } from '../../core/cliLogTimestamp.js';

let _outputMode = 'normal';

/**
 * Set the global output policy. Call once, early in CLI startup.
 *   - 'normal'  — stdout for content, stderr for diagnostics
 *   - 'json'    — stdout reserved for final JSON only; everything else to stderr
 *   - 'verbose' — stderr for debug; stdout follows normal/json policy
 */
export const setOutputMode = (mode) => {
    _outputMode = mode === 'json' || mode === 'verbose' ? mode : 'normal';
    if (_outputMode === 'json') {
        const stderrWrite = (...args) => console.error(...args);
        console.log = stderrWrite;
        console.info = stderrWrite;
    }
};

/** @returns {'normal'|'json'|'verbose'} */
export const getOutputMode = () => _outputMode;

/**
 * Write the final JSON result to stdout. In JSON mode this is the **only** thing
 * that should hit stdout (all other output has been redirected to stderr).
 */
export const writeJsonResult = (data) => {
    process.stdout.write(JSON.stringify(data, null, 2) + '\n');
};

export const RESET = '\x1b[0m';
export const BOLD = '\x1b[1m';
export const DIM = '\x1b[2m';
export const ITALIC = '\x1b[3m';
export const UNDER = '\x1b[4m';

export const RED = '\x1b[31m';
export const GREEN = '\x1b[32m';
export const YELLOW = '\x1b[33m';
export const BLUE = '\x1b[34m';
export const MAGENTA = '\x1b[35m';
export const CYAN = '\x1b[36m';
export const WHITE = '\x1b[37m';
export const GRAY = '\x1b[90m';
export const BR_RED = '\x1b[91m';
export const BR_GREEN = '\x1b[92m';
export const BR_YELLOW = '\x1b[93m';
export const BR_BLUE = '\x1b[94m';
export const BR_MAGENTA = '\x1b[95m';
export const BR_CYAN = '\x1b[96m';

export const BG_GREEN = '\x1b[42m';
export const BG_RED = '\x1b[41m';
export const BG_YELLOW = '\x1b[43m';
export const BG_BLUE = '\x1b[44m';
export const BG_CYAN = '\x1b[46m';
export const BG_GRAY = '\x1b[100m';

export const S = {
    dot: '•', check: '✓', cross: '✕', arrow: '→', diamond: '◆',
    bar: '│', dash: '─', ellipsis: '…', bullet: '·', star: '★', pointer: '›',
    boxTL: '╭', boxTR: '╮', boxBL: '╰', boxBR: '╯', boxH: '─', boxV: '│',
};

const truthy = new Set(['1', 'true', 'yes', 'on']);
const falsy = new Set(['0', 'false', 'no', 'off']);

const resolveColorEnabled = () => {
    const noColor = String(process.env.NO_COLOR || '').trim();
    if (noColor) return false;
    const force = String(process.env.FORCE_COLOR || '').trim().toLowerCase();
    if (truthy.has(force)) return true;
    if (falsy.has(force)) return false;
    return Boolean(process.stdout.isTTY);
};

let _colorEnabled = resolveColorEnabled();

const plain = (value) => String(value ?? '');
export const c = (color, text) => (_colorEnabled ? `${color}${plain(text)}${RESET}` : plain(text));

const THEME = {
    brand: BOLD + BR_CYAN,
    title: BOLD + BR_BLUE,
    muted: GRAY,
    text: WHITE,
    success: BOLD + BR_GREEN,
    warning: BOLD + BR_YELLOW,
    error: BOLD + BR_RED,
    info: BOLD + BR_CYAN,
    key: GRAY,
    prompt: BR_CYAN
};

export const tone = (toneName, text) => c(THEME[toneName] || WHITE, text);
export const promptLabel = (text) => `${tone('muted', S.pointer)} ${tone('prompt', text)}`;

const writeStdout = (line = '') => console.log(line);
const writeStderr = (line = '') => console.error(line);
const writeMultilineStdout = (text = '') => {
    const lines = String(text).split('\n');
    for (const line of lines) writeStdout(line);
};

const resolveContentWidth = () => {
    const cols = Number(process.stdout?.columns || 0);
    if (!Number.isFinite(cols) || cols <= 0) return 72;
    const bounded = Math.max(56, Math.min(98, cols - 8));
    return bounded;
};

export const W = resolveContentWidth();
const SPINNER_FRAMES = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];

const statusline = {
    command: '',
    intervalMs: 1500,
    context: {},
    timer: null
};

const parsePositiveInt = (value, fallback) => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
    return Math.floor(parsed);
};

const clearStatusLineRender = () => {
    if (!process.stdout.isTTY) return;
    process.stdout.write('\r\x1b[2K');
};

const renderStatusLine = (line) => {
    if (!process.stdout.isTTY) return;
    const text = String(line || '').trim();
    if (!text) return;
    process.stdout.write(`\r\x1b[2K${tone('muted', text)}`);
};

const runStatusLineCommand = () => {
    const cmd = String(statusline.command || '').trim();
    if (!cmd || _outputMode === 'json') return;
    const child = spawn(cmd, {
        shell: true,
        stdio: ['pipe', 'pipe', 'ignore'],
        windowsHide: true
    });
    let output = '';
    child.stdout.on('data', (chunk) => {
        output += chunk.toString('utf8');
    });
    child.on('error', () => {});
    child.on('close', () => {
        const line = output.trim().split('\n').filter(Boolean).at(-1) || '';
        renderStatusLine(line);
    });
    try {
        child.stdin.write(`${JSON.stringify(statusline.context || {})}\n`);
        child.stdin.end();
    } catch {
        // ignore statusline write errors
    }
};

export const setStatusLineContext = (nextContext = {}) => {
    statusline.context = { ...statusline.context, ...(nextContext || {}) };
};

export const shutdownStatusLine = () => {
    if (statusline.timer) clearInterval(statusline.timer);
    statusline.timer = null;
    clearStatusLineRender();
};

export const initStatusLineFromEnv = () => {
    statusline.command = String(process.env.DSPHERE_CLI_STATUSLINE_CMD || '').trim();
    statusline.intervalMs = parsePositiveInt(process.env.DSPHERE_CLI_STATUSLINE_INTERVAL_MS, 1500);
    if (!statusline.command || !process.stdout.isTTY || _outputMode === 'json') return;
    setStatusLineContext({
        cwd: process.cwd(),
        pid: process.pid,
        mode: _outputMode
    });
    runStatusLineCommand();
    statusline.timer = setInterval(runStatusLineCommand, statusline.intervalMs);
    process.on('exit', shutdownStatusLine);
    process.on('SIGINT', shutdownStatusLine);
    process.on('SIGTERM', shutdownStatusLine);
};

export const printSection = (title) => {
    writeStdout('');
    writeStdout(`  ${tone('title', title)}`);
    writeStdout(`  ${tone('muted', S.boxH.repeat(W))}`);
};

export const printKv = (key, value, indent = 2) => {
    const pad = ' '.repeat(indent);
    const label = tone('key', key);
    writeStdout(`${pad}${label}: ${value ?? tone('muted', '-')}`);
};

export const printJson = (data) => {
    if (_outputMode === 'json') {
        writeJsonResult(data);
    } else {
        writeMultilineStdout(JSON.stringify(data, null, 2));
    }
};

export const printSuccess = (msg) => writeStdout(`${tone('success', `${S.check} OK`)} ${msg}`);
export const printWarn = (msg) => writeStdout(`${tone('warning', `${S.star} WARN`)} ${msg}`);
export const printError = (msg) => writeStderr(`${tone('error', `${S.cross} ERROR`)} ${msg}`);
export const printInfo = (msg) => writeStdout(`${tone('info', `${S.dot} INFO`)} ${msg}`);
export const printHint = (msg) => writeStdout(`${tone('muted', ` ${msg}`)}`);
export const printInteractionCue = ({
    stage = 'INTERACTIVE',
    title = '',
    hint = 'Use Up/Down, Enter to confirm.',
    step = null,
    total = null
} = {}) => {
    const progress = Number.isFinite(Number(step)) && Number.isFinite(Number(total)) && Number(total) > 0
        ? ` ${tone('muted', `(${step}/${total})`)}`
        : '';
    writeStdout('');
    writeStdout(`  ${tone('muted', S.boxH.repeat(W))}`);
    writeStdout(`  ${tone('info', `${S.pointer} ${stage}`)}${progress} ${tone('text', String(title || '').trim())}`);
    writeStdout(`  ${tone('muted', `  ${hint}`)}`);
};

/**
 * Print a styled role label for AI conversation turns.
 * @param {'user'|'ai'|'system'|'agent'|'error'} role
 * @param {string} [meta] Optional right-side metadata (model name, step, etc.)
 */
export const printRole = (role, meta = '') => {
    const styles = {
        user:   { bg: BG_BLUE,   icon: '▶', label: 'YOU' },
        ai:     { bg: BG_CYAN,   icon: '◆', label: 'AI' },
        system: { bg: BG_GRAY,   icon: '●', label: 'SYSTEM' },
        agent:  { bg: BG_GREEN,  icon: '⚙', label: 'AGENT' },
        error:  { bg: BG_RED,    icon: '✕', label: 'ERROR' }
    };
    const s = styles[role] || styles.system;
    const badge = c(s.bg + BOLD + WHITE, ` ${s.icon} ${s.label} `);
    const metaText = String(meta || '').trim();
    const suffix = metaText ? `  ${c(GRAY, metaText)}` : '';
    writeStdout(`\n  ${badge}${suffix}`);
};

export const printDivider = (width = W, char = S.dash) =>
    writeStdout(`  ${tone('muted', char.repeat(width))}`);

export const printBody = (text, { indent = 4, dimmed = false } = {}) => {
    const pad = ' '.repeat(indent);
    const color = dimmed ? GRAY : THEME.text;
    for (const line of String(text || '').replace(/\r/g, '').split('\n')) {
        writeStdout(`${pad}${c(color, line)}`);
    }
};

export const printMeta = (pairs = [], { indent = 4 } = {}) => {
    const pad = ' '.repeat(indent);
    const items = pairs
        .filter(([, v]) => v != null && String(v).trim() !== '' && String(v).trim() !== '-')
        .map(([k, v]) => `${c(GRAY, k)} ${c(WHITE, String(v))}`)
        .join(`  ${c(GRAY, S.bullet)}  `);
    if (items) writeStdout(`${pad}${items}`);
};

const stripAnsi = (text) => String(text || '').replace(/\x1b\[[0-9;]*m/g, '').replace(/\x1b\]8;;.*?\x07/g, '');

const wrapPlain = (text, maxWidth, { firstPrefix = '', restPrefix = firstPrefix } = {}) => {
    const raw = String(text || '');
    if (maxWidth <= 1) return [`${firstPrefix}${raw}`];
    const words = raw.split(/\s+/).filter(Boolean);
    if (words.length <= 0) return [firstPrefix.trimEnd()];
    const lines = [];
    let current = firstPrefix;
    let limit = Math.max(1, maxWidth - firstPrefix.length);
    for (const word of words) {
        if (word.length > limit) {
            if (current.trim().length > 0) lines.push(current);
            let rest = word;
            const hardLimit = Math.max(1, maxWidth - restPrefix.length);
            while (rest.length > hardLimit) {
                lines.push(`${restPrefix}${rest.slice(0, hardLimit)}`);
                rest = rest.slice(hardLimit);
            }
            current = `${restPrefix}${rest}`;
            limit = hardLimit;
            continue;
        }
        const candidate = current.trim().length > 0 ? `${current} ${word}` : `${current}${word}`;
        if (candidate.length <= maxWidth) {
            current = candidate;
            continue;
        }
        lines.push(current);
        current = `${restPrefix}${word}`;
        limit = Math.max(1, maxWidth - restPrefix.length);
    }
    if (current.trim().length > 0) lines.push(current);
    return lines.length > 0 ? lines : [firstPrefix.trimEnd()];
};

const styleInlineCode = (line, baseColor = WHITE) => {
    const text = String(line || '');
    if (!text.includes('`')) return c(baseColor, text);
    const segments = text.split(/(`[^`]+`)/g).filter((item) => item !== '');
    return segments.map((segment) => {
        if (/^`[^`]+`$/.test(segment)) {
            const inner = segment.slice(1, -1);
            return `${c(GRAY, '`')}${c(BOLD + BR_CYAN, inner)}${c(GRAY, '`')}`;
        }
        return c(baseColor, segment);
    }).join('');
};

const formatConversationBody = (text, inner, bodyColor) => {
    const lines = String(text || '').replace(/\r/g, '').split('\n');
    const rendered = [];
    let inCode = false;
    let codeLines = [];
    let codeFenceLabel = '';
    const codePreviewLines = parsePositiveInt(process.env.DSPHERE_CLI_CODEBLOCK_PREVIEW_LINES, 12);
    const flushCode = () => {
        if (codeLines.length <= 0) return;
        const label = codeFenceLabel ? ` ${codeFenceLabel}` : '';
        rendered.push(tone('muted', `${S.pointer} code${label}`));
        const limit = Math.max(4, codePreviewLines);
        const hasHidden = codeLines.length > limit;
        const previewLines = hasHidden ? codeLines.slice(0, limit) : codeLines;
        for (const codeLine of previewLines) {
            const wrapped = wrapPlain(codeLine, inner, { firstPrefix: '  ', restPrefix: '  ' });
            for (const item of wrapped) rendered.push(c(BR_MAGENTA, item));
        }
        if (hasHidden) {
            const hiddenCount = codeLines.length - limit;
            rendered.push(tone('muted', `${S.ellipsis} ${hiddenCount} more lines hidden (set DSPHERE_CLI_CODEBLOCK_PREVIEW_LINES to expand)`));
        }
        rendered.push(tone('muted', S.dash.repeat(Math.max(8, Math.min(inner, 18)))));
        codeLines = [];
        codeFenceLabel = '';
    };

    for (const raw of lines) {
        const line = String(raw || '').trimEnd();
        if (/^\s*```/.test(line)) {
            if (inCode) {
                flushCode();
                inCode = false;
            } else {
                inCode = true;
                codeFenceLabel = String(line.replace(/^\s*```/, '') || '').trim().toLowerCase();
            }
            continue;
        }
        if (inCode) {
            codeLines.push(line);
            continue;
        }
        if (!line.trim()) {
            rendered.push('');
            continue;
        }
        const heading = line.match(/^\s*(#{1,6})\s+(.*)$/);
        if (heading) {
            const wrapped = wrapPlain(heading[2], inner, { firstPrefix: '', restPrefix: '' });
            for (const item of wrapped) rendered.push(styleInlineCode(item, BOLD + BR_BLUE));
            continue;
        }
        const unordered = line.match(/^\s*[-*+]\s+(.*)$/);
        if (unordered) {
            const wrapped = wrapPlain(unordered[1], inner, { firstPrefix: `${S.bullet} `, restPrefix: '  ' });
            for (const item of wrapped) rendered.push(styleInlineCode(item, bodyColor));
            continue;
        }
        const ordered = line.match(/^\s*(\d+\.)\s+(.*)$/);
        if (ordered) {
            const wrapped = wrapPlain(ordered[2], inner, { firstPrefix: `${ordered[1]} `, restPrefix: '   ' });
            for (const item of wrapped) rendered.push(styleInlineCode(item, bodyColor));
            continue;
        }
        const quote = line.match(/^\s*>\s?(.*)$/);
        if (quote) {
            const wrapped = wrapPlain(quote[1], inner, { firstPrefix: `${S.bar} `, restPrefix: `${S.bar} ` });
            for (const item of wrapped) rendered.push(styleInlineCode(item, GRAY));
            continue;
        }
        const paragraph = wrapPlain(line, inner, { firstPrefix: '', restPrefix: '' });
        for (const item of paragraph) rendered.push(styleInlineCode(item, bodyColor));
    }
    if (inCode) flushCode();
    while (rendered.length > 0 && !String(rendered[rendered.length - 1]).trim()) rendered.pop();
    return rendered.length > 0 ? rendered : [c(bodyColor, '')];
};

/**
 * Render a bordered conversation block.
 *
 * ```
 *   ╭──────────────────────────────────────────────────────────────────╮
 *   │ Speaker                                   provider / modelName   │
 *   │ ──────────────────────────────────────────────────────────────── │
 *   │ body line 1                                                      │
 *   │ body line 2                                                      │
 *   ╰──────────────────────────────────────────────────────────────────╯
 * ```
 *
 * @param {{
 *   speaker: string,
 *   model?: string,
 *   labelColor?: string,
 *   modelColor?: string,
 *   borderColor?: string,
 *   bodyColor?: string,
 *   text: string,
 *   width?: number
 * }} opts
 */
export const renderConversationBlock = ({
    speaker,
    model = '',
    labelColor = BR_CYAN,
    modelColor = GRAY,
    borderColor = GRAY,
    bodyColor = WHITE,
    text,
    width = W
} = {}) => {
    const inner = width;
    const visibleLines = formatConversationBody(text, inner, bodyColor);

    const speakerStr = `${c(labelColor + BOLD, speaker)}`;
    const speakerVisLen = stripAnsi(speakerStr).length;
    const modelStr = String(model || '').trim();
    let headerLine;
    if (modelStr) {
        const maxModelLen = inner - speakerVisLen - 1;
        const trimmed = maxModelLen > 3 && modelStr.length > maxModelLen
            ? modelStr.slice(0, maxModelLen - 1) + '…'
            : modelStr;
        const modelRendered = c(modelColor, trimmed);
        const modelVisLen = stripAnsi(modelRendered).length;
        const gap = Math.max(1, inner - speakerVisLen - modelVisLen);
        headerLine = ` ${speakerStr}${' '.repeat(gap)}${modelRendered} `;
    } else {
        headerLine = ` ${speakerStr}${' '.repeat(Math.max(1, inner - speakerVisLen))} `;
    }

    writeStdout(`  ${c(borderColor, S.boxTL + S.boxH.repeat(inner + 2) + S.boxTR)}`);
    writeStdout(`  ${c(borderColor, S.boxV)}${headerLine}${c(borderColor, S.boxV)}`);
    writeStdout(`  ${c(borderColor, S.boxV)} ${c(GRAY, S.boxH.repeat(inner))} ${c(borderColor, S.boxV)}`);
    for (const line of visibleLines) {
        const visLen = stripAnsi(line).length;
        const pad = Math.max(0, inner - visLen);
        writeStdout(`  ${c(borderColor, S.boxV)} ${line}${' '.repeat(pad)} ${c(borderColor, S.boxV)}`);
    }
    writeStdout(`  ${c(borderColor, S.boxBL + S.boxH.repeat(inner + 2) + S.boxBR)}`);
};

export const withLoading = async (label, task, { enabled = true, force = false, indent = '' } = {}) => {
    const allowSpinner = process.stdout.isTTY || Boolean(force);
    if (!enabled || !allowSpinner) {
        return task();
    }
    let frameIndex = 0;
    const pad = indent || '';
    const render = () => {
        const frame = SPINNER_FRAMES[frameIndex % SPINNER_FRAMES.length];
        frameIndex++;
        process.stdout.write(`\r\x1b[2K${cliLogTimestampLinePrefix()}${pad}${tone('muted', S.pointer)} ${tone('text', label)} ${tone('info', frame)}`);
    };
    render();
    const timer = setInterval(render, 100);
    try {
        const result = await task();
        clearInterval(timer);
        process.stdout.write(`\r\x1b[2K${cliLogTimestampLinePrefix()}${pad}${tone('success', S.check)} ${tone('text', label)}\n`);
        return result;
    } catch (error) {
        clearInterval(timer);
        process.stdout.write(`\r\x1b[2K${cliLogTimestampLinePrefix()}${pad}${tone('error', S.cross)} ${tone('text', label)}\n`);
        throw error;
    }
};
