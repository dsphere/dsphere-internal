import { getSessionUserId } from '../../../sessionStore.js';

export const createRdtaskCommandHandlers = (deps = {}) => {
    const {
        process,
        config,
        ApiClient,
        STATUS_COLORS,
        S,
        WHITE,
        GRAY,
        BR_MAGENTA,
        BR_YELLOW,
        BR_CYAN,
        BR_GREEN,
        BR_RED,
        BOLD,
        c,
        colorStatus,
        printJson,
        printSection,
        printKv,
        printSuccess,
        printWarn,
        printError,
        printHint,
        withLoading,
        syncConfigFromServer,
        makeQueue,
        scanInstalledVibeCodeAgents
    } = deps;

    const printJobRow = (job, index) => {
        const task = job.task || {};
        const num = c(GRAY, String(index + 1).padStart(3, ' '));
        const statusText = colorStatus(job.statusBucket || '?');
        const title = c(WHITE, String(task.title || task.id || 'Untitled').slice(0, 48));
        const id = c(GRAY, String(task.id || '-').slice(0, 24));
        const productLine = task.productLine?.name || task.productLine?.id || '';
        const plLabel = productLine ? c(BR_MAGENTA, ` ${S.bullet} ${productLine}`) : '';
        console.log(`   ${num}  ${statusText}  ${title}${plLabel}`);
        console.log(`        ${c(GRAY, S.bar)}  ${id}${job.filePath ? `  ${c(GRAY, job.filePath)}` : ''}`);
    };

    const cmdRdtaskList = async ({ flags }) => {
        await withLoading('Syncing Runner Config', () => syncConfigFromServer(), { enabled: !flags.json });
        const queue = makeQueue();
        if (!queue.isEnabled()) {
            printError('RDTASK queue is not enabled. Configure job folder in Technical Center.');
            process.exit(1);
        }
        const result = await withLoading('Loading RDTASK Jobs', () => queue.listJobs(), { enabled: !flags.json });
        if (flags.json) {
            printJson(result);
            return;
        }
        const bucketFilter = String(flags.bucket || '').trim().toLowerCase();

        printSection('RDTASK Jobs');
        printKv('runner-workspace', config.jobFolderPath ? c(BR_CYAN, config.jobFolderPath) : c(GRAY, '(not set)'));
        printKv('Total', c(WHITE + BOLD, String(result.all.length)));

        const bucketNames = Object.keys(result.buckets || {});
        for (const bucketName of bucketNames) {
            if (bucketFilter && bucketName !== bucketFilter) continue;
            const jobs = result.buckets[bucketName] || [];
            const bucketColor = STATUS_COLORS[bucketName] || WHITE;
            console.log(`\n  ${c(bucketColor + BOLD, S.bar)}  ${c(BOLD + WHITE, bucketName.toUpperCase())} ${c(GRAY, `(${jobs.length})`)}`);
            if (jobs.length === 0) {
                console.log(`     ${c(GRAY, '(empty)')}`);
                continue;
            }
            for (let i = 0; i < jobs.length; i++) {
                printJobRow(jobs[i], i);
            }
        }
        console.log('');
    };

    const cmdRdtaskCreate = async ({ flags }) => {
        await withLoading('Syncing Runner Config', () => syncConfigFromServer(), { enabled: !flags.json });
        const queue = makeQueue();
        if (!queue.isEnabled()) {
            printError('RDTASK queue is not enabled.');
            process.exit(1);
        }
        const payload = {
            title: flags.title,
            description: flags.description,
            priority: flags.priority,
            id: flags.id,
            taskCategory: flags['task-category'],
            rdtaskStatus: flags['rdtask-status'],
            expectation: flags.expectation,
            productLine: {
                name: flags['product-line'] || undefined,
                id: flags['product-line-id'] || undefined
            }
        };
        const result = await withLoading('Creating RDTASK Job', () => queue.createJob(payload), { enabled: !flags.json });
        if (flags.json) {
            printJson(result);
            return;
        }
        printSuccess('Task created');
        console.log('');
        printKv('ID', c(WHITE, result.task?.id));
        printKv('Title', c(WHITE, result.task?.title));
        printKv('Bucket', colorStatus(result.bucket));
        printKv('Priority', c(BR_YELLOW, result.task?.priority || 'normal'));
        if (result.task?.productLine?.name) {
            printKv('Product Line', c(BR_MAGENTA, result.task.productLine.name));
        }
        printKv('File', c(GRAY, result.filePath));
        console.log('');
    };

    const cmdRdtaskClaim = async ({ flags }) => {
        await withLoading('Syncing Runner Config', () => syncConfigFromServer(), { enabled: !flags.json });
        const queue = makeQueue();
        if (!queue.isEnabled()) {
            printError('RDTASK queue is not enabled.');
            process.exit(1);
        }
        const filePath = String(flags.file || '').trim();
        let task;
        if (filePath) {
            task = await withLoading('Claiming RDTASK Job', () => queue.claimTaskByFilePath(filePath), { enabled: !flags.json });
        } else {
            task = await withLoading('Claiming RDTASK Job', () => queue.claimNextTask(), { enabled: !flags.json });
        }
        if (!task) {
            printWarn('No queued RDTASK jobs found.');
            return;
        }
        if (flags.json) {
            printJson(task);
            return;
        }
        printSuccess('Task claimed');
        console.log('');
        printKv('ID', c(WHITE, task.id));
        printKv('Title', c(WHITE + BOLD, task.title));
        printKv('Status', colorStatus(task.status));
        printKv('Claimed At', c(GRAY, task.claimedAt));
        printKv('Claimed By', `${c(WHITE, task.claimedBy?.machineName || '-')} ${c(GRAY, S.bullet)} ${c(GRAY, task.claimedBy?.userRole || '-')}`);
        printKv('File', c(GRAY, task.filePath));
        console.log('');
    };

    const cmdRdtaskMove = async ({ flags }) => {
        await withLoading('Syncing Runner Config', () => syncConfigFromServer(), { enabled: !flags.json });
        const queue = makeQueue();
        if (!queue.isEnabled()) {
            printError('RDTASK queue is not enabled.');
            process.exit(1);
        }
        const filePath = String(flags.file || '').trim();
        const toBucket = String(flags.to || '').trim();
        if (!filePath) {
            printError('Missing --file <path>');
            process.exit(1);
        }
        if (!toBucket) {
            printError('Missing --to <bucket> (queue|claimed|invalid|completed)');
            process.exit(1);
        }
        const result = await withLoading('Moving RDTASK Job', () => queue.moveJob({ filePath, toBucket }), { enabled: !flags.json });
        if (flags.json) {
            printJson(result);
            return;
        }
        printSuccess(`Moved to ${c(WHITE + BOLD, result.bucket)}`);
        printHint(c(GRAY, result.filePath));
    };

    const cmdRdtaskDelete = async ({ flags }) => {
        await withLoading('Syncing Runner Config', () => syncConfigFromServer(), { enabled: !flags.json });
        const queue = makeQueue();
        if (!queue.isEnabled()) {
            printError('RDTASK queue is not enabled.');
            process.exit(1);
        }
        const filePath = String(flags.file || '').trim();
        if (!filePath) {
            printError('Missing --file <path>');
            process.exit(1);
        }
        const result = await withLoading('Deleting RDTASK Job', () => queue.deleteJob({ filePath }), { enabled: !flags.json });
        if (flags.json) {
            printJson(result);
            return;
        }
        printSuccess(`Deleted ${c(GRAY, result.filePath)}`);
    };

    const cmdRdtaskUpdate = async ({ flags }) => {
        await withLoading('Syncing Runner Config', () => syncConfigFromServer(), { enabled: !flags.json });
        const queue = makeQueue();
        if (!queue.isEnabled()) {
            printError('RDTASK queue is not enabled.');
            process.exit(1);
        }
        const filePath = String(flags.file || '').trim();
        if (!filePath) {
            printError('Missing --file <path>');
            process.exit(1);
        }
        const payload = { filePath };
        if (flags.title) payload.title = flags.title;
        if (flags.description) payload.description = flags.description;
        const result = await withLoading('Updating RDTASK Job', () => queue.updateJobFields(payload), { enabled: !flags.json });
        if (flags.json) {
            printJson(result);
            return;
        }
        printSuccess('Task updated');
        console.log('');
        printKv('Title', c(WHITE + BOLD, result.task?.title));
        printKv('Description', result.task?.description ? c(WHITE, result.task.description) : c(GRAY, '(none)'));
        printKv('File', c(GRAY, result.filePath));
        console.log('');
    };

    const cmdRdtaskPrompt = async ({ flags }) => {
        await withLoading('Syncing Runner Config', () => syncConfigFromServer(), { enabled: !flags.json });
        if (!getSessionUserId()) {
            printError('Sign-in required. Run "dsphere signin".');
            process.exit(1);
        }
        const queue = makeQueue();
        if (!queue.isEnabled()) {
            printError('RDTASK queue is not enabled.');
            process.exit(1);
        }
        const filePath = String(flags.file || '').trim();
        if (!filePath) {
            printError('Missing --file <path>');
            process.exit(1);
        }
        const apiClient = new ApiClient();
        const localProjects = await withLoading('Loading Local Projects', () => apiClient.getRunnerLocalProjects(getSessionUserId()), { enabled: !flags.json });
        const result = await withLoading('Building Cursor Prompt', () => queue.buildPromptOnly({
            filePath,
            localProjects: Array.isArray(localProjects) ? localProjects : []
        }), { enabled: !flags.json });
        if (flags.json) {
            printJson(result);
            return;
        }
        printSection('Cursor Prompt');
        printKv('Task', c(WHITE + BOLD, result.taskTitle || result.taskId));
        printKv('File', c(GRAY, result.filePath));
        console.log(`\n  ${c(GRAY, S.boxTL + S.boxH.repeat(56) + S.boxTR)}`);
        for (const pLine of String(result.prompt || '').split('\n')) {
            console.log(`  ${c(GRAY, S.boxV)} ${pLine}`);
        }
        console.log(`  ${c(GRAY, S.boxBL + S.boxH.repeat(56) + S.boxBR)}\n`);
    };

    const cmdRdtaskCursor = async ({ argv, flags }) => {
        await withLoading('Syncing Runner Config', () => syncConfigFromServer(), { enabled: !flags.json });
        if (!getSessionUserId()) {
            printError('Sign-in required. Run "dsphere signin".');
            process.exit(1);
        }
        const queue = makeQueue();
        if (!queue.isEnabled()) {
            printError('RDTASK queue is not enabled.');
            process.exit(1);
        }
        const filePath = String(flags.file || '').trim();
        const apiClient = new ApiClient();
        const localProjects = await withLoading('Loading Local Projects', () => apiClient.getRunnerLocalProjects(getSessionUserId()), { enabled: !flags.json });
        const detectedScan = scanInstalledVibeCodeAgents
            ? await withLoading('Scanning Installed Agents', () => scanInstalledVibeCodeAgents(), { enabled: !flags.json })
            : { agents: [] };

        let targetFilePath = filePath;
        if (!targetFilePath) {
            const task = await withLoading('Claiming RDTASK Job', () => queue.claimNextTask(), { enabled: !flags.json });
            if (!task) {
                printWarn('No queued RDTASK jobs found.');
                return;
            }
            printSuccess(`Claimed: ${c(WHITE + BOLD, task.title || task.id || 'unknown')}`);
            targetFilePath = task.filePath;
        }

        const separatorIndex = argv.findIndex((item) => item === '--');
        let cursorCommand;
        if (separatorIndex >= 0) {
            cursorCommand = argv.slice(separatorIndex + 1).join(' ').trim() || undefined;
        }

        const result = await withLoading('Launching Cursor Handoff', () => queue.startJobInCursor({
            filePath: targetFilePath,
            cursorCommand,
            localProjects: Array.isArray(localProjects) ? localProjects : [],
            detectedAgents: Array.isArray(detectedScan?.agents) ? detectedScan.agents : []
        }), { enabled: !flags.json });

        if (flags.json) {
            printJson(result);
            return;
        }
        if (!result?.started && result?.reason === 'CURSOR_COMMAND_NOT_CONFIGURED') {
            printWarn('No Cursor CLI command configured.');
            printHint(`Set ${c(BR_YELLOW, 'CLI_RUNNER_CURSOR_CLI_COMMAND')} or pass one after ${c(BR_YELLOW, '"--"')}.`);
            if (result?.prompt) {
                console.log(`\n  ${c(GRAY, S.boxTL + S.boxH.repeat(56) + S.boxTR)}`);
                for (const pLine of String(result.prompt).split('\n')) {
                    console.log(`  ${c(GRAY, S.boxV)} ${pLine}`);
                }
                console.log(`  ${c(GRAY, S.boxBL + S.boxH.repeat(56) + S.boxBR)}`);
            }
            return;
        }
        printSection('Cursor Handoff');
        printKv('Status', result?.started ? c(BR_GREEN, `${S.check} launched`) : c(BR_RED, `${S.cross} failed`));
        if (result?.pid) printKv('PID', c(WHITE, String(result.pid)));
        if (result?.command) printKv('Command', c(GRAY, result.command));
        printKv('File', c(GRAY, result?.filePath));
        if (result?.localProject) {
            printKv('Project', `${c(WHITE, result.localProject.projectName)} ${c(GRAY, S.arrow)} ${c(GRAY, result.localProject.projectPath)}`);
        }
        if (result?.fallbackReason) {
            printKv('Fallback', c(BR_YELLOW, result.fallbackReason));
        }
        console.log('');
    };

    return {
        cmdRdtaskList,
        cmdRdtaskCreate,
        cmdRdtaskClaim,
        cmdRdtaskMove,
        cmdRdtaskDelete,
        cmdRdtaskUpdate,
        cmdRdtaskPrompt,
        cmdRdtaskCursor
    };
};
