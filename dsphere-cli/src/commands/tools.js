import {
    cmdScanRules,
    cmdArchives,
    cmdArchive,
    cmdMemoryHealth,
    cmdAutomationTasksSync
} from './commandHandlers.js';
import { cmdMemoryReindex } from './modules/ops/memoryReindexCommand.js';
import { cmdMemorySyncQmd } from './modules/ops/memorySyncQmdCommand.js';
import { cmdMemoryErase } from './modules/ops/memoryEraseCommand.js';
import { cmdComputer } from './modules/agents/computerCommand.js';
import { cmdBrowserExtension } from './modules/browser/browserExtensionCommand.js';
import { cmdFile } from './modules/agents/filesystemCommand.js';
import { cmdTerminal } from './modules/agents/terminalCommand.js';
import { cmdCodingAgent } from './modules/agents/codingAgentCommand.js';
import { cmdVibeAgentOpen } from './modules/agents/vibeAgentOpenCommand.js';
import { cmdDomRerender } from './modules/navigation/domRerenderCommand.js';
import { cmdHtmlCompile } from './modules/navigation/htmlCompileCommand.js';
import { cmdCrawl } from './modules/navigation/crawlCommand.js';
import { cmdCrawlHtml } from './modules/navigation/crawlHtmlCommand.js';
import { cmdExtractor } from './modules/navigation/extractorCommand.js';
import { cmdNavigate } from './modules/navigation/navigatorCommand.js';
import { cmdSyncCache } from './modules/ops/syncCacheCommand.js';
import { cmdSchedulerStatus } from './modules/ops/schedulerCommand.js';
import { cmdVibeAgentSync } from './modules/ops/vibeAgentSyncCommand.js';

const crawlHtmlLegacyHandler = (ctx) =>
    cmdCrawl({ ...ctx, positional: ['html', ...(ctx.positional || [])] });
const crawlListLegacyHandler = (ctx) =>
    cmdCrawl({ ...ctx, positional: ['list', ...(ctx.positional || [])] });

export const toolCommandEntries = [
    { name: 'browser-extension', aliases: ['browser-ext', 'browser:ext', 'extension'], group: 'Tools', summary: 'Run browser extension bridge task.', handler: (ctx) => cmdBrowserExtension(ctx) },
    { name: 'coding-agent', aliases: ['code-agent', 'agent:coding'], group: 'Tools', summary: 'Run local code agent directly with a coding goal.', handler: (ctx) => cmdCodingAgent(ctx) },
    { name: 'vibe-agent-open', aliases: ['vibe:agent:open', 'agent:open'], group: 'Tools', summary: 'Launch a local Vibe code agent session.', handler: (ctx) => cmdVibeAgentOpen(ctx) },
    { name: 'computer', aliases: [], group: 'Tools', summary: 'Run local computer automation task.', handler: (ctx) => cmdComputer(ctx) },
    { name: 'file', aliases: ['filesystem', 'fs'], group: 'Tools', summary: 'Run file planner loop task.', handler: (ctx) => cmdFile(ctx) },
    { name: 'terminal', aliases: [], group: 'Tools', summary: 'Run terminal planner loop task.', handler: (ctx) => cmdTerminal(ctx) },
    { name: 'dom:rerender', aliases: ['dom-rerender', 'rerender-dom-markdown'], group: 'Tools', summary: 'Re-generate planner markdown/structured artifacts from an existing DOM HTML file.', handler: (ctx) => cmdDomRerender(ctx) },
    { name: 'html:compile', aliases: ['htmlcompile', 'dom:compile'], group: 'Tools', summary: 'Compile raw HTML into LLM-optimized markdown and structured JSON.', handler: (ctx) => cmdHtmlCompile(ctx) },
    { name: 'scan-rules', aliases: ['scan:rules'], group: 'Tools', summary: 'Scan local rules.', handler: (ctx) => cmdScanRules(ctx) },
    { name: 'archives', aliases: [], group: 'Tools', summary: 'List archived conversations.', handler: (ctx) => cmdArchives(ctx) },
    { name: 'archive', aliases: [], group: 'Tools', summary: 'Show archive details.', handler: (ctx) => cmdArchive(ctx) },
    { name: 'memory:health', aliases: ['memory-health'], group: 'Tools', summary: 'Show memory journal/ack/sync health.', handler: (ctx) => cmdMemoryHealth(ctx) },
    { name: 'memory:reindex', aliases: ['memory-reindex'], group: 'Tools', summary: 'Backfill local vector store from existing JSONL journal data.', handler: (ctx) => cmdMemoryReindex(ctx) },
    { name: 'memory:sync-qmd', aliases: ['memory-sync-qmd'], group: 'Tools', summary: 'Export memory journal to QMD collection and run local embedding.', handler: (ctx) => cmdMemorySyncQmd(ctx) },
    { name: 'memory:erase', aliases: ['memory-erase'], group: 'Tools', summary: 'Permanently erase all memory data for this workspace (requires email verification).', handler: (ctx) => cmdMemoryErase(ctx) },
    {
        name: 'automation-tasks:sync',
        aliases: ['automation-tasks-sync', 'automation:tasks:sync'],
        group: 'Tools',
        summary: 'Upload pending browser-extension task archives from runner-workspace to Technical Center.',
        handler: (ctx) => cmdAutomationTasksSync(ctx)
    },
    { name: 'extractor', aliases: ['extract'], group: 'Tools', summary: 'Run data extraction on a local file (HTML, markdown, JSON, text, etc.).', handler: (ctx) => cmdExtractor(ctx) },
    { name: 'navigate', aliases: ['nav', 'navigator'], group: 'Tools', summary: 'Navigate to a target page using AI Plan-Execute-Verify loop.', handler: (ctx) => cmdNavigate(ctx) },
    { name: 'crawl', aliases: [], group: 'Tools', summary: 'Web crawl: `crawl list` (extraction to CSV) or `crawl html` (browser capture to markdown).', handler: (ctx) => cmdCrawl(ctx) },
    { name: 'crawl-html', aliases: ['crawl:html', 'html-crawl'], group: 'Tools', summary: '(alias) → dsphere crawl html', handler: crawlHtmlLegacyHandler },
    { name: 'multi-page-crawl', aliases: ['web-crawl'], group: 'Tools', summary: '(alias) → dsphere crawl list', handler: crawlListLegacyHandler },
    { name: 'sync-cache', aliases: ['cache:sync', 'memory:sync-cache'], group: 'Tools', summary: 'Bidirectional sync of local memory cache files with server.', handler: (ctx) => cmdSyncCache(ctx) },
    { name: 'scheduler', aliases: ['scheduler:status'], group: 'Tools', summary: 'Show scheduler diagnostics (queue depth, in-flight, limits, backpressure).', handler: (ctx) => cmdSchedulerStatus(ctx) },
    { name: 'vibe-agent-sync', aliases: ['vibe:agents:sync'], group: 'Tools', summary: 'Trigger immediate local code-agent scan and sync.', hidden: true, handler: (ctx) => cmdVibeAgentSync(ctx) }
];
