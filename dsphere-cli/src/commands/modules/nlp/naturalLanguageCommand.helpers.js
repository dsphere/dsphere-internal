import path from 'path';
import { config } from '../../../config.js';

export const isRelayProgress = () => process.env.DSPHERE_WEB_CLI_RELAY_PROGRESS === '1';

const capRelayText = (value, max) => {
    const s = String(value ?? '');
    return s.length <= max ? s : `${s.slice(0, max)}…`;
};

export const printRelayPlannerTrace = (plan, suggestions, flags) => {
    if (!flags?.json || !isRelayProgress() || !plan) return;
    const parts = [];
    const prov = plan.aiWorker?.provider;
    const model = plan.aiWorker?.modelName;
    if (prov || model) {
        parts.push(`[Planner] model: ${[prov, model].filter(Boolean).join(' / ')}`);
    }
    if (plan.reasoning) parts.push(`[Planner] reasoning:\n${capRelayText(plan.reasoning, 6000)}`);
    if (plan.planningConversation) {
        parts.push(`[Planner] plan:\n${capRelayText(plan.planningConversation, 8000)}`);
    }
    if (plan.answer) parts.push(`[Planner] answer:\n${capRelayText(plan.answer, 4000)}`);
    if (Array.isArray(suggestions) && suggestions.length > 0) {
        parts.push(
            `[Planner] suggested commands:\n${suggestions.map((line, i) => `  ${i + 1}. ${line}`).join('\n')}`
        );
    }
    if (parts.length > 0) process.stdout.write(`\n${parts.join('\n\n')}\n\n`);
};

export const relayTeeChildChunk = (stream, chunk) => {
    if (!isRelayProgress()) return;
    try {
        stream.write(chunk);
    } catch {
        /* ignore */
    }
};

export const TOP_LEVEL_COMMAND_ALLOWLIST = new Set([
    'help', 'internal',
    'signin', 'signout', 'whoami',
    'start', 'stop', 'pid', 'status', 'config', 'ai-models', 'code-plan', 'codeplan', 'code:plan', 'coding-agent', 'code-agent', 'agent:coding',
    'rdtask:list', 'rdtask:create', 'rdtask:claim', 'rdtask:move', 'rdtask:delete', 'rdtask:update', 'rdtask:prompt', 'rdtask:cursor',
    'manual:init', 'manual:queue', 'manual:status', 'manual:upload',
    'browser-extension', 'browser-ext', 'computer', 'file', 'filesystem', 'terminal', 'memory:health', 'scan-rules', 'archives', 'archive',
    'crawl', 'multi-page-crawl', 'web-crawl', 'crawl-html', 'crawl:html', 'html-crawl',
    'navigate', 'nav', 'navigator'
]);

export const FILE_FAST_ROUTE_CONFIDENCE = 0.65;
export const MULTI_AGENT_MAX_COMMANDS = 8;
export const SINGLE_AGENT_MAX_COMMANDS = 3;
export const MESSAGE_COMPUTER_BROWSER_MAX_STEPS = '30';

export const isBrowserExtensionCommandName = (value) => {
    const commandName = String(value || '').trim().toLowerCase();
    return commandName === 'browser-extension' || commandName === 'browser-ext';
};

export const isCodingAgentCommandName = (value) => {
    const commandName = String(value || '').trim().toLowerCase();
    return commandName === 'coding-agent' || commandName === 'code-agent' || commandName === 'agent:coding';
};

export const buildCodingAgentRunnableCommand = (messageText = '') => {
    const text = String(messageText || '').trim();
    if (!text) return null;
    return {
        source: `coding-agent --goal ${text}`,
        commandName: 'coding-agent',
        args: ['--goal', text]
    };
};

/**
 * Heuristic for message-level code generation intent.
 * Returns both a broad signal and a stricter explicit signal used to avoid false positives.
 */
