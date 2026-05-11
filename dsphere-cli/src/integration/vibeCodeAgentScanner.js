import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
import { createRequire } from 'module';

const SCAN_INTERVAL_MS = 5 * 60 * 1000;

const readCliPackageVersion = () => {
    try {
        const require = createRequire(import.meta.url);
        const pkg = require('../../package.json');
        return String(pkg?.version || '').trim();
    } catch {
        return '';
    }
};

const AGENT_SCAN_DEFINITIONS = Object.freeze([
    {
        agentType: 'claude_code',
        agentName: 'Claude Code',
        envKeys: ['DSPHERE_VIBE_AGENT_CLAUDE_PATH', 'MULTICA_CLAUDE_PATH'],
        defaultCommand: 'claude'
    },
    {
        agentType: 'codex',
        agentName: 'Codex',
        envKeys: ['DSPHERE_VIBE_AGENT_CODEX_PATH', 'MULTICA_CODEX_PATH'],
        defaultCommand: 'codex'
    },
    {
        agentType: 'antigravity',
        agentName: 'Antigravity',
        envKeys: ['DSPHERE_VIBE_AGENT_ANTIGRAVITY_PATH', 'MULTICA_ANTIGRAVITY_PATH'],
        defaultCommand: 'antigravity'
    },
    {
        agentType: 'openclaw',
        agentName: 'OpenClaw',
        envKeys: ['DSPHERE_VIBE_AGENT_OPENCLAW_PATH', 'MULTICA_OPENCLAW_PATH'],
        defaultCommand: 'openclaw'
    },
    {
        agentType: 'opencode',
        agentName: 'OpenCode',
        envKeys: ['DSPHERE_VIBE_AGENT_OPENCODE_PATH', 'MULTICA_OPENCODE_PATH'],
        defaultCommand: 'opencode'
    },
    {
        agentType: 'hermes',
        agentName: 'Hermes',
        envKeys: ['DSPHERE_VIBE_AGENT_HERMES_PATH', 'MULTICA_HERMES_PATH'],
        defaultCommand: 'hermes'
    },
    {
        agentType: 'gemini',
        agentName: 'Gemini',
        envKeys: ['DSPHERE_VIBE_AGENT_GEMINI_PATH', 'MULTICA_GEMINI_PATH'],
        defaultCommand: 'gemini'
    },
    {
        agentType: 'pi',
        agentName: 'Pi',
        envKeys: ['DSPHERE_VIBE_AGENT_PI_PATH', 'MULTICA_PI_PATH'],
        defaultCommand: 'pi'
    },
    {
        agentType: 'cursor',
        agentName: 'Cursor Agent',
        envKeys: ['DSPHERE_VIBE_AGENT_CURSOR_PATH', 'MULTICA_CURSOR_PATH'],
        commandCandidates: ['cursor-agent', 'cursor']
    }
]);

const resolveVibePlatform = () => {
    if (process.platform === 'darwin') return 'mac';
    if (process.platform === 'linux') return 'linux';
    return 'windows';
};

const pickEnv = (...keys) => {
    for (const key of keys) {
        const value = String(process.env[key] || '').trim();
        if (value) return value;
    }
    return '';
};

const fileExists = async (targetPath) => {
    if (!targetPath) return false;
    try {
        await fs.access(targetPath);
        return true;
    } catch {
        return false;
    }
};

const stripWrappingQuotes = (value) => {
    const text = String(value || '').trim();
    if (!text) return '';
    if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'"))) {
        return text.slice(1, -1).trim();
    }
    return text;
};

