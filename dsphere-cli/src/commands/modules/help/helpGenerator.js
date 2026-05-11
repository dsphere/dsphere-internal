/**
 * Metadata-driven help generator.
 *
 * Generates structured help output and docs from the command registry.
 * Used by `dsphere help --generated` and for docs/completion generation.
 */

import {
    getGroupedEntries,
    COMMAND_NAMESPACES
} from '../../commandRegistry.js';
import {
    BOLD, DIM, WHITE, GRAY, BR_GREEN, BR_YELLOW, BR_CYAN,
    S, c
} from '../../ui/console.js';

const helpCmd = (cmd, desc) => `    ${c(BR_GREEN, cmd.padEnd(28))} ${c(GRAY, desc)}`;
const helpGroup = (title) => `\n  ${c(BR_CYAN + BOLD, S.diamond)}  ${c(BOLD + WHITE, title)}`;

/**
 * Generate a concise grouped help output from registry metadata.
 */
export const generateGroupedHelp = () => {
    const grouped = getGroupedEntries();
    const lines = [];

    lines.push(`\n  ${c(BOLD + WHITE, 'Usage:')} ${c(BR_CYAN, 'dsphere')} ${c(BR_GREEN, '<command>')} ${c(GRAY, '[options]')}`);
    lines.push(`  ${c(GRAY, 'or:')}    ${c(BR_CYAN, 'dsphere')} ${c(BR_GREEN, '<namespace> <subcommand>')} ${c(GRAY, '[options]')}`);

    lines.push(helpGroup('Namespaces'));
    for (const [ns, spec] of Object.entries(COMMAND_NAMESPACES)) {
        const subs = Object.keys(spec.subcommands).join(', ');
        lines.push(helpCmd(ns, `${spec.summary} (${subs})`));
    }

    const groupOrder = ['Authentication', 'General', 'Daemon', 'RDTASK', 'Product Manual', 'Tools'];
    for (const groupName of groupOrder) {
        const entries = grouped[groupName];
        if (!entries || entries.length === 0) continue;
        lines.push(helpGroup(groupName));
        for (const entry of entries) {
            const aliases = (entry.aliases || []).filter(Boolean);
            const aliasSuffix = aliases.length > 0 ? ` ${c(GRAY, `(${aliases.join(', ')})`)}` : '';
            lines.push(helpCmd(entry.name, `${entry.summary || ''}${aliasSuffix}`));
        }
    }

    for (const groupName of Object.keys(grouped)) {
        if (groupOrder.includes(groupName)) continue;
        const entries = grouped[groupName];
        if (!entries || entries.length === 0) continue;
        lines.push(helpGroup(groupName));
        for (const entry of entries) {
            lines.push(helpCmd(entry.name, entry.summary || ''));
        }
    }

    return lines;
};

/**
 * Generate a markdown documentation artifact from registry metadata.
 */
export const generateMarkdownDocs = () => {
    const grouped = getGroupedEntries();
    const lines = [];
    lines.push('# DSphere CLI Command Reference\n');
    lines.push('Auto-generated from command registry metadata.\n');

    lines.push('## Namespaces\n');
    for (const [ns, spec] of Object.entries(COMMAND_NAMESPACES)) {
        lines.push(`### \`dsphere ${ns}\`\n`);
        lines.push(`${spec.summary}\n`);
        lines.push('| Subcommand | Maps To |');
        lines.push('| --- | --- |');
        for (const [sub, flat] of Object.entries(spec.subcommands)) {
            lines.push(`| \`${sub}\` | \`dsphere ${flat}\` |`);
        }
        lines.push('');
    }

    lines.push('## All Commands\n');
    const groupOrder = ['Authentication', 'General', 'Daemon', 'RDTASK', 'Product Manual', 'Tools'];
    for (const groupName of [...groupOrder, ...Object.keys(grouped).filter((g) => !groupOrder.includes(g))]) {
        const entries = grouped[groupName];
        if (!entries || entries.length === 0) continue;
        lines.push(`### ${groupName}\n`);
        lines.push('| Command | Aliases | Description |');
        lines.push('| --- | --- | --- |');
        for (const entry of entries) {
            const aliases = (entry.aliases || []).join(', ') || '-';
            lines.push(`| \`${entry.name}\` | ${aliases} | ${entry.summary || '-'} |`);
        }
        lines.push('');
    }

    return lines.join('\n');
};

/**
 * Generate shell completion data from registry metadata.
 * Returns an object suitable for JSON serialization.
 */
export const generateCompletionData = () => {
    const grouped = getGroupedEntries();
    const commands = [];
    for (const entries of Object.values(grouped)) {
        for (const entry of entries) {
            commands.push({
                name: entry.name,
                aliases: entry.aliases || [],
                group: entry.group || 'Other',
                summary: entry.summary || ''
            });
        }
    }
    const namespaces = {};
    for (const [ns, spec] of Object.entries(COMMAND_NAMESPACES)) {
        namespaces[ns] = Object.keys(spec.subcommands);
    }
    return { commands, namespaces };
};
