import { config } from '../../../config.js';
import { WsClient } from '../../../wsClient.js';
import { getSessionUserId } from '../../../sessionStore.js';
import { createShutdownGuard } from '../../ui/processCleanup.js';
import {
    withLoading,
    printJson,
    printError,
    printHint,
    printSection,
    printKv,
    c,
    WHITE,
    BR_CYAN,
    GRAY
} from '../../commandHandlers.js';

const WS_ACTION = 'runner.internal.appAssistant.chat';

const resolveUserId = (flags) => {
    const fromFlag = String(flags?.['user-id'] ?? flags?.userId ?? '').trim();
    if (fromFlag) return fromFlag;
    return getSessionUserId();
};

export const cmdInternal = async ({ flags, positional }) => {
    const userId = resolveUserId(flags);
    if (!userId) {
        if (flags?.json) {
            printJson({
                ok: false,
                error: 'missing_user',
                message: 'Sign in with dsphere signin or pass --user-id.'
            });
            return;
        }
        printError('Not signed in.');
        printHint('Run `dsphere signin` or pass `--user-id <id>`.');
        return;
    }

    const text = String(flags?.message || flags?.text || '').trim()
        || (Array.isArray(positional) ? positional.join(' ').trim() : '');
    if (!text) {
        if (flags?.json) {
            printJson({
                ok: false,
                error: 'missing_message',
                message: 'Use --message "<text>" or positional text.'
            });
            return;
        }
        printError('Missing message text.');
        printHint('Use: dsphere internal --message "Summarize my open tickets"');
        return;
    }

    const sessionId = String(flags?.['session-id'] ?? flags?.sessionId ?? '').trim() || undefined;
    const pageContext = String(flags?.['page-context'] ?? flags?.pageContext ?? '').trim() || undefined;
    const provider = String(flags?.provider ?? '').trim() || undefined;
    const modelName = String(flags?.['model-name'] ?? flags?.modelName ?? '').trim() || undefined;
    const timeoutRaw = flags?.['timeout-ms'] ?? flags?.timeoutMs;
    const timeoutParsed = parseInt(String(timeoutRaw ?? '').trim(), 10);
    const timeoutMs = Number.isFinite(timeoutParsed) && timeoutParsed > 0
        ? timeoutParsed
        : Math.max(config.requestTimeoutMs, 120_000);

    const ws = new WsClient();
    const guard = createShutdownGuard({ label: 'Stopping internal assistant', silent: flags?.json });
    guard.register(() => { try { ws.socket?.terminate(); } catch { /* ignore */ } });
    try {
        const result = await withLoading(
            'Internal AI Assistant',
            () => ws.request(WS_ACTION, {
                userId,
                message: text,
                sessionId,
                pageContext,
                provider,
                modelName
            }, timeoutMs),
            { enabled: !flags?.json }
        );
        if (flags?.json) {
            printJson({ ok: true, ...result });
            return;
        }
        printSection('Assistant');
        const modelLabel = [result?.provider, result?.modelName].filter(Boolean).join('/');
        if (modelLabel) {
            printKv('Model', c(GRAY, modelLabel));
        }
        if (result?.requestId) {
            printKv('Request Id', c(GRAY, String(result.requestId)));
        }
        console.log(c(WHITE, String(result?.content ?? '')));
        console.log('');
    } catch (error) {
        if (flags?.json) {
            printJson({
                ok: false,
                error: String(error?.message || error),
                code: error?.code
            });
            return;
        }
        printError(String(error?.message || error));
    } finally {
        guard.dispose();
        try { ws.socket?.close(1000, 'internal-assistant-done'); } catch { /* ignore */ }
        if (ws.closeTimer) clearTimeout(ws.closeTimer);
    }
};
