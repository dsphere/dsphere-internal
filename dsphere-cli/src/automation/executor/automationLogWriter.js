import fs from 'node:fs';
import path from 'node:path';
import { resolveAutomationTaskDir } from '../taskWorkspacePaths.js';
import { formatFileLogTimestamp } from '../../core/fileLogTimestamp.js';

const LOG_FILE_NAME = 'automation.log';

/**
 * Append-only log writer that persists every automation log line into
 * `<workspaceDir>/automation/<taskId>/automation.log`.
 *
 * The writer lazily creates the directory and file on the first `write()`.
 * Callers should call `close()` when the task finishes; after that the
 * log path remains readable via `logPath`.
 */
export class AutomationLogWriter {
    /**
     * @param {{ workspaceDir: string, taskId: string }} opts
     */
    constructor({ workspaceDir, taskId }) {
        this._workspaceDir = String(workspaceDir || '').trim();
        this._taskId = String(taskId || '').trim();
        /** @type {number | null} */
        this._fd = null;
        /** @type {string | null} */
        this._logPath = null;
        this._closed = false;
        this._startedAt = formatFileLogTimestamp();
    }

    /** Absolute path of the log file (available after first `write`, or `null`). */
    get logPath() {
        return this._logPath;
    }

    _ensureOpen() {
        if (this._fd != null) return;
        if (!this._workspaceDir || !this._taskId) return;
        try {
            const { absPath } = resolveAutomationTaskDir({
                workspaceDir: this._workspaceDir,
                taskSessionId: this._taskId
            });
            fs.mkdirSync(absPath, { recursive: true });
            this._logPath = path.join(absPath, LOG_FILE_NAME);
            this._fd = fs.openSync(this._logPath, 'a');
            const header = `# automation log  taskId=${this._taskId}  started=${this._startedAt}\n`;
            fs.writeSync(this._fd, header);
        } catch {
            this._fd = null;
            this._logPath = null;
        }
    }

    /**
     * Append a timestamped line. Safe to call after `close()` (no-op).
     * @param {string} line
     */
    write(line) {
        if (this._closed) return;
        this._ensureOpen();
        if (this._fd == null) return;
        const ts = formatFileLogTimestamp();
        try {
            fs.writeSync(this._fd, `${ts}  ${String(line || '')}\n`);
        } catch {
            // Non-fatal — log may have been deleted externally.
        }
    }

    /**
     * Move the log file into a different task directory (e.g. after the
     * server-assigned taskSessionId becomes available).  Any subsequent
     * `write()` calls go to the new location.
     * @param {string} newTaskId
     */
    relocate(newTaskId) {
        const id = String(newTaskId || '').trim();
        if (!id || id === this._taskId || this._closed) return;
        if (this._fd != null) {
            try { fs.closeSync(this._fd); } catch { /* best-effort */ }
            this._fd = null;
        }
        const oldPath = this._logPath;
        try {
            const { absPath } = resolveAutomationTaskDir({
                workspaceDir: this._workspaceDir,
                taskSessionId: id
            });
            fs.mkdirSync(absPath, { recursive: true });
            const dest = path.join(absPath, LOG_FILE_NAME);
            if (oldPath && fs.existsSync(oldPath)) {
                fs.copyFileSync(oldPath, dest);
                fs.rmSync(oldPath, { force: true });
                const srcDir = path.dirname(oldPath);
                try {
                    if (fs.readdirSync(srcDir).length === 0) fs.rmdirSync(srcDir);
                } catch { /* ignore */ }
            }
            this._taskId = id;
            this._logPath = dest;
            this._fd = fs.openSync(dest, 'a');
        } catch {
            if (oldPath && fs.existsSync(oldPath)) {
                try { this._fd = fs.openSync(oldPath, 'a'); } catch { /* give up */ }
            }
        }
    }

    /**
     * Flush and close the file descriptor. Idempotent.
     */
    close() {
        if (this._closed) return;
        this._closed = true;
        if (this._fd != null) {
            try {
                const footer = `# automation log end  taskId=${this._taskId}  closed=${formatFileLogTimestamp()}\n`;
                fs.writeSync(this._fd, footer);
                fs.closeSync(this._fd);
            } catch {
                // best-effort
            }
            this._fd = null;
        }
    }
}

/**
 * Create an {@link AutomationLogWriter} only when both ids are present;
 * otherwise return `null` (callers should guard).
 */
export const createAutomationLogWriter = ({ workspaceDir, taskId } = {}) => {
    const ws = String(workspaceDir || '').trim();
    const tid = String(taskId || '').trim();
    if (!ws || !tid) return null;
    return new AutomationLogWriter({ workspaceDir: ws, taskId: tid });
};
