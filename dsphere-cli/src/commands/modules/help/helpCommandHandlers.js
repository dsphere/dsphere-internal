import { config, getCliMemoryWorkspaceId } from '../../../config.js';
import { getSessionUserId, readSession } from '../../../sessionStore.js';
import {
    BOLD, DIM, WHITE, GRAY,
    BR_GREEN, BR_YELLOW, BR_BLUE, BR_MAGENTA, BR_CYAN,
    S, c, printHint, tone, promptLabel
} from '../../ui/console.js';

const resolveJobFolderPath = () => config.jobFolderPath || null;

const resolveDisplayUser = () => {
    const session = readSession();
    const name = String(session?.name || '').trim();
    const email = String(session?.email || '').trim();
    if (name) return { value: name, source: 'name', session };
    if (email) return { value: email, source: 'email', session };
    if (getSessionUserId()) return { value: String(getSessionUserId()), source: 'userId', session };
    return { value: null, source: 'none', session };
};

export const printBanner = () => {
    const lines = [
        '██████╗ ███████╗██████╗ ██╗  ██╗███████╗██████╗ ███████╗',
        '██╔══██╗██╔════╝██╔══██╗██║  ██║██╔════╝██╔══██╗██╔════╝',
        '██║  ██║███████╗██████╔╝███████║█████╗  ██████╔╝█████╗  ',
        '██║  ██║╚════██║██╔═══╝ ██╔══██║██╔══╝  ██╔══██╗██╔══╝  ',
        '██████╔╝███████║██║     ██║  ██║███████╗██║  ██║███████╗',
        '╚═════╝ ╚══════╝╚═╝     ╚═╝  ╚═╝╚══════╝╚═╝  ╚═╝╚══════╝'
    ];
    const colors = [BOLD + BR_CYAN, BOLD + BR_CYAN, BOLD + BR_BLUE, BOLD + BR_BLUE, BOLD + BR_MAGENTA, BOLD + BR_MAGENTA];
    console.log('');
    for (let i = 0; i < lines.length; i++) {
        console.log(`  ${c(colors[i], lines[i])}`);
    }
    console.log('');
    const displayUser = resolveDisplayUser();
    const session = displayUser.session;
    const userLabel = displayUser.value
        ? `${c(BR_GREEN, S.dot)} ${c(WHITE, displayUser.value)}${session?.email && displayUser.source === 'name' ? ` ${c(GRAY, session.email)}` : ''}`
        : `${c(GRAY, S.dot)} ${c(GRAY, 'Not Signed In')}`;
    const bannerKv = (label, value) => {
        console.log(`  ${tone('muted', label.padEnd(8))} ${tone('muted', S.bar)}  ${value}`);
    };
    bannerKv('Version', c(WHITE, `v${config.runnerVersion}`));
    bannerKv('Server', c(GRAY, config.serverUrl));
    bannerKv('Website', c(BR_CYAN, process.env.DSPHERE_WEBSITE_URL || 'https://your-domain.example.com'));
    bannerKv('User', userLabel);
    const jobPath = resolveJobFolderPath();
    if (jobPath) {
        bannerKv('Jobs', c(BR_CYAN, jobPath));
    }
    const memoryWorkspaceId = getCliMemoryWorkspaceId();
    bannerKv(
        'Memory',
        memoryWorkspaceId ? c(GRAY, memoryWorkspaceId) : c(GRAY, '(unset)')
    );
    printHint(`${S.arrow} Run \`dsphere ai-models\` to see active AI models.`);
    console.log(`  ${tone('muted', S.boxH.repeat(58))}`);
};

const helpCmd = (cmd, desc) => `    ${c(BR_GREEN, cmd.padEnd(22))} ${c(GRAY, desc)}`;
const helpFlag = (flag, desc) => `    ${c(BR_YELLOW, flag.padEnd(22))} ${c(GRAY, desc)}`;
const helpGroup = (title) => `\n  ${tone('info', `${S.diamond} ${title}`)}`;

