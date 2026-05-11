import fs from 'fs/promises';
import path from 'path';
import JSZip from 'jszip';

const toIso = () => new Date().toISOString();

const sanitizePathSegment = (value, fallback = 'item') => {
    const cleaned = String(value || '')
        .trim()
        .replace(/[^a-zA-Z0-9._-]+/g, '_')
        .replace(/_{2,}/g, '_')
        .replace(/^_+|_+$/g, '');
    return cleaned || fallback;
};

const parseJsonSafe = (value) => {
    if (!value) return null;
    try {
        return JSON.parse(String(value));
    } catch {
        return null;
    }
};

const resolveSafeZipOutputPath = (baseDir, entryName) => {
    const normalized = String(entryName || '')
        .replace(/\\/g, '/')
        .replace(/^\/+/, '')
        .trim();
    if (!normalized) return null;
    const parts = normalized
        .split('/')
        .map((part) => part.trim())
        .filter(Boolean);
    if (parts.length <= 0) return null;
    if (parts.some((part) => part === '..')) {
        throw new Error(`invalid zip entry path: ${entryName}`);
    }
    return path.join(baseDir, ...parts);
};

const resolveRunnerJobsRootDir = (jobFolderPathValue) => {
    const normalizedBaseDir = String(jobFolderPathValue || '').trim();
    if (!normalizedBaseDir) return '';
    const isQueueFolderBase = path.basename(normalizedBaseDir).toLowerCase() === 'queue';
    return isQueueFolderBase ? path.dirname(normalizedBaseDir) : normalizedBaseDir;
};

const resolveSkillInstallJobsDirs = (jobFolderPathValue) => {
    const root = resolveRunnerJobsRootDir(jobFolderPathValue);
    if (!root) return null;
    const baseDir = path.join(root, 'skill-install-jobs');
    return {
        baseDir,
        queueDir: path.join(baseDir, 'queue'),
        claimedDir: path.join(baseDir, 'claimed'),
        completedDir: path.join(baseDir, 'completed'),
        failedDir: path.join(baseDir, 'failed')
    };
};

export class SkillInstallQueue {
    constructor({ jobFolderPath, workspaceDir, machineName }) {
        this.jobFolderPath = String(jobFolderPath || '').trim();
        this.workspaceDir = String(workspaceDir || '').trim();
        this.machineName = String(machineName || '').trim() || 'unknown-machine';
    }

    isEnabled() {
        return Boolean(this.jobFolderPath && this.workspaceDir);
    }

    async ensureDirs() {
        const dirs = resolveSkillInstallJobsDirs(this.jobFolderPath);
        if (!dirs) return null;
        await fs.mkdir(dirs.queueDir, { recursive: true });
        await fs.mkdir(dirs.claimedDir, { recursive: true });
        await fs.mkdir(dirs.completedDir, { recursive: true });
        await fs.mkdir(dirs.failedDir, { recursive: true });
        return dirs;
    }

    async readQueueRows(dirPath) {
        let entries = [];
        try {
            entries = await fs.readdir(dirPath, { withFileTypes: true });
        } catch {
            return [];
        }
        const rows = [];
        for (const entry of entries) {
            if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.json')) continue;
            const fullPath = path.join(dirPath, entry.name);
            let raw = '';
            try {
                raw = await fs.readFile(fullPath, 'utf8');
            } catch {
                continue;
            }
            const task = parseJsonSafe(raw);
            if (!task || typeof task !== 'object') continue;
            rows.push({
                fileName: entry.name,
                fullPath,
                task
            });
        }
        rows.sort((a, b) => {
            const ta = new Date(String(a?.task?.createdAt || '')).getTime() || Number.MAX_SAFE_INTEGER;
            const tb = new Date(String(b?.task?.createdAt || '')).getTime() || Number.MAX_SAFE_INTEGER;
            return ta - tb;
        });
        return rows;
    }

    async claimNextTask() {
        if (!this.isEnabled()) return null;
        const dirs = await this.ensureDirs();
        if (!dirs?.queueDir) return null;
        const rows = await this.readQueueRows(dirs.queueDir);
        if (rows.length <= 0) return null;
        const next = rows[0];
        const claimedTask = {
            ...next.task,
            status: 'running',
            updatedAt: toIso(),
            startedAt: toIso(),
            runnerMachineName: this.machineName
        };
        const claimedPath = path.join(dirs.claimedDir, next.fileName);
        await fs.writeFile(claimedPath, `${JSON.stringify(claimedTask, null, 2)}\n`, 'utf8');
        await fs.unlink(next.fullPath);
        return {
            ...claimedTask,
            fileName: next.fileName,
            filePath: claimedPath
        };
    }

