/**
 * Plain-text CLI + automation reference for AI planners (no ANSI).
 * Kept in sync conceptually with `cmdHelp` in commandHandlers.js.
 *
 * @param {Array<{ name: string, aliases?: string[], group?: string, summary?: string, hidden?: boolean }>} entries
 */
const MAX_CATALOG_CHARS = 120000;

function formatRegistrySection(entries) {
    const list = Array.isArray(entries) ? entries : [];
    const byGroup = new Map();
    for (const entry of list) {
        if (entry.hidden) continue;
        const g = String(entry.group || 'Commands').trim() || 'Commands';
        if (!byGroup.has(g)) byGroup.set(g, []);
        byGroup.get(g).push(entry);
    }
    const lines = ['## Registered commands (dsphere <name>)', ''];
    const groupOrder = ['General', 'Authentication', 'Daemon', 'RDTASK', 'Product Manual', 'Tools'];
    const rest = [...byGroup.keys()].filter((k) => !groupOrder.includes(k)).sort();
    const ordered = [...groupOrder.filter((k) => byGroup.has(k)), ...rest];
    for (const g of ordered) {
        const list = byGroup.get(g) || [];
        lines.push(`### ${g}`);
        for (const e of list) {
            const aliases = Array.isArray(e.aliases) && e.aliases.length
                ? ` (aliases: ${e.aliases.join(', ')})`
                : '';
            lines.push(`- **${e.name}**${aliases}: ${String(e.summary || '').trim()}`);
        }
        lines.push('');
    }
    return lines.join('\n');
}

