import fs from 'fs/promises';
import path from 'path';

export const ensureDir = async (targetPath) => {
    await fs.mkdir(targetPath, { recursive: true });
};

export const safeParseJson = (raw) => {
    try {
        return JSON.parse(raw);
    } catch {
        return null;
    }
};

export const readJsonFile = async (fullPath) => {
    const raw = await fs.readFile(fullPath, 'utf8');
    return safeParseJson(raw);
};

export const toTimestamp = (value) => {
    const time = new Date(value || '').getTime();
    return Number.isFinite(time) ? time : Number.MAX_SAFE_INTEGER;
};

export const CORE_BUCKETS = ['queue', 'claimed', 'invalid', 'completed'];

export const sanitizeFileSegment = (value, fallback = 'task') => String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    || fallback;

export const toResolvedPath = (value) => path.resolve(String(value || ''));

export class TaskQueue {
    constructor({ jobFolderPath, machineName, userRole, userId, queueLabel = 'Task' }) {
        this.baseDir = String(jobFolderPath || '').trim() || null;
        this.machineName = machineName;
        this.userRole = userRole || 'developer';
        this.userId = String(userId || '').trim() || null;
        this.queueLabel = String(queueLabel || 'Task');
    }

    validateTask(task) {
        if (!task || typeof task !== 'object') {
            throw new Error(`${this.queueLabel} must be a JSON object`);
        }
        return {};
    }

    isNonFatalValidationError() {
        return false;
    }

    buildClaimedTask(task) {
        return {
            ...task,
            status: 'claimed',
            claimedAt: new Date().toISOString(),
            claimedBy: {
                machineName: this.machineName,
                userRole: this.userRole
            }
        };
    }

    isEnabled() {
        return Boolean(this.baseDir);
    }

    isQueueFolderBase() {
        return path.basename(this.baseDir || '').toLowerCase() === 'queue';
    }

    bucketsRootDir() {
        if (this.isQueueFolderBase()) return path.dirname(this.baseDir);
        return this.baseDir;
    }

    queueDir() {
        if (this.isQueueFolderBase()) return this.baseDir;
        return path.join(this.baseDir, 'queue');
    }

    queueScanDirs() {
        return [toResolvedPath(this.queueDir())];
    }

    claimedDir() {
        if (this.isQueueFolderBase()) return path.join(path.dirname(this.baseDir), 'claimed');
        return path.join(this.baseDir, 'claimed');
    }

    invalidDir() {
        if (this.isQueueFolderBase()) return path.join(path.dirname(this.baseDir), 'invalid');
        return path.join(this.baseDir, 'invalid');
    }

    completedDir() {
        if (this.isQueueFolderBase()) return path.join(path.dirname(this.baseDir), 'completed');
        return path.join(this.baseDir, 'completed');
    }

    bucketDir(folderName) {
        const key = String(folderName || '').trim().toLowerCase();
        if (key === 'queue') return this.queueDir();
        if (key === 'claimed') return this.claimedDir();
        if (key === 'invalid') return this.invalidDir();
        if (key === 'completed') return this.completedDir();
        return path.join(this.bucketsRootDir(), folderName);
    }

    async ensureStructure() {
        if (!this.isEnabled()) return;
        await ensureDir(this.queueDir());
        await ensureDir(this.claimedDir());
        await ensureDir(this.invalidDir());
        await ensureDir(this.completedDir());
    }

    async claimNextTask() {
        if (!this.isEnabled()) return null;
        await this.ensureStructure();
        const scanDirs = this.queueScanDirs();
        const jsonFiles = [];
        for (const dirPath of scanDirs) {
            try {
                const entries = await fs.readdir(dirPath, { withFileTypes: true });
                for (const entry of entries) {
                    if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.json')) continue;
                    jsonFiles.push({
                        fileName: entry.name,
                        fullPath: path.join(dirPath, entry.name),
                        sourceDir: dirPath
                    });
                }
            } catch {
                // Ignore missing or unreadable queue dir.
            }
        }
        if (jsonFiles.length <= 0) return null;

        const tasks = [];
        for (const item of jsonFiles) {
            const { fileName, fullPath } = item;
            const raw = await fs.readFile(fullPath, 'utf8');
            const task = safeParseJson(raw);
            if (!task) {
                const invalidPath = path.join(this.invalidDir(), fileName);
                await fs.rename(fullPath, invalidPath);
                continue;
            }
            try {
                this.validateTask(task);
                tasks.push({
                    fileName,
                    fullPath,
                    sourceDir: item.sourceDir,
                    task
                });
            } catch {
                const invalidPath = path.join(this.invalidDir(), fileName);
                await fs.rename(fullPath, invalidPath);
            }
        }
        if (tasks.length <= 0) return null;
        tasks.sort((a, b) => toTimestamp(a.task?.createdAt) - toTimestamp(b.task?.createdAt));
        const next = tasks[0];
        const claimedTask = this.buildClaimedTask(next.task);
        const claimedPath = path.join(this.claimedDir(), next.fileName);
        await fs.writeFile(claimedPath, `${JSON.stringify(claimedTask, null, 2)}\n`, 'utf8');
        await fs.unlink(next.fullPath);
        return {
            ...claimedTask,
            filePath: claimedPath
        };
    }

