import fs from 'fs/promises';
import path from 'path';
import { spawn } from 'child_process';
import { TaskQueue, readJsonFile, sanitizeFileSegment, toResolvedPath } from './taskQueue.js';
import {
    startCursorBuiltin as startCursorBuiltinImpl,
    focusOrOpenCursorWorkspace
} from '../integration/cursorOperations.js';
import {
    launchVibeAgentBuiltin,
    resolvePreferredRdtaskAgent
} from '../integration/vibeAgentOperations.js';

const validateRdtask = (task) => {
    if (!task || typeof task !== 'object') {
        throw new Error('RDTASK must be a JSON object');
    }
    return {};
};
const isLegacySourceProjectValidationError = (error) => {
    const message = String(error?.message || error || '');
    return message.includes('RDTASK must include sourceProject.name and sourceProject.filePath')
        || message.includes('sourceProject.name and sourceProject.filePath are required');
};
const normalizeLower = (value) => String(value || '').trim().toLowerCase();
const RDTASK_LEASE_MS = Math.max(60_000, Number.parseInt(String(process.env.RUNNER_RDTASK_LEASE_MS || '1800000'), 10) || 1_800_000);
const RDTASK_MAX_ATTEMPTS = Math.max(1, Number.parseInt(String(process.env.RUNNER_RDTASK_MAX_ATTEMPTS || '3'), 10) || 3);

const normalizeAttempts = (value) => {
    const parsed = Number.parseInt(String(value || ''), 10);
    if (!Number.isFinite(parsed) || parsed <= 0) return RDTASK_MAX_ATTEMPTS;
    return Math.max(1, Math.min(20, parsed));
};

const toIsoOrEmpty = (value) => {
    const ts = new Date(String(value || '')).getTime();
    if (!Number.isFinite(ts) || ts <= 0) return '';
    return new Date(ts).toISOString();
};

const persistPromptSnapshot = async ({ filePath, task, prompt, command }) => {
    if (!filePath || !task || typeof task !== 'object') return;
    const nextTask = {
        ...task,
        aiPrompt: String(prompt || ''),
        aiPromptSentAt: new Date().toISOString(),
        aiPromptCommand: String(command || '')
    };
    await fs.writeFile(filePath, `${JSON.stringify(nextTask, null, 2)}\n`, 'utf8');
};

const parseGitRepoList = (value) => {
    const raw = String(value || '').trim();
    if (!raw) return [];
    return Array.from(new Set(
        raw
            .split(/[\n,;]+/g)
            .map((item) => String(item || '').trim())
            .filter(Boolean)
    ));
};

const deriveRepoDirNameFromUrl = (repoUrl) => {
    const sanitized = String(repoUrl || '').trim().replace(/[\\/]+$/, '');
    if (!sanitized) return '';
    const tail = sanitized.split('/').pop() || '';
    return tail.replace(/\.git$/i, '').trim();
};

const pathExists = async (targetPath) => {
    try {
        await fs.access(targetPath);
        return true;
    } catch {
        return false;
    }
};

const runGitCommand = ({ args, cwd }) => new Promise((resolve, reject) => {
    const child = spawn('git', args, {
        cwd: cwd || process.cwd(),
        shell: false,
        env: { ...process.env }
    });
    let stdout = '';
    let stderr = '';
    child.stdout?.on('data', (buf) => { stdout += String(buf || ''); });
    child.stderr?.on('data', (buf) => { stderr += String(buf || ''); });
    child.on('error', (error) => reject(error));
    child.on('close', (code) => {
        if (code !== 0) {
            const err = new Error(`git ${args.join(' ')} failed (exit=${code}): ${stderr || stdout || 'unknown error'}`);
            err.code = code;
            err.stdout = stdout;
            err.stderr = stderr;
            return reject(err);
        }
        return resolve({ stdout, stderr });
    });
});

const persistTaskProgressSnapshot = async ({ filePath, task, step, totalSteps, message }) => {
    if (!filePath || !task || typeof task !== 'object') return;
    const nowIso = new Date().toISOString();
    const nextTask = {
        ...task,
        executionProgress: {
            step,
            totalSteps,
            message: String(message || ''),
            updatedAt: nowIso
        }
    };
    await fs.writeFile(filePath, `${JSON.stringify(nextTask, null, 2)}\n`, 'utf8');
    return nextTask;
};


