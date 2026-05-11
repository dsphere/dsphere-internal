export const createOpsCommandHandlers = (deps = {}) => {
    const {
        fs,
        path,
        config,
        RED,
        WHITE,
        GRAY,
        BR_GREEN,
        BR_YELLOW,
        BR_RED,
        BR_CYAN,
        c,
        printJson,
        printSection,
        printInfo,
        printKv,
        printError,
        printWarn,
        getCliMemoryWorkspaceId,
        syncPendingAutomationTaskArchives,
        ensureLocalMemoryLayout,
        readLocalMemoryAck,
        readUnsyncedLocalMemoryEnvelopes,
        resolveWorkspaceMemoryDir,
        syncLocalMemoryAllPending,
        createMemorySyncOnProgress
    } = deps;

    const cmdAutomationTasksSync = async ({ flags }) => {
        const parsePositiveInt = (value, fallback) => {
            const n = Number(value);
            if (!Number.isFinite(n) || n <= 0) return fallback;
            return Math.floor(n);
        };
        const limit = parsePositiveInt(flags?.limit, 40);
        const intervalMs = Math.max(5000, parsePositiveInt(flags?.['interval-ms'], 120_000));
        const watch = Boolean(flags?.watch);
        const runBatch = async () => {
            const batch = await syncPendingAutomationTaskArchives({
                limit,
                silent: Boolean(flags?.json)
            });
            if (flags?.json) {
                printJson(batch);
                return batch;
            }
            printSection('Automation Task Archive Upload');
            if (!batch.results.length) {
                printInfo('No pending browser-extension task archives to upload.');
            }
            for (const row of batch.results) {
                const label = String(row.manifestPath || '').replace(/\\/g, '/');
                if (row.skipped) {
                    printKv(label, c(BR_GREEN, 'already synced'));
                } else if (row.ok) {
                    printKv(label, c(BR_GREEN, 'uploaded'));
                } else {
                    printKv(label, c(RED, String(row.error || 'failed')));
                }
            }
            printKv('Batch size', String(batch.processed));
            return batch;
        };
        if (watch) {
            printInfo(`Upload poll every ${intervalMs}ms (Ctrl+C to stop). Pending tasks under automation/ in runner-workspace.`);
            while (true) {
                try {
                    await runBatch();
                } catch (error) {
                    printError(String(error?.message || error));
                }
                await new Promise((resolve) => setTimeout(resolve, intervalMs));
            }
        }
        try {
            await runBatch();
        } catch (error) {
            if (flags?.json) {
                printJson({ ok: false, error: String(error?.message || error) });
            } else {
                printError(String(error?.message || error));
            }
            process.exitCode = 1;
        }
    };

    const cmdMemoryHealth = async ({ flags }) => {
        const memoryWorkspaceId = getCliMemoryWorkspaceId();
        const workspaceId = String(flags?.['workspace-id'] || '').trim() || memoryWorkspaceId;
        const shouldSync = Boolean(flags?.sync);
        const layout = await ensureLocalMemoryLayout({ workspaceId });
        const memoryDir = resolveWorkspaceMemoryDir({ workspaceId });
        const ack = await readLocalMemoryAck({ workspaceId });
        const pending = await readUnsyncedLocalMemoryEnvelopes({
            workspaceId,
            fromSequence: Number(ack?.lastAckSequence || 0) + 1,
            limit: 2000
        });
        const journalEntries = await fs.promises.readdir(layout.journalDir, { withFileTypes: true }).catch(() => []);
        const journalFiles = journalEntries.filter((entry) => entry.isFile() && entry.name.endsWith('.jsonl'));
        let journalBytes = 0;
        for (const file of journalFiles) {
            const fullPath = path.join(layout.journalDir, file.name);
            const stat = await fs.promises.stat(fullPath).catch(() => null);
            journalBytes += Number(stat?.size || 0);
        }
        const status = {
            memoryWorkspaceId,
            workspaceId,
            memoryWorkspaceOverride: workspaceId !== memoryWorkspaceId,
            memoryDir,
            journalFileCount: journalFiles.length,
            journalBytes,
            pendingCount: pending.length,
            ack: {
                lastAckSequence: Number(ack?.lastAckSequence || 0),
                lastAckInteractionId: ack?.lastAckInteractionId || null,
                lastSyncAt: ack?.lastSyncAt || null,
                serverWatermark: ack?.serverWatermark || null
            },
            sync: {
                attempted: false,
                ok: null,
                synced: 0,
                batches: 0,
                lastAckSequence: Number(ack?.lastAckSequence || 0),
                error: null
            }
        };
        if (shouldSync) {
            status.sync.attempted = true;
            try {
                const syncResult = await syncLocalMemoryAllPending({
                    workspaceId,
                    maxBatchSize: 120,
                    onProgress: createMemorySyncOnProgress({ forceSilent: Boolean(flags?.json) })
                });
                status.sync.ok = true;
                status.sync.synced = Number(syncResult?.totalSynced || 0);
                status.sync.batches = Number(syncResult?.batches || 0);
                status.sync.lastAckSequence = Number(syncResult?.lastAckSequence || status.sync.lastAckSequence);
                const pendingAfter = await readUnsyncedLocalMemoryEnvelopes({
                    workspaceId,
                    fromSequence: status.sync.lastAckSequence + 1,
                    limit: 2000
                });
                status.pendingCount = pendingAfter.length;
            } catch (error) {
                status.sync.ok = false;
                status.sync.error = String(error?.message || error);
            }
        }
        if (flags?.json) {
            printJson(status);
            return;
        }

        printSection('Memory Health');
        printKv('CLI Memory Workspace ID', c(WHITE, memoryWorkspaceId || '(unset)'));
        if (workspaceId !== memoryWorkspaceId) {
            printKv('Effective Workspace ID', c(BR_YELLOW, workspaceId));
        }
        printKv('Memory Dir', c(GRAY, memoryDir));
        printKv('Journal Files', c(WHITE, String(status.journalFileCount)));
        printKv('Journal Size', c(WHITE, `${status.journalBytes} bytes`));
        printKv('Pending', status.pendingCount > 0 ? c(BR_YELLOW, String(status.pendingCount)) : c(BR_GREEN, '0'));
        printKv('Last Ack Seq', c(WHITE, String(status.ack.lastAckSequence)));
        printKv('Last Sync At', status.ack.lastSyncAt ? c(WHITE, status.ack.lastSyncAt) : c(GRAY, '(never)'));
        if (status.sync.attempted) {
            printKv('Sync Attempt', status.sync.ok ? c(BR_GREEN, 'ok') : c(BR_RED, 'failed'));
            const syncedLabel = status.sync.batches > 1
                ? `${status.sync.synced} (${status.sync.batches} batches)`
                : String(status.sync.synced);
            printKv('Synced', c(WHITE, syncedLabel));
            if (status.sync.error) {
                printKv('Sync Error', c(BR_RED, status.sync.error));
            }
        } else {
            printKv('Sync Attempt', c(GRAY, 'skipped (use --sync)'));
        }
        console.log('');
    };

    return {
        cmdAutomationTasksSync,
        cmdMemoryHealth
    };
};
