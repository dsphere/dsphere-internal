import { config } from '../../../config.js';
import { getSessionUserId } from '../../../sessionStore.js';
import { WsClient } from '../../../wsClient.js';
import { requestThroughDoorkeeperIfEnabled } from '../../../agentDoorkeeper/wsInvoke.js';
import { createShutdownGuard } from '../../ui/processCleanup.js';
import { buildCliPlannerHelpCatalogFromEntries } from '../../cliPlannerHelpCatalog.js';
import { recordSubInteraction } from '../../../memory/interactionRecorder.js';
import { requestCodePlannerViaWs } from './codePlannerRelay.js';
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

const vibeTypeLabel = (t) => {
    const x = String(t || '').trim().toLowerCase();
    const map = {
        cursor: 'Cursor',
        qoder: 'Qoder',
        claude_code: 'Claude Code',
        trae: 'Trae',
        antigravity: 'Antigravity',
        codex: 'Codex',
        openclaw: 'OpenClaw',
        opencode: 'OpenCode',
        hermes: 'Hermes',
        gemini: 'Gemini',
        pi: 'Pi'
    };
    return map[x] || x || 'Vibe';
};

export const cmdCodePlan = async ({ command, rawArgs, flags }) => {
    const head = String(command || '').trim();
    const commandText = [head, ...(Array.isArray(rawArgs) ? rawArgs.slice(1) : [])].join(' ').trim();
    if (!commandText) {
        printError('Usage: dsphere code-plan "<coding goal>"');
        printHint('Configure the planner under Technical Center → DSphere CLI → AI Model → Code Planner.');
        return;
    }
    const ws = new WsClient();
    const taskSessionId = `code-plan-${Date.now()}`;
    const guard = createShutdownGuard({ label: 'Stopping code-plan', silent: flags?.json });
    guard.register(() => { try { ws.socket?.terminate(); } catch { /* ignore */ } });
    try {
        const { commandEntries } = await import('../../commandRegistry.js');
        const cliHelpCatalog = buildCliPlannerHelpCatalogFromEntries(commandEntries);
        void recordSubInteraction({
            sessionId: taskSessionId, commandName: 'code-plan',
            category: 'automation_execution', status: 'running', goalKey: commandText,
            payload: { summary: `Code plan started: ${commandText.slice(0, 120)}`, event: { type: 'ai_interaction', stage: 'planner_start' } }
        }).catch(() => null);
        const result = await withLoading(
            'Code Planner',
            () => requestCodePlannerViaWs({
                wsRequest: (action, payload, timeoutMs) =>
                    requestThroughDoorkeeperIfEnabled(ws, action, payload, timeoutMs),
                userId: getSessionUserId(),
                commandText,
                cliHelpCatalog,
                workspaceDir: config.workspaceDir,
                taskSessionId,
                suppressInteractionLog: Boolean(flags?.json)
            }),
            { enabled: !flags?.json }
        );
        if (flags?.json) {
            printJson({
                commandText,
                cliHelpCatalogChars: cliHelpCatalog.length,
                ...result
            });
            return;
        }
        const mode = String(result?.plannerMode || '').trim().toLowerCase();
        const isVibe = mode === 'vibe_local';
        const isCodeAgent = mode === 'codeagent_local';
        const vr = result?.vibeRule && typeof result.vibeRule === 'object' ? result.vibeRule : null;
        const ca = result?.codeAgent && typeof result.codeAgent === 'object' ? result.codeAgent : null;
        const provider = isCodeAgent
            ? vibeTypeLabel(ca?.agentType)
            : isVibe
                ? vibeTypeLabel(vr?.type)
                : (String(result?.aiWorker?.provider || '').trim() || 'unknown');
        const modelName = isCodeAgent
            ? String(ca?.agentName || '').trim() || 'agent'
            : isVibe
                ? String(vr?.ruleName || '').trim() || 'rule'
                : (String(result?.aiWorker?.modelName || '').trim() || 'unknown');

        const modelBadge = `${provider}/${modelName}`;

        printSection(
            isCodeAgent ? 'Code Planner (Code Agent)' : isVibe ? 'Code Planner (Vibe Coding)' : 'Code Planner'
        );
        if (isCodeAgent) {
            console.log(`  ${c(GRAY, 'Server LLM skipped — assignment uses your Code Agent from Technical Center.')}\n`);
        } else if (isVibe) {
            console.log(`  ${c(GRAY, 'Server LLM skipped — assignment uses a Vibe Coding tool from Technical Center.')}\n`);
        }
        renderConversationBlock({
            speaker: 'You',
            model: modelBadge,
            labelColor: BR_CYAN,
            modelColor: BR_MAGENTA,
            borderColor: GRAY,
            bodyColor: WHITE,
            text: commandText
        });
        renderConversationBlock({
            speaker: isCodeAgent ? 'Agent Plan' : isVibe ? 'Vibe Plan' : 'AI Plan',
            model: modelBadge,
            labelColor: BR_GREEN,
            modelColor: BR_MAGENTA,
            borderColor: BR_GREEN,
            bodyColor: WHITE,
            text: String(result?.answer || 'No answer returned.')
        });
        renderConversationBlock({
            speaker: 'Reasoning',
            model: modelBadge,
            labelColor: BR_YELLOW,
            modelColor: BR_MAGENTA,
            borderColor: BR_YELLOW,
            bodyColor: GRAY,
            text: String(result?.reasoning || 'No reasoning returned.')
        });
        renderConversationBlock({
            speaker: 'Steps',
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
        void recordSubInteraction({
            sessionId: taskSessionId, commandName: 'code-plan',
            category: 'automation_execution', status: 'succeeded', goalKey: commandText,
            payload: { summary: `Code plan completed`, event: { type: 'ai_interaction', stage: 'planner_completed' } }
        }).catch(() => null);
    } catch (error) {
        if (flags?.json) {
            printJson({
                commandText,
                error: String(error?.message || 'Code planner failed')
            });
            return;
        }
        printError(`Code planner failed: ${String(error?.message || 'unknown error')}`);
        void recordSubInteraction({
            sessionId: taskSessionId, commandName: 'code-plan',
            category: 'automation_execution', status: 'failed', goalKey: commandText,
            payload: { summary: `Code plan failed: ${error?.message || 'unknown'}`, event: { type: 'ai_interaction', stage: 'planner_failed' } }
        }).catch(() => null);
        printHint('Configure Technical Center → DSphere CLI → AI Model → Code Planner, or run `dsphere help`.');
    } finally {
        guard.dispose();
        try { ws.socket?.close(1000, 'code-plan-done'); } catch { /* ignore */ }
        if (ws.closeTimer) clearTimeout(ws.closeTimer);
    }
};