export class RdtaskQueue extends TaskQueue {
    constructor({ jobFolderPath, machineName, userRole, userId }) {
        super({ jobFolderPath, machineName, userRole, userId, queueLabel: 'RDTASK' });
    }

    validateTask(task) {
        return validateRdtask(task);
    }

    isNonFatalValidationError(error) {
        return isLegacySourceProjectValidationError(error);
    }

    buildClaimedTask(task) {
        const nowIso = new Date().toISOString();
        const currentAttempt = Math.max(0, Number.parseInt(String(task?.attemptNo || '0'), 10) || 0);
        const maxAttempts = normalizeAttempts(task?.maxAttempts);
        return {
            ...task,
            status: 'claimed',
            claimedAt: nowIso,
            attemptNo: currentAttempt + 1,
            maxAttempts,
            leaseId: `${Date.now()}_${sanitizeFileSegment(task?.id || 'rdtask-lease', 'lease')}`,
            leasedAt: nowIso,
            leaseExpiresAt: new Date(Date.now() + RDTASK_LEASE_MS).toISOString(),
            claimedBy: {
                machineName: this.machineName,
                userRole: this.userRole
            }
        };
    }

    async claimNextTask() {
        await this.sweepExpiredClaimedTasks();
        return super.claimNextTask();
    }

    failedDir() {
        if (this.isQueueFolderBase()) return path.join(path.dirname(this.baseDir), 'failed');
        return path.join(this.baseDir, 'failed');
    }

    async sweepExpiredClaimedTasks() {
        if (!this.isEnabled()) return;
        await this.ensureStructure();
        await fs.mkdir(this.failedDir(), { recursive: true });
        let entries = [];
        try {
            entries = await fs.readdir(this.claimedDir(), { withFileTypes: true });
        } catch {
            return;
        }
        const nowMs = Date.now();
        for (const entry of entries) {
            if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.json')) continue;
            const claimedPath = path.join(this.claimedDir(), entry.name);
            const task = await readJsonFile(claimedPath);
            if (!task || typeof task !== 'object') continue;
            const leaseExpiresAt = toIsoOrEmpty(task?.leaseExpiresAt);
            if (!leaseExpiresAt) continue;
            const expiresMs = new Date(leaseExpiresAt).getTime();
            if (!Number.isFinite(expiresMs) || expiresMs > nowMs) continue;
            const attemptNo = Math.max(0, Number.parseInt(String(task?.attemptNo || '0'), 10) || 0);
            const maxAttempts = normalizeAttempts(task?.maxAttempts);
            const nowIso = new Date().toISOString();
            if (attemptNo >= maxAttempts) {
                const failedTask = {
                    ...task,
                    status: 'failed',
                    finishedAt: nowIso,
                    updatedAt: nowIso,
                    leaseId: null,
                    leasedAt: null,
                    leaseExpiresAt: null,
                    message: String(task?.message || '').trim() || 'RDTASK lease timed out and reached max attempts'
                };
                const failedPath = path.join(this.failedDir(), entry.name);
                await fs.writeFile(failedPath, `${JSON.stringify(failedTask, null, 2)}\n`, 'utf8');
                await fs.unlink(claimedPath);
                continue;
            }
            const requeuedTask = {
                ...task,
                status: 'queued',
                updatedAt: nowIso,
                leaseId: null,
                leasedAt: null,
                leaseExpiresAt: null,
                claimedAt: null,
                claimedBy: null
            };
            const queuePath = path.join(this.queueDir(), entry.name);
            await fs.writeFile(queuePath, `${JSON.stringify(requeuedTask, null, 2)}\n`, 'utf8');
            await fs.unlink(claimedPath);
        }
    }

    async claimTaskByFilePath(filePath) {
        return super.claimTaskByFilePath(filePath);
    }

