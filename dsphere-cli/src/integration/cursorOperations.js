import fs from 'fs/promises';
import { spawn } from 'child_process';
import path from 'path';
import os from 'os';
import { ensureDir, sanitizeFileSegment } from '../queues/taskQueue.js';

const waitForChildLaunch = (child, timeoutMs = 1500) => new Promise((resolve) => {
    let settled = false;
    let stdout = '';
    let stderr = '';
    const done = (result) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(result);
    };
    const timer = setTimeout(() => done({ ok: true }), timeoutMs);
    child.stdout?.on('data', (chunk) => { stdout += String(chunk || ''); });
    child.stderr?.on('data', (chunk) => { stderr += String(chunk || ''); });
    child.once('error', (error) => done({ ok: false, error: error?.message || String(error), stdout, stderr }));
    child.once('exit', (code, signal) => {
        if (code && Number(code) !== 0) {
            const stderrText = String(stderr || '').trim();
            const hint = stderrText ? ` stderr=${stderrText.slice(0, 300)}` : '';
            done({ ok: false, error: `command exited early with code=${code} signal=${signal || 'none'}${hint}`, stdout, stderr });
            return;
        }
        done({ ok: true, stdout, stderr });
    });
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const isPidAlive = (pid) => {
    const numericPid = Number(pid || 0);
    if (!Number.isFinite(numericPid) || numericPid <= 0) return false;
    try {
        process.kill(numericPid, 0);
        return true;
    } catch {
        return false;
    }
};

const AGENT_CLI_UNAVAILABLE_ERROR = 'Agent CLI not installed; prompt handoff unavailable';
const pickEnv = (...keys) => {
    for (const key of keys) {
        const value = String(process.env[key] || '').trim();
        if (value) return value;
    }
    return '';
};

const buildWellKnownAbsolutePaths = () => {
    const candidates = [];
    if (process.platform === 'win32') {
        const localAppData = process.env.LOCALAPPDATA
            || path.join(process.env.USERPROFILE || '', 'AppData', 'Local');
        const standaloneDir = path.join(localAppData, 'cursor-agent');
        candidates.push(
            path.join(standaloneDir, 'cursor-agent.cmd'),
            path.join(standaloneDir, 'cursor-agent.exe'),
            path.join(standaloneDir, 'cursor-agent'),
            path.join(standaloneDir, 'agent.cmd'),
            path.join(standaloneDir, 'agent.exe'),
            path.join(standaloneDir, 'agent')
        );
        for (const variant of ['cursor', 'Cursor']) {
            const binDir = path.join(localAppData, 'Programs', variant, 'resources', 'app', 'bin');
            candidates.push(
                path.join(binDir, 'cursor-agent.cmd'),
                path.join(binDir, 'cursor-agent.exe'),
                path.join(binDir, 'cursor-agent')
            );
        }
    } else if (process.platform === 'darwin') {
        const appBin = '/Applications/Cursor.app/Contents/Resources/app/bin';
        candidates.push(path.join(appBin, 'cursor-agent'));
        const home = process.env.HOME || '';
        if (home) {
            const userAppBin = path.join(home, 'Applications', 'Cursor.app', 'Contents', 'Resources', 'app', 'bin');
            candidates.push(path.join(userAppBin, 'cursor-agent'));
            candidates.push(path.join(home, '.local', 'bin', 'cursor-agent'));
        }
    } else if (process.platform === 'linux') {
        const home = process.env.HOME || '';
        if (home) {
            candidates.push(path.join(home, '.local', 'bin', 'cursor-agent'));
        }
        candidates.push('/usr/local/bin/cursor-agent');
    }
    return candidates;
};

const buildCursorAgentCommandCandidates = () => {
    const envCommand = pickEnv('CLI_RUNNER_CURSOR_AGENT_COMMAND', 'QA_RUNNER_CURSOR_AGENT_COMMAND');
    const base = [
        envCommand,
        ...buildWellKnownAbsolutePaths(),
        'cursor-agent',
        'cursor-agent.cmd',
        'cursor-agent.exe',
        'agent',
        'agent.cmd',
        'agent.exe'
    ].filter(Boolean);
    return Array.from(new Set(base));
};

const formatLaunchCommand = (command, args = []) => [String(command || ''), ...args.map((item) => JSON.stringify(String(item ?? '')))].join(' ');

const clipLogText = (value, max = 300) => {
    const text = String(value || '').trim();
    if (!text) return '';
    return text.length > max ? `${text.slice(0, max)}...` : text;
};

const fileExists = async (targetPath) => {
    try {
        await fs.access(targetPath);
        return true;
    } catch {
        return false;
    }
};

const launchCursorAgentInTerminalOnMac = async (cursorAgentPath, cwd, promptText) => {
    const tmpDir = os.tmpdir();
    const prefix = `rdtask-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const promptPath = path.join(tmpDir, `${prefix}-prompt.txt`);
    const scriptPath = path.join(tmpDir, `${prefix}.command`);
    try {
        await fs.writeFile(promptPath, promptText, 'utf8');
        const promptPathEscaped = promptPath.replace(/'/g, "'\"'\"'");
        const cwdEscaped = cwd.replace(/'/g, "'\"'\"'");
        const agentEscaped = cursorAgentPath.replace(/'/g, "'\"'\"'");
        const isDirectAgent = path.basename(cursorAgentPath).startsWith('cursor-agent');
        const agentPrefix = isDirectAgent ? '' : 'agent ';
        const scriptContent = `#!/bin/bash
# RDTASK handoff: run cursor-agent in Terminal so the console is visible
export RDTASK_PROMPT="$(cat '${promptPathEscaped}')"
cd '${cwdEscaped}' || exit 1
echo "[RDTASK] workspace: ${cwdEscaped}"
echo "[RDTASK] agent: ${agentEscaped}"
echo "[RDTASK] starting cursor-agent..."
echo ""
'${agentEscaped}' ${agentPrefix}--print --trust --workspace '${cwdEscaped}' "$RDTASK_PROMPT" 2>&1
echo ""
echo "[RDTASK] cursor-agent finished (exit code: $?). Press Enter to close."
read -r
`;
        await fs.writeFile(scriptPath, scriptContent, 'utf8');
        await fs.chmod(scriptPath, 0o755);
        const open = spawn('open', ['-a', 'Terminal.app', scriptPath], {
            detached: true,
            stdio: 'ignore',
            env: process.env
        });
        open.unref();
        return { started: true };
    } catch (err) {
        const msg = err?.message || String(err);
        try {
            await fs.unlink(promptPath).catch(() => {});
            await fs.unlink(scriptPath).catch(() => {});
        } catch {}
        return { started: false, error: msg };
    }
};

const persistPromptHandoffFile = async ({ projectPath, task, promptText }) => {
    const baseProjectPath = String(projectPath || '').trim();
    if (!baseProjectPath) throw new Error('projectPath is required for prompt handoff');
    const handoffDir = path.join(baseProjectPath, '.dsphere', '.coding', '.prompt-handoff');
    await ensureDir(handoffDir);
    const taskId = sanitizeFileSegment(task?.id || 'task');
    const ts = Date.now();
    const filePath = path.join(handoffDir, `${ts}_${taskId}_prompt.txt`);
    await fs.writeFile(filePath, String(promptText || ''), 'utf8');
    return filePath;
};

const getCurrentSystemType = () => {
    const p = process.platform;
    if (p === 'darwin') return 'macos';
    if (p === 'win32') return 'windows';
    return 'linux';
};

export const applyCursorCommandTemplate = (template, task, taskFilePath, prompt) => String(template || '')
    .replaceAll('{prompt}', String(prompt || ''))
    .replaceAll('{taskFile}', String(taskFilePath || ''))
    .replaceAll('{taskId}', String(task?.id || ''))
    .replaceAll('{taskTitle}', String(task?.title || ''))
    .replaceAll('{sourceProjectName}', '')
    .replaceAll('{sourceProjectFilePath}', '');

export const resolveCursorCommandTemplate = (systemType, cursorCommandOverride, cursorCliPathOverride) => {
    const override = String(cursorCommandOverride || '').trim();
    if (override) return override;
    const localProjectCliPath = String(cursorCliPathOverride || '').trim();
    if (localProjectCliPath) return localProjectCliPath;
    const current = getCurrentSystemType();
    const scoped = current === 'macos'
        ? pickEnv('CLI_RUNNER_CURSOR_CLI_COMMAND_MACOS', 'QA_RUNNER_CURSOR_CLI_COMMAND_MACOS')
        : current === 'windows'
            ? pickEnv('CLI_RUNNER_CURSOR_CLI_COMMAND_WINDOWS', 'QA_RUNNER_CURSOR_CLI_COMMAND_WINDOWS')
            : pickEnv('CLI_RUNNER_CURSOR_CLI_COMMAND_LINUX', 'QA_RUNNER_CURSOR_CLI_COMMAND_LINUX');
    if (scoped) return scoped;
    return pickEnv('CLI_RUNNER_CURSOR_CLI_COMMAND', 'QA_RUNNER_CURSOR_CLI_COMMAND');
};

export const applyCursorCommandRuntimeValues = (command, localProject, userId) => String(command || '')
    .replaceAll('{projectPath}', String(localProject?.projectPath || ''))
    .replaceAll('{projectName}', String(localProject?.projectName || ''))
    .replaceAll('{productLine}', String(localProject?.productLine || ''))
    .replaceAll('{systemType}', String(localProject?.systemType || ''))
    .replaceAll('{userId}', String(userId || ''));

export const startCursorBuiltin = async (localProject, prompt, taskFilePath, task, options = {}) => {
    const cwd = String(localProject?.projectPath || '').trim();
    if (!cwd) throw new Error('Local project path is required');
    const forcedCursorAgentPath = String(options?.forcedCursorAgentPath || '').trim();
    const promptText = String(prompt || '');
    const promptFilePath = await persistPromptHandoffFile({
        projectPath: cwd,
        task,
        promptText
    });
    const promptTransportText = `Read full task prompt from file: ${promptFilePath}. Then follow that file as the primary instruction source and execute it exactly.`;
    const baseEnv = { ...process.env };
    if (process.platform === 'darwin' || process.platform === 'linux') {
        const home = process.env.HOME || '';
        const extra = ['/usr/local/bin', '/usr/bin', '/bin'].filter(Boolean);
        if (home) extra.push(path.join(home, '.local', 'bin'));
        const existingPath = baseEnv.PATH || baseEnv.Path || '';
        baseEnv.PATH = [...extra, existingPath].filter(Boolean).join(path.delimiter);
    }
    const commonEnv = {
        ...baseEnv,
        RDTASK_PROMPT: promptText,
        RDTASK_PROMPT_FILE: promptFilePath,
        RDTASK_FILE_PATH: String(taskFilePath || ''),
        RDTASK_ID: String(task?.id || ''),
        RDTASK_TITLE: String(task?.title || ''),
        RDTASK_PRODUCT_LINE: String(localProject?.productLine || ''),
        RDTASK_PROJECT_NAME: String(localProject?.projectName || ''),
        RDTASK_PROJECT_PATH: String(localProject?.projectPath || ''),
        RDTASK_SYSTEM_TYPE: String(localProject?.systemType || '')
    };
    const argVariants = [
        ['agent', '--print', '--trust', '--workspace', cwd, promptTransportText]
    ];
    let commandCandidates = forcedCursorAgentPath
        ? [forcedCursorAgentPath]
        : buildCursorAgentCommandCandidates();
    if (process.platform === 'win32') {
        console.log('[rdtask] launch env (windows):', {
            cwd,
            LOCALAPPDATA: String(process.env.LOCALAPPDATA || ''),
            USERPROFILE: String(process.env.USERPROFILE || ''),
            PATH_preview: clipLogText(process.env.PATH, 500)
        });
        if (forcedCursorAgentPath) {
            if (!path.isAbsolute(forcedCursorAgentPath)) {
                throw new Error(`Configured Cursor CLI path must be absolute: ${forcedCursorAgentPath}`);
            }
            const forcedPathExists = await fileExists(forcedCursorAgentPath);
            if (!forcedPathExists) {
                throw new Error(`Configured Cursor CLI path not found: ${forcedCursorAgentPath}`);
            }
            commandCandidates = [forcedCursorAgentPath];
        } else {
            const absoluteCmdCandidates = commandCandidates
                .filter((candidate) => path.isAbsolute(candidate) && candidate.toLowerCase().endsWith('.cmd'));
            const existingAbsoluteCmdCandidates = [];
            for (const candidate of absoluteCmdCandidates) {
                if (await fileExists(candidate)) existingAbsoluteCmdCandidates.push(candidate);
            }
            console.log('[rdtask] absolute .cmd candidates (windows):', absoluteCmdCandidates);
            console.log('[rdtask] existing absolute .cmd candidates (windows):', existingAbsoluteCmdCandidates);
            if (existingAbsoluteCmdCandidates.length <= 0) {
                throw new Error('Agent CLI .cmd not found at known absolute paths. Configure CLI_RUNNER_CURSOR_AGENT_COMMAND with an absolute .cmd path.');
            }
            commandCandidates = Array.from(new Set(existingAbsoluteCmdCandidates));
        }
    } else if (process.platform === 'darwin' || process.platform === 'linux') {
        const plat = process.platform === 'darwin' ? 'macos' : 'linux';
        console.log(`[rdtask] launch env (${plat}):`, {
            cwd,
            HOME: String(process.env.HOME || ''),
            PATH_preview: clipLogText(process.env.PATH, 500)
        });
        if (forcedCursorAgentPath) {
            if (!path.isAbsolute(forcedCursorAgentPath)) {
                throw new Error(`Configured Cursor CLI path must be absolute: ${forcedCursorAgentPath}`);
            }
            const forcedPathExists = await fileExists(forcedCursorAgentPath);
            if (!forcedPathExists) {
                throw new Error(`Configured Cursor CLI path not found: ${forcedCursorAgentPath}`);
            }
            commandCandidates = [forcedCursorAgentPath];
        } else {
            const absoluteCandidates = commandCandidates.filter(
                (c) => path.isAbsolute(c) && !/\.(cmd|exe)$/i.test(c)
            );
            const existingAbsolute = [];
            for (const candidate of absoluteCandidates) {
                if (await fileExists(candidate)) existingAbsolute.push(candidate);
            }
            console.log(`[rdtask] absolute binary candidates (${plat}):`, absoluteCandidates);
            console.log(`[rdtask] existing absolute candidates (${plat}):`, existingAbsolute);
            if (existingAbsolute.length > 0) {
                commandCandidates = [...new Set(existingAbsolute), 'cursor-agent'];
            }
        }
    }
    if (process.platform === 'darwin') {
        const firstAbsolute = commandCandidates.find((c) => path.isAbsolute(c) && !/\.(cmd|exe)$/i.test(c));
        if (firstAbsolute && (await fileExists(firstAbsolute))) {
            const terminalResult = await launchCursorAgentInTerminalOnMac(
                firstAbsolute,
                cwd,
                promptText
            );
            if (terminalResult.started) {
                console.log('[rdtask] launched cursor-agent in Terminal.app (macOS):', firstAbsolute);
                return {
                    started: true,
                    pid: null,
                    command: `${firstAbsolute} --workspace ${cwd} agent <prompt>`,
                    localProject,
                    launchedInTerminal: true,
                    promptFilePath
                };
            }
            console.log('[rdtask] Terminal.app launch failed, falling back to direct spawn:', terminalResult.error || '');
        }
    }
    let child = null;
    let selectedArgs = null;
    let selectedCommand = null;
    const errors = [];
    for (const commandCandidate of commandCandidates) {
        for (const args of argVariants) {
            console.log('[rdtask] cursor-agent launch attempt (builtin):', formatLaunchCommand(commandCandidate, args));
            const candidate = process.platform === 'win32'
                ? spawn(commandCandidate, args, {
                    cwd,
                    stdio: ['ignore', 'pipe', 'pipe'],
                    detached: true,
                    shell: true,
                    env: commonEnv,
                    windowsHide: false
                })
                : spawn(commandCandidate, args, {
                    cwd,
                    stdio: ['ignore', 'pipe', 'pipe'],
                    detached: true,
                    shell: false,
                    env: commonEnv
                });
            const result = await waitForChildLaunch(candidate, 1800);
            if (result.ok) {
                await sleep(800);
                if (!isPidAlive(candidate.pid)) {
                    const stderrHint = clipLogText([result.stdout, result.stderr].filter(Boolean).join('\n'));
                    errors.push(`${commandCandidate} => process exited shortly after start${stderrHint ? ` (output: ${stderrHint})` : ''}`);
                    continue;
                }
                child = candidate;
                selectedCommand = commandCandidate;
                selectedArgs = args;
                break;
            }
            const stdoutHint = clipLogText(result.stdout);
            const stderrHint = clipLogText(result.stderr);
            const streamHint = [
                stdoutHint ? `stdout=${stdoutHint}` : '',
                stderrHint ? `stderr=${stderrHint}` : ''
            ].filter(Boolean).join(' ');
            errors.push(`${commandCandidate} => ${result.error || 'failed'}${streamHint ? ` ${streamHint}` : ''}`);
        }
        if (child) break;
    }
    if (!child) {
        throw new Error(`${AGENT_CLI_UNAVAILABLE_ERROR}. Tried: ${errors.join(' | ')}`.trim());
    }
    child.unref();
    return {
        started: true,
        pid: child.pid || null,
        command: selectedCommand || `cursor-agent ${selectedArgs?.join(' ') || '-p <prompt>'}`,
        localProject,
        promptFilePath
    };
};

/**
 * Focus an existing Cursor window on the workspace, or open the folder in Cursor.
 * Tries `cursor -r <path>` first (reuse window), then plain `cursor <path>`, then `open -a Cursor` (macOS).
 *
 * @param {string} projectPath Absolute workspace directory.
 * @param {{ reuse?: boolean }} [options] When reuse is true (default), prefer `-r` / reuse semantics.
 * @returns {Promise<{ ok: boolean, method?: string, reason?: string }>}
 */
export const focusOrOpenCursorWorkspace = async (projectPath, options = {}) => {
    const cwd = String(projectPath || '').trim();
    if (!cwd) return { ok: false, reason: 'empty_path' };
    const reuse = options.reuse !== false;

    const tryDetach = (command, args, shell = false) => new Promise((resolve) => {
        try {
            const child = spawn(command, args, {
                detached: true,
                stdio: 'ignore',
                shell,
                ...(process.platform === 'win32' ? { windowsHide: true } : {})
            });
            child.once('error', () => resolve(false));
            child.unref();
            resolve(true);
        } catch {
            resolve(false);
        }
    });

    const darwinBins = () => {
        const home = process.env.HOME || '';
        const list = [
            '/Applications/Cursor.app/Contents/Resources/app/bin/cursor'
        ];
        if (home) {
            list.push(path.join(home, 'Applications', 'Cursor.app', 'Contents', 'Resources', 'app', 'bin', 'cursor'));
        }
        return list;
    };

    /** @type {Array<[string, string[], boolean]>} */
    const attempts = [];
    if (process.platform === 'darwin') {
        for (const bin of darwinBins()) {
            if (reuse) attempts.push([bin, ['-r', cwd], false]);
            attempts.push([bin, [cwd], false]);
        }
        if (reuse) attempts.push(['cursor', ['-r', cwd], false]);
        attempts.push(['cursor', [cwd], false]);
    } else {
        const shell = process.platform === 'win32';
        if (reuse) attempts.push(['cursor', ['-r', cwd], shell]);
        attempts.push(['cursor', [cwd], shell]);
    }

    for (const [cmd, args, shell] of attempts) {
        if (process.platform === 'darwin' && path.isAbsolute(cmd)) {
            // eslint-disable-next-line no-await-in-loop
            const exists = await fileExists(cmd);
            if (!exists) continue;
        }
        // eslint-disable-next-line no-await-in-loop
        const launched = await tryDetach(cmd, args, shell);
        if (launched) return { ok: true, method: `${cmd} ${args.join(' ')}`.trim() };
    }

    if (process.platform === 'darwin') {
        const launched = await tryDetach('open', ['-a', 'Cursor', cwd], false);
        if (launched) return { ok: true, method: 'open -a Cursor' };
    }

    return { ok: false, reason: 'cursor_gui_unavailable' };
};

/**
 * Resolve cursor-agent / agent CLI executables to try (same heuristics as startCursorBuiltin).
 * @param {string} [forcedCursorAgentPath] - Absolute path when provided.
 * @returns {Promise<string[]>}
 */
export const resolveCursorAgentExecutableCandidates = async (forcedCursorAgentPath = '') => {
    const forced = String(forcedCursorAgentPath || '').trim();
    if (forced) {
        if (!path.isAbsolute(forced)) {
            throw new Error(`Configured Cursor CLI path must be absolute: ${forced}`);
        }
        const ok = await fileExists(forced);
        if (!ok) throw new Error(`Configured Cursor CLI path not found: ${forced}`);
        return [forced];
    }
    let commandCandidates = buildCursorAgentCommandCandidates();
    if (process.platform === 'win32') {
        const absoluteCmdCandidates = commandCandidates
            .filter((candidate) => path.isAbsolute(candidate) && candidate.toLowerCase().endsWith('.cmd'));
        const existingAbsoluteCmdCandidates = [];
        for (const candidate of absoluteCmdCandidates) {
            if (await fileExists(candidate)) existingAbsoluteCmdCandidates.push(candidate);
        }
        if (existingAbsoluteCmdCandidates.length > 0) {
            commandCandidates = Array.from(new Set(existingAbsoluteCmdCandidates));
        }
    } else if (process.platform === 'darwin' || process.platform === 'linux') {
        const absoluteCandidates = commandCandidates.filter(
            (c) => path.isAbsolute(c) && !/\.(cmd|exe)$/i.test(c)
        );
        const existingAbsolute = [];
        for (const candidate of absoluteCandidates) {
            if (await fileExists(candidate)) existingAbsolute.push(candidate);
        }
        if (existingAbsolute.length > 0) {
            commandCandidates = [...new Set([...existingAbsolute, 'cursor-agent', 'agent'])];
        }
    }
    return commandCandidates;
};

const isAgentPrimaryBinary = (cmd) => {
    const base = path.basename(String(cmd || '').trim());
    return /^agent(\.(cmd|exe))?$/i.test(base);
};

/**
 * Build argv for `cursor-agent -p` / `agent -p` headless invocation.
 *
 * `--trust` is always included: cursor-agent gates every new directory
 * behind an interactive workspace-trust prompt and exits non-zero under
 * headless spawn. Dsphere workspaces are freshly provisioned per-task
 * clones we own, so auto-trusting them is the correct default.
 */
export const buildCursorAgentPrintArgs = ({ useAgentAsRoot, workspace, outputFormat, promptForCli }) => {
    const tail = ['-p', '--trust', '--workspace', workspace, '--output-format', outputFormat, promptForCli];
    return useAgentAsRoot ? tail : ['agent', ...tail];
};

const isTransientCursorDnsFailure = (stderrText = '', errorText = '') => {
    const haystack = `${String(stderrText || '')}\n${String(errorText || '')}`.toLowerCase();
    return (
        haystack.includes('getaddrinfo enotfound')
        || haystack.includes('eai_again')
        || haystack.includes('api2.cursor.sh')
    );
};

const normalizeCursorStreamLine = (raw) => {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return '';
    return trimmed.replace(/^(stdout|stderr)\s*[:=]?\s*/i, '').trim();
};

const parseCursorStreamEvent = (line) => {
    try {
        return JSON.parse(line);
    } catch {
        return null;
    }
};

const persistPrintPromptHandoffFile = async ({ workspace, promptText }) => {
    const root = String(workspace || '').trim();
    if (!root) return '';
    const handoffDir = path.join(root, '.dsphere', '.coding', '.prompt-handoff');
    await ensureDir(handoffDir);
    const ts = Date.now();
    const filePath = path.join(handoffDir, `${ts}_relay_prompt.txt`);
    await fs.writeFile(filePath, String(promptText || ''), 'utf8');
    return filePath;
};

const extractCursorAssistantText = (evt) => {
    if (!evt || typeof evt !== 'object') return '';
    if (evt.type === 'result' && typeof evt.result === 'string') {
        return String(evt.result);
    }
    if (evt.type === 'text' && evt.part) {
        if (typeof evt.part === 'object' && typeof evt.part.text === 'string') {
            return String(evt.part.text);
        }
        if (typeof evt.part === 'string') {
            try {
                const parsedPart = JSON.parse(evt.part);
                if (typeof parsedPart?.text === 'string') return String(parsedPart.text);
            } catch {
                // ignore
            }
        }
    }
    if (evt.type !== 'assistant' || !evt.message || typeof evt.message !== 'object') return '';
    const content = Array.isArray(evt.message.content) ? evt.message.content : [];
    let out = '';
    for (const block of content) {
        const blockType = String(block?.type || '').toLowerCase();
        if ((blockType === 'text' || blockType === 'output_text') && typeof block?.text === 'string') {
            out += String(block.text);
        }
    }
    return out;
};

/**
 * Run Cursor CLI in non-interactive print mode (`agent -p`, see Cursor headless docs).
 * @param {(s: string) => void} [onLog] Optional progress lines (spawn path, pid, exit, stderr clip).
 * @param {(s: string) => void} [onStreamText] Optional live assistant text callback.
 * @returns {Promise<{ ok: boolean, stdout: string, stderr: string, code: number, error?: string }>}
 */
export const runCursorAgentPrint = async ({
    prompt,
    cwd,
    forcedCursorAgentPath,
    timeoutMs = 300_000,
    outputFormat = 'text',
    onLog,
    onStreamText
} = {}) => {
    const workspace = String(cwd || process.cwd()).trim();
    const promptText = String(prompt || '').trim();
    const log = typeof onLog === 'function' ? onLog : () => {};
    const emitStreamText = typeof onStreamText === 'function' ? onStreamText : () => {};
    const streamJsonMode = String(outputFormat || '').trim().toLowerCase() === 'stream-json';
    if (!promptText) {
        return { ok: false, error: 'empty_prompt', stdout: '', stderr: '', code: 1, attemptedCommand: null };
    }
    let promptForCli = promptText;
    let promptFilePath = '';
    try {
        promptFilePath = await persistPrintPromptHandoffFile({ workspace, promptText });
        if (promptFilePath) {
            promptForCli = `Read full task prompt from file: ${promptFilePath}. Then follow that file as the primary instruction source and execute it exactly.`;
        }
    } catch {
        promptFilePath = '';
        promptForCli = promptText;
    }
    let commandCandidates;
    try {
        commandCandidates = await resolveCursorAgentExecutableCandidates(forcedCursorAgentPath);
    } catch (e) {
        return { ok: false, error: String(e?.message || e), stdout: '', stderr: '', code: 1 };
    }
    log(
        `[cursor-agent-print] candidates=${commandCandidates.length} cwd=${workspace} `
        + `(hide=${String(process.env.DSPHERE_CURSOR_AGENT_PRINT_WINDOWS_HIDE || '').trim() === '1' ? '1' : '0'}`
        + ' set DSPHERE_CURSOR_AGENT_PRINT_WINDOWS_HIDE=1 to suppress console)'
    );
    const errors = [];
    const wallTimeoutMs = Math.max(30_000, Number(timeoutMs) || 300_000);
    for (const cmd of commandCandidates) {
        const useAgentAsRoot = isAgentPrimaryBinary(cmd);
        const args = buildCursorAgentPrintArgs({ useAgentAsRoot, workspace, outputFormat, promptForCli });
        const shell = process.platform === 'win32';
        /** Hidden window can make agent look “not running” and breaks flows that expect a visible console. */
        const windowsHide = String(process.env.DSPHERE_CURSOR_AGENT_PRINT_WINDOWS_HIDE || '').trim() === '1';
        log(`[cursor-agent-print] spawn ${useAgentAsRoot ? '(agent binary)' : '(cursor-agent wrapper)'}: ${cmd}`);
        const runOnce = async () => await new Promise((resolve) => {
            const child = spawn(cmd, args, {
                cwd: workspace,
                stdio: ['ignore', 'pipe', 'pipe'],
                shell,
                windowsHide,
                env: process.env
            });
            child.once('spawn', () => {
                log(`[cursor-agent-print] child pid=${child.pid ?? 'unknown'}`);
            });
            let stdout = '';
            let stderr = '';
            let streamBuffer = '';
            let parsedAnswer = '';
            let settled = false;
            const finish = (payload) => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                resolve(payload);
            };
            const timer = setTimeout(() => {
                try {
                    if (process.platform === 'win32' && child.pid) {
                        spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
                            windowsHide: true,
                            stdio: 'ignore'
                        }).unref();
                    } else {
                        child.kill('SIGTERM');
                    }
                } catch {
                    try {
                        child.kill('SIGKILL');
                    } catch {
                        // ignore
                    }
                }
                finish({ code: 124, stdout, stderr, timedOut: true, parsedAnswer });
            }, wallTimeoutMs);
            child.stdout?.on('data', (c) => {
                const chunk = String(c || '');
                stdout += chunk;
                if (!streamJsonMode) {
                    emitStreamText(chunk);
                    return;
                }
                streamBuffer += chunk;
                const lines = streamBuffer.split(/\r?\n/);
                streamBuffer = lines.pop() || '';
                for (const rawLine of lines) {
                    const line = normalizeCursorStreamLine(rawLine);
                    if (!line) continue;
                    const evt = parseCursorStreamEvent(line);
                    if (!evt) {
                        emitStreamText(`${line}\n`);
                        continue;
                    }
                    const text = extractCursorAssistantText(evt);
                    if (!text) {
                        if (typeof evt.message === 'string' && evt.message.trim()) {
                            emitStreamText(`${String(evt.message).trim()}\n`);
                        }
                        continue;
                    }
                    parsedAnswer += text;
                    emitStreamText(text);
                }
            });
            child.stderr?.on('data', (c) => {
                stderr += String(c || '');
            });
            child.once('error', (err) => {
                finish({ code: 1, stdout, stderr, spawnError: String(err?.message || err), parsedAnswer });
            });
            child.once('close', (code) => {
                if (streamJsonMode && String(streamBuffer || '').trim()) {
                    const evt = parseCursorStreamEvent(normalizeCursorStreamLine(streamBuffer));
                    const text = extractCursorAssistantText(evt);
                    if (text) {
                        parsedAnswer += text;
                        emitStreamText(text);
                    }
                }
                finish({ code: Number.isFinite(Number(code)) ? Number(code) : 1, stdout, stderr, parsedAnswer });
            });
        });
        let result = await runOnce();
        if (
            Number(result?.code ?? 1) !== 0
            && isTransientCursorDnsFailure(result?.stderr, result?.spawnError || result?.error)
        ) {
            log('[cursor-agent-print] transient DNS/network failure detected; retrying once...');
            await sleep(1500);
            result = await runOnce();
        }
        if (result.spawnError) {
            log(`[cursor-agent-print] spawn failed: ${result.spawnError}`);
            errors.push(`${cmd}: ${result.spawnError}`);
            continue;
        }
        /**
         * After a child was successfully spawned, do **not** try the next binary on timeout /
         * empty stdout. A second spawn leaves the first cursor-agent (or its children) still
         * running while the CLI falls back to cloud `planStep` — the bug this avoids.
         */
        if (result.timedOut) {
            const errTail = clipLogText([result.stderr].filter(Boolean).join('\n'), 400);
            log(`[cursor-agent-print] timeout after ${wallTimeoutMs}ms stderr=${clipLogText(result.stderr, 200)}`);
            return {
                ok: false,
                error: `cursor_agent_print_timeout_${wallTimeoutMs}ms${errTail ? ` ${errTail}` : ''}`,
                stdout: result.stdout || '',
                stderr: result.stderr || '',
                code: 124,
                attemptedCommand: cmd
            };
        }
        log(`[cursor-agent-print] exit=${result.code} stdoutBytes=${String(result.stdout || '').length} stderrBytes=${String(result.stderr || '').length}`);
        const normalizedStdout = streamJsonMode && String(result.stdout || '').trim()
            ? String(result.stdout || '')
            : '';
        const parsedOrRawStdout = streamJsonMode
            ? String(result.parsedAnswer || '').trim() || normalizedStdout
            : String(result.stdout || '');
        if (String(parsedOrRawStdout || '').trim()) {
            return {
                ok: true,
                stdout: parsedOrRawStdout,
                stderr: result.stderr || '',
                code: result.code ?? 1,
                    attemptedCommand: cmd,
                    promptFilePath: promptFilePath || null
            };
        }
        const tail = clipLogText([result.stderr].filter(Boolean).join('\n'), 400);
        log(`[cursor-agent-print] empty stdout; stderr=${tail || '(empty)'}`);
        return {
            ok: false,
            error: isTransientCursorDnsFailure(result.stderr, '')
                ? `${cmd}: network_dns_failure exit=${result.code}${tail ? ` ${tail}` : ''}`
                : `${cmd}: empty_stdout exit=${result.code}${tail ? ` ${tail}` : ''}`,
            stdout: result.stdout || '',
            stderr: result.stderr || '',
            code: result.code ?? 1,
            attemptedCommand: cmd,
            promptFilePath: promptFilePath || null
        };
    }
    return {
        ok: false,
        error: errors.join(' | ') || 'cursor_agent_print_failed',
        stdout: '',
        stderr: '',
        code: 1,
        attemptedCommand: null,
        promptFilePath: promptFilePath || null
    };
};

export const launchCursorWithTemplate = async ({
    command,
    prompt,
    task,
    targetPath,
    localProject
}) => {
    console.log('[rdtask] cursor-agent launch attempt (template):', command);
    const child = spawn(command, {
        stdio: 'ignore',
        detached: true,
        shell: true,
        env: {
            ...process.env,
            RDTASK_PROMPT: prompt,
            RDTASK_FILE_PATH: String(targetPath || ''),
            RDTASK_ID: String(task?.id || ''),
            RDTASK_TITLE: String(task?.title || ''),
            RDTASK_PRODUCT_LINE: String(localProject.productLine || ''),
            RDTASK_PROJECT_NAME: String(localProject.projectName || ''),
            RDTASK_PROJECT_PATH: String(localProject.projectPath || ''),
            RDTASK_SYSTEM_TYPE: String(localProject.systemType || '')
        }
    });
    const launchResult = await waitForChildLaunch(child, 1500);
    if (!launchResult.ok) {
        throw new Error(`Failed to launch Cursor CLI. ${launchResult.error || ''}`.trim());
    }
    await sleep(800);
    if (!isPidAlive(child.pid)) {
        throw new Error('Failed to launch Cursor CLI. process exited immediately');
    }
    child.unref();
    return {
        started: true,
        filePath: targetPath,
        pid: child.pid || null,
        prompt,
        command,
        localProject
    };
};