    async claimTaskByFilePath(filePath) {
        if (!this.isEnabled()) throw new Error(`${this.queueLabel} queue is not enabled`);
        await this.ensureStructure();
        const sourcePath = toResolvedPath(filePath);
        const queueDir = toResolvedPath(this.queueDir());
        const sourceDir = toResolvedPath(path.dirname(sourcePath));
        if (sourceDir !== queueDir) {
            throw new Error('Only queue bucket jobs can be claimed directly');
        }
        const task = await readJsonFile(sourcePath);
        if (!task) {
            const invalidPath = path.join(this.invalidDir(), path.basename(sourcePath));
            await fs.rename(sourcePath, invalidPath);
            throw new Error(`Invalid ${this.queueLabel.toLowerCase()} JSON moved to invalid bucket`);
        }
        this.validateTask(task);
        const claimedTask = this.buildClaimedTask(task);
        const claimedPath = path.join(this.claimedDir(), path.basename(sourcePath));
        await fs.writeFile(claimedPath, `${JSON.stringify(claimedTask, null, 2)}\n`, 'utf8');
        await fs.unlink(sourcePath);
        return {
            ...claimedTask,
            filePath: claimedPath
        };
    }

    async listJobs() {
        if (!this.isEnabled()) {
            return { enabled: false, baseDir: null, queue: [], claimed: [], invalid: [], completed: [], all: [], buckets: {} };
        }
        await this.ensureStructure();
        const readBucket = async (folderName) => {
            const dirPath = this.bucketDir(folderName);
            let entries = [];
            try {
                entries = await fs.readdir(dirPath, { withFileTypes: true });
            } catch (error) {
                if (error?.code === 'ENOENT') return [];
                throw error;
            }
            const results = [];
            for (const entry of entries) {
                if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.json')) continue;
                const fullPath = path.join(dirPath, entry.name);
                const task = await readJsonFile(fullPath);
                const validationError = (() => {
                    try {
                        this.validateTask(task);
                        return null;
                    } catch (error) {
                        if (this.isNonFatalValidationError(error)) return null;
                        return String(error?.message || `Invalid ${this.queueLabel.toLowerCase()}`);
                    }
                })();
                results.push({
                    fileName: entry.name,
                    filePath: fullPath,
                    statusBucket: folderName,
                    task: task || null,
                    validationError
                });
            }
            results.sort((a, b) => toTimestamp(b?.task?.createdAt) - toTimestamp(a?.task?.createdAt));
            return results;
        };

        let rootEntries = [];
        try {
            rootEntries = await fs.readdir(this.bucketsRootDir(), { withFileTypes: true });
        } catch (error) {
            if (error?.code !== 'ENOENT') throw error;
        }
        const discoveredBuckets = rootEntries
            .filter((entry) => entry.isDirectory())
            .map((entry) => entry.name);
        const bucketNames = Array.from(new Set([...CORE_BUCKETS, ...discoveredBuckets]));
        const bucketData = await Promise.all(bucketNames.map(async (bucketName) => [bucketName, await readBucket(bucketName)]));
        const buckets = Object.fromEntries(bucketData);
        const queue = buckets.queue || [];
        const claimed = buckets.claimed || [];
        const invalid = buckets.invalid || [];
        const completed = buckets.completed || [];
        const all = bucketNames.flatMap((bucketName) => buckets[bucketName] || []);

        return {
            enabled: true,
            baseDir: this.baseDir,
            queue,
            claimed,
            invalid,
            completed,
            all,
            buckets
        };
    }

    async moveJob({ filePath, toBucket }) {
        if (!this.isEnabled()) throw new Error(`${this.queueLabel} queue is not enabled`);
        if (!['queue', 'claimed', 'invalid', 'completed'].includes(String(toBucket || ''))) {
            throw new Error('Invalid destination bucket');
        }
        const sourcePath = String(filePath || '').trim();
        if (!sourcePath) throw new Error('filePath is required');
        const destinationPath = path.join(this.bucketDir(toBucket), path.basename(sourcePath));
        await ensureDir(path.dirname(destinationPath));
        await fs.rename(sourcePath, destinationPath);
        return { filePath: destinationPath, bucket: toBucket };
    }

    async deleteJob({ filePath }) {
        if (!this.isEnabled()) throw new Error(`${this.queueLabel} queue is not enabled`);
        const sourcePath = String(filePath || '').trim();
        if (!sourcePath) throw new Error('filePath is required');
        const resolvedSourcePath = toResolvedPath(sourcePath);
        const root = toResolvedPath(this.bucketsRootDir());
        const rel = path.relative(root, resolvedSourcePath);
        if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
            throw new Error(`filePath must be inside ${this.queueLabel} buckets root`);
        }
        await fs.unlink(resolvedSourcePath);
        return { deleted: true, filePath: resolvedSourcePath };
    }
}