export const analyzeCodeGenerationIntent = (messageText = '') => {
    const text = String(messageText || '').trim().toLowerCase();
    if (!text) return { detected: false, explicit: false };
    if (/\b(coding-agent|code-agent|code-plan|codeplan|code:plan)\b/.test(text)) {
        return { detected: true, explicit: true };
    }

    const hasGenVerb = /\b(generate|write|implement|create|draft|compose|build|produce|author)\b/.test(text);
    const hasCodeNoun = /\b(code|script|function|snippet|sql|regex|formula|query|migration|javascript|typescript|python|bash|powershell|shell)\b/.test(text);
    if (!hasGenVerb || !hasCodeNoun) return { detected: false, explicit: false };

    const explicitCodePhrase = /\b(code snippet|node script|shell script|sql query|regex pattern|javascript function|typescript function|extractor_script)\b/.test(text)
        || /\breturn\s+\{/.test(text)
        || /\bfunction\s*\(/.test(text)
        || /=>/.test(text);

    const automationHeavy = /\b(open|navigate|click|type|scroll|search|download|export|csv|tsv|table|scrape|website|web page|browser-extension|automation)\b/.test(text);
    if (automationHeavy && !explicitCodePhrase) {
        return { detected: false, explicit: false };
    }
    return { detected: true, explicit: explicitCodePhrase };
};

/**
 * Legacy hook: `bridge.generic.web_task` is action-only in the extension; planner/cursor-agent
 * flags are not merged into spawned `browser-extension` argv anymore.
 * @param {string[]} args
 * @param {Record<string, unknown>} _flags
 * @returns {string[]}
 */
export const appendBrowserExtensionPassthroughArgsFromMessageFlags = (args = [], _flags = {}) => (
    Array.isArray(args) ? [...args] : []
);

export const runnableHasBrowserExtensionStep = (runnable) => (
    Array.isArray(runnable) && runnable.some((item) => isBrowserExtensionCommandName(item?.commandName))
);

/** First http(s) or www.… URL in free text (trim trailing punctuation). */
export const extractPrimaryPageUrl = (text) => {
    const s = String(text || '');
    const cleanup = (raw) => raw
        .replace(/[,;.)+\]}>'"`]+$/g, '')
        .replace(/,[a-z]+$/i, '')
        .trim();
    const httpMatch = s.match(/https?:\/\/[^\s"'<>)]+/i);
    if (httpMatch) return cleanup(httpMatch[0]);
    const wwwMatch = s.match(/\bwww\.[^\s"'<>)]+/i);
    if (wwwMatch) return cleanup(`https://${wwwMatch[0]}`);
    return '';
};

export const isCrawlCommandName = (value) => {
    const cmd = String(value || '').trim().toLowerCase();
    return cmd === 'crawl' || cmd === 'multi-page-crawl' || cmd === 'web-crawl'
        || cmd === 'crawl-html' || cmd === 'crawl:html' || cmd === 'html-crawl';
};

export const hasWebExtractionCrawlIntent = (messageText) => {
    const text = String(messageText || '').trim();
    if (!text) return false;
    const url = extractPrimaryPageUrl(text);
    if (!url) return false;
    const extractVerb = /\b(extract|export|scrape|collect|gather|pull|download|save|dump|parse|crawl)\b/i.test(text);
    const dataSubject = /\b(data|records|results|information|exhibitor|list|items|entries|rows|table|directory|catalog|products|companies|listings)\b/i.test(text);
    if (extractVerb && dataSubject) return true;
    const listVerb = /\b(list|find|discover|get|show|enumerate)\b/i.test(text);
    const urlSubject = /\b(urls?|links?|pages?|hrefs?|endpoints?)\b/i.test(text);
    return listVerb && urlSubject;
};

/**
 * Detect intent for automated browser actions + HTML capture in one chain.
 * Matches messages that mention a URL and interactive capture verbs
 * (scroll, click, open comments, load more, crawl page).
 */
export const hasCrawlBrowserChainIntent = (messageText) => {
    const text = String(messageText || '').trim();
    if (!text) return false;
    const url = extractPrimaryPageUrl(text);
    if (!url) return false;
    const interactionVerb = /\b(scrol\w*|click\w*|open\s+comment\w*|load\s+more|expand\w*|toggl\w*|tap\w*|swip\w*|下滑|滚动|点击|展开|评论)/i.test(text);
    const captureVerb = /\b(crawl\w*|captur\w*|archiv\w*|sav\w*|collect\w*|grab\w*|record\w*|download\w*|抓取|采集|爬取)/i.test(text);
    const dynamicContentHint = /\b(comment\w*|review\w*|repl(?:y|ies)|post\w*|feed\w*|infinite.?scroll|lazy.?load|dynamic\w*|评论|回复|帖子)/i.test(text);
    if (interactionVerb && (captureVerb || dynamicContentHint)) return true;
    if (captureVerb && dynamicContentHint) return true;
    return false;
};

/**
 * Detect intent for adaptive browser automation: URL + exploration/discovery + extraction.
 * Triggers the iterative plan-execute-observe loop instead of static command generation.
 * Does NOT match if hasCrawlBrowserChainIntent is true (scroll/comment capture is a different flow).
 */
export const hasAdaptiveBrowserIntent = (messageText) => {
    const text = String(messageText || '').trim();
    if (!text) return false;
    const url = extractPrimaryPageUrl(text);
    if (!url) return false;
    if (hasCrawlBrowserChainIntent(text)) return false;
    const extractVerb = /\b(extract\w*|export\w*|scrape\w*|collect\w*|gather\w*|pull\w*|dump\w*|parse\w*|get\s+all|find\s+all|list\s+all|grab\w*|导出|提取|抓取)/i.test(text);
    const discoveryHint = /\b(find|navigate|open|go\s+to|visit|browse|look\s+for|search|discover|explore|locate|查找|打开|浏览)/i.test(text);
    const dataTarget = /\b(task\w*|item\w*|record\w*|row\w*|entr(?:y|ies)|data|table\w*|list\w*|result\w*|ticket\w*|issue\w*|order\w*|product\w*|user\w*|member\w*|customer\w*|任务|数据|列表)/i.test(text);
    const outputHint = /\b(csv|excel|spreadsheet|file|json|report|表格|文件)/i.test(text);
    if (extractVerb && dataTarget) return true;
    if (discoveryHint && extractVerb && outputHint) return true;
    if (discoveryHint && dataTarget && outputHint) return true;
    return false;
};

export const hasNavigatorIntent = (messageText) => {
    const text = String(messageText || '').trim();
    if (!text) return false;
    const url = extractPrimaryPageUrl(text);
    if (!url) return false;
    const navVerb = /\b(navigate\s+to|go\s+to|find\s+the\s+page|reach\s+the|get\s+to\s+the|open\s+the\s+page|browse\s+to|导航到|找到.*页面)/i.test(text);
    const pageTarget = /\b(page|section|tab|view|screen|form|dashboard|panel|页面|标签页|视图)/i.test(text);
    if (navVerb && pageTarget) return true;
    const explicitNav = /\bnavigate\b/i.test(text);
    if (explicitNav) return true;
    return false;
};

export const buildNavigatorRunnableCommand = (messageText) => {
    const text = String(messageText || '').trim();
    if (!text) return null;
    const url = extractPrimaryPageUrl(text);
    if (!url) return null;
    return {
        source: `navigator_intent navigate "${url}" --target "${text}"`,
        commandName: 'navigate',
        args: [url, '--target', text]
    };
};

export const buildCrawlRunnableCommand = (messageText) => {
    const text = String(messageText || '').trim();
    if (!text) return null;
    const url = extractPrimaryPageUrl(text);
    if (!url) return null;
    return {
        source: `crawl_intent crawl --url "${url}" --goal "${text}"`,
        commandName: 'crawl',
        args: ['--url', url, '--goal', text]
    };
};

export const buildFallbackRunnableCommands = (messageText) => {
    const text = String(messageText || '').trim();
    if (!text) return [];
    const browserIntentPattern = /(browser|navigate|open\s+https?:\/\/|open\s+www\.|website|web page|url|localhost|click|form|search)/i;
    if (!browserIntentPattern.test(text)) return [];
    const url = extractPrimaryPageUrl(text);
    if (url) {
        const nav = buildNavigatorRunnableCommand(text);
        if (nav) return [nav];
    }
    return [];
};

export const buildComputerBrowserRunnableCommand = (messageText) => {
    const text = String(messageText || '').trim();
    if (!text) return null;
    const url = extractPrimaryPageUrl(text);
    if (url) {
        return buildNavigatorRunnableCommand(text);
    }
    return {
        source: `computer browser --goal "${text}" --computer-max-steps ${MESSAGE_COMPUTER_BROWSER_MAX_STEPS}`,
        commandName: 'computer',
        args: ['browser', '--goal', text, '--computer-max-steps', MESSAGE_COMPUTER_BROWSER_MAX_STEPS]
    };
};

/** @deprecated Alias kept for backward compatibility. */
export const buildBrowserExtensionRunnableCommand = buildComputerBrowserRunnableCommand;

/** Fallback for CSV / tabular extract from the open web.
 *  When the message contains a page URL, prefer `crawl list --url --goal`.
 *  When there is no URL, use `computer browser --goal`. */
export const buildExtensionBridgeFallbackRunnableCommands = (messageText) => {
    const text = String(messageText || '').trim();
    if (!text) return [];
    const primaryUrl = extractPrimaryPageUrl(text);
    if (!/\bcsv\b/i.test(text)) return [];
    const pullIntent = /\b(export|download|save|write|dump|extract|pull|scrape|collect|gather|parse)\b/i.test(text);

    if (primaryUrl) {
        if (!pullIntent && !/\bfind\b/i.test(text)) return [];
        const crawlCmd = buildCrawlRunnableCommand(text);
        if (crawlCmd) return [crawlCmd];
        return [{
            source: `crawl list --url "${primaryUrl}" --goal "${text}"`,
            commandName: 'crawl',
            args: ['list', '--url', primaryUrl, '--goal', text]
        }];
    }

    if (!pullIntent) return [];
    return [];
};

export const buildComputerFallbackRunnableCommands = (messageText) => {
    const text = String(messageText || '').trim();
    if (!text) return [];
    const extractLikelyDesktopApp = (sourceText) => {
        const raw = String(sourceText || '').trim();
        if (!raw) return '';
        const openHit = raw.match(/\b(?:open|launch|start)\s+([a-z0-9][a-z0-9 ._-]{1,40})\b/i);
        if (!openHit?.[1]) return '';
        return String(openHit[1]).replace(/\s+(and|then)\b.*$/i, '').trim();
    };
    const computerIntentPattern = /((open|launch|start)\s+[a-z0-9][a-z0-9 ._-]{1,40}|local app|application|desktop app|mouse|keyboard|hotkey|key\s+press|type\s+text|run\s+script|execute\s+script)/i;
    const browserIntentPattern = /(https?:\/\/|www\.|website|web page|url|localhost)/i;
    if (browserIntentPattern.test(text)) return [];
    if (!computerIntentPattern.test(text)) return [];
    const app = extractLikelyDesktopApp(text);
    const normalizedGoal = app && !/\b(?:open|launch|start)\b/i.test(text)
        ? `open ${app} and ${text}`
        : text;
    return [{
        source: `computer --goal ${normalizedGoal}`,
        commandName: 'computer',
        args: ['--goal', normalizedGoal]
    }];
};

export const buildTerminalFallbackRunnableCommands = (messageText) => {
    const text = String(messageText || '').trim();
    if (!text) return [];
    const normalized = text.toLowerCase();
    const hasGitIntent = /\bgit\b/.test(normalized) || /\b(readme|branch|commit|status)\b/.test(normalized);
    if (!hasGitIntent) return [];
    if (/\badd\b/.test(normalized) && /\breadme\b/.test(normalized)) {
        return [{
            source: 'terminal --cmd "git add README.md"',
            commandName: 'terminal',
            args: ['--cmd', 'git add README.md']
        }];
    }
    if (/\bstatus\b/.test(normalized)) {
        return [{
            source: 'terminal --cmd "git status"',
            commandName: 'terminal',
            args: ['--cmd', 'git status']
        }];
    }
    if (/\b(current branch|show-current|branch)\b/.test(normalized)) {
        return [{
            source: 'terminal --cmd "git branch --show-current"',
            commandName: 'terminal',
            args: ['--cmd', 'git branch --show-current']
        }];
    }
    return [{
        source: `terminal --goal ${text}`,
        commandName: 'terminal',
        args: ['--goal', text]
    }];
};

export const buildFilesystemFallbackRunnableCommands = (messageText) => {
    const text = String(messageText || '').trim();
    if (!text) return [];
    const fileIntentPattern = /\b(file|files|folder|directory|path|read file|write file|append file|edit file|modify file|delete file|list files|list directory|search files|find in files|create folder|create directory)\b/i;
    const browserIntentPattern = /(https?:\/\/|www\.|website|web page|url|localhost)/i;
    if (browserIntentPattern.test(text)) return [];
    if (!fileIntentPattern.test(text)) return [];
    return [{
        source: `file --goal ${text}`,
        commandName: 'file',
        args: ['--goal', text]
    }];
};

export const buildMessageParserCommandHelpContext = () => ([
    'DSphere CLI command reference (authoritative):',
    '',
    'Core routing commands:',
    '- navigate <url> --target "<description>": **PRIMARY agent for all browser interaction** (fill forms, click buttons, navigate pages, search, page discovery). Uses AI Plan-Execute-Verify vision loop.',
    '- crawl list --url "<url>" --goal "<fields>": Web extraction agent. Use when extracting/exporting/scraping structured data (CSV, tables, lists) from a URL.',
    '- computer browser --goal "open browser": ONLY for opening the browser window when it is not already running. Do NOT route the full NL task goal to `computer browser`; use `navigate` instead.',
    '- browser-extension: ONLY for low-level action subcommands (navigate, click, scroll, wait, type) inside a `crawl html --init/--finalize` chain. Do NOT use `browser-extension --goal` or `browser-extension --task-type bridge.generic.web_task` for natural-language goals.',
    '- coding-agent (aliases code-agent, agent:coding): Relay code/script generation to configured Code Planner.',
    '- computer: Local desktop automation tasks. Use for local apps/scripts/mouse/keyboard operations.',
    '- file: File/folder automation tasks. Use for read/write/list/search/create/delete file operations inside workspace.',
    '- terminal: OS terminal tasks. Use for shell command execution and script execution via planner-loop.',
    '',
    'Critical computer flags:',
    '- --goal / --goal-file / --goal-utf8 / --goal-b64',
    '- snapshot subcommand: dsphere computer snapshot --app "<name>" [--output <pngPath>]',
    '- browser subcommand (opener only): dsphere computer browser --goal "open browser" — do NOT pass the full task here',
    '- --computer-max-steps <1-30>',
    '- --app-catalog-status',
    '- --app-catalog-refresh / --app-catalog-refresh-async',
    '- computer automation runs without per-step approval prompts',
    '',
    'Routing policy:',
    '- If user intent is website/URL/webpage/web search/fill form/click button/interact with page -> prefer `navigate <url> --target "<task>"`.',
    '- If user intent is navigate to / find / reach a specific page -> prefer `navigate <url> --target "<description>"`.',
    '- If extract/export/save structured list data to CSV is requested -> prefer `crawl list --url "<url>" --goal "<fields>"`.',
    '- If user intent is local app/script/mouse/keyboard -> prefer computer.',
    '- If user intent is file/folder read/write/list/search/create/delete -> prefer file.',
    '- If user explicitly asks to generate code/scripts/functions/snippets -> prefer coding-agent.',
    '- NEVER use `computer browser --goal "<full task>"` for browser interaction tasks. `computer browser` is ONLY for opening the browser.',
    '- NEVER use `browser-extension --goal` or `browser-extension --task-type bridge.generic.web_task --goal` for natural-language tasks. This will fail.',
    '- Never route to manual:* unless user explicitly asks manual/product-manual workflow.',
    '- Never output unsupported commands. Use only dsphere command names from allowlist.',
    '',
    'Output requirements:',
    '- Return suggested commands that are runnable immediately.',
    '- Keep arguments complete; include --goal or --target when automation intent exists.',
    '- For cross-domain compound tasks, return an ordered multi-command plan spanning browser/computer/file/terminal when needed.',
    '- Preserve execution dependencies across steps and avoid collapsing multi-domain tasks into a single command.'
]).join('\n');

export const hasManualIntent = (messageText) => {
    const text = String(messageText || '').trim();
    if (!text) return false;
    return /(product\s*manual|manual\s*upload|manual\s*job|manual:|--manual-file|--context-file|--job-id)/i.test(text);
};

export const isComputerBrowserRunnable = (item = {}) => (
    String(item?.commandName || '').toLowerCase() === 'computer'
    && String(item?.args?.[0] || '').toLowerCase() === 'browser'
);
