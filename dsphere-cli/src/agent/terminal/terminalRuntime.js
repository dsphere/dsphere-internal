import fsPromises from 'fs/promises';
import path from 'path';
import { config } from '../../config.js';
import { createTerminalSession } from './terminalSession.js';
import { normalizeTerminalPlanStep, parseCommandText } from './commandSchema.js';
import { validateTerminalPlanStep } from './commandValidator.js';
import { executeTerminalPlanStep } from './commandExecutor.js';
import { summarizeExecutionResult } from './outputParser.js';
import { planNextTerminalStep } from './terminalPlanner.js';

const sanitize = (value) => String(value || '').trim();

const ensureDir = async (targetPath) => {
    await fsPromises.mkdir(targetPath, { recursive: true });
};

const appendLogLineSafe = async (logPath, line) => {
    try {
        await fsPromises.appendFile(logPath, `${sanitize(line)}\n`, 'utf8');
    } catch {
        // ignore log write failures
    }
};

const timestampToken = () => {
    const now = new Date();
    const pad = (n, w = 2) => String(n).padStart(w, '0');
    return [
        now.getFullYear(),
        pad(now.getMonth() + 1),
        pad(now.getDate()),
        '_',
        pad(now.getHours()),
        pad(now.getMinutes()),
        pad(now.getSeconds()),
        '_',
        pad(now.getMilliseconds(), 3)
    ].join('');
};

const buildSeedStep = ({ cmd = '', command = '', argsText = '', scriptFile = '', workspaceDir }) => {
    if (sanitize(scriptFile)) {
        const absFile = path.resolve(workspaceDir, sanitize(scriptFile));
        if (process.platform === 'win32') {
            return normalizeTerminalPlanStep({
                done: false,
                reason: 'seed_script_file',
                command: 'powershell',
                args: ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', absFile],
                cwd: workspaceDir,
                timeoutMs: 120_000
            }, { workspaceDir });
        }
        return normalizeTerminalPlanStep({
            done: false,
            reason: 'seed_script_file',
            command: 'bash',
            args: [absFile],
            cwd: workspaceDir,
            timeoutMs: 120_000
        }, { workspaceDir });
    }
    if (sanitize(cmd)) {
        const parsed = parseCommandText(cmd);
        return normalizeTerminalPlanStep({
            done: false,
            reason: 'seed_cmd',
            command: parsed.command,
            args: parsed.args,
            cwd: workspaceDir,
            timeoutMs: 90_000
        }, { workspaceDir });
    }
    if (sanitize(command)) {
        const parsedArgs = sanitize(argsText) ? parseCommandText(argsText).args : [];
        return normalizeTerminalPlanStep({
            done: false,
            reason: 'seed_command_args',
            command: sanitize(command),
            args: parsedArgs,
            cwd: workspaceDir,
            timeoutMs: 90_000
        }, { workspaceDir });
    }
    return null;
};

const detectGoalRequirements = (goalText = '') => {
    const text = sanitize(goalText).toLowerCase();
    const hasWord = (value) => new RegExp(`\\b${value}\\b`, 'i').test(text);
    const mention = (...values) => values.some((value) => hasWord(value));
    const currentBranchIntent = (
        /\bcurrent branch\b/.test(text)
        || /\bgit branch\b/.test(text)
        || /\bbranch --show-current\b/.test(text)
        || /\bshow(?: me)?(?: the)? current branch\b/.test(text)
        || (/\bbranch\b/.test(text) && /\bgit\b/.test(text))
    );
    return {
        gitStatus: /\bgit\b/.test(text) && /\bstatus\b/.test(text),
        currentBranch: currentBranchIntent,
        printWorkingDirectory: /\b(pwd|print working directory|working directory path|show current directory path)\b/.test(text),
        listDirectory: /\b(ls|list files|list directory|show files|show directory|file list|show file list)\b/.test(text),
        currentUser: /\b(whoami|current user|my user)\b/.test(text),
        nodeVersion: /\b(node(?:\.js)? version|node --version|node -v)\b/i.test(text) || (mention('node') && mention('version')),
        pythonVersion: /\b(python version|python --version|python -v)\b/i.test(text) || (mention('python') && mention('version'))
    };
};

