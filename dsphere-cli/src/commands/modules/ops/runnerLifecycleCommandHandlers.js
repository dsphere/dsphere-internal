import { getSessionUserId } from '../../../sessionStore.js';
import { readSchedulerSnapshot } from './schedulerCommand.js';

export const createRunnerLifecycleHandlers = (deps = {}) => {
    const {
        fs,
        path,
        process,
        spawn,
        fileURLToPath,
        config,
        RUNNER_BASE_DIR,
        S,
        WHITE,
        GRAY,
        CYAN,
        YELLOW,
        BOLD,
        BR_CYAN,
        BR_GREEN,
        BR_YELLOW,
        c,
        colorStatus,
        printJson,
        printKv,
        printHint,
        printWarn,
        printError,
        printSuccess,
        printSection,
        withLoading,
        syncConfigFromServer,
        ensureSigninAndFetchRunnerConfigForStart,
        resolveJobFolderPath,
        resolveDisplayUser,
        toTitleCase,
        printBanner,
        createDesktopRunnerController
    } = deps;

    const resolveLockFilePath = () => path.join(config.workspaceDir, '.runner.lock.json');

    const readLockFile = () => {
        const lockFilePath = resolveLockFilePath();
        try {
            if (!fs.existsSync(lockFilePath)) return null;
            const raw = fs.readFileSync(lockFilePath, 'utf8');
            return JSON.parse(raw);
        } catch {
            return null;
        }
    };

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

    const cmdStartForeground = async ({ flags } = {}) => {
        await withLoading('Loading Runner Config', () => ensureSigninAndFetchRunnerConfigForStart({ flags }), { enabled: !flags?.json });
        if (!flags?.json && !flags?.['no-banner']) {
            await printBanner();
            console.log('');
        }
        const controller = createDesktopRunnerController({ exitOnShutdown: true });
        await controller.start();
        return controller;
    };

    const cmdStart = async ({ flags }) => {
        if (flags.foreground || flags.f) {
            return cmdStartForeground({ flags });
        }
        await withLoading('Loading Runner Config', () => ensureSigninAndFetchRunnerConfigForStart({ flags }), { enabled: !flags.json });

        const lock = readLockFile();
        if (lock?.pid && isPidAlive(lock.pid)) {
            console.log(c(YELLOW, `Runner daemon is already running (pid=${lock.pid}, started=${lock.startedAt || '-'}).`));
            console.log(`Use ${c(CYAN, 'dsphere stop')} to stop it first, or ${c(CYAN, 'dsphere start --foreground')} to run in foreground.`);
            return;
        }

        const currentFile = fileURLToPath(import.meta.url);
        const cliPath = path.resolve(path.dirname(currentFile), '..', '..', '..', 'cli.js');

        await fs.promises.mkdir(config.logDir, { recursive: true });
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const daemonLogPath = path.join(config.logDir, `daemon-${timestamp}-${process.pid}.log`);
        const logFd = fs.openSync(daemonLogPath, 'a');

        const child = spawn(process.execPath, [cliPath, 'start', '--foreground', '--no-banner'], {
            cwd: RUNNER_BASE_DIR,
            stdio: ['ignore', logFd, logFd],
            detached: true,
            env: process.env,
            windowsHide: true
        });
        child.unref();
        const childPid = child.pid;
        fs.closeSync(logFd);

        await new Promise((resolve) => setTimeout(resolve, 1200));

        if (!isPidAlive(childPid)) {
            printError('Daemon process exited immediately. Check log:');
            printHint(daemonLogPath);
            try {
                const tail = fs.readFileSync(daemonLogPath, 'utf8').trim().split('\n').slice(-10).join('\n');
                if (tail) console.error(tail);
            } catch { /* ignore */ }
            process.exit(1);
        }

        if (flags.json) {
            printJson({ started: true, pid: childPid, logPath: daemonLogPath });
            return;
        }
        await printBanner();
        console.log('');
        printSuccess(`Daemon started ${c(GRAY, `(pid ${c(WHITE, String(childPid))})`)}`);
        console.log('');
        printKv('Log', c(GRAY, daemonLogPath));
        printKv('Machine', c(WHITE, config.machineName));
        printKv('Job Path', resolveJobFolderPath() ? c(BR_CYAN, resolveJobFolderPath()) : c(GRAY, '(not set)'));
        console.log('');
        printHint(`${c(GRAY, 'Use')} ${c(BR_CYAN, 'dsphere status')} ${c(GRAY, 'to check,')} ${c(BR_CYAN, 'dsphere stop')} ${c(GRAY, 'to stop.')}`);
        console.log();
    };

    const cmdStop = async ({ flags }) => {
        await withLoading('Loading Runner Config', () => ensureSigninAndFetchRunnerConfigForStart({ flags }), { enabled: !flags?.json });
        const lock = readLockFile();
        if (!lock?.pid) {
            printWarn('No runner daemon lock file found.');
            return;
        }
        const pid = Number(lock.pid);
        if (!isPidAlive(pid)) {
            const lockFilePath = resolveLockFilePath();
            printWarn(`Daemon (pid ${c(WHITE, String(pid))}) is not running. Cleaning stale lock.`);
            try { fs.unlinkSync(lockFilePath); } catch { /* ignore */ }
            if (flags.json) {
                printJson({ stopped: false, pid, reason: 'not_running' });
            }
            return;
        }
        try {
            process.kill(pid, 'SIGTERM');
        } catch (error) {
            printError(`Failed to stop pid ${pid}: ${error?.message || error}`);
            process.exit(1);
        }

        let alive = true;
        for (let i = 0; i < 20; i++) {
            await new Promise((resolve) => setTimeout(resolve, 300));
            if (!isPidAlive(pid)) { alive = false; break; }
        }

        if (alive) {
            printWarn(`Daemon did not exit after 6s. Force killing${S.ellipsis}`);
            try { process.kill(pid, 'SIGKILL'); } catch { /* ignore */ }
            await new Promise((resolve) => setTimeout(resolve, 500));
        }

        if (flags.json) {
            printJson({ stopped: true, pid });
            return;
        }
        printSuccess(`Daemon stopped ${c(GRAY, `(pid ${pid})`)}`);
    };

    const cmdPid = async ({ flags }) => {
        const wantRemote = flags.remote || flags.refresh;
        if (wantRemote) {
            await withLoading('Syncing Runner Config', () => syncConfigFromServer(), { enabled: !flags.json });
        } else {
            deps.applyCachedConfig?.();
        }
        const lock = readLockFile();
        const pid = lock?.pid ?? null;
        const alive = pid ? isPidAlive(pid) : false;
        const jobPath = resolveJobFolderPath() || null;
        const freshness = deps.lastSyncTimestamp?.() || null;

        if (flags.json) {
            printJson({ pid, alive, startedAt: lock?.startedAt || null, jobPath, freshness });
            return;
        }

        if (!pid) {
            printWarn('No daemon process found.');
            return;
        }

        if (alive) {
            console.log(`  ${c(BR_GREEN, S.dot)}  PID ${c(BR_GREEN + BOLD, String(pid))}  ${c(GRAY, `running since ${lock.startedAt || 'unknown'}`)}`);
            if (jobPath) console.log(`     ${c(GRAY, S.arrow + ' jobs')}  ${c(BR_CYAN, jobPath)}`);
        } else {
            console.log(`  ${c(BR_YELLOW, S.dot)}  PID ${c(BR_YELLOW, String(pid))}  ${c(GRAY, 'not running (stale lock)')}`);
        }
        if (freshness) {
            console.log(`     ${c(GRAY, `config freshness: ${freshness}`)}`);
        }
    };

    const cmdStatus = async ({ flags }) => {
        const wantRemote = flags.remote || flags.refresh;
        if (wantRemote) {
            await withLoading('Syncing Runner Config', () => syncConfigFromServer(), { enabled: !flags.json });
        } else {
            deps.applyCachedConfig?.();
        }
        const lock = readLockFile();
        const daemonRunning = lock?.pid ? isPidAlive(lock.pid) : false;
        const freshness = deps.lastSyncTimestamp?.() || null;
        const schedulerSnapshot = readSchedulerSnapshot();
        const vibeCodeAgentSync = schedulerSnapshot?.vibeCodeAgentSync || null;

        if (flags.json) {
            printJson({
                daemon: {
                    running: daemonRunning,
                    pid: lock?.pid || null,
                    machineName: lock?.machineName || null,
                    startedAt: lock?.startedAt || null
                },
                config: {
                    serverUrl: config.serverUrl,
                    machineName: config.machineName,
                    userRole: config.userRole,
                    userId: getSessionUserId() || null,
                    jobFolderPath: resolveJobFolderPath() || null
                },
                vibeCodeAgentSync,
                freshness
            });
            return;
        }
        printSection('Daemon');
        if (daemonRunning) {
            printKv('Status', colorStatus('running'));
            printKv('PID', c(BR_GREEN + BOLD, String(lock.pid)));
            printKv('Machine', c(WHITE, lock.machineName));
            printKv('Started', c(WHITE, lock.startedAt));
            printKv('Agent Sync Last', vibeCodeAgentSync?.lastSyncAt ? c(WHITE, vibeCodeAgentSync.lastSyncAt) : c(GRAY, '-'));
            printKv(
                'Agent Sync Count',
                Number.isFinite(Number(vibeCodeAgentSync?.lastDetectedCount))
                    ? c(WHITE, String(Number(vibeCodeAgentSync.lastDetectedCount)))
                    : c(GRAY, '-')
            );
        } else if (lock?.pid) {
            printKv('Status', c(BR_YELLOW, `${S.dot} stale lock`));
            printKv('Last PID', c(BR_YELLOW, String(lock.pid)));
            printKv('Last Started', c(GRAY, lock.startedAt));
        } else {
            printKv('Status', colorStatus('stopped'));
        }

        const displayUser = resolveDisplayUser();
        printSection('Config');
        printKv('Server', c(BR_CYAN, config.serverUrl));
        printKv('Machine', c(WHITE, config.machineName));
        printKv('User', displayUser.value ? `${c(WHITE, displayUser.value)} ${c(GRAY, S.bullet)} ${c(WHITE, toTitleCase(config.userRole))}` : c(GRAY, '(Not Set)'));
        printKv('runner-workspace', config.jobFolderPath ? c(BR_CYAN, config.jobFolderPath) : resolveJobFolderPath() ? c(BR_CYAN, resolveJobFolderPath()) : c(GRAY, '(not set)'));
        printKv('Logs', c(GRAY, config.logDir));
        if (freshness) {
            printKv('Config Freshness', c(GRAY, freshness));
        }
        console.log('');
    };

    return {
        cmdStartForeground,
        cmdStart,
        cmdStop,
        cmdPid,
        cmdStatus
    };
};
