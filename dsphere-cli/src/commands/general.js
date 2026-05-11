import { cmdHelp, cmdConfig, cmdAiModels } from './commandHandlers.js';
import { cmdInternal } from './modules/admin/internalCommand.js';
import { cmdUnknownCommandPlan } from './modules/nlp/unknownCommandPlan.js';
import { cmdCodePlan } from './modules/agents/codePlanCommand.js';
import { cmdSetup } from './modules/admin/setupCommand.js';
import { cmdDoctor } from './modules/admin/doctorCommand.js';

export const generalCommandEntries = [
    {
        name: 'help',
        aliases: ['--help', '-h'],
        group: 'General',
        summary: 'Show command help.',
        handler: () => cmdHelp()
    },
    {
        name: 'config',
        aliases: [],
        group: 'General',
        summary: 'Show active config.',
        handler: (ctx) => cmdConfig(ctx)
    },
    {
        name: 'ai-models',
        aliases: ['models', 'ai:models'],
        group: 'General',
        summary: 'Show active AI models.',
        handler: (ctx) => cmdAiModels(ctx)
    },
    {
        name: 'setup',
        aliases: ['install', 'bootstrap'],
        group: 'General',
        summary: 'Set up Python dependencies and environment configuration.',
        handler: () => cmdSetup()
    },
    {
        name: 'doctor',
        aliases: ['check', 'verify'],
        group: 'General',
        summary: 'Verify installation health and environment.',
        handler: () => cmdDoctor()
    },
    {
        name: 'internal',
        aliases: ['app-assistant', 'assistant:internal'],
        group: 'General',
        summary: 'Send text to in-app AI assistant (WebSocket; same stack as web chat).',
        handler: (ctx) => cmdInternal(ctx)
    },
    {
        name: 'code-plan',
        aliases: ['codeplan', 'code:plan'],
        group: 'General',
        summary: 'Code Planner via WebSocket (AI model or Vibe Coding tool from Technical Center).',
        handler: (ctx) => cmdCodePlan(ctx)
    }
];

export const unknownCommandHandler = (ctx) => cmdUnknownCommandPlan(ctx);