export const cmdHelp = () => {
    printBanner();
    console.log(`\n  ${c(BOLD + WHITE, 'Usage:')} ${c(BR_CYAN, 'dsphere')} ${c(BR_GREEN, '<command>')} ${c(GRAY, '[options]')}`);
    console.log(`  ${promptLabel('Tip')} ${c(GRAY, 'type dsphere help <command> for focused command details.')}`);
    console.log(helpGroup('Auth'));
    console.log(helpCmd('signin', 'Sign in with browser OAuth or email code'));
    console.log(helpCmd('signout', 'Clear saved session'));
    console.log(helpCmd('whoami', 'Show current signed-in user'));
    console.log(helpCmd('message', 'Translate message to command(s) and auto-run'));
    console.log(helpCmd('internal', 'Send message to in-app AI assistant over WebSocket (waits for reply)'));
    console.log(helpGroup('Daemon'));
    console.log(helpCmd('start', 'Start runner as background daemon'));
    console.log(helpCmd('start --foreground', 'Start in foreground (blocking)'));
    console.log(helpCmd('stop', 'Stop the running daemon'));
    console.log(helpCmd('pid', 'Show daemon process ID'));
    console.log(helpCmd('status', 'Show daemon status'));
    console.log(helpCmd('config', 'Show current configuration'));
    console.log(helpCmd('ai-models', 'Show currently active AI models'));
    console.log(helpCmd('setup', 'Set up Python dependencies and environment'));
    console.log(helpCmd('doctor', 'Verify installation health and environment'));
    console.log(helpCmd('code-plan', 'Code Planner (AI or Vibe Coding link from Technical Center)'));
    console.log(helpGroup('RDTASK'));
    console.log(helpCmd('rdtask:list', 'List jobs across buckets'));
    console.log(helpCmd('rdtask:create', 'Create a new job'));
    console.log(helpCmd('rdtask:claim', 'Claim the next queued task'));
    console.log(helpCmd('rdtask:move', 'Move a job between buckets'));
    console.log(helpCmd('rdtask:delete', 'Delete a job file'));
    console.log(helpCmd('rdtask:update', 'Update job title/description'));
    console.log(helpCmd('rdtask:prompt', 'Build Cursor prompt for a task'));
    console.log(helpCmd('rdtask:cursor', 'Claim + hand off to Cursor'));
    console.log(helpGroup('Product Manual'));
    console.log(helpCmd('manual:init', 'Create manual job and launch Cursor scan'));
    console.log(helpCmd('manual:queue', 'Queue product manual scan job'));
    console.log(helpCmd('manual:status', 'Check product manual job status'));
    console.log(helpCmd('manual:upload', 'Upload generated product manual files'));
    console.log(helpGroup('Tools'));
    console.log(helpCmd('navigate', 'Primary browser interaction agent (AI Plan-Execute-Verify loop)'));
    console.log(helpCmd('crawl', 'Web extraction (crawl list) and HTML capture (crawl html)'));
    console.log(helpCmd('coding-agent', 'Run local code agent directly with a coding goal'));
    console.log(helpCmd('computer', 'Plan and run local computer automation'));
    console.log(helpCmd('file', 'Plan and run file automation'));
    console.log(helpCmd('extractor', 'Run data extraction on a local file (HTML, markdown, JSON, text)'));
    console.log(helpCmd('memory:health', 'Show local memory journal/ack/sync health'));
    console.log(helpCmd('automation-tasks:sync', 'Upload pending automation task archives to Technical Center'));
    console.log(helpCmd('scan-rules', 'Scan project rules/components'));
    console.log(helpCmd('archives', 'List conversation archives'));
    console.log(helpCmd('archive', 'Read a conversation archive'));
    console.log(helpGroup('Flags'));
    console.log(helpFlag('--json', 'Output as JSON'));
    console.log(helpFlag('--verbose', 'Verbose mode (runner + automation live logs; also sets config.verbose)'));
    console.log(helpFlag('--print-ai', 'Print full Code Planner request/response and local code-agent output (default on unless --json/--progress-json; override quiet with this)'));
    console.log(helpFlag('--no-print-ai', 'Suppress Code Planner AI transcripts; same as env DSPHERE_CLI_PRINT_AI=0'));
    console.log(helpFlag('--email', 'Email for signin'));
    console.log(helpFlag('--code', 'Email verification code'));
    console.log(helpFlag('--oauth', 'Use browser OAuth signin flow'));
    console.log(helpFlag('--tenant / --tenant-id', 'Tenant ID for OAuth signin (skip tenant prompt)'));
    console.log(helpFlag('--oauth-callback-port', 'Preferred localhost callback port (default random)'));
    console.log(helpFlag('--file', 'Job file path'));
    console.log(helpFlag('--to', 'Destination bucket'));
    console.log(helpFlag('--title', 'Job title'));
    console.log(helpFlag('--description', 'Job description'));
    console.log(helpFlag('--bucket', 'Filter by bucket'));
    console.log(helpFlag('--job-id', 'Product manual job ID'));
    console.log(helpFlag('--product-line', 'Product line name'));
    console.log(helpFlag('--product-line-id', 'Product line ID'));
    console.log(helpFlag('--project-name', 'Source project name'));
    console.log(helpFlag('--project-path', 'Source project path override'));
    console.log(helpFlag('--manual-file', 'Path to PRODUCT_MANUAL.md'));
    console.log(helpFlag('--context-file', 'Path to PRODUCT_MANUAL.context.json'));
    console.log(helpFlag('--path', 'Path for scan/archive'));
    console.log(helpGroup('Message / Internal'));
    console.log(helpFlag('--message', 'Free text for message or internal command'));
    console.log(helpFlag('--user-id', 'User id for internal command when session is unavailable'));
    console.log(helpFlag('--session-id', 'Optional chat session id for internal command (persists to chat_history)'));
    console.log(helpFlag('--page-context', 'Optional page context prefix for internal assistant message'));
    console.log(helpFlag('--model-name', 'Optional model name with --provider for internal command'));
    console.log(helpFlag('--timeout-ms', 'WebSocket timeout for internal command (default: max(120s, runner timeout))'));
    console.log(helpFlag('--dry-run', 'Preview translated commands without execution'));
    console.log(helpFlag('--reset-checkpoint', 'Reset saved multi-agent message checkpoint before execution'));
    console.log(helpFlag('--review-cli-extractor', 'After deferred CLI extractor runs, prompt: accept or correct (default on for `message` subprocesses when not `--json`)'));
    console.log(helpFlag('--no-review-cli-extractor', 'Disable CLI extractor review prompt (overrides default for automation subprocess)'));
    console.log(helpFlag('--review-max-reruns', 'Max code-agent extractor re-runs after review feedback (default 5, cap 25)'));
    console.log(helpFlag('--key', 'Keyboard key for press action'));
    console.log(helpFlag('--direction', 'Scroll direction: up|down'));
    console.log(helpFlag('--amount', 'Scroll amount (pixels)'));
    console.log(helpFlag('--seconds', 'Wait duration in seconds'));
    console.log(helpFlag('--tab-index', 'Tab index for switch-tab/close-tab'));
    console.log(helpFlag('--title-contains', 'Tab title matcher for switch-tab/close-tab'));
    console.log(helpFlag('--find', 'Find text for replace-text'));
    console.log(helpFlag('--replace', 'Replace text for replace-text'));
    console.log(helpFlag('--full-page', 'Capture full-page screenshot when supported'));
    console.log(helpGroup('Computer Automation'));
    console.log(helpCmd('dsphere computer --goal "<task>"', 'Run local computer automation (app/script/mouse/keyboard)'));
    console.log(helpCmd('dsphere computer browser --goal "<task>"', 'Run browser-like tasks via computer-use runtime'));
    console.log(helpCmd('dsphere computer snapshot --app "<name>"', 'Capture screenshot of active/target app window'));
    console.log(helpFlag('--computer-max-steps', 'Max AI action steps for computer command (default: 12, max: 30)'));
    console.log(helpFlag('--app', 'Target app name for computer snapshot subcommand'));
    console.log(helpFlag('--output', 'Output PNG path for computer snapshot (optional)'));
    console.log(helpFlag('--app-catalog-status', 'Show installed-app catalog cache status (no refresh)'));
    console.log(helpFlag('--app-catalog-refresh', 'Manually refresh installed-app catalog now and exit'));
    console.log(helpFlag('--app-catalog-refresh-async', 'Start installed-app catalog refresh in background and exit'));
    printHint('computer command captures targeted app-window screenshots when app is known (fallback: active window) and executes steps continuously.');
    printHint('Use `dsphere computer browser --goal "..."` when you want browser tasks executed through computer-use (OS window + mouse/keyboard path).');
    printHint('Goal-check config (env): DSPHERE_GOAL_CHECK_EVERY_STEPS=2 (1-8), DSPHERE_GOAL_CHECK_MIN_CONFIDENCE=0.75 (0.1-1.0).');
    printHint('Snapshot-memory aging (env): DSPHERE_COMPUTER_PROFILE_TTL_HOURS=336, DSPHERE_COMPUTER_PROFILE_HALF_LIFE_HOURS=72.');
    printHint('Performance tuning (env): DSPHERE_COMPUTER_NON_JSON_FALLBACK_WAIT_CAP=4, DSPHERE_COMPUTER_ENABLE_PROFILE_TAIL_CONTINUATION=true, DSPHERE_COMPUTER_VERBOSE_AI_PAYLOAD=0.');
    console.log(helpGroup('Terminal Automation'));
    console.log(helpCmd('dsphere terminal --goal "<task>"', 'Run terminal planner-loop task (default mode)'));
    console.log(helpCmd('dsphere terminal --cmd "<command>"', 'Run one command via terminal channel'));
    console.log(helpCmd('dsphere terminal --command <bin> --args "<args>"', 'Run structured command through terminal channel'));
    console.log(helpCmd('dsphere terminal --script-file "<path>"', 'Execute script file through terminal channel'));
    console.log(helpFlag('--terminal-max-steps', 'Max planner-loop steps for terminal command (default: 6, max: 20)'));
    console.log(helpFlag('--cmd', 'Single command text seed for terminal command'));
    console.log(helpFlag('--command', 'Structured command binary for terminal command'));
    console.log(helpFlag('--args', 'Structured command arguments for terminal command'));
    console.log(helpFlag('--script-file', 'Script path executed through terminal command'));
    printHint('terminal command always uses planner-loop orchestration by default and validates every step before execution.');
    console.log(helpGroup('File Automation'));
    console.log(helpCmd('dsphere file --goal "<task>"', 'Run file planner-loop task (default mode)'));
    console.log(helpCmd('dsphere file --tool read_file --path "README.md"', 'Run direct seeded file tool through planner channel'));
    console.log(helpFlag('--filesystem-max-steps', 'Max planner-loop steps for file command (default: 6, max: 20)'));
    console.log(helpFlag('--tool', 'Filesystem tool: read_file|write_file|append_file|list_directory|search_files|create_directory|delete_file|delete_files_by_extension'));
    console.log(helpFlag('--path', 'Target file or directory path (workspace-relative preferred)'));
    console.log(helpFlag('--content', 'Content payload for write_file or append_file'));
    console.log(helpFlag('--query', 'Search query for search_files'));
    console.log(helpFlag('--dry-run', 'Preview destructive operations without mutating files'));
    console.log(helpFlag('--max-delete-count', 'Upper bound for delete_files_by_extension (default: 200)'));
    printHint('file command validates workspace boundaries and blocks destructive root-path operations.');
    console.log(helpGroup('Browser Automation'));
    console.log(helpCmd('dsphere navigate <url> --target "<description>"', 'Primary browser agent: fill forms, click, navigate pages, search, page discovery'));
    console.log(helpFlag('--target', 'Description of the target page or interaction goal (required)'));
    console.log(helpFlag('--target-pattern', 'URL pattern hint for arrival detection (e.g. "/exhibitors/*")'));
    console.log(helpFlag('--base-url-override', 'Replay override host (domain[:port] or http(s)://domain[:port], no path/query/hash)'));
    console.log(helpFlag('--max-steps', 'Max navigation steps before giving up (default 30)'));
    console.log(helpFlag('--no-cache', 'Skip route cache lookup and replay'));
    console.log(helpFlag('--json', 'Machine-readable JSON output'));
    printHint('Aliases: nav, navigator. Uses AI vision to verify each step succeeded.');
    printHint('Successful routes are cached in .dsphere/.memory/ for instant replay next time.');
    console.log(helpFlag('(env) DSPHERE_NAVIGATOR_MAX_STEPS', 'Override default max steps (default 30, max 50)'));
    console.log(helpCmd('dsphere crawl list --url "<url>" --goal "<fields>"', 'Web extraction: listing capture, URL discovery, per-page extract to CSV'));
    console.log(helpFlag('--planner-dom-clean-profile', 'Listing + per-page DOM→markdown compile: minimal | balanced (default) | aggressive'));
    console.log(helpFlag('--no-crawl-artifact-archive', 'Skip listing/ai snapshots and extra crawl diagnostics'));
    console.log(helpCmd('dsphere crawl html', 'Browser HTML capture: auto-capture pages, compile to markdown'));
    console.log(helpFlag('--init', 'Non-blocking: start crawl session, return immediately (for automated chains)'));
    console.log(helpFlag('--finalize', 'Non-blocking: drain remaining pages, stop session, archive results'));
    printHint('Automated chain: dsphere crawl html --init → action steps (navigate, click, scroll) → dsphere crawl html --finalize');
    printHint('When `dsphere message` detects a URL + extraction/discovery intent, it uses an iterative AI planner loop:');
    printHint('navigate → capture DOM → AI plans next action → execute → re-capture → repeat until done.');
    console.log(helpFlag('(env) DSPHERE_ADAPTIVE_BROWSER_MAX_STEPS', 'Max adaptive planner steps (default 20, max 50)'));
    console.log(helpGroup('Extractor'));
    console.log(helpCmd('dsphere extractor <file> --goal "<goal>"', 'Extract structured data from a local file'));
    console.log(helpFlag('--goal', 'What data to extract (required)'));
    console.log(helpFlag('--output / -o', 'Output file path (default: ./extracted-data.csv)'));
    console.log(helpFlag('--format', 'Output format: csv (default) or tsv'));
    console.log(helpFlag('--strategy', 'Extraction strategy: auto (default), deterministic, or relay'));
    console.log(helpFlag('--max-retries', 'Max retry/repair attempts (default: 3)'));
    console.log(helpFlag('--dry-run', 'Analyze input, estimate entity count, skip AI calls'));
    console.log(helpFlag('--workspace', 'Override workspace dir for artifacts'));
    console.log(helpFlag('--verbose / -v', 'Print per-attempt diagnostics'));
    printHint('Accepts HTML, markdown, JSON, CSV, plain text. Auto-detects content type.');
    printHint('HTML files are compiled to markdown before extraction (unless --strategy relay).');
    console.log(helpFlag('--help', 'Show this help'));
    console.log(`\n  ${tone('muted', S.boxH.repeat(58))}`);
    console.log(`  ${c(GRAY, 'Examples:')}`);
    console.log(`    ${c(DIM, '$')} ${c(WHITE, 'dsphere signin')}`);
    console.log(`    ${c(DIM, '$')} ${c(WHITE, 'dsphere start')}`);
    console.log(`    ${c(DIM, '$')} ${c(WHITE, 'dsphere rdtask:list --bucket claimed')}`);
    console.log(`    ${c(DIM, '$')} ${c(WHITE, 'dsphere crawl html --init')}`);
    console.log(`    ${c(DIM, '$')} ${c(WHITE, 'dsphere computer --goal "open notepad and type daily standup notes"')}`);
    console.log(`    ${c(DIM, '$')} ${c(WHITE, 'dsphere file --goal "list files in src and read package.json"')}`);
    console.log(`    ${c(DIM, '$')} ${c(WHITE, 'dsphere terminal --goal "show git status and current branch"')}`);
    console.log(`    ${c(DIM, '$')} ${c(WHITE, 'dsphere navigate https://example.com --target "exhibitor detail page"')}`);
    console.log(`    ${c(DIM, '$')} ${c(WHITE, 'dsphere extractor ./page.html --goal "Extract company names, websites, and booth numbers"')}`);
    console.log(`    ${c(DIM, '$')} ${c(WHITE, 'dsphere extractor ./data.json --goal "Extract product entries" --format tsv')}`);
    console.log(`    ${c(DIM, '$')} ${c(WHITE, 'dsphere message --message "show status and config"')}`);
    console.log(`    ${c(DIM, '$')} ${c(WHITE, 'dsphere internal --message "What Skills are available?"')}`);
    console.log(`    ${c(DIM, '$')} ${c(WHITE, 'dsphere rdtask:cursor')}`);
    console.log('');
};
