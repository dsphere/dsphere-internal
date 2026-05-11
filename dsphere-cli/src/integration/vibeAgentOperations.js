import { spawn } from 'child_process';
import path from 'path';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const waitForChildLaunch = (child, timeoutMs = 1600) => new Promise((resolve) => {
    let settled = false;
    let stdout = '';
    let stderr = '';
    const finish = (payload) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(payload);
    };
    const timer = setTimeout(() => finish({ ok: true, stdout, stderr }), timeoutMs);
    child.stdout?.on('data', (chunk) => { stdout += String(chunk || ''); });
    child.stderr?.on('data', (chunk) => { stderr += String(chunk || ''); });
    child.once('error', (error) => finish({ ok: false, error: String(error?.message || error), stdout, stderr }));
    child.once('exit', (code, signal) => {
        if (code && Number(code) !== 0) {
            finish({
                ok: false,
                error: `command exited early with code=${code} signal=${signal || 'none'}`,
                stdout,
                stderr
            });
            return;
        }
        finish({ ok: true, stdout, stderr });
    });
});

const isPidAlive = (pid) => {
    const num = Number(pid || 0);
    if (!Number.isFinite(num) || num <= 0) return false;
    try {
        process.kill(num, 0);
        return true;
    } catch {
        return false;
    }
};

const normalizeAgentType = (value) => String(value || '').trim().toLowerCase();

const AGENT_ENV_TYPE_MAP = Object.freeze({
    claude_code: 'CLAUDE',
    codex: 'CODEX',
    openclaw: 'OPENCLAW',
    opencode: 'OPENCODE',
    hermes: 'HERMES',
    gemini: 'GEMINI',
    pi: 'PI',
    antigravity: 'ANTIGRAVITY',
    cursor: 'CURSOR'
});

const FALLBACK_COMMANDS_BY_TYPE = Object.freeze({
    claude_code: ['claude'],
    codex: ['codex'],
    openclaw: ['openclaw'],
    opencode: ['opencode'],
    hermes: ['hermes'],
    gemini: ['gemini'],
    pi: ['pi'],
    antigravity: ['antigravity'],
    cursor: ['cursor-agent', 'cursor']
});

const resolveAgentCommandCandidates = (agentType, detectedAgent) => {
    const normalizedType = normalizeAgentType(agentType);
    const envType = AGENT_ENV_TYPE_MAP[normalizedType];
    const envOverride = envType
        ? String(process.env[`DSPHERE_RDTASK_AGENT_${envType}_COMMAND`] || '').trim()
        : '';
    const detectedPath = String(detectedAgent?.agentCliPath || '').trim();
    const candidates = [
        envOverride,
        detectedPath,
        ...(FALLBACK_COMMANDS_BY_TYPE[normalizedType] || [])
    ].filter(Boolean);
    return Array.from(new Set(candidates));
};

const resolveArgVariants = (agentType, promptText) => {
    const t = normalizeAgentType(agentType);
    if (t === 'claude_code') {
        return [
            ['-p', promptText]
        ];
    }
    if (t === 'codex') {
        return [
            ['exec', promptText],
            [promptText]
        ];
    }
    if (t === 'openclaw') {
        return [
            ['agent', '--local', '--json', '--message', promptText],
            ['agent', '--message', promptText]
        ];
    }
    if (t === 'opencode') {
        return [
            ['run', '--format', 'json', promptText],
            ['run', promptText]
        ];
    }
    if (t === 'hermes') {
        return [
            [promptText]
        ];
    }
    if (t === 'gemini') {
        return [
            ['-p', promptText, '--yolo', '-o', 'stream-json'],
            ['-p', promptText]
        ];
    }
    if (t === 'pi') {
        return [
            ['-p', '--mode', 'json', '--tools', 'read,bash,edit,write,grep,find,ls', promptText],
            ['-p', promptText]
        ];
    }
    if (t === 'antigravity') {
        return [
            [promptText]
        ];
    }
    return [[promptText]];
};

const clip = (value, max = 220) => {
    const text = String(value || '').trim();
    if (!text) return '';
    return text.length > max ? `${text.slice(0, max)}...` : text;
};

const readPreferredAgentType = (task = {}) => {
    const fromTask = normalizeAgentType(
        task?.agentType
        || task?.agent_type
        || task?.vibeAgentType
        || task?.vibe_agent_type
        || task?.ideType
        || task?.ide_type
    );
    if (fromTask) return fromTask;
    return normalizeAgentType(
        process.env.DSPHERE_RDTASK_AGENT_TYPE
        || process.env.CLI_RUNNER_RDTASK_AGENT_TYPE
    );
};