    buildCursorPrompt(task, taskFilePath, localProject) {
        const title = String(task?.title || '').trim() || 'Untitled RDTASK';
        const description = String(task?.description || '').trim();
        const taskId = String(task?.id || '').trim() || '-';
        const productLineName = String(
            task?.productLine && typeof task.productLine === 'object'
                ? task.productLine.name || task.productLine.id || ''
                : ''
        ).trim() || '-';
        const projectName = String(localProject?.projectName || '').trim() || '-';
        const projectPath = String(localProject?.projectPath || '').trim() || '-';
        const systemType = String(localProject?.systemType || '').trim() || '-';
        const claimedTaskDir = String(path.dirname(String(taskFilePath || '')) || '').trim() || '-';
        const archiveBasePath = projectPath !== '-' ? path.join(projectPath, '.dsphere', '.coding', '.conversation') : '.dsphere/.coding/.conversation';
        const archiveFolderName = taskId !== '-' ? taskId : '<yyyyMMdd_HHmmss_SSS>_<uniqueId>';
        const aiCodingInstruction = String(task?.aiCodingInstruction || '').trim();
        const expectation = String(task?.expectation || '').trim();
        const priority = String(task?.priority || 'Medium').trim();
        const category = String(task?.taskCategory || task?.category || '').trim();
        const status = String(task?.rdtaskStatus || task?.status || '').trim();
        const taskModule = String(task?.module || '').trim();
        const descLines = [aiCodingInstruction, description].filter(Boolean).join('\n');
        const serverUrl = String(process.env.RUNNER_SERVER_URL || 'http://localhost:8443').replace(/\/+$/, '');
        const v1Base = taskId !== '-' ? `${serverUrl}/api/automation/v1/rd-tasks/${taskId}` : '';
        const branchCallbackUrl = v1Base ? `${v1Base}/branch` : '';
        const prdLinkCallbackUrl = v1Base ? `${v1Base}/link` : '';
        const designDocsGetUrl = v1Base ? `${v1Base}/links` : '';
        const designDocsPutUrl = v1Base ? `${v1Base}/link` : '';
        return [
            'Pick up this claimed RDTASK from the claimed bucket path below and implement it in repo.',
            'IMPORTANT: Run everything autonomously. Do NOT pause for human approval at any step. Execute plan and implementation in one continuous run without waiting for confirmation.',
            '',
            `Task ID: ${taskId}`,
            `RDTASK Title (metadata only, NOT the instruction): ${title}`,
            `Product Line: ${productLineName}`,
            `Local Project: ${projectName}`,
            `Local Project Path: ${projectPath}`,
            `System Type: ${systemType}`,
            `Claimed Bucket Directory: ${claimedTaskDir}`,
            `Claimed Task JSON: ${taskFilePath}`,
            '',
            'Required:',
            '- Read the task JSON fully.',
            '- Implement minimal safe changes.',
            '- Run relevant verification.',
            '- Report changed files and result.',
            '- Conversation archive is mandatory when code changes.',
            `- Archive base directory: ${archiveBasePath}`,
            `- For this RDTASK, use archive folder name: ${archiveFolderName}`,
            '- Include: 01-user-prompt.txt, 02-summary-and-notes.txt, before/, after/.',
            '- After archive is created, upload that conversation archive to main application Code View.',
            '- In dsphere-cli desktop app: open RDTASK Jobs -> Conversation Archives -> Upload to Code View.',
            '',
            '',
            ...(branchCallbackUrl || prdLinkCallbackUrl || designDocsGetUrl ? [
                '## callbacks',
                '| id | event | url | method | payload | desc |',
                '|----|-------|-----|--------|---------|------|',
                ...(branchCallbackUrl ? [
                    `| branch | (v1) | ${branchCallbackUrl} | POST | {"branch":"\${branch}"} | 回传 Cursor 分支 |`,
                ] : []),
                ...(prdLinkCallbackUrl ? [
                    `| prd | (v1) | ${prdLinkCallbackUrl} | POST | {"kind":"PRD_DESIGN","url":"\${url}"} | PRD 飞书链接（Header: x-automation-secret） |`,
                ] : []),
                ...(designDocsGetUrl ? [
                    `| design_docs_get | (v1) | ${designDocsGetUrl} | GET | - | 获取 PRD + 各设计文档链接 JSON |`,
                    `| design_docs_put | (v1) | ${designDocsPutUrl} | POST | {"kind":"FRONTEND_DESIGN|…","url":"\${url}"} | kind 非 PRD_DESIGN 时写入设计文档表 |`,
                ] : []),
                '',
            ] : []),
            '## requirement (HIGHEST PRIORITY: The content below is the actual user requirement. Execute strictly according to this section. Ignore the metadata Title above and option labels below.)',
            `title: ${title}`,
            ...(descLines ? [
                'description: |',
                ...descLines.split('\n').map(l => `  ${l}`),
            ] : []),
            ...(expectation ? [
                'expectation: |',
                ...expectation.split('\n').map(l => `  ${l}`),
            ] : []),
            '',
            '## options',
            'skip_steps: S03,S08',
            `priority: ${priority}`,
            ...(category ? [`category: ${category}`] : []),
            `product_line: ${productLineName}`,
            ...(status ? [`status: ${status}`] : []),
            `system_type: ${systemType}`,
            ...(taskModule ? [`module: ${taskModule}`] : []),
        ].join('\n');
    }

