/**
 * Shared subprocess runner for child `dsphere` command execution.
 *
 * Extracted from naturalLanguageCommand.js to be reusable by any pipeline stage.
 */

import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import { resolveSessionPath } from '../../sessionStore.js';
import { isBrowserExtensionCommandName, appendBrowserExtensionPassthroughArgsFromMessageFlags }
    from '../../commands/modules/nlp/naturalLanguageCommand.helpers.js';

const __filename = fileURLToPath(import.meta.url);
const CLI_PATH = path.resolve(path.dirname(__filename), '..', '..', 'cli.js');

const spawnStdioForCliChild = () => {
    const stdinMode = process.stdin.isTTY ? 'inherit' : 'ignore';
    return [stdinMode, 'pipe', 'pipe'];
};

const stripAnsi = (s = '') => String(s || '').replace(/\x1B\[[0-9;]*m/g, '');

/**
 * Parse a taskSessionId from child process output.
 */
export const parseTaskSessionIdFromOutput = (stdout = '', stderr = '') => {
    const raw = stripAnsi(`${stdout}\n${stderr}`);
    const patterns = [
        /"taskSessionId"\s*:\s*"([^"]+)"/i,
        /\btaskSessionId\s*[=:]\s*([A-Za-z0-9._:-]{8,})/i,
        /\bTask\s+Session\s*[:=]\s*([A-Za-z0-9._:-]{8,})/i,
        /\bTask Session\b[^A-Za-z0-9._:-]*([A-Za-z0-9._:-]{8,})/i,
        /(?:^|\b)automation[\\/]+([A-Za-z0-9._:-]{3,})[\\/]+(?:page-crawl\b|manifest\.json\b|automation\.log\b)/i,
        /\bAutomation Archive\b[^\r\n]*\bautomation\/([A-Za-z0-9._:-]{3,})\b/i
    ];
    for (const rx of patterns) {
        const m = raw.match(rx);
        const sid = String(m?.[1] || '').trim();
        if (sid) return sid;
    }
    return '';
};

/**
 * Run a dsphere subcommand as a child process.
 *
 * @param {Object} opts
 * @param {string} opts.commandName
 * @param {string[]} [opts.args]
 * @param {string} [opts.source]
 * @param {Object} [opts.flags]
 * @param {string} [opts.automationSessionId]
 * @param {Function} [opts.onStdout] - called with (chunk) for each stdout data event
 * @param {Function} [opts.onStderr] - called with (chunk) for each stderr data event
 * @returns {Promise<import('./planSchema.js').ExecutionResult>}
 */
export const runDsphereCommand = async ({
    commandName,
    args = [],
    source,
    flags,
    automationSessionId = '',
    onStdout,
    onStderr
}) => {
    const startedAt = Date.now();
    const baseEnv = { ...process.env };
    if (!baseEnv.DSPHERE_SESSION_FILE) {
        try {
            const resolved = resolveSessionPath();
            if (resolved) baseEnv.DSPHERE_SESSION_FILE = resolved;
        } catch { /* non-fatal */ }
    }
    if (String(automationSessionId || '').trim()) {
        baseEnv.DSPHERE_CLI_AUTOMATION_SESSION_ID = String(automationSessionId).trim();
    }

    let childArgs = isBrowserExtensionCommandName(commandName)
        ? appendBrowserExtensionPassthroughArgsFromMessageFlags(args, flags)
        : [...args];
    const taskSessionFlag = String(flags?.['task-session-id'] || '').trim();
    if (taskSessionFlag && !childArgs.includes('--task-session-id')) {
        childArgs.push('--task-session-id', taskSessionFlag);
    }

    return new Promise((resolve) => {
        const child = spawn(process.execPath, [CLI_PATH, commandName, ...childArgs], {
            cwd: process.cwd(),
            env: baseEnv,
            windowsHide: true,
            stdio: spawnStdioForCliChild()
        });
        let stdout = '';
        let stderr = '';
        child.stdout?.on('data', (chunk) => {
            stdout += String(chunk || '');
            if (onStdout) onStdout(chunk);
        });
        child.stderr?.on('data', (chunk) => {
            stderr += String(chunk || '');
            if (onStderr) onStderr(chunk);
        });
        child.once('exit', (code, signal) => {
            const result = {
                source: source || `${commandName} ${childArgs.join(' ')}`.trim(),
                commandName,
                args: childArgs,
                code: Number.isFinite(code) ? code : 1,
                signal: signal || null,
                elapsedMs: Date.now() - startedAt,
                stdout: stdout.trim(),
                stderr: stderr.trim()
            };
            resolve({
                ...result,
                taskSessionId: parseTaskSessionIdFromOutput(result.stdout, result.stderr) || null
            });
        });
        child.once('error', (spawnError) => {
            resolve({
                source: source || `${commandName} ${childArgs.join(' ')}`.trim(),
                commandName,
                args: childArgs,
                code: 1,
                signal: null,
                elapsedMs: Date.now() - startedAt,
                stdout: '',
                stderr: String(spawnError?.message || spawnError)
            });
        });
    });
};