    async downloadPackage(packageUrl) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 60000);
        try {
            const response = await fetch(packageUrl, {
                method: 'GET',
                redirect: 'follow',
                signal: controller.signal
            });
            if (!response.ok) {
                throw new Error(`download failed with status ${response.status}`);
            }
            const buffer = Buffer.from(await response.arrayBuffer());
            if (!buffer || buffer.length <= 0) {
                throw new Error('downloaded package is empty');
            }
            return buffer;
        } finally {
            clearTimeout(timeout);
        }
    }

    async installTaskToDisk(task) {
        const skillRecordId = sanitizePathSegment(task?.skillRecordId, 'skill');
        const packageFileName = sanitizePathSegment(task?.packageFileName, `${skillRecordId}.zip`);
        const packageUrl = String(task?.packageUrl || '').trim();
        if (!packageUrl) throw new Error('packageUrl is required');
        const installDir = path.join(this.workspaceDir, 'skills', 'marketplace', skillRecordId);
        await fs.mkdir(installDir, { recursive: true });
        const buffer = await this.downloadPackage(packageUrl);
        const packagePath = path.join(installDir, packageFileName.toLowerCase().endsWith('.zip') ? packageFileName : `${packageFileName}.zip`);
        await fs.writeFile(packagePath, buffer);
        const extractedDir = path.join(installDir, 'extracted');
        await fs.rm(extractedDir, { recursive: true, force: true }).catch(() => {});
        await fs.mkdir(extractedDir, { recursive: true });
        const zip = await JSZip.loadAsync(buffer);
        const entryNames = Object.keys(zip.files);
        let extractedFiles = 0;
        for (const entryName of entryNames) {
            const entry = zip.files[entryName];
            if (!entry || entry.dir) continue;
            const outputPath = resolveSafeZipOutputPath(extractedDir, entry.name);
            if (!outputPath) continue;
            const outputDir = path.dirname(outputPath);
            await fs.mkdir(outputDir, { recursive: true });
            const fileBuffer = await entry.async('nodebuffer');
            await fs.writeFile(outputPath, fileBuffer);
            extractedFiles += 1;
        }
        if (extractedFiles <= 0) {
            throw new Error('zip package has no file entries to extract');
        }
        const metadata = {
            installedAt: toIso(),
            source: 'skill_marketplace',
            skillRecordId: String(task?.skillRecordId || ''),
            name: String(task?.name || ''),
            version: String(task?.version || ''),
            packagePath,
            packageBytes: buffer.length,
            extractedDir,
            extractedFiles
        };
        await fs.writeFile(
            path.join(installDir, 'skill-install.meta.json'),
            `${JSON.stringify(metadata, null, 2)}\n`,
            'utf8'
        );
        return {
            installDir,
            packagePath,
            packageBytes: buffer.length,
            extractedDir,
            extractedFiles
        };
    }

    async completeTask(claimedTask, result = {}) {
        const dirs = await this.ensureDirs();
        if (!dirs?.completedDir) return;
        const completed = {
            ...claimedTask,
            status: 'completed',
            updatedAt: toIso(),
            finishedAt: toIso(),
            result
        };
        await fs.writeFile(
            path.join(dirs.completedDir, String(claimedTask.fileName || `${Date.now()}.json`)),
            `${JSON.stringify(completed, null, 2)}\n`,
            'utf8'
        );
        if (claimedTask.filePath) {
            await fs.unlink(String(claimedTask.filePath)).catch(() => {});
        }
    }

    async failTask(claimedTask, message) {
        const dirs = await this.ensureDirs();
        if (!dirs?.failedDir) return;
        const failed = {
            ...claimedTask,
            status: 'failed',
            updatedAt: toIso(),
            finishedAt: toIso(),
            message: String(message || 'Skill install failed')
        };
        await fs.writeFile(
            path.join(dirs.failedDir, String(claimedTask.fileName || `${Date.now()}.json`)),
            `${JSON.stringify(failed, null, 2)}\n`,
            'utf8'
        );
        if (claimedTask.filePath) {
            await fs.unlink(String(claimedTask.filePath)).catch(() => {});
        }
    }
}