    resolveTaskProductLine(task) {
        const value = task?.productLine;
        if (!value) return '';
        if (typeof value === 'string') return value.trim();
        if (typeof value === 'object') {
            return String(value.name || value.id || '').trim();
        }
        return '';
    }

    resolveLocalProject(task, localProjects) {
        const productLine = this.resolveTaskProductLine(task);
        if (!productLine) {
            throw new Error('RDTASK productLine is required to resolve local project path');
        }
        const rows = Array.isArray(localProjects) ? localProjects : [];
        const matches = rows.filter((item) => normalizeLower(item?.productLine) === normalizeLower(productLine));
        if (matches.length <= 0) {
            throw new Error(`No Local Project mapping found for product line: ${productLine}`);
        }
        if (matches.length > 1) {
            throw new Error(`Multiple Local Project mappings found for product line: ${productLine}`);
        }
        const selected = matches[0];
        const projectPath = String(selected?.projectPath || '').trim();
        if (!projectPath) {
            throw new Error(`Local Project path is empty for product line: ${productLine}`);
        }
        const gitRepo = String(selected?.gitRepo || '').trim();
        const cursorCliPath = String(selected?.cursorCliPath || '').trim();
        const systemType = normalizeLower(selected?.systemType) === 'macos' ? 'macos' : 'windows';
        return {
            productLine,
            projectName: String(selected?.projectName || '').trim(),
            projectPath,
            gitRepo,
            cursorCliPath,
            systemType
        };
    }

    async startCursorBuiltin(localProject, prompt, taskFilePath, task, options = {}) {
        return startCursorBuiltinImpl(localProject, prompt, taskFilePath, task, options);
    }

    async buildPromptOnly(payload = {}) {
        if (!this.isEnabled()) throw new Error('RDTASK queue is not enabled');
        await this.ensureStructure();
        const rawFilePath = String(payload?.filePath || '').trim();
        if (!rawFilePath) throw new Error('filePath is required');
        const targetPath = path.isAbsolute(rawFilePath)
            ? rawFilePath
            : path.resolve(this.bucketsRootDir(), rawFilePath);
        const task = await readJsonFile(targetPath);
        if (!task) {
            throw new Error('Invalid or unreadable rdtask file');
        }
        validateRdtask(task);
        const localProject = this.resolveLocalProject(task, payload?.localProjects);
        const prompt = this.buildCursorPrompt(task, targetPath, localProject);
        return {
            prompt,
            filePath: targetPath,
            taskId: String(task?.id || '').trim() || null,
            taskTitle: String(task?.title || '').trim() || null
        };
    }

