import { pushAllLocalCacheFiles, pullRemoteCacheEntries } from '../../../memory/memoryCacheSync.js';
import {
    printSection,
    printKv,
    printSuccess,
    printError,
    printInfo,
    c,
    GRAY
} from '../../commandHandlers.js';

export const cmdSyncCache = async ({ flags = {} } = {}) => {
    printSection('Memory Cache Sync');

    const onLog = (msg) => printInfo(msg);
    const direction = String(flags?.direction || '').trim().toLowerCase();

    try {
        if (direction !== 'pull') {
            printInfo('Pushing local cache files to server...');
            const pushResult = await pushAllLocalCacheFiles({ onLog });
            printKv('Pushed', c(GRAY, String(pushResult.pushed)));
        }

        if (direction !== 'push') {
            printInfo('Pulling remote cache entries to local...');
            const pullResult = await pullRemoteCacheEntries({ onLog });
            printKv('Pulled', c(GRAY, String(pullResult.pulled)));
        }

        printSuccess('Memory cache sync complete.');
    } catch (error) {
        printError(`Sync failed: ${error?.message || error}`);
        process.exitCode = 1;
    }
};
