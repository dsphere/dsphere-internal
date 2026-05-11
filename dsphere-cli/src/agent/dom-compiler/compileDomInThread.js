/**
 * Run DOM compilation in a worker thread so the main event loop stays
 * responsive for I/O (bridge messages, WebSocket frames, etc.).
 *
 * Falls back to in-process compilation when worker creation fails
 * (e.g. bundled environments without worker support).
 */
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKER_PATH = path.join(__dirname, 'compileDomWorker.js');

const TIMEOUT_MS = 30_000;

/**
 * @param {string} html
 * @param {{ profile?: string, scoreThreshold?: number }} [options]
 * @returns {Promise<{ markdown: string, cleanedHtml: string, json: object, metadata: object }>}
 */
export const compileDomInThread = (html, options = {}) => new Promise((resolve, reject) => {
    let settled = false;
    let timer;
    let worker;
    try {
        worker = new Worker(WORKER_PATH, {
            workerData: { html, options }
        });
    } catch (err) {
        reject(new Error(`worker_create_failed: ${err?.message || err}`));
        return;
    }

    const settle = (fn, val) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        fn(val);
    };

    timer = setTimeout(() => {
        settle(reject, new Error('compileDomInThread: timeout'));
        try { worker.terminate(); } catch { /* best-effort */ }
    }, TIMEOUT_MS);

    worker.on('message', (msg) => {
        if (msg?.ok) {
            settle(resolve, msg.result);
        } else {
            settle(reject, new Error(msg?.error || 'worker_compile_failed'));
        }
    });
    worker.on('error', (err) => settle(reject, err));
    worker.on('exit', (code) => {
        if (!settled) settle(reject, new Error(`worker exited with code ${code}`));
    });
});
