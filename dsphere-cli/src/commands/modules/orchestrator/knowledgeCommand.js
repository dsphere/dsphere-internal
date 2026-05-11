/**
 * dsphere knowledge sync   [--source <name>]
 * dsphere knowledge search <query...> [--source <name>]
 * dsphere knowledge fetch  <path>     [--source <name>]
 *
 * Plan: docs/superpowers/plans/2026-04-15-dsphere-agent-orchestrator-v1.md
 * Task 8 Step 5.
 */

import { ApiClient } from '../../../apiClient.js';
import { formatHttpError } from './httpErrors.js';

const DEFAULT_SOURCE = 'llm-wiki';

async function handleSync(api, flags) {
    const source = String(flags.source || DEFAULT_SOURCE).trim() || DEFAULT_SOURCE;
    const r = await api.syncKnowledge(source);
    const sourceLabel = r?.source || source;
    if (r?.commit) {
        console.log(`Synced ${sourceLabel}: ${r.commit}`);
    } else {
        console.log(`Synced ${sourceLabel} (no commit reported)`);
    }
}

async function handleSearch(api, flags, positional) {
    const source = String(flags.source || '').trim() || undefined;
    const query = positional.slice(1).join(' ').trim() || String(flags.q || '').trim();
    if (!query) {
        console.error('Usage: dsphere knowledge search <query>');
        process.exitCode = 1;
        return;
    }
    const r = await api.searchKnowledge(query, source);
    const hits = Array.isArray(r?.hits) ? r.hits : [];
    if (!hits.length) {
        console.log('(no matches)');
        return;
    }
    for (const hit of hits) {
        const path = hit?.path || '';
        const snippet = String(hit?.snippet || '').trim();
        console.log(`- ${path}: ${snippet}`);
    }
}

async function handleFetch(api, flags, positional) {
    const source = String(flags.source || '').trim() || undefined;
    const docPath = String(positional[1] || flags.path || '').trim();
    if (!docPath) {
        console.error('Usage: dsphere knowledge fetch <path>');
        process.exitCode = 1;
        return;
    }
    const r = await api.fetchKnowledgeDoc(docPath, source);
    const content = String(r?.content ?? '');
    process.stdout.write(content);
    if (content && !content.endsWith('\n')) process.stdout.write('\n');
}

export async function cmdKnowledge({ flags = {}, positional = [] } = {}) {
    const sub = String(positional[0] || '').toLowerCase();
    if (!['sync', 'search', 'fetch'].includes(sub)) {
        console.error('Usage: dsphere knowledge sync|search|fetch ...');
        process.exitCode = 1;
        return;
    }
    const api = new ApiClient();
    try {
        if (sub === 'sync') await handleSync(api, flags);
        else if (sub === 'search') await handleSearch(api, flags, positional);
        else if (sub === 'fetch') await handleFetch(api, flags, positional);
    } catch (err) {
        console.error(formatHttpError(err, { resource: 'knowledge document' }));
        process.exitCode = 1;
    } finally {
        try { api.close?.(); } catch { /* ignore */ }
    }
}

export const knowledgeCommandDescriptor = {
    name: 'knowledge',
    aliases: [],
    group: 'Orchestrator',
    summary: 'Sync, search, or fetch knowledge documents (llm-wiki etc.).',
    description: 'Sync, search, or fetch knowledge documents (llm-wiki etc.)',
    handler: (ctx) => cmdKnowledge(ctx)
};