const buildCoverageRemaining = (requirements = {}, covered = {}) => {
    const pending = [];
    if (requirements.gitStatus && !covered.gitStatus) pending.push('git_status');
    if (requirements.currentBranch && !covered.currentBranch) pending.push('current_branch');
    if (requirements.printWorkingDirectory && !covered.printWorkingDirectory) pending.push('print_working_directory');
    if (requirements.listDirectory && !covered.listDirectory) pending.push('list_directory');
    if (requirements.currentUser && !covered.currentUser) pending.push('current_user');
    if (requirements.nodeVersion && !covered.nodeVersion) pending.push('node_version');
    if (requirements.pythonVersion && !covered.pythonVersion) pending.push('python_version');
    return pending;
};

const commandFingerprintFromPlan = (planned = {}) => {
    const command = sanitize(planned.command).toLowerCase();
    const args = Array.isArray(planned.args) ? planned.args.map((item) => sanitize(item).toLowerCase()) : [];
    return [command, ...args].filter(Boolean).join(' ');
};

const extractCoverageDelta = ({ planned = {}, executed = {} } = {}) => {
    const command = sanitize(planned.command).toLowerCase();
    const args = Array.isArray(planned.args) ? planned.args.map((item) => sanitize(item).toLowerCase()) : [];
    const stdout = sanitize(executed.stdout || '');
    const ok = Boolean(executed.ok);
    return {
        gitStatus: ok && command === 'git' && args[0] === 'status' && stdout.length > 0,
        currentBranch: ok && command === 'git' && args[0] === 'branch' && args[1] === '--show-current' && stdout.length > 0,
        printWorkingDirectory: ok && command === 'pwd' && stdout.length > 0,
        listDirectory: ok && command === 'ls' && stdout.length > 0,
        currentUser: ok && command === 'whoami' && stdout.length > 0,
        nodeVersion: ok && command === 'node' && (args[0] === '--version' || args[0] === '-v') && stdout.length > 0,
        pythonVersion: ok && command === 'python' && (args[0] === '--version' || args[0] === '-v') && (stdout.length > 0 || sanitize(executed.stderr || '').length > 0)
    };
};

const buildPlannerHistory = (steps = []) => (
    (Array.isArray(steps) ? steps : []).slice(-6).map((item) => ({
        step: Number(item?.step || 0),
        command: sanitize(item?.planned?.command || item?.command),
        args: Array.isArray(item?.planned?.args) ? item.planned.args : (Array.isArray(item?.args) ? item.args : []),
        exitCode: Number(item?.result?.exitCode || 0),
        ok: Boolean(item?.result?.ok),
        summary: sanitize(item?.parsed?.summary || ''),
        coverageDelta: item?.coverageDelta && typeof item.coverageDelta === 'object' ? item.coverageDelta : {}
    }))
);

