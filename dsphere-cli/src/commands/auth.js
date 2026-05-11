import { cmdSignin, cmdSignout, cmdWhoami } from './modules/admin/authCommands.js';

export const authCommandEntries = [
    {
        name: 'signin',
        aliases: ['sign-in', 'login'],
        group: 'Authentication',
        summary: 'Sign in to dsphere services.',
        handler: (ctx) => cmdSignin(ctx)
    },
    {
        name: 'signout',
        aliases: ['sign-out', 'logout'],
        group: 'Authentication',
        summary: 'Clear local session.',
        handler: (ctx) => cmdSignout(ctx)
    },
    {
        name: 'whoami',
        aliases: ['who'],
        group: 'Authentication',
        summary: 'Show signed-in user.',
        handler: (ctx) => cmdWhoami(ctx)
    }
];
