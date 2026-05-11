import {
    cmdSkillsList,
    cmdSkillsSearch,
    cmdSkillsInstall,
    cmdSkillsUninstall,
    cmdSkillsInfo,
    cmdSkillsMatch,
    cmdSkillsMy
} from './commandHandlers.js';

export const skillsCommandEntries = [
    {
        name: 'skills:list',
        aliases: ['skills list', 'skills:ls', 'skill:list'],
        group: 'Skills',
        summary: 'List available skills in marketplace.',
        handler: (ctx) => cmdSkillsList(ctx)
    },
    {
        name: 'skills:search',
        aliases: ['skills search'],
        group: 'Skills',
        summary: 'Search skills by name, description, or tags.',
        handler: (ctx) => cmdSkillsSearch(ctx)
    },
    {
        name: 'skills:install',
        aliases: ['skills install', 'skill:install'],
        group: 'Skills',
        summary: 'Install a skill by ID or name.',
        handler: (ctx) => cmdSkillsInstall(ctx)
    },
    {
        name: 'skills:uninstall',
        aliases: ['skills uninstall', 'skill:uninstall'],
        group: 'Skills',
        summary: 'Uninstall a skill.',
        handler: (ctx) => cmdSkillsUninstall(ctx)
    },
    {
        name: 'skills:info',
        aliases: ['skills info'],
        group: 'Skills',
        summary: 'Show skill details.',
        handler: (ctx) => cmdSkillsInfo(ctx)
    },
    {
        name: 'skills:match',
        aliases: ['skills match'],
        group: 'Skills',
        summary: 'Find best matching skills for a goal.',
        handler: (ctx) => cmdSkillsMatch(ctx)
    },
    {
        name: 'skills:my',
        aliases: ['skills my', 'my-skills'],
        group: 'Skills',
        summary: 'List my installed skills.',
        handler: (ctx) => cmdSkillsMy(ctx)
    }
];