    async startJobInCursor(payload = {}) {
        if (!this.isEnabled()) throw new Error('RDTASK queue is not enabled');
        await this.ensureStructure();
        const rawFilePath = String(payload?.filePath || '').trim();
        if (!rawFilePath) throw new Error('filePath is required');
        const requestedPath = path.isAbsolute(rawFilePath)
            ? rawFilePath
            : path.resolve(this.bucketsRootDir(), rawFilePath);
        let targetPath = requestedPath;
        const queueDir = toResolvedPath(this.queueDir());
        const completedDir = toResolvedPath(this.completedDir());
        const targetDir = toResolvedPath(path.dirname(targetPath));
        if (targetDir === queueDir) {
            const claimed = await this.claimTaskByFilePath(targetPath);
            targetPath = claimed.filePath;
        }
        if (targetDir === completedDir) {
            throw new Error('Completed RDTASK job cannot be started again');
        }
        let task = await readJsonFile(targetPath);
        if (!task) {
            throw new Error('Invalid or unreadable rdtask file');
        }
        validateRdtask(task);
        const localProject = this.resolveLocalProject(task, payload?.localProjects);
        const prompt = String(payload?.overridePrompt || task?.paramsMd || '').trim()
            || this.buildCursorPrompt(task, targetPath, localProject);
        const totalSteps = 3;
        const progress = async (step, message) => {
            const stepMessage = String(message || '').trim();
            if (!stepMessage) return;
            console.log(`[rdtask][workflow][${step}/${totalSteps}] ${stepMessage}`);
            const nextTask = await persistTaskProgressSnapshot({
                filePath: targetPath,
                task,
                step,
                totalSteps,
                message: stepMessage
            });
            if (nextTask && typeof nextTask === 'object') {
                task = nextTask;
            }
        };

        // Step 1: Ensure local project path exists.
        await progress(1, `Checking local project path: ${localProject.projectPath}`);
        const projectPathAlreadyExists = await pathExists(localProject.projectPath);
        if (!projectPathAlreadyExists) {
            await fs.mkdir(localProject.projectPath, { recursive: true });
            await progress(1, `Created local project path: ${localProject.projectPath}`);
        } else {
            await progress(1, `Local project path exists: ${localProject.projectPath}`);
        }

        // Step 2: Ensure configured git repos are present (skip pull if already exists).
        const repoList = parseGitRepoList(localProject.gitRepo);
        if (repoList.length <= 0) {
            await progress(2, 'No configured git repo found for this local project; skipping repo check');
        } else {
            await progress(2, `Checking ${repoList.length} git repo(s)`);
            for (let i = 0; i < repoList.length; i += 1) {
                const repoUrl = repoList[i];
                const repoDirName = deriveRepoDirNameFromUrl(repoUrl) || `repo_${i + 1}`;
                const repoTargetDir = path.join(localProject.projectPath, repoDirName);
                const gitMarker = path.join(repoTargetDir, '.git');
                const hasGitRepo = await pathExists(gitMarker);
                if (!hasGitRepo) {
                    await progress(2, `Repo ${i + 1}/${repoList.length}: cloning ${repoUrl}`);
                    await runGitCommand({
                        args: ['clone', '--depth', '1', repoUrl, repoTargetDir],
                        cwd: localProject.projectPath
                    });
                    await progress(2, `Repo ${i + 1}/${repoList.length}: clone complete (${repoDirName})`);
                } else {
                    await progress(2, `Repo ${i + 1}/${repoList.length}: using existing (${repoDirName})`);
                }
            }
        }

        // Step 3: Start code agent with goal in the local project path.
        await progress(3, `Starting code agent in local project path: ${localProject.projectPath}`);
        const selectedAgent = resolvePreferredRdtaskAgent({
            task,
            detectedAgents: payload?.detectedAgents
        });
        const selectedAgentType = String(selectedAgent?.agentType || '').trim().toLowerCase() || 'cursor';
        let builtin;
        if (selectedAgentType === 'cursor') {
            const reuseWindow = payload?.reuseWindow !== false && payload?.focusExisting !== false;
            try {
                const focusResult = await focusOrOpenCursorWorkspace(localProject.projectPath, { reuse: reuseWindow });
                if (!focusResult.ok) {
                    console.warn('[rdtask] Cursor GUI focus/open skipped:', focusResult.reason || 'unknown');
                }
            } catch (err) {
                console.warn('[rdtask] Cursor GUI focus/open (non-fatal):', err?.message || err);
            }
            const forcedCursorAgentPath = String(localProject.cursorCliPath || '').trim();
            builtin = await this.startCursorBuiltin(
                localProject,
                prompt,
                targetPath,
                task,
                forcedCursorAgentPath ? { forcedCursorAgentPath } : {}
            );
        } else {
            const launched = await launchVibeAgentBuiltin({
                agentType: selectedAgentType,
                detectedAgent: selectedAgent?.detectedAgent || null,
                localProject,
                promptText: prompt,
                taskFilePath: targetPath,
                task
            });
            builtin = {
                started: true,
                pid: launched?.pid || null,
                command: launched?.command || '',
                localProject,
                agentType: selectedAgentType,
                fallbackReason: selectedAgent?.usedFallback
                    ? `requested_${String(selectedAgent?.wantedAgentType || '').trim() || 'agent'}_not_found`
                    : undefined
            };
        }
        await persistPromptSnapshot({
            filePath: targetPath,
            task,
            prompt,
            command: builtin.command
        });
        await progress(3, `Code agent started${builtin?.command ? ` (${builtin.command})` : ''}`);
        if (builtin.started) {
            try {
                const completedPath = path.join(this.completedDir(), path.basename(targetPath));
                await fs.rename(targetPath, completedPath);
                console.log(`[rdtask] Moved completed task to: ${completedPath}`);
            } catch (moveErr) {
                console.warn(`[rdtask] Could not move task to completed: ${moveErr?.message || moveErr}`);
            }
        }
        return {
            ...builtin,
            filePath: targetPath,
            prompt
        };
    }

