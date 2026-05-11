/**
 * Worker thread entry point for CPU-bound DOM compilation.
 * Receives { html, options } via parentPort, runs the pipeline, posts back
 * a serialization-safe subset of the result (no cheerio element refs).
 */
import { parentPort, workerData } from 'node:worker_threads';
import { compileDom } from './pipeline.js';

const { html, options } = workerData;

try {
    const raw = await compileDom(html, options);
    const safe = {
        markdown: raw.markdown,
        cleanedHtml: raw.cleanedHtml,
        json: raw.json,
        metadata: raw.metadata
    };
    parentPort.postMessage({ ok: true, result: safe });
} catch (err) {
    parentPort.postMessage({ ok: false, error: String(err?.message || err) });
}
