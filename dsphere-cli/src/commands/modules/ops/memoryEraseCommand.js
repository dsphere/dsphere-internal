/**
 * `dsphere memory erase` — Permanently delete all memory data for the
 * current workspace (local + server), gated by email verification code.
 */
import { config, getCliMemoryWorkspaceId } from '../../../config.js';
import { readSession, promptInput } from '../../../sessionStore.js';
import { ApiClient } from '../../../apiClient.js';
import { purgeLocalMemory } from '../../../memory/localMemoryStore.js';
import {
    printSection, printKv, printInfo, printWarn, printError, printSuccess,
    printDivider, c, BR_RED, BR_YELLOW, BR_CYAN, GRAY, WHITE, BOLD, S
} from '../../ui/console.js';

export const cmdMemoryErase = async ({ flags }) => {
    const workspaceId = String(flags?.['workspace-id'] || '').trim() || getCliMemoryWorkspaceId();
    const dryRun = Boolean(flags?.['dry-run']);

    const session = readSession();
    if (!session?.userId) {
        printError('You must be signed in to erase memory.');
        printInfo(`Run ${c(BR_CYAN, 'dsphere signin')} to authenticate.`);
        process.exitCode = 1;
        return;
    }

    const userId = session.userId;

    printSection(`${c(BR_RED, '⚠')}  Memory Erase`);
    printKv('Workspace', workspaceId);
    printKv('User', session.name || session.email || userId);
    if (dryRun) printKv('Mode', c(BR_YELLOW, 'dry-run'));
    console.log('');

    printWarn('This will PERMANENTLY DELETE all memory data for this workspace:');
    console.log(`    ${c(GRAY, S.bullet)} Local journal (JSONL), vector index (LanceDB), QMD docs`);
    console.log(`    ${c(GRAY, S.bullet)} Server-side records (memory items, sync state, cache)`);
    console.log(`    ${c(BR_RED, 'This action cannot be undone.')}`);
    console.log('');

    if (dryRun) {
        printInfo('Dry run — no data will be deleted.');
        return;
    }

    const client = new ApiClient();
    let emailHint;

    try {
        const result = await client.request('runner.cli.memory.eraseRequest', { userId, workspaceId });
        emailHint = result?.emailHint || '***';
        if (!result?.codeSent) {
            printError('Server did not send verification code.');
            process.exitCode = 1;
            return;
        }
    } catch (err) {
        printError(`Failed to request erase: ${err?.message || err}`);
        process.exitCode = 1;
        return;
    }

    printInfo(`Verification code sent to: ${c(WHITE + BOLD, emailHint)}`);
    console.log(`  ${c(GRAY, 'The code expires in 10 minutes.')}`);
    console.log('');

    const code = await promptInput(`  ${c(BR_CYAN, S.arrow)} Enter 6-digit code: `);
    if (!code || code.length < 4) {
        printError('Aborted — no valid code entered.');
        process.exitCode = 1;
        return;
    }

    let serverResult;
    try {
        serverResult = await client.request('runner.cli.memory.eraseConfirm', {
            userId, workspaceId, code
        });
        if (!serverResult?.erased) {
            printError('Server erase was not confirmed.');
            process.exitCode = 1;
            return;
        }
    } catch (err) {
        printError(`Erase failed: ${err?.message || err}`);
        process.exitCode = 1;
        return;
    }

    printSuccess(`Server data erased (${serverResult.deletedCount} rows deleted)`);

    try {
        const { closeVectorStore } = await import('../../../memory/vectorMemoryStore.js');
        closeVectorStore();
    } catch { /* vector store may not be initialized */ }

    try {
        const { removeQmdCollection } = await import('../../../memory/qmdEmbeddingProvider.js');
        await removeQmdCollection();
    } catch { /* QMD may not be installed */ }

    const removed = await purgeLocalMemory({ workspaceId, workspaceDir: config.workspaceDir });
    printSuccess(`Local data erased (${removed.length} paths removed)`);

    console.log('');
    printDivider();
    printSection('Erase Complete');
    console.log('');
};