const runProbeCommand = (command, args = [], timeoutMs = 2500) => new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let settled = false;
    const finish = (payload) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(payload);
    };
    const child = spawn(command, args, {
        stdio: ['ignore', 'pipe', 'pipe'],
        shell: false,
        windowsHide: true
    });
    const timer = setTimeout(() => {
        try { child.kill('SIGKILL'); } catch { /* ignore */ }
        finish({ ok: false, stdout, stderr, error: 'timeout' });
    }, timeoutMs);
    child.stdout?.on('data', (chunk) => { stdout += String(chunk || ''); });
    child.stderr?.on('data', (chunk) => { stderr += String(chunk || ''); });
    child.once('error', (error) => finish({ ok: false, stdout, stderr, error: String(error?.message || error) }));
    child.once('close', (code) => finish({ ok: Number(code) === 0, code: Number(code || 0), stdout, stderr }));
});

const resolveExecutableOnPath = async (command) => {
    const cmd = stripWrappingQuotes(command);
    if (!cmd) return '';
    const hasPathHints = cmd.includes('/') || cmd.includes('\\') || cmd.startsWith('.');
    if (hasPathHints) {
        const maybeAbs = path.isAbsolute(cmd) ? cmd : path.resolve(process.cwd(), cmd);
        return (await fileExists(maybeAbs)) ? maybeAbs : '';
    }

    if (process.platform === 'win32') {
        const probes = [
            () => runProbeCommand('where.exe', [cmd]),
            () => runProbeCommand('cmd.exe', ['/d', '/s', '/c', `where ${cmd}`])
        ];
        for (const runProbe of probes) {
            const probe = await runProbe();
            const lines = String(probe.stdout || '')
                .split(/\r?\n/)
                .map((line) => line.trim())
                .filter(Boolean)
                .filter((line) => !/^info:\s+/i.test(line));
            const found = lines.find(Boolean);
            if (found) return found;
        }

        const pathDirs = String(process.env.PATH || '')
            .split(';')
            .map((dir) => dir.trim())
            .filter(Boolean);
        const knownDirs = [
            process.env.APPDATA ? path.join(process.env.APPDATA, 'npm') : '',
            process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Programs', 'Antigravity', 'bin') : '',
            process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'cursor-agent') : '',
            process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Programs', 'cursor', 'resources', 'app', 'bin') : '',
            process.env.ProgramFiles ? path.join(process.env.ProgramFiles, 'cursor', 'resources', 'app', 'bin') : '',
            process.env.ProgramFiles ? path.join(process.env.ProgramFiles, 'cursor') : '',
            process.env['ProgramFiles(x86)'] ? path.join(process.env['ProgramFiles(x86)'], 'cursor', 'resources', 'app', 'bin') : ''
        ].filter(Boolean);
        const dirSet = new Set([...pathDirs, ...knownDirs]);
        const extCandidates = ['', '.cmd', '.exe', '.bat', '.ps1'];
        const hasExt = /\.[a-z0-9]+$/i.test(cmd);
        const baseCandidates = hasExt ? [cmd] : extCandidates.map((ext) => `${cmd}${ext}`);
        for (const dir of dirSet) {
            for (const baseName of baseCandidates) {
                const full = path.join(dir, baseName);
                // eslint-disable-next-line no-await-in-loop
                if (await fileExists(full)) return full;
            }
        }
        return '';
    }

    const probe = await runProbeCommand('which', [cmd]);
    if (!probe.ok) return '';
    const firstLine = String(probe.stdout || '')
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find(Boolean);
    return firstLine || '';
};

const scanSingleAgent = async (definition) => {
    const envCommand = pickEnv(...definition.envKeys);
    const candidateCommands = envCommand
        ? [envCommand]
        : (Array.isArray(definition.commandCandidates) && definition.commandCandidates.length > 0
            ? definition.commandCandidates
            : [definition.defaultCommand]);
    for (const commandCandidate of candidateCommands) {
        // eslint-disable-next-line no-await-in-loop
        const resolvedCliPath = await resolveExecutableOnPath(commandCandidate);
        if (!resolvedCliPath) continue;
        const isAbsolutePath = path.isAbsolute(resolvedCliPath);
        return {
            agentType: definition.agentType,
            agentName: definition.agentName,
            agentPath: isAbsolutePath ? path.dirname(resolvedCliPath) : '',
            agentCliPath: resolvedCliPath
        };
    }
    return null;
};

