import { daemonCommandEntries } from './daemon.js';
import { authCommandEntries } from './auth.js';
import { generalCommandEntries, unknownCommandHandler } from './general.js';
import { rdtaskCommandEntries } from './rdtask.js';
import { manualCommandEntries } from './manual.js';
import { toolCommandEntries } from './tools.js';
import { messageCommandEntries } from './message.js';
import { orchestratorCommandEntries } from './orchestrator.js';
import { skillsCommandEntries } from './skills.js';

export const commandEntries = [
    ...generalCommandEntries,
    ...authCommandEntries,
    ...daemonCommandEntries,
    ...rdtaskCommandEntries,
    ...manualCommandEntries,
    ...toolCommandEntries,
    ...messageCommandEntries,
    ...orchestratorCommandEntries,
    ...skillsCommandEntries
];

/**
 * Grouped namespace taxonomy.
 * Each namespace maps a `dsphere <namespace> <subcommand>` path to an existing flat command name.
 * Backward compatibility: flat names keep working through the normal alias resolution.
 */
export const COMMAND_NAMESPACES = {
    runner: {
        label: 'Runner',
        summary: 'Daemon lifecycle and runner diagnostics.',
        subcommands: {
            start:     'start',
            stop:      'stop',
            pid:       'pid',
            status:    'status',
            config:    'config',
            scheduler: 'scheduler'
        }
    },
    task: {
        label: 'Task',
        summary: 'RDTASK job queue management.',
        subcommands: {
            list:     'rdtask:list',
            create:   'rdtask:create',
            claim:    'rdtask:claim',
            move:     'rdtask:move',
            delete:   'rdtask:delete',
            update:   'rdtask:update',
            prompt:   'rdtask:prompt',
            cursor:   'rdtask:cursor'
        }
    },
    web: {
        label: 'Web',
        summary: 'Browser automation, crawl, and extraction.',
        subcommands: {
            browser:   'browser-extension',
            crawl:     'crawl',
            extractor: 'extractor',
            navigate:  'navigate'
        }
    },
    agent: {
        label: 'Agent',
        summary: 'AI agent commands (message, computer, terminal, filesystem).',
        subcommands: {
            message:   'message',
            computer:  'computer',
            terminal:  'terminal',
            file:      'file',
            coding:    'coding-agent'
        }
    },
    memory: {
        label: 'Memory',
        summary: 'Memory system diagnostics and vector index management.',
        subcommands: {
            health:   'memory:health',
            reindex:  'memory:reindex',
            'sync-qmd': 'memory:sync-qmd',
            erase:    'memory:erase'
        }
    },
    orchestrator: {
        label: 'Orchestrator',
        summary: 'dsphere agent orchestrator (V1) task lifecycle + knowledge sync.',
        subcommands: {
            new:       'new',
            finish:    'finish',
            export:    'export',
            knowledge: 'knowledge',
            ui:        'ui'
        }
    },
    skills: {
        label: 'Skills',
        summary: 'Skill marketplace management.',
        subcommands: {
            list:      'skills:list',
            search:    'skills:search',
            install:   'skills:install',
            uninstall: 'skills:uninstall',
            info:      'skills:info',
            match:     'skills:match',
            my:        'skills:my'
        }
    }
};

const commandMap = new Map();
for (const entry of commandEntries) {
    commandMap.set(entry.name, entry);
    for (const alias of entry.aliases || []) {
        commandMap.set(alias, entry);
    }
}

for (const [ns, spec] of Object.entries(COMMAND_NAMESPACES)) {
    for (const [sub, flatName] of Object.entries(spec.subcommands)) {
        const compositeKey = `${ns} ${sub}`;
        const existing = commandMap.get(flatName);
        if (existing && !commandMap.has(compositeKey)) {
            commandMap.set(compositeKey, existing);
        }
    }
}

export const resolveCommandEntry = (name) => commandMap.get(String(name || '').trim().toLowerCase()) || null;

export const resolveCommandHandler = (name) => {
    const entry = resolveCommandEntry(name);
    return entry?.handler || null;
};

export const getDefaultHandler = () => {
    const startEntry = commandEntries.find((entry) => entry.name === 'start');
    return startEntry?.handler || null;
};

export const getUnknownHandler = () => unknownCommandHandler;

/**
 * Return command entries grouped by their `group` field,
 * excluding hidden entries, for help/docs generation.
 */
export const getGroupedEntries = () => {
    const groups = {};
    for (const entry of commandEntries) {
        if (entry.hidden) continue;
        const group = entry.group || 'Other';
        if (!groups[group]) groups[group] = [];
        groups[group].push(entry);
    }
    return groups;
};
