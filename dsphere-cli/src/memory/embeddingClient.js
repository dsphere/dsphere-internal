/**
 * CLI-side embedding generation client.
 *
 * Routes embedding requests through the server via WS RPC, or delegates
 * to the local QMD provider when the backend is configured as 'local_qmd'.
 * Returns null on failure so callers can fall back gracefully.
 */
import { ApiClient } from '../apiClient.js';
import { config } from '../config.js';

const EMBEDDING_WS_TIMEOUT_MS = 30_000;

/**
 * Determine whether the current configuration uses the local QMD backend.
 * Checks both the static config flag and a runtime override (set after
 * the server returns a `local::qmd` sentinel via WS).
 */
let _runtimeBackendOverride = null;

export const setEmbeddingBackendOverride = (backend) => {
    _runtimeBackendOverride = backend;
};

export const isLocalQmdBackend = () => {
    if (_runtimeBackendOverride === 'local_qmd') return true;
    return config.memoryEmbeddingBackend === 'local_qmd';
};

/**
 * Probe the server to detect if the embedding assignment is local.
 * Sends a minimal empty request; if the server returns the local sentinel,
 * the runtime override is set so subsequent `isLocalQmdBackend()` calls
 * return true. Safe to call multiple times (no-op if already resolved).
 */
export const probeEmbeddingBackend = async (opts = {}) => {
    if (_runtimeBackendOverride || config.memoryEmbeddingBackend === 'local_qmd') return;
    try {
        const client = opts.apiClient || new ApiClient();
        const result = await client.request('runner.cli.embedding.generate', { texts: [] });
        if (result?.local === true) {
            setEmbeddingBackendOverride('local_qmd');
        }
    } catch { /* probe is best-effort */ }
};

/**
 * Generate an embedding vector for a single text string.
 *
 * @param {string} text
 * @param {{ apiClient?: ApiClient }} [opts]
 * @returns {Promise<number[] | null>} Embedding vector or null on failure
 */
export const generateEmbedding = async (text, opts = {}) => {
    const result = await generateEmbeddings([text], opts);
    return result?.[0] ?? null;
};

/**
 * Generate embedding vectors for multiple text strings.
 * When local QMD backend is active, this is a no-op that returns null
 * because QMD handles embedding internally via `qmd embed`.
 *
 * @param {string[]} texts
 * @param {{ apiClient?: ApiClient }} [opts]
 * @returns {Promise<number[][] | null>} Array of embedding vectors or null on failure
 */
export const generateEmbeddings = async (texts, opts = {}) => {
    const input = Array.isArray(texts) ? texts.filter((t) => String(t || '').trim()) : [];
    if (input.length === 0) return null;

    if (isLocalQmdBackend()) {
        return null;
    }

    try {
        const client = opts.apiClient || new ApiClient();
        const payload = { texts: input };
        const dimensions = config.memoryVectorEmbeddingDimensions;
        if (dimensions && Number.isFinite(dimensions)) {
            payload.dimensions = dimensions;
        }
        const result = await client.request('runner.cli.embedding.generate', payload);

        if (result?.local === true) {
            setEmbeddingBackendOverride('local_qmd');
            return null;
        }

        if (!result || !Array.isArray(result.embeddings) || result.embeddings.length === 0) {
            if (result?.error) console.error(`[embeddingClient] Server returned error: ${result.error}`);
            return null;
        }
        return result.embeddings;
    } catch (err) {
        console.error(`[embeddingClient] Embedding request failed: ${err?.message || err}`);
        return null;
    }
};