export const runTerminalTask = async ({
    goal = '',
    cmd = '',
    command = '',
    argsText = '',
    scriptFile = '',
    maxSteps = 6,
    onProgress
} = {}) => {
    // Session cwd starts where the CLI was invoked (project root); automation logs live under configured runner workspace.
    const sessionWorkspaceDir = process.cwd() || config.workspaceDir;
    const runDir = path.join(config.workspaceDir, 'automation', `terminal_${timestampToken()}`);
    const logPath = path.join(runDir, 'execution.log');
    await ensureDir(runDir);
    await fsPromises.writeFile(logPath, '', 'utf8');
    const safeGoal = sanitize(goal) || sanitize(cmd) || sanitize(command) || sanitize(scriptFile);
    const session = createTerminalSession({ workspaceDir: sessionWorkspaceDir });
    const steps = [];
    const requirements = detectGoalRequirements(safeGoal);
    const covered = {
        gitStatus: false,
        currentBranch: false,
        printWorkingDirectory: false,
        listDirectory: false,
        currentUser: false,
        nodeVersion: false,
        pythonVersion: false
    };
    const maxLoop = Math.max(1, Math.min(20, Number(maxSteps) || 6));
    let seeded = buildSeedStep({ cmd, command, argsText, scriptFile, workspaceDir: sessionWorkspaceDir });
    let ok = true;
    let finalSummary = '';
    let lastCommandFingerprint = '';
    let stagnantRepeatCount = 0;
    let noProgressCount = 0;
    const noProgressLimit = Math.max(2, Math.min(6, Number(process.env.DSPHERE_TERMINAL_NO_PROGRESS_LIMIT || 3) || 3));

    for (let step = 1; step <= maxLoop; step++) {
        const coverageRemaining = buildCoverageRemaining(requirements, covered);
        if (coverageRemaining.length <= 0 && Object.values(requirements).some(Boolean)) {
            finalSummary = 'terminal coverage complete.';
            break;
        }
        const planned = seeded || await planNextTerminalStep({
            goal: safeGoal,
            history: buildPlannerHistory(steps),
            workspaceDir: session.getCwd(),
            onProgress,
            planningContext: {
                coverageRequired: buildCoverageRemaining(requirements, {
                    gitStatus: false,
                    currentBranch: false,
                    printWorkingDirectory: false,
                    listDirectory: false,
                    currentUser: false,
                    nodeVersion: false,
                    pythonVersion: false
                }),
                coverageRemaining,
                requireAnalysisGate: stagnantRepeatCount > 0 || (steps.length > 0 && steps[steps.length - 1]?.parsed?.success === false),
                lastCommandFingerprint,
                lastStepSucceeded: steps.length > 0 ? Boolean(steps[steps.length - 1]?.parsed?.success) : null
            }
        });
        seeded = null;
        if (planned.done) {
            const pending = buildCoverageRemaining(requirements, covered);
            if (pending.length > 0 && Object.values(requirements).some(Boolean)) {
                noProgressCount += 1;
                onProgress?.({
                    type: 'terminal_no_progress_tick',
                    step,
                    reason: 'planner_done_without_full_coverage',
                    noProgressCount,
                    noProgressLimit,
                    coverageRemaining: pending
                });
                if (noProgressCount >= noProgressLimit) {
                    ok = false;
                    finalSummary = `terminal_no_progress_stop: planner reached done without satisfying coverage for ${noProgressCount} cycle(s).`;
                    onProgress?.({
                        type: 'terminal_no_progress_stop',
                        step,
                        reason: 'planner_done_without_full_coverage',
                        noProgressCount,
                        noProgressLimit,
                        coverageRemaining: pending
                    });
                    break;
                }
                continue;
            }
            finalSummary = sanitize(planned.reason || 'terminal planner completed.');
            break;
        }
        const normalized = normalizeTerminalPlanStep({
            ...planned,
            cwd: planned.cwd || session.getCwd()
        }, { workspaceDir: session.getCwd() });
        const validated = validateTerminalPlanStep(normalized, { workspaceDir: session.getCwd() });
        const commandText = [sanitize(validated.command), ...(Array.isArray(validated.args) ? validated.args : [])]
            .map((item) => sanitize(item))
            .filter(Boolean)
            .join(' ');
        onProgress?.({
            type: 'terminal_step_start',
            step,
            command: validated.command,
            args: validated.args,
            commandText,
            cwd: validated.cwd,
            reason: validated.reason
        });
        await appendLogLineSafe(logPath, `step=${step} start command="${commandText}" cwd="${sanitize(validated.cwd)}"`);
        const executed = await executeTerminalPlanStep(validated);
        const parsed = summarizeExecutionResult(executed);
        const coverageDelta = extractCoverageDelta({ planned: validated, executed });
        covered.gitStatus = covered.gitStatus || Boolean(coverageDelta.gitStatus);
        covered.currentBranch = covered.currentBranch || Boolean(coverageDelta.currentBranch);
        covered.printWorkingDirectory = covered.printWorkingDirectory || Boolean(coverageDelta.printWorkingDirectory);
        covered.listDirectory = covered.listDirectory || Boolean(coverageDelta.listDirectory);
        covered.currentUser = covered.currentUser || Boolean(coverageDelta.currentUser);
        covered.nodeVersion = covered.nodeVersion || Boolean(coverageDelta.nodeVersion);
        covered.pythonVersion = covered.pythonVersion || Boolean(coverageDelta.pythonVersion);
        const commandFingerprint = commandFingerprintFromPlan(validated);
        const addedCoverage = Object.values(coverageDelta).some(Boolean);
        if (parsed.success && !addedCoverage && commandFingerprint && commandFingerprint === lastCommandFingerprint) {
            stagnantRepeatCount += 1;
        } else {
            stagnantRepeatCount = 0;
        }
        if (buildCoverageRemaining(requirements, covered).length > 0 && !addedCoverage) {
            noProgressCount += 1;
        } else {
            noProgressCount = 0;
        }
        lastCommandFingerprint = commandFingerprint;
        session.record({
            step,
            command: validated.command,
            args: validated.args,
            cwd: validated.cwd,
            exitCode: executed.exitCode
        });
        steps.push({
            step,
            planned: validated,
            result: executed,
            parsed,
            coverageDelta
        });
        onProgress?.({
            type: 'terminal_step_done',
            step,
            ok: parsed.success,
            exitCode: executed.exitCode,
            summary: parsed.summary,
            command: validated.command,
            args: validated.args,
            commandText,
            cwd: validated.cwd,
            timedOut: Boolean(executed.timedOut),
            stdout: sanitize(executed.stdout),
            stderr: sanitize(executed.stderr),
            details: sanitize(parsed.details),
            coverageDelta,
            coverageRemaining: buildCoverageRemaining(requirements, covered)
        });
        onProgress?.({
            type: 'terminal_coverage_update',
            step,
            coverageDelta,
            coverageRemaining: buildCoverageRemaining(requirements, covered),
            noProgressCount,
            noProgressLimit
        });
        await appendLogLineSafe(
            logPath,
            [
                `step=${step} done ok=${String(Boolean(parsed.success))} exitCode=${String(executed.exitCode)} timedOut=${String(Boolean(executed.timedOut))}`,
                `command="${commandText}"`,
                `cwd="${sanitize(validated.cwd)}"`,
                `stdout="${sanitize(executed.stdout)}"`,
                `stderr="${sanitize(executed.stderr)}"`
            ].join(' ')
        );
        if (!parsed.success) {
            ok = false;
        }
        finalSummary = parsed.summary;
        const afterCoverageRemaining = buildCoverageRemaining(requirements, covered);
        if (afterCoverageRemaining.length > 0 && noProgressCount >= noProgressLimit) {
            ok = false;
            finalSummary = `terminal_no_progress_stop: no new coverage for ${noProgressCount} step(s).`;
            onProgress?.({
                type: 'terminal_no_progress_stop',
                step,
                reason: 'no_new_coverage',
                noProgressCount,
                noProgressLimit,
                coverageRemaining: afterCoverageRemaining
            });
            break;
        }
        if (afterCoverageRemaining.length <= 0 && Object.values(requirements).some(Boolean)) {
            break;
        }
    }

    if (steps.length >= maxLoop && !finalSummary) {
        finalSummary = `terminal planner reached max steps (${maxLoop}).`;
        ok = false;
    }
    const result = {
        ok,
        goal: safeGoal,
        runDir,
        logPath,
        summary: finalSummary || 'terminal task finished.',
        steps
    };
    await fsPromises.writeFile(path.join(runDir, 'result.json'), JSON.stringify(result, null, 2), 'utf8');
    return result;
};
