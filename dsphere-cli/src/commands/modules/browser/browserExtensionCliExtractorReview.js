import fs from 'node:fs';
import readline from 'node:readline/promises';
import tty from 'node:tty';
import { stdin, stdout } from 'node:process';
import {
    printSection,
    printKv,
    printHint,
    printWarn,
    c,
    WHITE,
    BR_CYAN,
    GRAY
} from '../../commandHandlers.js';

const DEFAULT_PREVIEW_ROWS = 50;

const CONTROLLING_TERMINAL_INPUT_CANDIDATES =
    process.platform === 'win32'
        ? ['\\\\.\\CONIN$', '//./CONIN$', '/dev/tty']
        : ['/dev/tty'];

/** ASCII table for terminal (avoids huge one-line JSON). */
const formatCliExtractorAsciiTable = (columnLabels, rowArrays, { maxCellWidth = 48, rowCap = DEFAULT_PREVIEW_ROWS } = {}) => {
    const headers = Array.isArray(columnLabels) ? columnLabels.map((h) => String(h ?? '')) : [];
    const bodyRows = Array.isArray(rowArrays) ? rowArrays.slice(0, rowCap) : [];
    if (headers.length <= 0) return '(empty table)';
    const clip = (raw) => {
        const s = String(raw ?? '').replace(/\r\n/g, '\n').replace(/\n/g, ' ↵ ').replace(/\s+/g, ' ').trim();
        if (s.length <= maxCellWidth) return s;
        return `${s.slice(0, maxCellWidth - 1)}…`;
    };
    const widths = headers.map((h, colIdx) => {
        const wHead = clip(h).length;
        const wRows = bodyRows.reduce((m, row) => {
            const c = Array.isArray(row) ? row[colIdx] : '';
            return Math.max(m, clip(c).length);
        }, 0);
        return Math.max(wHead, wRows, 3);
    });
    const rowLine = (cells) => `| ${cells.map((c, i) => clip(c).padEnd(widths[i])).join(' | ')} |`;
    const sep = `+-${widths.map((w) => '-'.repeat(w)).join('-+-')}-+`;
    const lines = [sep, rowLine(headers), sep, ...bodyRows.map(
        (r) => rowLine(headers.map((_, i) => (Array.isArray(r) ? r[i] : '')))
    ), sep];
    return lines.join('\n');
};

export const printCliExtractorResultPretty = (result, options = {}) => {
    if (!result || !result.applied) return;
    const rows = Array.isArray(result.rows) ? result.rows : [];
    const cap = Number(options.previewRows) > 0 ? Number(options.previewRows) : DEFAULT_PREVIEW_ROWS;
    const truncated = rows.length > cap;
    const previewRows = truncated ? rows.slice(0, cap) : rows;
    printSection('Deferred Extractor (CLI)');
    printKv('Columns', String(result.columnCount ?? (Array.isArray(result.columns) ? result.columns.length : 0)));
    printKv('Rows', String(result.rowCount ?? rows.length));
    if (truncated) {
        printHint(`Showing first ${cap} of ${result.rowCount} rows (full table in artifact file).`);
    }
    console.log(formatCliExtractorAsciiTable(result.columns || [], previewRows, { rowCap: previewRows.length }));
};

export const printCliExtractorReviewSection = (cliExtractor, options = {}) => {
    const rowCap = Number(options.previewRows) > 0 ? Number(options.previewRows) : DEFAULT_PREVIEW_ROWS;
    if (!cliExtractor || cliExtractor.skipped) return;
    if (cliExtractor.applied) {
        printCliExtractorResultPretty(cliExtractor, { previewRows: rowCap });
        return;
    }
    printSection('Deferred Extractor (CLI)');
    printWarn(`Extractor did not produce a table: ${String(cliExtractor.error || 'unknown error')}`);
};

const tryOpenControllingTerminalInputStream = () => {
    for (const devicePath of CONTROLLING_TERMINAL_INPUT_CANDIDATES) {
        try {
            const fd = fs.openSync(devicePath, 'r');
            try {
                return new tty.ReadStream(fd);
            } catch {
                return fs.createReadStream('', { fd, autoClose: true });
            }
        } catch {
            // try next path
        }
    }
    return null;
};

export const promptCliExtractorReviewLine = async () => {
    let input = stdin;
    let ttyFallback = false;
    if (!stdin.isTTY) {
        const allowFallback = String(process.env.DSPHERE_REVIEW_TTY_FALLBACK || '').trim() === '1';
        if (!allowFallback) {
            printHint('--review-cli-extractor skipped: stdin is non-interactive. Set DSPHERE_REVIEW_TTY_FALLBACK=1 to force controlling-terminal fallback.');
            return '';
        }
        const ttyIn = tryOpenControllingTerminalInputStream();
        if (!ttyIn) {
            printWarn(
                '--review-cli-extractor ignored: stdin is not a TTY and no controlling terminal was available (non-interactive).'
            );
            return '';
        }
        input = ttyIn;
        ttyFallback = true;
    }
    const interactiveTerminal = Boolean(input && input.isTTY && stdout && stdout.isTTY);
    const rl = readline.createInterface({ input, output: stdout, terminal: interactiveTerminal });
    try {
        printSection('CLI Extractor Review');
        if (ttyFallback) {
            printHint('Reading your response from the controlling terminal (stdin is not interactive in this process).');
        }
        printHint(
            'Press Enter to accept and continue. Or describe what is wrong and press Enter to re-run code-agent extractor generation on cached DOM (no full task restart).'
        );
        let line = '';
        try {
            line = await rl.question(`${c(BR_CYAN, '> ')}`);
        } catch (error) {
            const message = String(error?.message || error || '').trim();
            if (/setrawmode/i.test(message) || /eperm/i.test(message)) {
                printWarn('CLI extractor review prompt skipped: terminal raw mode is unavailable in this shell.');
                return '';
            }
            throw error;
        }
        return String(line || '').trim();
    } finally {
        try {
            rl.close();
        } catch {
            // Ignore close failures (e.g. setRawMode EPERM on some Windows shells).
        }
        if (ttyFallback && input && typeof input.destroy === 'function') {
            try { input.destroy(); } catch { /* ignore */ }
        }
    }
};
