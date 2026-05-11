import { parentPort, workerData } from 'node:worker_threads';
import { resolveCommandHandler } from '../commands/commandRegistry.js';
import { parseFlags } from '../commands/shared/flags.js';
import { splitShellLikeArgs } from '../automation/executor/index.js';
import { applyRelayTaskContextToDirectCommand } from './relayDirectCommandContext.js';

const normalizeCurlyQuotes = (s) => String(s || '')
    .replace(/[\u201C\u201D\u201E\u201F\u2033\u2036]/g, '"')
    .replace(/[\u2018\u2019\u201A\u201B\u2032\u2035]/g, "'");

const postToParent = (message) => {
    try {
        parentPort?.postMessage(message);
    } catch {
        // ignore parent pipe errors
    }
};

const tryResolveDirectCommand = (messageText) => {
    const trimmed = normalizeCurlyQuotes(String(messageText || '').trim());
    const noDsphere = trimmed.replace(/^dsphere\s+/i, '');
    const tokens = splitShellLikeArgs(noDsphere);
    const commandName = String(tokens[0] || '').toLowerCase();
    if (!commandName) return null;
    const handler = resolveCommandHandler(commandName);
    if (!handler) return null;
    const rest = tokens.slice(1);
    const { flags, positional } = parseFlags(rest);
    return { handler, commandName, flags, positional, argv: rest };
};

const runRelayInWorker = async ({ messageText, relayJobId }) => {
    const prevEnv = process.env.DSPHERE_WEB_CLI_RELAY_PROGRESS;
    process.env.DSPHERE_WEB_CLI_RELAY_PROGRESS = '1';
    const out = { text: '' };
    const err = { text: '' };
    const patchWrite = (stream, bucket, originalWrite, channel) => {
        return (chunk, encoding, callback) => {
            let enc = encoding;
            let cb = callback;
            if (typeof encoding === 'function') {
                cb = encoding;
                enc = undefined;
            }
            let asText;
            try {
                if (Buffer.isBuffer(chunk)) asText = chunk.toString(enc || 'utf8');
                else asText = String(chunk);
            } catch {
                asText = String(chunk);
            }
            bucket.text += asText;
            postToParent({ type: 'log', channel, chunk: asText });
            // Do not passthrough directly to this worker stdout/stderr.
            // Parent runner emits one canonical relay stream (timestamped),
            // which avoids duplicate log blocks in archived automation.log.
            if (cb) queueMicrotask(cb);
            return true;
        };
    };
    const prevOutWrite = process.stdout.write;
    const prevErrWrite = process.stderr.write;
    const prevExitCode = process.exitCode;
    process.stdout.write = patchWrite(process.stdout, out, prevOutWrite, 'stdout');
    process.stderr.write = patchWrite(process.stderr, err, prevErrWrite, 'stderr');
    process.exitCode = undefined;
    let code = 0;
    try {
        const direct = tryResolveDirectCommand(messageText);
        if (direct) {
            const contextualDirect = applyRelayTaskContextToDirectCommand({ direct, relayJobId });
            await contextualDirect.handler({
                flags: contextualDirect.flags,
                positional: contextualDirect.positional,
                argv: contextualDirect.argv
            });
        } else {
            const messageHandler = resolveCommandHandler('message');
            if (!messageHandler) {
                throw new Error('message_command_not_registered');
            }
            await messageHandler({
                flags: {
                    message: messageText,
                    ...(relayJobId ? { 'relay-job-id': String(relayJobId) } : {})
                },
                positional: []
            });
        }
        code = process.exitCode !== undefined && process.exitCode !== 0 ? Number(process.exitCode) : 0;
    } catch (e) {
        err.text += (err.text ? '\n' : '') + String(e?.message || e);
        code = 1;
    } finally {
        if (prevEnv === undefined) {
            delete process.env.DSPHERE_WEB_CLI_RELAY_PROGRESS;
        } else {
            process.env.DSPHERE_WEB_CLI_RELAY_PROGRESS = prevEnv;
        }
        process.stdout.write = prevOutWrite;
        process.stderr.write = prevErrWrite;
        process.exitCode = prevExitCode;
    }
    return { code, stdout: out.text, stderr: err.text };
};

void runRelayInWorker({
    messageText: String(workerData?.messageText || ''),
    relayJobId: workerData?.relayJobId ? String(workerData.relayJobId) : ''
})
    .then((result) => {
        postToParent({ type: 'done', ...result });
    })
    .catch((error) => {
        postToParent({
            type: 'done',
            code: 1,
            stdout: '',
            stderr: String(error?.message || error || 'relay_worker_failed')
        });
    });