/** Detailed flags, agents, and examples — mirrors printed help without color codes. */
const DETAILED_REFERENCE = `
## Global usage
- Prefix: \`dsphere\` (or your installed binary name).
- Many commands support \`--json\` for machine-readable output.

## Auth
- \`dsphere signin\` — OAuth or email code; optional \`--email\`, \`--code\`, \`--oauth\`, \`--oauth-callback-port\`.
- \`dsphere signout\` — clear session.
- \`dsphere whoami\` — current user.

## Daemon / runner
- \`dsphere start\` — background runner; \`dsphere start --foreground\` blocking.
- \`dsphere stop\`, \`dsphere pid\`, \`dsphere status\`.
- \`dsphere config\`, \`dsphere ai-models\` (alias \`models\`, \`ai:models\`).

## Natural language routing
- \`dsphere code-plan\` / \`codeplan\` — WebSocket Code Planner (\`runner.cli.code.plan\`); uses Technical Center assignment (AI model or Vibe Coding tool).
- \`dsphere coding-agent\` / \`code-agent\` — run local code agent directly with your coding goal.
- \`dsphere message\` / \`msg\` — translate message to command(s); flags include \`--message\`, \`--dry-run\`, \`--reset-checkpoint\`.
- Web app AI chat **CLI mode** — queues text for \`dsphere start\` on your machine, which runs \`dsphere message --message "…"\` and posts stdout back (no server-side planner).
- \`dsphere internal\` — in-app assistant via WebSocket; \`--message\`, \`--user-id\`, \`--session-id\`, \`--page-context\`, \`--model-name\`, \`--timeout-ms\`.

## RDTASK (local job queue)
- \`dsphere rdtask:list\` / \`rdtask:ls\` — list jobs; \`--bucket\`.
- \`dsphere rdtask:create\` / \`rdtask:new\` — \`--file\`, \`--title\`, \`--description\`.
- \`dsphere rdtask:claim\` / \`rdtask:start\`.
- \`dsphere rdtask:move\` — \`--file\`, \`--to\`.
- \`dsphere rdtask:delete\` / \`rdtask:rm\`.
- \`dsphere rdtask:update\`.
- \`dsphere rdtask:prompt\`, \`dsphere rdtask:cursor\` / \`rdtask:start:cursor\`.

## Product manual
- \`manual:init\`, \`manual:queue\`, \`manual:status\`, \`manual:upload\` — see \`--job-id\`, \`--product-line\`, \`--project-path\`, etc.

## Agent: browser-extension (low-level browser action subcommands ONLY)
- **IMPORTANT**: Do NOT use \`browser-extension --goal\` or \`browser-extension --task-type bridge.generic.web_task --goal\` for natural-language tasks — this will fail. For NL browser goals, use \`navigate\` or \`crawl list\` instead.
- browser-extension is ONLY for action subcommands inside \`crawl html --init/--finalize\` chains or for direct low-level page manipulation.
- Subcommands: \`navigate\`, \`open-tab\`, \`switch-tab\`, \`close-tab\`, \`search\`, \`screenshot\`, \`scroll\`, \`replace-text\`, \`click\`, \`type\`, \`press\`, \`wait\`, \`extract-table\`, \`record start|stop|status\`.
- Flags: \`--task-type\`, \`--tab-url\`, \`--payload-json\`, \`--payload-file\`, \`--timeout-ms\` (default 10m), \`--poll-ms\` (default 1000 ms), \`--planner-dom-clean-profile\` (capture sanitization), \`--os-click-fallback\`, \`--doorkeeper\`, \`--no-automation-archive\`, plus action-specific (\`--url\`, \`--selector\`, \`--tab-index\`, ...).
- **Task archive (runner-workspace)**: each web task writes \`automation/<taskSessionId>/manifest.json\` (goal, outcome, steps, artifact copy) then uploads a consolidated \`automation_execution\` row via CLI memory sync; retry with \`dsphere automation-tasks:sync\` or \`--watch\`. \`dsphere start\` polls pending uploads every \`DSPHERE_AUTOMATION_ARCHIVE_SYNC_MS\` (default 120s, worker 1 only).
- Env: \`DSPHERE_DOORKEEPER=1\` with \`DSPHERE_ORCH_SESSION_ID\` for orchestrated routing; \`DSPHERE_BROWSER_EXT_SKIP_AUTOMATION_ARCHIVE=1\` skips archive/write.

## Crawl (web extraction + HTML capture)
- \`dsphere crawl list\` — multi-page web extraction (formerly \`dsphere crawl\`). Crawls a URL list, compiles markdown, archives artifacts.
- \`dsphere crawl html\` — browser HTML capture via extension (blocking). Waits for extension to start a session, then polls and archives captured pages until session stops.
- \`dsphere crawl html --init\` — **non-blocking**: creates bridge task, waits for extension to start crawl session, returns immediately. Use as the **first step** in an automated browser+crawl chain.
- \`dsphere crawl html --finalize\` — **non-blocking**: stops the active crawl session, drains and archives all remaining pending pages, returns results. Use as the **last step** in an automated chain.
- Flags: \`--server-url\`, \`--no-crawl-artifact-archive\`.
- **Composite browser automation + crawl pattern**: wrap browser-extension action commands between \`crawl html --init\` and \`crawl html --finalize\`. The extension automatically captures content changes caused by each action.

## Agent: computer (OS / desktop automation)
- \`dsphere computer --goal "<task>"\` — mouse/keyboard/apps.
- \`dsphere computer browser --goal "open browser"\` — ONLY for opening the browser window. Do NOT route the full NL task goal to \`computer browser\`; use \`navigate\` for browser interaction instead.
- \`dsphere computer snapshot --app "<name>"\` — screenshot; \`--output\`.
- \`--computer-max-steps\` (default 12, max 30).
- Catalog: \`--app-catalog-status\`, \`--app-catalog-refresh\`, \`--app-catalog-refresh-async\`.
- Env tuning: \`DSPHERE_GOAL_CHECK_EVERY_STEPS\`, \`DSPHERE_GOAL_CHECK_MIN_CONFIDENCE\`, profile TTL / performance vars (see printed help).

## Agent: terminal
- \`dsphere terminal --goal "<task>"\` — planner loop (default).
- \`dsphere terminal --cmd "<one shell line>"\`.
- \`dsphere terminal --command <bin> --args "<args>"\`.
- \`dsphere terminal --script-file "<path>"\`.
- \`--terminal-max-steps\` (default 6, max 20).

## Agent: coding
- \`dsphere coding-agent --goal "<coding task>"\` — run local code-agent print mode directly.
- Optional relay context: \`--relay-context-json <inlineJson|filePath>\`.
- Optional artifact output: \`--relay-artifact-out <path>\`.

## Agent: file / filesystem
- \`dsphere file --goal "<task>"\` — planner loop.
- Direct tool: \`--tool\` read_file|write_file|append_file|list_directory|search_files|create_directory|delete_file|delete_files_by_extension with \`--path\`, \`--content\`, \`--query\`, \`--max-delete-count\`, \`--dry-run\`.
- \`--filesystem-max-steps\` (default 6, max 20). Workspace boundary validation applies.

## Agent: navigate (**PRIMARY** browser interaction agent)
- \`dsphere navigate <startUrl> --target "<description>"\` — **PRIMARY agent for all browser interaction** (fill forms, click buttons, navigate pages, search, page discovery). Uses AI Plan-Execute-Verify vision loop.
- Aliases: \`nav\`, \`navigator\`.
- Uses AI vision to plan interaction steps, execute them via browser extension, and verify each step succeeded via screenshot comparison.
- Flags: \`--target\` (required — natural language description of the target page), \`--target-pattern\` (optional URL pattern hint, e.g. \`/exhibitors/*\`), \`--base-url-override\` (optional replay host override: domain[:port] or http(s)://domain[:port], no path/query/hash), \`--max-steps\` (default 30), \`--no-cache\`, \`--json\`.
- Successful navigation routes are cached in \`.dsphere/.memory/navigation-route-cache/\` for instant replay on subsequent identical requests.
- Returns both the final page HTML/DOM content and the recorded navigation route (sequence of actions) for replay.
- Examples:
  - \`dsphere navigate https://example.com --target "exhibitor detail page with company info"\`
  - \`dsphere navigate https://example.com --target "product catalog" --target-pattern "/products/*"\`
  - \`dsphere nav https://example.com --target "contact form" --no-cache\`
- Env: \`DSPHERE_NAVIGATOR_MAX_STEPS\` (default 30, max 50).

## Extractor (standalone data extraction)
- \`dsphere extractor <file> --goal "<what to extract>"\` — extract structured data from a local file (HTML, markdown, JSON, CSV, text).
- Alias: \`dsphere extract\`.
- Auto-detects content type. HTML files are compiled to markdown first (unless \`--strategy relay\`).
- Flags: \`--goal\` (required), \`--output\` / \`-o\`, \`--format\` (csv|tsv), \`--strategy\` (auto|deterministic|relay), \`--max-retries\`, \`--dry-run\`, \`--workspace\`, \`--verbose\` / \`-v\`.
- \`--dry-run\` mode: analyze input, estimate entity count, detect content structure — no AI calls.
- Examples:
  - \`dsphere extractor ./page.html --goal "Extract company names, websites, and booth numbers"\`
  - \`dsphere extractor ./data.json --goal "Extract all product entries with name, price, SKU"\`
  - \`dsphere extractor ./compiled.md --goal "Extract exhibitor info" --format tsv --strategy deterministic\`

## Utilities
- \`dsphere scan-rules\` / \`scan:rules\` — \`--path\`.
- \`dsphere archives\`, \`dsphere archive\` — conversation archives.
- \`dsphere memory:health\` — \`--workspace-id\`, \`--sync\`.

## Examples
- \`dsphere signin\`
- \`dsphere start\`
- \`dsphere rdtask:list --bucket claimed\`
- \`dsphere browser-extension navigate --url "https://example.com"\` — open page via extension.
- \`dsphere computer --goal "open notepad and type notes"\`
- \`dsphere navigate https://example.com --target "search for X and fill the form"\`
- \`dsphere file --goal "list src and read package.json"\`
- \`dsphere terminal --goal "git status and current branch"\`
- \`dsphere message --message "show status and config"\`
- \`dsphere internal --message "What Skills are available?"\`
- \`dsphere navigate https://example.com --target "exhibitor detail page"\` — AI-navigated page discovery.
- \`dsphere extractor ./page.html --goal "Extract company names and websites"\` — standalone file extraction.
- \`dsphere extractor ./data.json --goal "Extract products" --dry-run\` — preview extraction without AI calls.
- \`dsphere crawl list --url "https://example.com"\` — multi-page web extraction.
- \`dsphere crawl html\` — interactive browser HTML capture.

### Adaptive browser automation (page discovery + extraction)
When a task requires opening a URL, navigating to find the right page, and extracting data (e.g. "open localhost and extract all R&D tasks into CSV"), the CLI automatically uses an iterative plan-execute-observe loop:
- Navigates to the initial URL
- Captures page DOM
- Calls AI planner (\`extension.planStep\`) with goal + page context + history
- Executes the planner's next action (click, scroll, type, navigate, extract_table, etc.)
- Re-captures page DOM and repeats until the planner declares done or max steps reached
This is triggered automatically by \`dsphere message\` when intent matches URL + extraction/discovery + data target.
Env: \`DSPHERE_ADAPTIVE_BROWSER_MAX_STEPS\` (default 20, max 50).

### Composite: browser automation + HTML capture
When a task requires navigating a page AND capturing its content (e.g. scroll to load dynamic comments), generate this command chain:
1. \`dsphere crawl html --init\` (start extension capture)
2. \`dsphere browser-extension navigate --url "<target>"\` (open the page)
3. \`dsphere browser-extension wait --seconds 3\` (let page load)
4. \`dsphere browser-extension click --selector "<selector>"\` (trigger UI, e.g. open comments panel)
5. \`dsphere browser-extension scroll --direction down --amount 800\` (scroll to load more content — repeat as needed)
6. \`dsphere browser-extension wait --seconds 2\` (let content settle between scrolls)
7. \`dsphere crawl html --finalize\` (stop session, archive captured pages)

The extension automatically detects and captures content changes between --init and --finalize.
`;

/**
 * Full plain-text catalog for \`runner.cli.unknownCommand.plan\` and similar planners.
 * @param {Array<{ name: string, aliases?: string[], group?: string, summary?: string, hidden?: boolean }>} commandEntries
 */
export function buildCliPlannerHelpCatalogFromEntries(commandEntries) {
    const body = `${formatRegistrySection(commandEntries).trim()}\n\n${DETAILED_REFERENCE.trim()}\n`;
    if (body.length <= MAX_CATALOG_CHARS) return body;
    return `${body.slice(0, MAX_CATALOG_CHARS)}\n\n[Catalog truncated for size.]`;
}

/** Plain-text reference only (for server/web fallback when full registry import fails). */
export const CLI_PLANNER_DETAILED_REFERENCE = DETAILED_REFERENCE;
