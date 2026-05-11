/**
 * Optional stderr progress lines for CLI memory sync (WebSocket batch upload).
 * Off by default. Set DSPHERE_MEMORY_SYNC_PROGRESS=1 to enable (TTY stderr only).
 */

import { cliLogTimestampLinePrefix } from '../core/cliLogTimestamp.js';

const RESET = '\x1b[0m';
const DIM = '\x1b[2m';
const CYAN = '\x1b[96m';
const GREEN = '\x1b[92m';
const MARK = '•';

export function shouldEmitMemorySyncProgress(options = {}) {
    if (options.forceSilent) return false;
    const raw = String(process.env.DSPHERE_MEMORY_SYNC_PROGRESS || '').trim().toLowerCase();
    if (raw !== '1' && raw !== 'true' && raw !== 'yes') return false;
    if (options.requireTty !== false && !process.stderr.isTTY) return false;
    return true;
}

/**
 * @param {object} evt
 * @param {string} evt.phase - batch_start | retry | batch_ok | drain_complete | idle
 * @param {object} [options]
 * @param {boolean} [options.forceSilent]
 * @param {boolean} [options.requireTty]
 */
export function emitMemorySyncProgress(evt, options = {}) {
    if (!shouldEmitMemorySyncProgress(options)) return;
    const phase = String(evt?.phase || '');
    if (phase === 'idle') return;

    if (phase === 'batch_start') {
        const n = Number(evt.pendingInBatch || 0);
        if (n <= 0) return;
        const batchNum = Number(evt.batchIndex ?? 0) + 1;
        const suffix = batchNum > 1 ? ` (batch ${batchNum})` : '';
        process.stderr.write(`\r\x1b[2K${cliLogTimestampLinePrefix()}${CYAN}${MARK}${RESET} CLI memory sync${suffix}: uploading ${n} item(s)…`);
        return;
    }

    if (phase === 'retry') {
        process.stderr.write(`\r\x1b[2K${cliLogTimestampLinePrefix()}${DIM}…${RESET} CLI memory sync: retry ${evt.attempt}…`);
        return;
    }

    if (phase === 'batch_ok') {
        const a = Number(evt.accepted ?? evt.synced ?? 0);
        const s = Number(evt.lastAckSequence || 0);
        process.stderr.write(`\r\x1b[2K${cliLogTimestampLinePrefix()}${GREEN}${MARK}${RESET} CLI memory sync: synced ${a} item(s), ack seq ${s}\n`);
        return;
    }

    if (phase === 'drain_complete') {
        const t = Number(evt.totalSynced || 0);
        const b = Number(evt.batches || 0);
        if (t > 0 && b > 0) {
            process.stderr.write(`${cliLogTimestampLinePrefix()}${GREEN}${MARK}${RESET} CLI memory sync: drain complete — ${t} item(s) in ${b} batch(es).\n`);
        } else if (t === 0 && b === 0) {
            process.stderr.write(`${cliLogTimestampLinePrefix()}${DIM}CLI memory sync: nothing pending.${RESET}\n`);
        }
        return;
    }
}

/** @param {object} [options] @returns {(evt: object) => void} */
export function createMemorySyncOnProgress(options = {}) {
    return (evt) => emitMemorySyncProgress(evt, options);
}
