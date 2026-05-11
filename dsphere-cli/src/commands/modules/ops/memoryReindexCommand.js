/**
 * `dsphere memory reindex` — Backfill the local LanceDB vector store
 * from existing JSONL journal envelopes.
 */
import { config, getCliMemoryWorkspaceId } from '../../../config.js';
import { readUnsyncedLocalMemoryEnvelopes } from '../../../memory/localMemoryStore.js';
import { generateEmbeddings, isLocalQmdBackend, probeEmbeddingBackend } from '../../../memory/embeddingClient.js';
import { initVectorStore, upsertMemoryVector, getVectorStoreStats } from '../../../memory/vectorMemoryStore.js';

const BATCH_SIZE = 50;
const SKIP_CATEGORIES = new Set(['system_transport']);
const INDEXABLE_STATUSES = new Set(['succeeded', 'failed', 'running']);

const extractTextForEmbedding = (envelope) => {
    const summary = String(envelope?.payload?.summary || envelope?.payload?.message || '').trim();
    const goalKey = String(envelope?.goalKey || '').trim();
    const text = [summary, goalKey].filter(Boolean).join(' | ');
    return text.length >= 5 ? text : '';
};

export const cmdMemoryReindex = async ({ flags }) => {
    const workspaceId = String(flags?.['workspace-id'] || '').trim() || getCliMemoryWorkspaceId();
    const batchSize = Math.max(1, Math.min(200, Number(flags?.['batch-size'] || BATCH_SIZE)));
    const dryRun = Boolean(flags?.['dry-run']);

    console.log(`\n  Memory Vector Reindex`);
    console.log(`  workspaceId : ${workspaceId}`);
    console.log(`  batchSize   : ${batchSize}`);
    console.log(`  dryRun      : ${dryRun}\n`);

    await probeEmbeddingBackend();

    if (isLocalQmdBackend()) {
        console.log('  ℹ  Embedding backend is set to local QMD.');
        console.log('     `memory reindex` uses server-side embeddings + LanceDB and is not compatible with QMD mode.');
        console.log('     Use `dsphere memory sync-qmd` instead to export and embed locally.\n');
        return;
    }

    if (!config.memoryVectorIndexEnabled) {
        console.log('  ℹ  memoryVectorIndexEnabled is OFF — inline indexing is disabled.');
        console.log('     To enable auto-indexing: set DSPHERE_MEMORY_VECTOR_INDEX=1 or toggle in Technical Center.');
        if (!dryRun) {
            console.log('     Proceeding with explicit reindex anyway...\n');
        } else {
            console.log('');
        }
    }

    const allEnvelopes = [];
    let cursor = 1;
    const PAGE_SIZE = 500;
    while (true) {
        const page = await readUnsyncedLocalMemoryEnvelopes({
            workspaceId,
            workspaceDir: config.workspaceDir,
            fromSequence: cursor,
            limit: PAGE_SIZE
        });
        if (page.length === 0) break;
        allEnvelopes.push(...page);
        const maxSeq = Math.max(...page.map((e) => Number(e.localSequence || 0)));
        cursor = maxSeq + 1;
        if (page.length < PAGE_SIZE) break;
    }

    const indexable = allEnvelopes.filter((e) => {
        if (!INDEXABLE_STATUSES.has(e?.status)) return false;
        if (SKIP_CATEGORIES.has(e?.category)) return false;
        const text = extractTextForEmbedding(e);
        return text.length > 0;
    });

    console.log(`  Total journal envelopes : ${allEnvelopes.length}`);
    console.log(`  Indexable envelopes     : ${indexable.length}\n`);

    if (indexable.length === 0) {
        console.log('  Nothing to index.\n');
        return;
    }

    if (dryRun) {
        console.log('  Dry run — skipping embedding + upsert.\n');
        const sample = indexable.slice(0, 5);
        for (const env of sample) {
            console.log(`    [${env.status}] ${extractTextForEmbedding(env).slice(0, 100)}`);
        }
        if (indexable.length > 5) console.log(`    ... and ${indexable.length - 5} more`);
        console.log('');
        return;
    }

    try {
        await initVectorStore({ workspaceDir: config.workspaceDir });
        console.log(`  Vector store initialised at: ${getVectorStoreStats().dbPath}\n`);
    } catch (initErr) {
        console.error(`  ✗ Failed to initialise vector store: ${initErr.message}`);
        console.error(`    workspaceDir = ${config.workspaceDir}`);
        return;
    }
    let indexed = 0;
    let failed = 0;
    const batches = [];
    for (let i = 0; i < indexable.length; i += batchSize) {
        batches.push(indexable.slice(i, i + batchSize));
    }

    for (let b = 0; b < batches.length; b++) {
        const batch = batches[b];
        const texts = batch.map(extractTextForEmbedding);
        process.stdout.write(`  Batch ${b + 1}/${batches.length} (${texts.length} items)... `);
        const vectors = await generateEmbeddings(texts);
        if (!vectors || vectors.length !== texts.length) {
            console.log('embedding failed, skipping batch.');
            failed += texts.length;
            continue;
        }
        for (let i = 0; i < batch.length; i++) {
            const env = batch[i];
            await upsertMemoryVector({
                interactionId: env.interactionId || `reindex_${Date.now()}_${i}`,
                workspaceId: env.workspaceId || workspaceId,
                commandName: env.commandName || '',
                category: env.category || '',
                summary: String(env.payload?.summary || env.payload?.message || '').trim(),
                goalKey: String(env.goalKey || '').trim(),
                timestamp: env.timestamp || Date.now(),
                vector: vectors[i],
            });
            indexed++;
        }
        console.log('done.');
    }

    const stats = getVectorStoreStats();
    console.log(`\n  Reindex complete.`);
    console.log(`    Indexed : ${indexed}`);
    console.log(`    Failed  : ${failed}`);
    console.log(`    Store   : ${stats.dbPath}`);
    console.log(`    Dims    : ${stats.dimensions}\n`);
};
