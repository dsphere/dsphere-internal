import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { config } from '../../../config.js';
import { createShutdownGuard } from '../../ui/processCleanup.js';
import { recordSubInteraction } from '../../../memory/interactionRecorder.js';
import { resolveCodeAgentOpsByType, SUPPORTED_CODE_AGENT_TYPES } from '../../../agent/codeAgentOps/index.js';
import {
    withLoading,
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
import {
    buildRelayCommandText,
    readRelayContextJson
} from './codePlannerRelay.js';

const normalize = (value) => String(value || '').trim();

const parseGitRepoList = (value) => {
    if (Array.isArray(value)) {
        return value.map((item) => String(item || '').trim()).filter(Boolean);
    }
    const text = String(value || '').trim();
    if (!text) return [];
    return text.split(/[\n,;]+/g).map((item) => String(item || '').trim()).filter(Boolean);
};

const normalizeGitRepoUrl = (raw) => {
    const text = String(raw || '').trim();
    if (!text) return '';
    const inParen = text.match(/\(([^)]+)\)\s*$/);
    if (inParen?.[1]) return String(inParen[1]).trim();
    return text;
};

const repoDirNameFromUrl = (repoUrl) => {
    const tail = String(repoUrl || '').trim().replace(/[\\/]+$/, '').split('/').pop() || '';
    return tail.replace(/\.git$/i, '').trim();
};

const pathExists = async (targetPath) => {
    try {
        await fs.promises.access(targetPath);
        return true;
    } catch {
        return false;
    }
};

const runGit = ({ args, cwd }) => new Promise((resolve, reject) => {
    const child = spawn('git', args, {
        cwd: cwd || process.cwd(),
        shell: false,
        env: { ...process.env }
    });
    let stdout = '';
    let stderr = '';
    child.stdout?.on('data', (buf) => { stdout += String(buf || ''); });
    child.stderr?.on('data', (buf) => { stderr += String(buf || ''); });
    child.on('error', (err) => reject(err));
    child.on('close', (code) => {
        if (code !== 0) {
            return reject(new Error(`git ${args.join(' ')} failed (exit=${code}): ${stderr || stdout || 'unknown error'}`));
        }
        return resolve({ stdout, stderr });
    });
});

const resolveAgenticWorkspacePath = (relayContext) => {
    const isGenericTask = relayContext?.isGenericTask === true
        || String(relayContext?.taskType || '').trim().toLowerCase() === 'generic';

    // For generic tasks, use workingDirectory (runner workspace) instead of localProjectPath
    if (isGenericTask) {
        const workingDir = normalize(
            relayContext?.workingDirectory
            || relayContext?.workspacePath
            || relayContext?.runnerWorkspace
        );
        if (workingDir) {
            return path.isAbsolute(workingDir) ? workingDir : path.resolve(process.cwd(), workingDir);
        }
        // Fall back to config.workspaceDir for generic tasks without explicit path
        return config.workspaceDir || process.cwd();
    }

    const explicit = normalize(
        relayContext?.localProjectPath
        || relayContext?.projectPath
        || relayContext?.workspacePath
    );
    if (explicit) {
        return path.isAbsolute(explicit) ? explicit : path.resolve(process.cwd(), explicit);
    }
    return process.cwd();
};

const resolveGoal = ({ flags, positional }) => {
    const fromFlag = normalize(flags?.goal || flags?.prompt || flags?.task);
    if (fromFlag) return fromFlag;
    return normalize(Array.isArray(positional) ? positional.join(' ') : '');
};

const writeArtifactIfNeeded = async ({ outputPath, payload }) => {
    const p = normalize(outputPath);
    if (!p) return null;
    const abs = path.isAbsolute(p) ? p : path.resolve(process.cwd(), p);
    await fs.promises.mkdir(path.dirname(abs), { recursive: true });
    await fs.promises.writeFile(abs, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
    return abs;
};

const isMarkdownLike = (text = '') => {
    const value = String(text || '').trim();
    if (!value) return false;
    if (/```[\s\S]*```/.test(value)) return true;
    if (/^\s{0,3}#{1,6}\s+\S+/m.test(value)) return true;
    if (/^\s{0,3}(-|\*|\d+\.)\s+\S+/m.test(value)) return true;
    if (/\[[^\]]+\]\((https?:\/\/[^\s)]+)\)/m.test(value)) return true;
    return value.includes('\n') && value.length > 180;
};

const copyGeneratedFilesToArtifacts = async (sourceDir, artifactsDir) => {
    if (!sourceDir || !artifactsDir) return;
    const skipDirs = new Set([
        '.git', '.dsphere', 'node_modules', 'automation',
        'dsphere', 'logs', 'skills', 'knowledge', 'orchestrator',
        'skill-cache', 'memory', 'workspace', 'temp', 'tmp', 'cache'
    ]);
    try {
        const entries = await fs.promises.readdir(sourceDir, { withFileTypes: true });
        for (const entry of entries) {
            if (entry.name.startsWith('.') || skipDirs.has(entry.name)) continue;
            const sourcePath = path.join(sourceDir, entry.name);
            const destPath = path.join(artifactsDir, entry.name);
            if (entry.isDirectory()) {
                await fs.promises.cp(sourcePath, destPath, { recursive: true, force: true });
            } else if (entry.isFile()) {
                await fs.promises.copyFile(sourcePath, destPath);
            }
        }
    } catch {
        // best-effort copy, don't fail the task
    }
};

