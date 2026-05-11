import { getSessionUserId } from '../../../sessionStore.js';

export const createManualCommandHandlers = (deps = {}) => {
    const {
        fs,
        path,
        process,
        config,
        ApiClient,
        resolveManualLocalProject,
        buildProductManualPrompt,
        S,
        WHITE,
        GRAY,
        BR_CYAN,
        BR_GREEN,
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
        makeQueue
    } = deps;

    const resolveManualJobIdentity = (flags = {}) => ({
        productLineId: String(flags['product-line-id'] || '').trim() || undefined,
        productLineName: String(flags['product-line'] || '').trim() || undefined
    });

    const cmdManualQueue = async ({ flags }) => {
        await withLoading('Syncing Runner Config', () => syncConfigFromServer(), { enabled: !flags.json });
        if (!getSessionUserId()) {
            printError('Sign-in required. Run "dsphere signin".');
            process.exit(1);
        }
        const apiClient = new ApiClient();
        const identity = resolveManualJobIdentity(flags);
        if (!identity.productLineId && !identity.productLineName) {
            printError('Missing --product-line or --product-line-id');
            process.exit(1);
        }
        const payload = {
            ...identity,
            mode: 'queue',
            projectName: String(flags['project-name'] || '').trim() || undefined,
            projectPath: String(flags['project-path'] || '').trim() || undefined,
            message: String(flags.message || '').trim() || undefined,
            userId: String(getSessionUserId())
        };
        const job = await withLoading('Queueing Product Manual Job', () => apiClient.createManualJob(payload), { enabled: !flags.json });
        if (flags.json) {
            printJson(job);
            return;
        }
        printSuccess('Product Manual Job Queued');
        console.log('');
        printKv('Job ID', c(WHITE + BOLD, job?.id || '-'));
        printKv('Product Line', c(WHITE, job?.productLineName || '-'));
        printKv('Status', colorStatus(job?.status || 'queued'));
        console.log('');
    };

    const cmdManualInit = async ({ flags }) => {
        await withLoading('Syncing Runner Config', () => syncConfigFromServer(), { enabled: !flags.json });
        if (!getSessionUserId()) {
            printError('Sign-in required. Run "dsphere signin".');
            process.exit(1);
        }
        const apiClient = new ApiClient();
        const identity = resolveManualJobIdentity(flags);
        if (!identity.productLineId && !identity.productLineName) {
            printError('Missing --product-line or --product-line-id');
            process.exit(1);
        }
        const localProjects = await withLoading('Loading Local Projects', () => apiClient.getRunnerLocalProjects(getSessionUserId()), { enabled: !flags.json });
        const localProject = resolveManualLocalProject({
            localProjects,
            productLineName: identity.productLineName || '',
            projectPathOverride: String(flags['project-path'] || '').trim() || undefined,
            projectNameOverride: String(flags['project-name'] || '').trim() || undefined
        });
        const job = await withLoading('Creating Product Manual Job', () => apiClient.createManualJob({
            ...identity,
            mode: 'direct',
            projectName: localProject.projectName,
            projectPath: localProject.projectPath,
            userId: String(getSessionUserId())
        }), { enabled: !flags.json });

        const prompt = buildProductManualPrompt({
            jobId: job?.id,
            productLineName: job?.productLineName || localProject.productLine,
            projectName: localProject.projectName,
            projectPath: localProject.projectPath
        });
        const queue = makeQueue();
        const pseudoTask = {
            id: String(job?.id || ''),
            title: `${localProject.productLine} Product Manual`,
            productLine: { name: localProject.productLine }
        };
        const launch = await withLoading('Launching Cursor Product Scan', () => queue.startCursorBuiltin(
            localProject,
            prompt,
            `manual-job:${String(job?.id || '')}`,
            pseudoTask,
            { forcedCursorAgentPath: String(localProject.cursorCliPath || '').trim() || undefined }
        ), { enabled: !flags.json });

        await apiClient.updateManualJobStatus({
            jobId: String(job?.id || ''),
            status: 'running',
            progressPercent: 15,
            message: 'Cursor scan task launched',
            cursorPid: launch?.pid || null,
            cursorCommand: launch?.command || '',
            runnerMachineName: config.machineName
        });

        const result = {
            jobId: String(job?.id || ''),
            started: true,
            pid: launch?.pid || null,
            command: launch?.command || null,
            prompt
        };
        if (flags.json) {
            printJson(result);
            return;
        }
        printSuccess('Product Manual Scan Started');
        console.log('');
        printKv('Job ID', c(WHITE + BOLD, result.jobId));
        printKv('PID', result.pid ? c(WHITE, String(result.pid)) : c(GRAY, '-'));
        printKv('Command', result.command ? c(GRAY, result.command) : c(GRAY, '-'));
        printHint(`Upload results with ${c(BR_CYAN, `dsphere manual:upload --job-id ${result.jobId} --manual-file PRODUCT_MANUAL.md --context-file PRODUCT_MANUAL.context.json`)}`);
        console.log('');
    };

    const cmdManualStatus = async ({ flags }) => {
        await withLoading('Syncing Runner Config', () => syncConfigFromServer(), { enabled: !flags.json });
        if (!getSessionUserId()) {
            printError('Sign-in required. Run "dsphere signin".');
            process.exit(1);
        }
        const apiClient = new ApiClient();
        const jobId = String(flags['job-id'] || '').trim();
        if (jobId) {
            const job = await withLoading('Loading Product Manual Job', () => apiClient.getManualJob(jobId), { enabled: !flags.json });
            if (flags.json) {
                printJson(job);
                return;
            }
            if (!job) {
                printWarn('Product manual job not found.');
                return;
            }
            printSection('Product Manual Job');
            printKv('Job ID', c(WHITE + BOLD, job.id));
            printKv('Product Line', c(WHITE, job.productLineName || '-'));
            printKv('Status', colorStatus(job.status || 'queued'));
            printKv('Progress', c(WHITE, `${job.progressPercent || 0}%`));
            printKv('Message', job.message ? c(GRAY, job.message) : c(GRAY, '-'));
            printKv('Manual ID', job.manualId ? c(BR_CYAN, job.manualId) : c(GRAY, '-'));
            console.log('');
            return;
        }
        const jobs = await withLoading('Loading Product Manual Jobs', () => apiClient.listManualJobs({
            productLineId: String(flags['product-line-id'] || '').trim() || undefined,
            status: String(flags.status || '').trim() || undefined,
            limit: flags.limit ? Number(flags.limit) : undefined
        }), { enabled: !flags.json });
        if (flags.json) {
            printJson(jobs);
            return;
        }
        printSection(`Product Manual Jobs (${Array.isArray(jobs) ? jobs.length : 0})`);
        for (const job of (Array.isArray(jobs) ? jobs : [])) {
            console.log(`    ${c(BR_CYAN, S.arrow)} ${c(WHITE, job.id)} ${c(GRAY, S.bullet)} ${c(WHITE, job.productLineName || '-')}`);
            console.log(`      ${colorStatus(job.status || 'queued')} ${c(GRAY, S.bullet)} ${c(GRAY, `${job.progressPercent || 0}%`)}`);
        }
        console.log('');
    };

    const cmdManualUpload = async ({ flags }) => {
        await withLoading('Syncing Runner Config', () => syncConfigFromServer(), { enabled: !flags.json });
        if (!getSessionUserId()) {
            printError('Sign-in required. Run "dsphere signin".');
            process.exit(1);
        }
        const jobId = String(flags['job-id'] || '').trim();
        const manualFile = String(flags['manual-file'] || '').trim();
        const contextFile = String(flags['context-file'] || '').trim();
        if (!jobId) {
            printError('Missing --job-id');
            process.exit(1);
        }
        if (!manualFile || !contextFile) {
            printError('Missing --manual-file or --context-file');
            process.exit(1);
        }
        const manualPath = path.resolve(process.cwd(), manualFile);
        const contextPath = path.resolve(process.cwd(), contextFile);
        const contextRaw = await withLoading('Reading Manual Context JSON', async () => fs.promises.readFile(contextPath, 'utf8'), { enabled: !flags.json });
        try {
            JSON.parse(contextRaw);
        } catch {
            printError('context-file must be valid JSON.');
            process.exit(1);
        }
        const apiClient = new ApiClient();
        const manualUpload = await withLoading('Uploading Manual Markdown File', () => apiClient.uploadFile(
            manualPath,
            'product-manuals/manual-markdown'
        ), { enabled: !flags.json });
        const contextUpload = await withLoading('Uploading Manual Context File', () => apiClient.uploadFile(
            contextPath,
            'product-manuals/manual-context'
        ), { enabled: !flags.json });
        const completed = await withLoading('Uploading Product Manual', () => apiClient.completeManualJob({
            jobId,
            userId: String(getSessionUserId()),
            manualMarkdownFilePath: manualUpload?.filePath || null,
            manualMarkdownFileUrl: manualUpload?.url || manualUpload?.ossUrl || null,
            manualContextFilePath: contextUpload?.filePath || null,
            manualContextFileUrl: contextUpload?.url || contextUpload?.ossUrl || null,
            resultMarkdownPath: manualUpload?.filePath || manualPath,
            resultContextPath: contextUpload?.filePath || contextPath,
            status: 'approved'
        }), { enabled: !flags.json });
        if (flags.json) {
            printJson(completed);
            return;
        }
        printSuccess('Product Manual Uploaded');
        console.log('');
        printKv('Job ID', c(WHITE + BOLD, jobId));
        printKv('Status', colorStatus(completed?.status || 'completed'));
        printKv('Manual ID', completed?.manualId ? c(BR_CYAN, completed.manualId) : c(GRAY, '-'));
        console.log('');
    };

    return {
        cmdManualQueue,
        cmdManualInit,
        cmdManualStatus,
        cmdManualUpload
    };
};
