/**
 * LanceDB-backed local vector memory store for semantic similarity search.
 *
 * Storage: {workspaceDir}/.dsphere/.memory/vector/
 * Table:   "memory_items"
 *
 * All public functions are safe to call before init -- they will no-op or
 * return empty results with a logged warning.
 */
import path from 'path';
import fs from 'fs';
import { config } from '../config.js';

const TABLE_NAME = 'memory_items';
const DEFAULT_DIMENSIONS = 1536;

let _db = null;
let _table = null;
let _dbPath = '';
let _dimensions = DEFAULT_DIMENSIONS;
let _stats = { upserts: 0, searches: 0, errors: 0, lastError: null };

const warn = (...args) => {
    console.warn('[vectorMemoryStore]', ...args);
};

const resolveVectorDir = (workspaceDir) => {
    const root = String(workspaceDir || config.workspaceDir || '').trim();
    if (!root) return '';
    return path.join(root, '.dsphere', '.memory', 'vector');
};

/**
 * Initialise (or re-initialise) the vector store.
 * Creates the LanceDB database and table if they don't exist.
 *
 * @param {{ workspaceDir?: string, dimensions?: number }} [opts]
 */
export const initVectorStore = async (opts = {}) => {
    const dir = resolveVectorDir(opts.workspaceDir);
    if (!dir) throw new Error('workspaceDir is required to initialise vector store');

    _dimensions = opts.dimensions
        || config.memoryVectorEmbeddingDimensions
        || DEFAULT_DIMENSIONS;

    await fs.promises.mkdir(dir, { recursive: true });

    const lancedb = await import('@lancedb/lancedb');
    _db = await lancedb.connect(dir);
    _dbPath = dir;

    const tableNames = await _db.tableNames();
    if (tableNames.includes(TABLE_NAME)) {
        _table = await _db.openTable(TABLE_NAME);
    } else {
        const seed = [{
            interactionId: '__init__',
            workspaceId: '',
            commandName: '',
            category: '',
            summary: '',
            goalKey: '',
            timestamp: 0,
            vector: new Array(_dimensions).fill(0),
        }];
        _table = await _db.createTable(TABLE_NAME, seed);
        await _table.delete('interactionId = \'__init__\'');
    }
};

/**
 * Upsert a memory item into the vector table.
 *
 * @param {{
 *   interactionId: string,
 *   workspaceId?: string,
 *   commandName?: string,
 *   category?: string,
 *   summary?: string,
 *   goalKey?: string,
 *   timestamp?: number,
 *   vector: number[]
 * }} item
 */
export const upsertMemoryVector = async (item) => {
    if (!_table) { warn('upsert called before init'); return; }
    try {
        const row = {
            interactionId: String(item.interactionId || ''),
            workspaceId: String(item.workspaceId || ''),
            commandName: String(item.commandName || ''),
            category: String(item.category || ''),
            summary: String(item.summary || '').slice(0, 2000),
            goalKey: String(item.goalKey || '').slice(0, 1000),
            timestamp: Number(item.timestamp) || Date.now(),
            vector: Array.isArray(item.vector) ? item.vector : [],
        };
        if (row.vector.length !== _dimensions) {
            warn(`vector dimension mismatch: got ${row.vector.length}, expected ${_dimensions}`);
            return;
        }
        await _table.mergeInsert('interactionId')
            .whenMatchedUpdateAll()
            .whenNotMatchedInsertAll()
            .execute([row]);
        _stats.upserts++;
    } catch (err) {
        _stats.errors++;
        _stats.lastError = err?.message;
        warn('upsert error:', err?.message);
    }
};

/**
 * Search for the nearest memory vectors.
 *
 * @param {{
 *   queryVector: number[],
 *   workspaceId?: string,
 *   limit?: number,
 *   filter?: string
 * }} opts
 * @returns {Promise<Array<{ interactionId: string, workspaceId: string, commandName: string, category: string, summary: string, goalKey: string, timestamp: number, _distance: number }>>}
 */
export const searchMemoryVectors = async (opts = {}) => {
    if (!_table) { warn('search called before init'); return []; }
    const { queryVector, workspaceId, limit = 10, filter } = opts;
    if (!Array.isArray(queryVector) || queryVector.length === 0) return [];

    try {
        let query = _table.vectorSearch(queryVector)
            .distanceType('cosine')
            .limit(limit)
            .select(['interactionId', 'workspaceId', 'commandName', 'category', 'summary', 'goalKey', 'timestamp']);

        const predicates = [];
        if (workspaceId) predicates.push(`workspaceId = '${workspaceId.replace(/'/g, "''")}'`);
        if (filter) predicates.push(filter);
        if (predicates.length > 0) query = query.where(predicates.join(' AND '));

        const results = await query.toArray();
        _stats.searches++;
        return results;
    } catch (err) {
        _stats.errors++;
        _stats.lastError = err?.message;
        warn('search error:', err?.message);
        return [];
    }
};

/**
 * Return current store statistics.
 */
export const getVectorStoreStats = () => ({
    initialized: _table !== null,
    dbPath: _dbPath,
    dimensions: _dimensions,
    ..._stats,
});

/**
 * Close the vector store (for graceful shutdown).
 */
export const closeVectorStore = async () => {
    _table = null;
    _db = null;
    _dbPath = '';
};