    async listJobs() {
        return super.listJobs();
    }

    async moveJob({ filePath, toBucket }) {
        return super.moveJob({ filePath, toBucket });
    }

    async deleteJob({ filePath }) {
        return super.deleteJob({ filePath });
    }

    async updateJobFields({ filePath, title, description }) {
        if (!this.isEnabled()) throw new Error('RDTASK queue is not enabled');
        const sourcePath = String(filePath || '').trim();
        if (!sourcePath) throw new Error('filePath is required');

        const resolvedSourcePath = toResolvedPath(sourcePath);
        const root = toResolvedPath(this.bucketsRootDir());
        const rel = path.relative(root, resolvedSourcePath);
        if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
            throw new Error('filePath must be inside RDTASK buckets root');
        }

        const task = await readJsonFile(resolvedSourcePath);
        if (!task) throw new Error('Invalid rdtask JSON');
        validateRdtask(task);

        const nextTitle = typeof title === 'string' ? title.trim() : '';
        const nextDescription = typeof description === 'string' ? description.trim() : '';

        const updated = {
            ...task,
            title: nextTitle || task.title,
            description: nextDescription || undefined
        };
        validateRdtask(updated);

        await fs.writeFile(resolvedSourcePath, `${JSON.stringify(updated, null, 2)}\n`, 'utf8');
        return { updated: true, filePath: resolvedSourcePath, task: updated };
    }

    async createJob(payload = {}) {
        if (!this.isEnabled()) throw new Error('RDTASK queue is not enabled');
        await this.ensureStructure();

        const nowIso = new Date().toISOString();
        const taskId = String(payload?.id || '').trim() || `rdt_${Date.now()}`;
        const title = String(payload?.title || taskId).trim() || taskId;
        const payloadProductLine = payload?.productLine && typeof payload.productLine === 'object'
            ? payload.productLine
            : {};
        const description = String(payload?.description || '').trim();
        const expectation = String(payload?.expectation || '').trim();
        const taskCategory = String(payload?.taskCategory || '').trim();
        const rdtaskStatus = String(payload?.rdtaskStatus || '').trim();
        const paramsMd = String(payload?.paramsMd || '').trim();
        const aiCodingInstruction = String(payload?.aiCodingInstruction || '').trim();
        const userId = payload?.userId != null && String(payload.userId).trim() !== ''
            ? String(payload.userId).trim()
            : undefined;
        const operator = payload?.operator && typeof payload.operator === 'object'
            ? {
                id: payload.operator.id != null ? String(payload.operator.id).trim() || undefined : undefined,
                name: String(payload.operator.name || '').trim() || undefined,
                email: String(payload.operator.email || '').trim() || undefined
            }
            : undefined;
        const job = {
            id: taskId,
            title,
            description: description || undefined,
            expectation: expectation || undefined,
            taskCategory: taskCategory || undefined,
            rdtaskStatus: rdtaskStatus || undefined,
            status: 'queued',
            priority: String(payload?.priority || 'Medium').trim() || 'Medium',
            createdAt: String(payload?.createdAt || nowIso),
            productLine: {
                id: String(payloadProductLine?.id || '').trim() || undefined,
                name: String(payloadProductLine?.name || '').trim() || undefined
            },
            requirements: Array.isArray(payload?.requirements) ? payload.requirements : [],
            acceptanceCriteria: Array.isArray(payload?.acceptanceCriteria) ? payload.acceptanceCriteria : [],
            constraints: Array.isArray(payload?.constraints) ? payload.constraints : [],
            ...(paramsMd ? { paramsMd } : {}),
            ...(aiCodingInstruction ? { aiCodingInstruction } : {}),
            ...(userId ? { userId } : {}),
            ...(operator && (operator.id || operator.name || operator.email) ? { operator } : {}),
            dispatchedAt: nowIso,
            dispatchedBy: {
                machineName: this.machineName,
                userRole: this.userRole,
                ...(userId ? { userId } : {})
            }
        };

        const fileName = `${Date.now()}_${sanitizeFileSegment(taskId)}_${sanitizeFileSegment(title, 'rdtask')}.json`;
        const targetPath = path.join(this.queueDir(), fileName);
        await fs.writeFile(targetPath, `${JSON.stringify(job, null, 2)}\n`, 'utf8');
        return {
            fileName,
            filePath: targetPath,
            bucket: 'queue',
            task: job
        };
    }
}
