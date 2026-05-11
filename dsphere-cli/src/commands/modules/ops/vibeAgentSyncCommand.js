import { ApiClient } from '../../../apiClient.js';
import { syncInstalledVibeCodeAgents } from '../../../integration/vibeCodeAgentScanner.js';
import { getSessionUserId } from '../../../sessionStore.js';
import {
    printSection,
    printKv,
    printJson,
    printSuccess,
    printError,
    c,
    WHITE,
    GRAY
} from '../../commandHandlers.js';

const resolveSyncUserId = () => getSessionUserId();

export const cmdVibeAgentSync = async ({ flags = {} } = {}) => {
    const userId = resolveSyncUserId();
    if (!userId) {
        const message = 'Sign in first: user id is required for vibe-agent sync.';
        if (flags?.json) {
            printJson({ ok: false, error: 'missing_user_id', message });
        } else {
            printError(message);
        }
        process.exitCode = 1;
        return;
    }

    const apiClient = new ApiClient();
    try {
        const result = await syncInstalledVibeCodeAgents({
            apiClient,
            userId,
            onLog: flags?.json ? null : (line) => console.log(line)
        });
        if (flags?.json) {
            printJson({ ok: true, ...result });
            return;
        }
        printSection('Vibe Agent Sync');
        printKv('Platform', c(WHITE, String(result?.platform || '-')));
        printKv('Detected', c(WHITE, String(Number(result?.detectedCount || 0))));
        printSuccess(`Immediate sync completed ${c(GRAY, '(local scan -> server update)')}`);
    } catch (error) {
        const message = String(error?.message || error);
        if (flags?.json) {
            printJson({ ok: false, error: 'sync_failed', message });
        } else {
            printError(`Vibe agent sync failed: ${message}`);
        }
        process.exitCode = 1;
    } finally {
        apiClient.close();
    }
};