const normalizeDetectedAgentRows = (rows) => {
    if (!Array.isArray(rows)) return [];
    return rows
        .map((row) => ({
            agentType: normalizeAgentType(row?.agentType || row?.agent_type),
            agentCliPath: String(row?.agentCliPath || row?.agent_cli_path || '').trim()
        }))
        .filter((row) => row.agentType);
};

/**
 * Resolve RDTASK launch target agent.
 * Default remains cursor for backward compatibility.
 */
export const resolvePreferredRdtaskAgent = ({ task, detectedAgents }) => {
    const normalizedRows = normalizeDetectedAgentRows(detectedAgents);
    const byType = new Map();
    for (const row of normalizedRows) {
        if (!byType.has(row.agentType)) byType.set(row.agentType, row);
    }
    const preferred = readPreferredAgentType(task);
    if (preferred && byType.has(preferred)) {
        return {
            agentType: preferred,
            detectedAgent: byType.get(preferred),
            wantedAgentType: preferred,
            usedFallback: false
        };
    }
    const fallbackOrder = [
        'cursor',
        'claude_code',
        'codex',
        'openclaw',
        'opencode',
        'hermes',
        'gemini',
        'pi',
        'antigravity'
    ];
    for (const type of fallbackOrder) {
        if (byType.has(type)) {
            return {
                agentType: type,
                detectedAgent: byType.get(type),
                wantedAgentType: preferred || null,
                usedFallback: Boolean(preferred && preferred !== type)
            };
        }
    }
    return {
        agentType: preferred || 'cursor',
        detectedAgent: null,
        wantedAgentType: preferred || null,
        usedFallback: Boolean(preferred)
    };
};

export const launchVibeAgentBuiltin = async ({
    agentType,
    detectedAgent,
    localProject,
    promptText,
    taskFilePath,
    task
}) => {
    const cwd = String(localProject?.projectPath || '').trim();
    if (!cwd) throw new Error('Local project path is required');
    const normalizedType = normalizeAgentType(agentType);
    const transportPrompt = String(promptText || '').trim();
    const commandCandidates = resolveAgentCommandCandidates(normalizedType, detectedAgent);
    const argVariants = resolveArgVariants(normalizedType, transportPrompt);
    const commonEnv = {
        ...process.env,
        RDTASK_PROMPT: transportPrompt,
        RDTASK_FILE_PATH: String(taskFilePath || ''),
        RDTASK_ID: String(task?.id || ''),
        RDTASK_TITLE: String(task?.title || ''),
        RDTASK_PRODUCT_LINE: String(localProject?.productLine || ''),
        RDTASK_PROJECT_NAME: String(localProject?.projectName || ''),
        RDTASK_PROJECT_PATH: String(localProject?.projectPath || ''),
        RDTASK_SYSTEM_TYPE: String(localProject?.systemType || ''),
        RDTASK_AGENT_TYPE: normalizedType
    };
    const errors = [];
    for (const commandCandidate of commandCandidates) {
        for (const args of argVariants) {
            const child = spawn(commandCandidate, args, {
                cwd,
                detached: true,
                shell: process.platform === 'win32',
                windowsHide: false,
                stdio: ['ignore', 'pipe', 'pipe'],
                env: commonEnv
            });
            // eslint-disable-next-line no-await-in-loop
            const result = await waitForChildLaunch(child, 1800);
            if (!result.ok) {
                errors.push(`${commandCandidate}: ${result.error || 'failed'} ${clip(result.stderr)}`);
                continue;
            }
            // eslint-disable-next-line no-await-in-loop
            await sleep(700);
            if (!isPidAlive(child.pid)) {
                errors.push(`${commandCandidate}: process exited immediately ${clip(result.stderr || result.stdout)}`);
                continue;
            }
            child.unref();
            return {
                started: true,
                pid: child.pid || null,
                command: `${commandCandidate} ${args.map((a) => JSON.stringify(String(a))).join(' ')}`.trim(),
                agentType: normalizedType
            };
        }
    }
    throw new Error(
        `Agent CLI not installed or launch failed for ${normalizedType}. `
        + `Tried: ${errors.join(' | ')}`
    );
};