const collectPrimaryMacAddress = () => {
    try {
        const interfaces = os.networkInterfaces();
        const candidates = [];
        for (const [ifaceName, addrs] of Object.entries(interfaces)) {
            if (!Array.isArray(addrs)) continue;
            for (const addr of addrs) {
                const mac = String(addr?.mac || '').trim();
                if (!mac || mac === '00:00:00:00:00:00') continue;
                // Prefer physical (non-loopback, non-virtual) interfaces
                const isLoopback = addr.internal === true || ifaceName.toLowerCase().startsWith('lo');
                if (!isLoopback) candidates.push(mac);
            }
        }
        return candidates[0] || '';
    } catch {
        return '';
    }
};

const collectHostMeta = () => {
    const hostname = os.hostname() || '';
    const cliVersion = readCliPackageVersion();
    const macAddress = collectPrimaryMacAddress();
    return {
        hostname,
        cliVersion,
        runtimeMode: 'local',
        deviceName: hostname,
        deviceVersion: cliVersion ? `${cliVersion}` : '',
        daemonId: hostname,
        macAddress,
    };
};

const probeAgentVersion = async (cliPath) => {
    if (!cliPath) return '';
    try {
        const result = await runProbeCommand(cliPath, ['--version'], 3000);
        if (!result.ok) return '';
        const firstLine = String(result.stdout || '').split(/\r?\n/).map((l) => l.trim()).find(Boolean);
        return firstLine || '';
    } catch {
        return '';
    }
};

export const scanInstalledVibeCodeAgents = async () => {
    const results = await Promise.all(AGENT_SCAN_DEFINITIONS.map(scanSingleAgent));
    const detected = results.filter(Boolean);
    const hostMeta = collectHostMeta();
    const nowIso = new Date().toISOString();

    const enriched = await Promise.all(
        detected.map(async (agent) => {
            let agentVersion = '';
            try {
                agentVersion = await probeAgentVersion(agent.agentCliPath);
            } catch { /* best-effort */ }

            return {
                ...agent,
                runtimeMode: hostMeta.runtimeMode,
                status: 'online',
                lastSeenAt: nowIso,
                deviceName: hostMeta.deviceName,
                deviceVersion: hostMeta.deviceVersion,
                daemonId: hostMeta.daemonId,
                cliVersion: hostMeta.cliVersion,
                cliVersionLatest: '',
                metadata: {
                    cli_version: hostMeta.cliVersion,
                    launched_by: '',
                    version: hostMeta.deviceVersion,
                    machineName: hostMeta.hostname,
                    macAddress: hostMeta.macAddress,
                    ...(agentVersion ? { agent_version: agentVersion } : {}),
                },
            };
        })
    );

    return {
        platform: resolveVibePlatform(),
        agents: enriched
    };
};

export const syncInstalledVibeCodeAgents = async ({ apiClient, userId, onLog } = {}) => {
    if (!apiClient || typeof apiClient.syncDetectedVibeCodeAgents !== 'function') {
        throw new Error('apiClient.syncDetectedVibeCodeAgents is required');
    }
    const actorId = String(userId || '').trim();
    if (!actorId) {
        return { skipped: true, reason: 'missing_user_id' };
    }
    const scan = await scanInstalledVibeCodeAgents();
    const payload = {
        userId: actorId,
        platform: scan.platform,
        agents: scan.agents
    };
    const result = await apiClient.syncDetectedVibeCodeAgents(payload);
    if (typeof onLog === 'function') {
        onLog(`[Runner] Vibe code agent sync: platform=${scan.platform} detected=${scan.agents.length}`);
    }
    return {
        skipped: false,
        platform: scan.platform,
        detectedCount: scan.agents.length,
        result
    };
};

export const VIBE_CODE_AGENT_SCAN_INTERVAL_MS = SCAN_INTERVAL_MS;
