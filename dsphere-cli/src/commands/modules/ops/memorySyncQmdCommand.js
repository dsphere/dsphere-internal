/**
 * `dsphere memory sync-qmd` — Bulk export memory journal envelopes to
 * a QMD collection and run local embedding via `qmd embed`.
 *
 * Prerequisites: `npm install -g @tobilu/qmd`
 */
import { config, getCliMemoryWorkspaceId } from '../../../config.js';
import { readUnsyncedLocalMemoryEnvelopes } from '../../../memory/localMemoryStore.js';

const SKIP_CATEGORIES = new Set(['system_transport']);
const INDEXABLE_STATUSES = new Set(['succeeded', 'failed', 'running']);
const SKIP_COMMANDS = new Set([
    'memory', 'memory-health', 'sync-cache', 'help', 'version',
    'login', 'logout', 'config', 'status',
]);

export const cmdMemorySyncQmd = async ({ flags }) => {
    const workspaceId = String(flags?.['workspace-id'] || '').trim() || getCliMemoryWorkspaceId();
    const dryRun = Boolean(flags?.['dry-run']);
    const force = Boolean(flags?.force);

    console.log(`\n  Memory QMD Sync`);
    console.log(`  workspaceId : ${workspaceId}`);
    console.log(`  dryRun      : ${dryRun}`);
    console.log(`  force       : ${force}\n`);

    const { isQmdAvailable, bulkSyncToQmd } = await import('../../../memory/qmdEmbeddingProvider.js');

    if (!isQmdAvailable()) {
        console.error('  ✗ QMD is not installed or not on PATH.');
        console.error('    Install with: npm install -g @tobilu/qmd');
        console.error('    Then retry: dsphere memory sync-qmd\n');
        process.exitCode = 1;
        return;
    }

    console.log('  ✓ QMD detected\n');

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
        if (SKIP_COMMANDS.has(String(e?.commandName || '').trim())) return false;
        const summary = String(e?.payload?.summary || e?.payload?.message || '').trim();
        const goal = String(e?.goalKey || '').trim();
        return (summary.length + goal.length) >= 5;
    });

    console.log(`  Total journal envelopes : ${allEnvelopes.length}`);
    console.log(`  Indexable envelopes     : ${indexable.length}\n`);

    if (indexable.length === 0) {
        console.log('  Nothing to sync.\n');
        return;
    }

    if (dryRun) {
        console.log('  Dry run — showing sample envelopes:\n');
        const sample = indexable.slice(0, 5);
        for (const env of sample) {
            const s = String(env?.payload?.summary || env?.payload?.message || '').trim();
            console.log(`    [${env.status}] ${s.slice(0, 100)}`);
        }
        if (indexable.length > 5) console.log(`    ... and ${indexable.length - 5} more`);
        console.log('');
        return;
    }

    const { written, embedded } = await bulkSyncToQmd({
        workspaceDir: config.workspaceDir,
        envelopes: indexable,
        force,
        onProgress: (msg) => console.log(`  ${msg}`),
    });

    console.log(`\n  QMD Sync Complete`);
    console.log(`    Written  : ${written} markdown files`);
    console.log(`    Embedded : ${embedded ? 'yes' : 'no (run `qmd embed` manually)'}`);
    console.log('');
};
