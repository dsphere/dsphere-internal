import { createShutdownGuard } from '../../ui/processCleanup.js';

export const createModelCommandHandlers = (deps = {}) => {
    const {
        config,
        WsClient,
        S,
        WHITE,
        GRAY,
        BR_CYAN,
        BR_GREEN,
        BR_YELLOW,
        BOLD,
        c,
        toTitleCase,
        resolveJobFolderPath,
        resolveDisplayUser,
        formatModelCategories,
        printJson,
        printSection,
        printKv,
        printWarn,
        withLoading,
        syncConfigFromServer
    } = deps;

    const boolLabel = (v) => v ? c(BR_GREEN, S.check + ' yes') : c(GRAY, S.cross + ' no');
    const msLabel = (v) => c(WHITE, `${v}`) + c(GRAY, 'ms');
    const valOrDim = (v, fallback = 'Not Set') => v || c(GRAY, `(${fallback})`);

    const cmdConfig = async ({ flags }) => {
        await withLoading('Syncing Runner Config', () => syncConfigFromServer(), { enabled: !flags.json });
        if (flags.json) {
            printJson(config);
            return;
        }
        printSection('Connection');
        printKv('Server', c(BR_CYAN, config.serverUrl));
        printKv('Machine', c(WHITE, config.machineName));
        const displayUser = resolveDisplayUser();
        printKv('User', displayUser.value ? c(WHITE, displayUser.value) : c(BR_YELLOW, '(not set)'));
        printKv('Role', c(WHITE, toTitleCase(config.userRole)));
        printKv('Version', c(GRAY, config.runnerVersion));
        printKv('OS', c(GRAY, `${config.osType} ${config.osVersion}`));
        printKv('runner-workspace', resolveJobFolderPath() ? c(BR_CYAN, resolveJobFolderPath()) : c(BR_YELLOW, '(not set)'));

        printSection('Timing');
        printKv('Poll Interval', msLabel(config.pollIntervalMs));
        printKv('Heartbeat', msLabel(config.heartbeatIntervalMs));
        printKv('Request Timeout', msLabel(config.requestTimeoutMs));
        printKv('Exec Timeout', msLabel(config.execTimeoutMs));

        printSection('Workspace');
        printKv('Directory', c(GRAY, config.workspaceDir));
        printKv('Logs', c(GRAY, config.logDir));
        printKv('Keep Workspace', boolLabel(config.keepRunWorkspace));
        printKv('Verbose', boolLabel(config.verbose));

        printSection('Automation');
        printKv('Automation Timeout', msLabel(config.automationTimeoutMs));
        console.log('');
    };

    const cmdAiModels = async ({ flags }) => {
        const ws = new WsClient();
        const guard = createShutdownGuard({ label: 'Stopping ai-models', silent: flags?.json });
        guard.register(() => { try { ws.socket?.terminate(); } catch { /* ignore */ } });
        try {
            const result = await withLoading('Loading Active AI Models', () => ws.request('runner.aiModels.active', {}), { enabled: !flags.json });
            if (flags.json) {
                printJson(result || { count: 0, models: [] });
                return;
            }
            const models = Array.isArray(result?.models) ? result.models : [];
            printSection(`Active AI Models (${models.length})`);
            if (models.length <= 0) {
                printWarn('No active AI models found.');
                console.log('');
                return;
            }
            for (const model of models) {
                const provider = String(model?.provider || '').trim() || '(unknown)';
                const modelName = String(model?.modelName || '').trim() || '(unknown)';
                const isActive = model?.isActive === true || model?.isActive === 1;
                console.log(`    ${c(BR_CYAN, S.arrow)} ${c(WHITE + BOLD, provider)} ${c(GRAY, S.bullet)} ${c(WHITE, modelName)}`);
                printKv('Status', isActive ? c(BR_GREEN, 'Activated') : c(GRAY, 'Inactive'), 4);
                printKv('Categories', formatModelCategories(model?.categories), 4);
                printKv('Base URL', model?.baseURL ? c(GRAY, model.baseURL) : c(GRAY, '(not set)'), 4);
                printKv('Version', model?.modelVersion ? c(GRAY, model.modelVersion) : c(GRAY, '(unknown)'), 4);
                console.log('');
            }
        } finally {
            guard.dispose();
            try { ws.socket?.close(1000, 'ai-models-done'); } catch { /* ignore */ }
            if (ws.closeTimer) clearTimeout(ws.closeTimer);
            console.log('');
        }
    };

    return {
        cmdConfig,
        cmdAiModels
    };
};
