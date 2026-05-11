import path from 'node:path';
import { launchVibeAgentBuiltin } from '../../../integration/vibeAgentOperations.js';
import {
    printJson,
    printError,
    printHint,
    printSection,
    printKv,
    c,
    WHITE,
    GRAY,
    BR_GREEN
} from '../../commandHandlers.js';

const normalize = (value) => String(value || '').trim();

export const cmdVibeAgentOpen = async ({ flags }) => {
    const agentType = normalize(flags?.['agent-type'] || flags?.agentType);
    const workspacePath = normalize(flags?.workspace || flags?.['workspace-path'] || flags?.workspacePath || process.cwd());
    const agentCliPath = normalize(flags?.['agent-cli-path'] || flags?.agentCliPath);
    const label = normalize(flags?.label || flags?.name || flags?.['agent-name']) || agentType || 'agent';
    const platform = normalize(flags?.platform || flags?.os);

    if (!agentType) {
        printError('Missing --agent-type');
        printHint('Usage: dsphere vibe-agent-open --agent-type <type> --workspace <path> [--agent-cli-path <path>]');
        process.exitCode = 1;
        return;
    }
    if (!workspacePath) {
        printError('Missing --workspace');
        process.exitCode = 1;
        return;
    }

    try {
        const launch = await launchVibeAgentBuiltin({
            agentType,
            detectedAgent: {
                agentCliPath
            },
            localProject: {
                projectPath: workspacePath,
                projectName: label || path.basename(workspacePath) || 'workspace',
                productLine: 'vibe'
            },
            promptText: `Open ${label} and stay idle. Do not run extra tasks.`,
            taskFilePath: '',
            task: {
                id: `vibe-open-${Date.now()}`,
                title: `Open ${label}`,
                platform
            }
        });

        const payload = {
            ok: Boolean(launch?.started),
            started: Boolean(launch?.started),
            pid: launch?.pid || null,
            command: launch?.command || null,
            agentType
        };
        if (flags?.json) {
            printJson(payload);
            return;
        }
        printSection('Vibe Agent Open');
        printKv('Status', payload.started ? c(BR_GREEN, 'launched') : c(GRAY, 'not started'));
        printKv('Agent', c(WHITE, agentType));
        if (payload.pid) printKv('PID', c(WHITE, String(payload.pid)));
        if (payload.command) printKv('Command', c(GRAY, payload.command));
        console.log('');
    } catch (error) {
        if (flags?.json) {
            printJson({
                ok: false,
                error: String(error?.message || error || 'vibe_agent_open_failed'),
                agentType,
                workspacePath
            });
            return;
        }
        printError(`Failed to open vibe agent: ${String(error?.message || error || 'unknown error')}`);
        process.exitCode = 1;
    }
};
