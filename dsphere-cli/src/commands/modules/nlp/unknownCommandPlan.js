import { getSessionUserId } from '../../../sessionStore.js';
import { WsClient } from '../../../wsClient.js';
import { requestThroughDoorkeeperIfEnabled } from '../../../agentDoorkeeper/wsInvoke.js';
import { createShutdownGuard } from '../../ui/processCleanup.js';
import { buildCliPlannerHelpCatalogFromEntries } from '../../cliPlannerHelpCatalog.js';
import {
    withLoading,
    printJson,
    printError,
    printHint,
    printSection,
    renderConversationBlock,
    c,
    WHITE,
    GRAY,
    BR_GREEN,
    BR_MAGENTA,
    BR_CYAN
} from '../../commandHandlers.js';

const BR_YELLOW = '\x1b[93m';
const BR_BLUE = '\x1b[94m';

export const cmdUnknownCommandPlan = async ({ command, rawArgs, flags }) => {
    const unknownCommand = String(command || '').trim();
    const commandText = [unknownCommand, ...(Array.isArray(rawArgs) ? rawArgs.slice(1) : [])].join(' ').trim();
    const ws = new WsClient();
    const guard = createShutdownGuard({ label: 'Stopping command planner', silent: flags?.json });
    guard.register(() => { try { ws.socket?.terminate(); } catch { /* ignore */ } });
    try {
        const { commandEntries } = await import('../../commandRegistry.js');
        const cliHelpCatalog = buildCliPlannerHelpCatalogFromEntries(commandEntries);
        const result = await withLoading(
            'Planning Unknown Command With Active AI Model',
            () => requestThroughDoorkeeperIfEnabled(ws, 'runner.cli.unknownCommand.plan', {
                userId: getSessionUserId(),
                commandText,
                cliHelpCatalog
            }),
            { enabled: !flags?.json }
        );
        if (flags?.json) {
            printJson({
                unknownCommand,
                commandText,
                cliHelpCatalogChars: cliHelpCatalog.length,
                ...result
            });
            return;
        }
        const provider = String(result?.aiWorker?.provider || '').trim() || 'unknown';
        const modelName = String(result?.aiWorker?.modelName || '').trim() || 'unknown';
        const modelBadge = `${provider}/${modelName}`;

        printSection('AI Command Chat');
        renderConversationBlock({
            speaker: 'You',
            model: modelBadge,
            labelColor: BR_CYAN,
            modelColor: BR_MAGENTA,
            borderColor: GRAY,
            bodyColor: WHITE,
            text: commandText || unknownCommand || '(empty command)'
        });
        renderConversationBlock({
            speaker: 'AI Assistant',
            model: modelBadge,
            labelColor: BR_GREEN,
            modelColor: BR_MAGENTA,
            borderColor: BR_GREEN,
            bodyColor: WHITE,
            text: String(result?.answer || 'No answer returned.')
        });
        renderConversationBlock({
            speaker: 'AI Reasoning',
            model: modelBadge,
            labelColor: BR_YELLOW,
            modelColor: BR_MAGENTA,
            borderColor: BR_YELLOW,
            bodyColor: GRAY,
            text: String(result?.reasoning || 'No reasoning returned.')
        });
        renderConversationBlock({
            speaker: 'AI Plan',
            model: modelBadge,
            labelColor: BR_BLUE,
            modelColor: BR_MAGENTA,
            borderColor: BR_BLUE,
            bodyColor: WHITE,
            text: String(result?.planningConversation || 'No plan returned.')
        });
        const suggestedCommands = Array.isArray(result?.suggestedCommands) ? result.suggestedCommands : [];
        if (suggestedCommands.length > 0) {
            printSection('Try Next');
            for (let i = 0; i < suggestedCommands.length; i++) {
                const cmd = suggestedCommands[i];
                console.log(`    ${c(BR_CYAN, `[${i + 1}]`)} ${c(WHITE, cmd)}`);
            }
            console.log(`\n  ${c(GRAY, 'Tip: copy one command above and run it next.')}`);
        }
        console.log('');
    } catch (error) {
        if (flags?.json) {
            printJson({
                unknownCommand,
                commandText,
                error: String(error?.message || 'Unknown command planning failed')
            });
            return;
        }
        printError(`Unknown command: ${unknownCommand}`);
        printError(`AI planning failed: ${String(error?.message || 'unknown error')}`);
        printHint('Run `dsphere help` to see supported commands.');
    } finally {
        guard.dispose();
        try { ws.socket?.close(1000, 'unknown-command-plan-done'); } catch { /* ignore */ }
        if (ws.closeTimer) clearTimeout(ws.closeTimer);
    }
};
