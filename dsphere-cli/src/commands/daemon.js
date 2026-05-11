import { cmdStart, cmdStartForeground, cmdStop, cmdPid, cmdStatus } from './commandHandlers.js';

export const daemonCommandEntries = [
    {
        name: 'start',
        aliases: [],
        group: 'Daemon',
        summary: 'Start runner daemon.',
        handler: (ctx) => cmdStart(ctx)
    },
    {
        name: 'start:foreground',
        aliases: [],
        group: 'Daemon',
        summary: 'Start runner in foreground.',
        hidden: true,
        handler: (ctx) => cmdStartForeground(ctx)
    },
    {
        name: 'stop',
        aliases: [],
        group: 'Daemon',
        summary: 'Stop runner daemon.',
        handler: (ctx) => cmdStop(ctx)
    },
    {
        name: 'pid',
        aliases: [],
        group: 'Daemon',
        summary: 'Show daemon pid.',
        handler: (ctx) => cmdPid(ctx)
    },
    {
        name: 'status',
        aliases: [],
        group: 'Daemon',
        summary: 'Show daemon status.',
        handler: (ctx) => cmdStatus(ctx)
    }
];
