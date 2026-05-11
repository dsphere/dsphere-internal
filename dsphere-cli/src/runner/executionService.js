import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { config } from '../config.js';

const waitForExit = (child, timeoutMs) => new Promise((resolve) => {
    let finished = false;
    const timer = setTimeout(() => {
        if (finished) return;
        finished = true;
        try {
            child.kill('SIGKILL');
        } catch {
            // ignore
        }
        resolve({ code: null, signal: 'SIGKILL', timeout: true });
    }, timeoutMs);

    child.on('exit', (code, signal) => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        resolve({ code, signal, timeout: false });
    });

    child.on('error', (error) => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        resolve({ code: null, signal: null, timeout: false, error });
    });
});

const stripCodeFence = (content) => String(content || '')
    .replace(/^```(?:typescript|ts|javascript|js)?\s*/i, '')
    .replace(/```$/i, '')
    .trim();

export class ExecutionService {
    constructor() {
        this.workspaceDir = config.workspaceDir;
    }

    async ensureWorkspace() {
        await fs.promises.mkdir(this.workspaceDir, { recursive: true });
    }

    getRunDir(runId) {
        return path.join(this.workspaceDir, String(runId));
    }

    async cleanupRunWorkspace(runDir) {
        if (!runDir || config.keepRunWorkspace) return;
        try {
            await fs.promises.rm(runDir, { recursive: true, force: true });
        } catch (error) {
            console.error('[Runner] workspace cleanup failed:', error.message);
        }
    }

    async collectRunArtifacts(runDir) {
        const artifactFiles = [];
        const testResultsDir = path.join(runDir, 'test-results');
        const stack = [testResultsDir];
        while (stack.length > 0) {
            const currentDir = stack.pop();
            if (!currentDir) continue;
            let entries = [];
            try {
                entries = await fs.promises.readdir(currentDir, { withFileTypes: true });
            } catch {
                continue;
            }
            for (const entry of entries) {
                const entryPath = path.join(currentDir, entry.name);
                if (entry.isDirectory()) {
                    stack.push(entryPath);
                    continue;
                }
                if (!entry.isFile()) continue;
                const lowerName = entry.name.toLowerCase();
                if (lowerName.endsWith('.zip') && lowerName.includes('trace')) {
                    artifactFiles.push({ type: 'trace', path: entryPath });
                } else if (lowerName.endsWith('.webm')) {
                    artifactFiles.push({ type: 'video', path: entryPath });
                } else if (lowerName.endsWith('.png') || lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) {
                    artifactFiles.push({ type: 'screenshot', path: entryPath });
                }
            }
        }
        return artifactFiles;
    }

    async runProcess({ command, args, cwd, logStream, timeoutMs }) {
        const child = spawn(command, args, { cwd, env: process.env, windowsHide: true });
        child.stdout.on('data', (chunk) => logStream.write(chunk));
        child.stderr.on('data', (chunk) => logStream.write(chunk));
        return waitForExit(child, timeoutMs);
    }

    async run(job) {
        await this.ensureWorkspace();
        const runDir = this.getRunDir(job.id);
        await fs.promises.mkdir(runDir, { recursive: true });

        const scriptFileName = `${String(job.testCaseId || 'qa-test-case')}.standalone.mjs`;
        const scriptPath = path.join(runDir, scriptFileName);
        const logPath = path.join(runDir, 'execution.log');
        const scriptContent = stripCodeFence(String(job.scriptContent || ''));
        if (!scriptContent) {
            throw new Error('No script content available in leased job');
        }

        await fs.promises.writeFile(scriptPath, scriptContent, 'utf-8');

        const logStream = fs.createWriteStream(logPath, { flags: 'a' });
        const startedAt = Date.now();
        const executionMode = 'standalone';
        const exit = await this.runProcess({
            command: process.execPath,
            args: ['--experimental-strip-types', scriptPath],
            cwd: runDir,
            logStream,
            timeoutMs: config.execTimeoutMs
        });
        if (exit.error) {
            throw new Error(`Failed to launch script process: ${exit.error.message}`);
        }

        const durationMs = Date.now() - startedAt;
        logStream.end();
        const artifacts = await this.collectRunArtifacts(runDir);

        const status = exit.timeout ? 'timeout' : (exit.code === 0 ? 'passed' : 'failed');
        return {
            status,
            durationMs,
            runDir,
            scriptPath,
            logPath,
            exitCode: exit.code,
            exitSignal: exit.signal,
            artifacts,
            executionMode
        };
    }
}