const writeRelayMarkdownArtifact = async ({ answer, artifactsDir }) => {
    const safeAnswer = String(answer || '').trim();
    if (!safeAnswer || !artifactsDir) return null;
    const fileName = `code-agent-response-${Date.now()}.md`;
    await fs.promises.mkdir(artifactsDir, { recursive: true });
    const filePath = path.join(artifactsDir, fileName);
    await fs.promises.writeFile(filePath, `${safeAnswer}\n`, 'utf8');
    return filePath;
};

export const cmdCodingAgent = async ({ flags, positional }) => {
    const goal = resolveGoal({ flags, positional });
    if (!goal) {
        printError('Usage: dsphere coding-agent --goal "<coding goal>"');
        printHint('Optional: --relay-context-json <inlineJson|filePath>');
        return;
    }
    let relayContext = null;
    try {
        relayContext = readRelayContextJson(flags?.['relay-context-json'] || flags?.relayContextJson || '');
    } catch (err) {
        printError(`Invalid --relay-context-json: ${String(err?.message || err)}`);
        return;
    }
    const guard = createShutdownGuard({ label: 'Stopping coding-agent', silent: flags?.json });
    const preferredTypeRaw = normalize(flags?.['agent-type'] || flags?.agentType || relayContext?.codeAgent?.agentType || 'cursor');
    const preferredType = preferredTypeRaw.toLowerCase();
    const forcedAgentCliPath = normalize(flags?.['agent-cli-path'] || flags?.agentCliPath || relayContext?.codeAgent?.agentCliPath || '');
    const ops = resolveCodeAgentOpsByType(preferredType);
    if (!ops) {
        if (flags?.json) {
            printJson({
                goal,
                relayContext,
                error: `Unsupported code-agent type: ${preferredType}`,
                supportedAgentTypes: SUPPORTED_CODE_AGENT_TYPES
            });
            return;
        }
        printError(`Unsupported code-agent type: ${preferredType}`);
        printHint(`Supported: ${SUPPORTED_CODE_AGENT_TYPES.join(', ')}`);
        return;
    }
    try {
        let runCwd = config.workspaceDir || process.cwd();
        const isAgenticWorkspaceTask = String(relayContext?.taskType || '').trim().toUpperCase() === 'AGENTIC_WORKSPACE_TASK';
        const isGenericTask = relayContext?.isGenericTask === true
            || String(relayContext?.taskType || '').trim().toLowerCase() === 'generic';
        if (isAgenticWorkspaceTask || isGenericTask) {
            const workspacePath = resolveAgenticWorkspacePath(relayContext);

            if (isGenericTask) {
                // Generic tasks use working directory directly, no git repo operations
                const totalSteps = 2;
                const emitStep = (step, message) => {
                    process.stdout.write(`[AgenticWorkflow][Step ${step}/${totalSteps}] ${String(message || '').trim()}\n`);
                };
                emitStep(1, `Check working directory: ${workspacePath}`);
                const exists = await pathExists(workspacePath);
                if (!exists) {
                    await fs.promises.mkdir(workspacePath, { recursive: true });
                    emitStep(1, `Created working directory: ${workspacePath}`);
                } else {
                    emitStep(1, `Working directory exists`);
                }
                emitStep(2, `Start code agent in working directory with goal`);
                runCwd = workspacePath;
            } else {
                // RDTASK-style tasks with local project path and git repos
                const totalSteps = 3;
                const emitStep = (step, message) => {
                    process.stdout.write(`[AgenticWorkflow][Step ${step}/${totalSteps}] ${String(message || '').trim()}\n`);
                };
                emitStep(1, `Check local project path: ${workspacePath}`);
                const exists = await pathExists(workspacePath);
                if (!exists) {
                    await fs.promises.mkdir(workspacePath, { recursive: true });
                    emitStep(1, `Created local project path: ${workspacePath}`);
                } else {
                    emitStep(1, `Local project path exists`);
                }

                const repos = parseGitRepoList(relayContext?.gitRepos).map(normalizeGitRepoUrl).filter(Boolean);
                if (repos.length <= 0) {
                    emitStep(2, 'No configured git repos, skip clone/pull');
                } else {
                    emitStep(2, `Check ${repos.length} git repo(s)`);
                    for (let i = 0; i < repos.length; i += 1) {
                        const repoUrl = repos[i];
                        const dirName = repoDirNameFromUrl(repoUrl) || `repo_${i + 1}`;
                        const repoPath = path.join(workspacePath, dirName);
                        const gitPath = path.join(repoPath, '.git');
                        const repoReady = await pathExists(gitPath);
                        if (!repoReady) {
                            emitStep(2, `Repo ${i + 1}/${repos.length}: clone ${repoUrl}`);
                            await runGit({ args: ['clone', '--depth', '1', repoUrl, repoPath], cwd: workspacePath });
                            emitStep(2, `Repo ${i + 1}/${repos.length}: clone done`);
                        } else {
                            emitStep(2, `Repo ${i + 1}/${repos.length}: using existing (${dirName})`);
                        }
                    }
                }
                emitStep(3, `Start code agent in local project path with goal`);
                runCwd = workspacePath;
            }
        }
        const taskSessionId = `coding-agent-${Date.now()}`;
        const relayProgressMode = String(process.env.DSPHERE_WEB_CLI_RELAY_PROGRESS || '').trim() === '1';
        const relayJobId = normalize(flags?.['relay-job-id'] || flags?.relayJobId || '');
        const effectiveTaskId = relayJobId ? `relay-${relayJobId}` : taskSessionId;
        const artifactsDir = path.join(runCwd, 'automation', effectiveTaskId, 'artifacts');
        await fs.promises.mkdir(artifactsDir, { recursive: true });
        const promptText = buildRelayCommandText({
            goal,
            relayContext: {
                ...relayContext,
                outputDirectory: artifactsDir
            },
            contextHeader: 'coding_agent_relay_context'
        });
        let streamedAnswer = '';
        const handleStreamText = (chunk) => {
            const text = String(chunk || '');
            if (!text) return;
            streamedAnswer += text;
            if (relayProgressMode) {
                process.stdout.write(text);
            }
        };
        void recordSubInteraction({
            sessionId: taskSessionId, commandName: 'coding-agent',
            category: 'automation_execution', status: 'running', goalKey: goal,
            payload: { summary: `Coding agent started: ${goal}`, event: { type: 'ai_interaction', stage: 'relay_start' } }
        }).catch(() => null);
        const result = await withLoading(
            'Coding Agent',
            () => ops.runPrint({
                prompt: promptText,
                cwd: runCwd,
                forcedAgentCliPath: forcedAgentCliPath || undefined,
                timeoutMs: 300_000,
                outputFormat: relayProgressMode ? 'stream-json' : 'text',
                onStreamText: handleStreamText
            }),
            { enabled: !flags?.json && !relayProgressMode }
        );
        if (!result?.ok) {
            throw new Error(String(result?.error || result?.stderr || 'Code agent execution failed'));
        }
        const answer = String(result?.stdout || streamedAnswer || '').trim();
        if (relayProgressMode) {
            await copyGeneratedFilesToArtifacts(runCwd, artifactsDir);
        }
        let relayMarkdownPath = null;
        if (relayProgressMode && answer) {
            relayMarkdownPath = await writeRelayMarkdownArtifact({
                answer,
                artifactsDir
            });
            if (relayMarkdownPath) {
                process.stdout.write(`[CodeAgentArtifact] markdown_saved path=${relayMarkdownPath}\n`);
            }
        }
        const artifactPath = await writeArtifactIfNeeded({
            outputPath: flags?.['relay-artifact-out'] || flags?.relayArtifactOut,
            payload: {
                goal,
                relayContext,
                codeAgent: {
                    ok: true,
                    agentType: preferredType,
                    operationModule: ops.operationId || null,
                    attemptedCommand: result?.attemptedCommand || null,
                    promptFilePath: result?.promptFilePath || null,
                    stderr: String(result?.stderr || '').trim(),
                    code: Number.isFinite(Number(result?.code)) ? Number(result.code) : 0,
                    answer
                }
            }
        });
        if (flags?.json) {
            printJson({
                goal,
                relayContext,
                agentType: preferredType,
                artifactPath,
                answer,
                stderr: String(result?.stderr || '').trim(),
                code: Number.isFinite(Number(result?.code)) ? Number(result.code) : 0,
                attemptedCommand: result?.attemptedCommand || null
            });
            return;
        }
        if (!relayProgressMode) {
            printSection('Coding Agent Relay');
            printKv('Goal', c(WHITE, goal));
            printKv('Agent', c(WHITE, preferredType));
            if (artifactPath) {
                printKv('Artifact', c(BR_GREEN, artifactPath));
            }
            console.log(`\n  ${c(GRAY, answer || 'No answer returned.')}\n`);
        }
        void recordSubInteraction({
            sessionId: taskSessionId, commandName: 'coding-agent',
            category: 'automation_execution', status: 'succeeded', goalKey: goal,
            payload: { summary: `Coding agent completed: ${goal}`, event: { type: 'ai_interaction', stage: 'relay_completed' } }
        }).catch(() => null);
    } catch (error) {
        if (flags?.json) {
            printJson({
                goal,
                error: String(error?.message || 'Coding-agent relay failed')
            });
            return;
        }
        printError(`Coding-agent relay failed: ${String(error?.message || 'unknown error')}`);
        void recordSubInteraction({
            sessionId: taskSessionId, commandName: 'coding-agent',
            category: 'automation_execution', status: 'failed', goalKey: goal,
            payload: { summary: `Coding agent failed: ${error?.message || 'unknown'}`, event: { type: 'ai_interaction', stage: 'relay_failed' } }
        }).catch(() => null);
        printHint('Ensure local code-agent CLI is installed and reachable, then retry.');
    } finally {
        guard.dispose();
    }
};
