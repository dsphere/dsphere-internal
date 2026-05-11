import { cmdMessage } from './modules/nlp/naturalLanguageCommand.js';

export const messageCommandEntries = [
    {
        name: 'message',
        aliases: ['msg', '--message', '--text'],
        group: 'Agent',
        summary: 'Send a natural-language message to the AI agent.',
        handler: (ctx) => cmdMessage(ctx)
    }
];
