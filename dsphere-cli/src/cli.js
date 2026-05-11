#!/usr/bin/env node
import { installConsoleTimestamps } from './core/cliLogger.js';
import { parseFlags } from './commands/shared/flags.js';
import { initStatusLineFromEnv, setOutputMode, setStatusLineContext, shutdownStatusLine } from './commands/ui/console.js';
import { config } from './config.js';

const hasFlag = (argv, name) => Array.isArray(argv) && argv.some((item) => {
    const token = String(item || '').trim();
    return token === name || token.startsWith(`${name}=`);
});

const main = async () => {
    const rawArgs = process.argv.slice(2);
    const machineReadableOutput = hasFlag(rawArgs, '--json') || hasFlag(rawArgs, '--progress-json');
    const firstArg = String(rawArgs[0] || '').trim();
    const isHelpLikeInvocation = firstArg === 'help'
        || firstArg === '--help'
        || firstArg === '-h'
        || hasFlag(rawArgs, '--help')
        || hasFlag(rawArgs, '-h');
    if (machineReadableOutput) {
        setOutputMode('json');
    }
    installConsoleTimestamps({ enabled: !machineReadableOutput && !isHelpLikeInvocation });
    setStatusLineContext({
        argv: rawArgs,
        machineReadableOutput
    });
    initStatusLineFromEnv();
    const firstIsFlag = firstArg.startsWith('--');
    let command = firstIsFlag ? '' : firstArg.toLowerCase();
    const restArgs = firstIsFlag ? rawArgs : rawArgs.slice(1);
    let { flags, positional } = parseFlags(restArgs);
    // When command text is omitted, treat a first argv token that still has surrounding "..."
    // (e.g. spawn/IDE passes a literal quoted string) as the natural-language input message.
    const trimmedFirstRaw = String(rawArgs[0] ?? '').trim();
    const isImplicitQuotedMessage = !firstIsFlag
        && trimmedFirstRaw.length >= 2
        && trimmedFirstRaw.startsWith('"')
        && trimmedFirstRaw.endsWith('"');
    if (isImplicitQuotedMessage) {
        command = '';
        const innerMessage = trimmedFirstRaw.slice(1, -1);
        if (positional.length > 0 && String(positional[0]).trim() === trimmedFirstRaw) {
            positional = [innerMessage, ...positional.slice(1)];
        } else {
            positional = [innerMessage, ...positional];
        }
    }
    if (!command && (flags.help || flags.h)) {
        command = 'help';
    }
    const textMessage = String(flags.message || flags.text || '').trim();

    if (isHelpLikeInvocation) {
        const { cmdHelp } = await import('./commands/modules/help/helpCommandHandlers.js');
        cmdHelp();
        return;
    }

    const { getDefaultHandler, getUnknownHandler, resolveCommandHandler, COMMAND_NAMESPACES } = await import('./commands/commandRegistry.js');
    const { createInteractionContext, recordInteractionFinish, recordInteractionStart } = await import('./memory/interactionRecorder.js');
    const { applyCachedConfig, syncConfigFromServer } = await import('./core/runnerConfigSync.js');
    const { bootstrapOpenTelemetry } = await import('./telemetry/otelBootstrap.js');

    const cachedApplied = applyCachedConfig();
    if (!cachedApplied) {
        await syncConfigFromServer().catch(() => null);
    }
    await bootstrapOpenTelemetry();
    const syncLog = () => {};
    import('./memory/memoryCacheSync.js')
        .then((m) => {
            m.pushUnsyncedLocalCacheFiles({ onLog: syncLog }).catch(() => null);
            m.pullRemoteCacheEntries({ onLog: syncLog }).catch(() => null);
            m.startPeriodicSync();
        })
        .catch(() => null);
    if (machineReadableOutput) {
        config.printAiConversation = false;
    }
    if (rawArgs.some((t) => String(t).trim() === '--no-print-ai')) {
        config.printAiConversation = false;
    }
    if (rawArgs.some((t) => String(t).trim() === '--print-ai')) {
        config.printAiConversation = true;
    }
    if (rawArgs.some((t) => String(t).trim() === '--verbose')) {
        config.verbose = true;
    }

    const shouldRouteToImplicitMessage = Boolean(
        textMessage
        || isImplicitQuotedMessage
        || (
            command
            && !firstIsFlag
            && String(rawArgs[0] ?? '').trim().includes(' ')
        )
    );

    const interactionContext = createInteractionContext({
        commandName: shouldRouteToImplicitMessage ? 'message' : (command || 'start'),
        rawArgs
    });
    await recordInteractionStart(interactionContext).catch(() => null);

    const wrapCommandWithTelemetry = (handler, commandName) => async (ctx, successSummary) => {
        try {
            await handler(ctx);
            await recordInteractionFinish(interactionContext, {
                ok: true,
                resultSummary: successSummary || `Command completed: ${commandName}`
            }).catch(() => null);
        } catch (error) {
            await recordInteractionFinish(interactionContext, {
                ok: false,
                error: String(error?.message || error),
                resultSummary: `Command failed: ${commandName}`
            }).catch(() => null);
            throw error;
        }
    };

    try {
        if (flags.help && command && command !== 'help' && command !== '--help') {
            const helpHandler = resolveCommandHandler('help');
            const runHelp = wrapCommandWithTelemetry(helpHandler, 'help');
            await runHelp({ flags, positional, argv: rawArgs }, 'Rendered command help');
            return;
        }
        if (shouldRouteToImplicitMessage) {
            const firstRawToken = String(rawArgs[0] ?? '').trim();
            const implicitPositional = (
                textMessage
                    ? positional
                    : (isImplicitQuotedMessage ? positional : [firstRawToken, ...positional])
            );
            const messageHandler = resolveCommandHandler('message');
            if (!messageHandler) {
                throw new Error('message_command_not_registered');
            }
            const runMessage = wrapCommandWithTelemetry(messageHandler, 'message');
            await runMessage({
                flags,
                positional: implicitPositional,
                argv: rawArgs
            }, 'Routed implicit natural-language input');
            return;
        }

        const nsSpec = COMMAND_NAMESPACES[command];
        if (nsSpec && positional.length > 0) {
            const subcommand = String(positional[0] || '').trim().toLowerCase();
            const flatName = nsSpec.subcommands?.[subcommand];
            if (flatName) {
                const nsHandler = resolveCommandHandler(flatName);
                if (nsHandler) {
                    const subPositional = positional.slice(1);
                    const runNamespaced = wrapCommandWithTelemetry(nsHandler, `${command} ${subcommand}`);
                    await runNamespaced({ flags, positional: subPositional, argv: rawArgs });
                    return;
                }
            }
        }

        const handler = resolveCommandHandler(command);
        if (handler) {
            const runHandler = wrapCommandWithTelemetry(handler, command || 'start');
            await runHandler({ flags, positional, argv: rawArgs });
            return;
        }

        if (!command) {
            const defaultHandler = getDefaultHandler();
            const runDefault = wrapCommandWithTelemetry(defaultHandler, 'start');
            await runDefault({ flags, positional, argv: rawArgs }, 'Executed default start handler');
            return;
        }
        const unknownHandler = getUnknownHandler();
        const runUnknown = wrapCommandWithTelemetry(unknownHandler, command || 'unknown');
        await runUnknown({ command, rawArgs, flags, positional, argv: rawArgs }, `Handled unknown command: ${command}`);
    } catch (error) {
        shutdownStatusLine();
        throw error;
    }
};

main().catch((error) => {
    shutdownStatusLine();
    console.error('[Runner] fatal error:', error?.message || error);
    process.exit(1);
});
