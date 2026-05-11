/**
 * In-process command runner — avoids subprocess spawning for command chains
 * by resolving and calling command handlers directly within the daemon process.
 *
 * Pattern matches `runDsphereMessageRelayInProcess` in jobPoller.js (handler gets
 * `{ flags, positional, argv }` from `parseFlags`, not raw `args` + `config`).
 * Gated by config.inProcessCommandChainEnabled.
 */
import { config } from '../../config.js';
import { parseFlags } from '../../commands/shared/flags.js';
import { resolveSessionPath } from '../../sessionStore.js';
import {
    isBrowserExtensionCommandName,
    appendBrowserExtensionPassthroughArgsFromMessageFlags
} from '../../commands/modules/nlp/naturalLanguageCommand.helpers.js';
import { parseTaskSessionIdFromOutput } from './subprocessRunner.js';

let commandRegistryRef = null;

/**
 * Set the command registry reference (called once during daemon bootstrap).
 */
export const setCommandRegistry = (registry) => {
    commandRegistryRef = registry;
};

/**
 * Run a CLI command in-process by resolving its handler from the command registry.
 * Falls back to null if the registry isn't available or the command can't be resolved.
 *
 * @param {{ commandName: string, args?: string[], flags?: object, automationSessionId?: string, source?: string }} opts
 * @returns {Promise<{ ok: boolean, output?: string, error?: string, result?: unknown, elapsedMs: number, effectiveArgs: string[] } | null>}
 */
export const runCommandInProcess = async ({ commandName, args = [], flags = {}, automationSessionId }) => {
    if (!config.inProcessCommandChainEnabled) return null;
    if (!commandRegistryRef) return null;

    const handler = typeof commandRegistryRef.resolveCommandHandler === 'function'
        ? commandRegistryRef.resolveCommandHandler(commandName)
        : null;
    if (!handler || typeof handler !== 'function') return null;

    let childArgs = isBrowserExtensionCommandName(commandName)
        ? appendBrowserExtensionPassthroughArgsFromMessageFlags(args, flags)
        : [...args];
    const taskSessionFlag = String(flags?.['task-session-id'] || '').trim();
    if (taskSessionFlag && !childArgs.includes('--task-session-id')) {
        childArgs.push('--task-session-id', taskSessionFlag);
    }

    const { flags: handlerFlags, positional } = parseFlags(childArgs);
    const startedAt = Date.now();

    const prevSessionFile = process.env.DSPHERE_SESSION_FILE;
    if (!process.env.DSPHERE_SESSION_FILE) {
        try {
            const resolved = resolveSessionPath();
            if (resolved) process.env.DSPHERE_SESSION_FILE = resolved;
        } catch { /* non-fatal */ }
    }
    const prevAuto = process.env.DSPHERE_CLI_AUTOMATION_SESSION_ID;
    if (String(automationSessionId || '').trim()) {
        process.env.DSPHERE_CLI_AUTOMATION_SESSION_ID = String(automationSessionId).trim();
    }

    const capturedOutput = [];
    const origLog = console.log;
    const origErr = console.error;
    const prevExitCode = process.exitCode;
    process.exitCode = undefined;

    console.log = (...a) => { const line = a.map(String).join(' '); capturedOutput.push(line); origLog.call(console, ...a); };
    console.error = (...a) => { const line = a.map(String).join(' '); capturedOutput.push(line); origErr.call(console, ...a); };

    try {
        const result = await handler({
            flags: handlerFlags,
            positional,
            argv: childArgs
        });
        const exitCode = process.exitCode;
        const failedByExit = exitCode !== undefined && exitCode !== 0;
        const output = capturedOutput.join('\n');
        const elapsedMs = Date.now() - startedAt;
        if (failedByExit) {
            return {
                ok: false,
                output,
                error: `process.exitCode=${Number(exitCode)}`,
                elapsedMs,
                effectiveArgs: childArgs
            };
        }
        return {
            ok: true,
            output,
            result: result ?? undefined,
            elapsedMs,
            effectiveArgs: childArgs
        };
    } catch (err) {
        return {
            ok: false,
            output: capturedOutput.join('\n'),
            error: String(err?.message || err),
            elapsedMs: Date.now() - startedAt,
            effectiveArgs: childArgs
        };
    } finally {
        console.log = origLog;
        console.error = origErr;
        process.exitCode = prevExitCode;
        if (prevSessionFile === undefined) delete process.env.DSPHERE_SESSION_FILE;
        else process.env.DSPHERE_SESSION_FILE = prevSessionFile;
        if (prevAuto === undefined) delete process.env.DSPHERE_CLI_AUTOMATION_SESSION_ID;
        else process.env.DSPHERE_CLI_AUTOMATION_SESSION_ID = prevAuto;
    }
};

/**
 * Map an in-process run result to the same shape as `runDsphereCommand` / subprocessRunner.
 *
 * @param {object} opts
 * @param {string} opts.commandName
 * @param {string[]} opts.effectiveArgs
 * @param {string} [opts.source]
 * @param {{ ok: boolean, output?: string, error?: string, elapsedMs: number }} ip
 */
export const inProcessResultToExecution = ({ commandName, effectiveArgs, source }, ip) => {
    const stdout = String(ip.output || '').trim();
    const stderr = ip.ok ? '' : String(ip.error || '').trim();
    return {
        source: source || `${commandName} ${effectiveArgs.join(' ')}`.trim(),
        commandName,
        args: effectiveArgs,
        code: ip.ok ? 0 : 1,
        signal: null,
        elapsedMs: Number(ip.elapsedMs || 0),
        stdout,
        stderr,
        taskSessionId: parseTaskSessionIdFromOutput(stdout, stderr) || null
    };
};
