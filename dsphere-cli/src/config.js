import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

dotenv.config({ quiet: true });

const __filename = fileURLToPath(import.meta.url);
export const RUNNER_BASE_DIR = path.resolve(path.dirname(__filename), '..');
const RUNNER_WORKSPACE_DIR_NAME = '.runner-workspace';
const normalizeWindowsPath = (value) => {
    if (process.platform !== 'win32') return value;
    return String(value || '').replace(/^\//, '').replace(/\//g, '\\');
};
export const resolveRunnerPath = (value) => {
    const normalizedInput = String(value || '').trim();
    if (!normalizedInput) return '';
    const candidate = normalizeWindowsPath(normalizedInput);
    if (path.isAbsolute(candidate)) return path.normalize(candidate);
    return path.resolve(RUNNER_BASE_DIR, candidate);
};

const resolveWorkspacePathsFromJobFolder = (jobFolderPath) => {
    const normalized = String(jobFolderPath || '').trim();
    if (!normalized) return null;
    const basePath = resolveRunnerPath(normalized);
    const workspaceDir = path.join(basePath, RUNNER_WORKSPACE_DIR_NAME);
    return {
        workspaceDir,
        logDir: path.join(workspaceDir, 'logs')
    };
};

const toInt = (value, fallback) => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
    return Math.floor(parsed);
};
const toNonNegativeInt = (value, fallback) => {
    if (value == null || value === '') return fallback;
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed < 0) return fallback;
    return Math.floor(parsed);
};
const toBool = (value, fallback = false) => {
    if (value == null) return fallback;
    const normalized = String(value).trim().toLowerCase();
    if (['1', 'true', 'yes', 'on'].includes(normalized)) return true;
    if (['0', 'false', 'no', 'off'].includes(normalized)) return false;
    return fallback;
};
const toOptionalString = (value) => {
    const normalized = String(value || '').trim();
    return normalized || undefined;
};
const sanitizeString = (value) => String(value || '').trim();
const pickEnv = (...keys) => {
    for (const key of keys) {
        const value = String(process.env[key] || '').trim();
        if (value) return value;
    }
    return '';
};

/**
 * Local cursor-agent / Code Planner wall timeout. Large markdown-first extraction prompts often
 * exceed 180s on Windows. Set DSPHERE_CODE_PLANNER_TIMEOUT_MS (milliseconds, min 60000, max 1800000).
 * Can also be set via web config (config.codePlannerTimeoutMs).
 */
export const resolveCodePlannerWallTimeoutMs = () => {
    if (config.codePlannerTimeoutMs != null && Number.isFinite(config.codePlannerTimeoutMs)) {
        return Math.min(Math.max(config.codePlannerTimeoutMs, 60_000), 1_800_000);
    }
    const raw = pickEnv('DSPHERE_CODE_PLANNER_TIMEOUT_MS');
    const n = Number.parseInt(String(raw || '').trim(), 10);
    if (Number.isFinite(n) && n >= 60_000) return Math.min(n, 1_800_000);
    return 420_000;
};

/**
 * Minimum required-field coverage (0–1) for extractor validation (relay + deterministic + extension emit).
 * Override with DSPHERE_MIN_FIELD_COVERAGE or web config (config.minFieldCoverage).
 */
export const resolveMinFieldCoverage = () => {
    if (config.minFieldCoverage != null && Number.isFinite(config.minFieldCoverage)) {
        return Math.max(0, Math.min(config.minFieldCoverage, 1));
    }
    const raw = pickEnv('DSPHERE_MIN_FIELD_COVERAGE');
    const n = Number.parseFloat(String(raw || '').trim());
    if (Number.isFinite(n) && n >= 0 && n <= 1) return n;
    return 0.15;
};

const parseJsonObject = (value, fallback) => {
    const raw = String(value || '').trim();
    if (!raw) return fallback;
    try {
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' ? parsed : fallback;
    } catch {
        return fallback;
    }
};

/**
 * parseJsonEnv — forgiving JSON env decoder for orchestrator config keys.
 * Returns null on parse failure so callers can fall back to an empty object.
 */
const parseJsonEnv = (value) => {
    const raw = String(value || '').trim();
    if (!raw) return null;
    try { return JSON.parse(raw); } catch { return null; }
};

export const config = {
    // Prefer 127.0.0.1 over localhost on Windows: Node may resolve localhost to ::1 while the dev
    // server binds IPv4-only, which surfaces as opaque `fetch failed` / ECONNREFUSED.
    serverUrl: String(process.env.RUNNER_SERVER_URL || 'http://127.0.0.1:8443').replace(/\/+$/, ''),
    machineName: String(os.hostname() || '').trim() || `runner-${process.pid}`,
    osType: process.platform,
    osVersion: process.version,
    runnerVersion: '0.1.0',
    userRole: 'developer',
    jobFolderPath: undefined,
    pollIntervalMs: 5000,
    heartbeatIntervalMs: 8000,
    requestTimeoutMs: 10000,
    execTimeoutMs: 5 * 60 * 1000,
    workspaceDir: resolveRunnerPath(RUNNER_WORKSPACE_DIR_NAME),
    logDir: resolveRunnerPath(path.join(RUNNER_WORKSPACE_DIR_NAME, 'logs')),
    keepRunWorkspace: false,
    verbose: false,
    /** When true (default), log full Code Planner request/response + local code-agent stdout to the CLI. Set DSPHERE_CLI_PRINT_AI=0 to disable. */
    printAiConversation: toBool(pickEnv('DSPHERE_CLI_PRINT_AI'), true),
    headless: false,
    agentRuntimeEnabled: false,
    /** When true, persist and resume NL command chains (set DSPHERE_COMMAND_CHAIN_CHECKPOINT=1). */
    commandChainCheckpointEnabled: toBool(pickEnv('DSPHERE_COMMAND_CHAIN_CHECKPOINT'), false),
    /** When true, run deferred extractor scripts in a worker isolate (set DSPHERE_ISOLATED_EXTRACTOR=1). */
    isolatedExtractorEnabled: toBool(pickEnv('DSPHERE_ISOLATED_EXTRACTOR'), false),
    /**
     * OpenTelemetry: set DSPHERE_OTEL_ENABLED=1. Exporter: DSPHERE_OTEL_EXPORTER=console|otlp.
     * OTLP URL: DSPHERE_OTEL_EXPORTER_OTLP_ENDPOINT or OTEL_EXPORTER_OTLP_ENDPOINT (default http://127.0.0.1:4318/v1/traces).
     */
    otelEnabled: toBool(pickEnv('DSPHERE_OTEL_ENABLED'), false),
    otelExporter: sanitizeString(pickEnv('DSPHERE_OTEL_EXPORTER')) || 'console',
    otelOtlpEndpoint: toOptionalString(
        pickEnv('DSPHERE_OTEL_EXPORTER_OTLP_ENDPOINT', 'OTEL_EXPORTER_OTLP_ENDPOINT')
    ),
    /** WS chunked artifact upload read size (default 512KB). */
    uploadChunkSizeBytes: toInt(pickEnv('DSPHERE_UPLOAD_CHUNK_SIZE_BYTES'), 512_000),
    /** Refuse uploads over this size to avoid OOM (default 100MB). */
    maxArtifactUploadBytes: toInt(pickEnv('DSPHERE_UPLOAD_MAX_BYTES'), 100 * 1024 * 1024),
    automationTimeoutMs: toInt(pickEnv('CLI_RUNNER_AUTOMATION_TIMEOUT_MS', 'QA_RUNNER_AUTOMATION_TIMEOUT_MS'), 3 * 60 * 1000),
    automationRouting: parseJsonObject(pickEnv('CLI_RUNNER_AUTOMATION_ROUTING_JSON', 'QA_RUNNER_AUTOMATION_ROUTING_JSON'), {
        defaultProvider: 'google',
        searchEngines: [
            { provider: 'google', hosts: ['google.com', 'www.google.com'] },
            { provider: 'baidu', hosts: ['baidu.com', 'www.baidu.com', 'm.baidu.com'] }
        ]
    }),
    schedulerMaxConcurrentGlobal: toInt(pickEnv('DSPHERE_SCHEDULER_MAX_CONCURRENCY_GLOBAL'), 1),
    schedulerMaxConcurrentManual: toInt(pickEnv('DSPHERE_SCHEDULER_MAX_CONCURRENCY_MANUAL'), 1),
    schedulerMaxConcurrentRuleScan: toInt(pickEnv('DSPHERE_SCHEDULER_MAX_CONCURRENCY_RULE_SCAN'), 1),
    schedulerMaxConcurrentRdtask: toInt(pickEnv('DSPHERE_SCHEDULER_MAX_CONCURRENCY_RDTASK'), 1),
    schedulerMaxConcurrentSkillInstall: toInt(pickEnv('DSPHERE_SCHEDULER_MAX_CONCURRENCY_SKILL_INSTALL'), 1),
    schedulerMaxConcurrentQaRun: toInt(pickEnv('DSPHERE_SCHEDULER_MAX_CONCURRENCY_QA_RUN'), 1),
    schedulerMaxConcurrentWebCliRelay: toInt(pickEnv('DSPHERE_SCHEDULER_MAX_CONCURRENCY_WEB_CLI_RELAY'), 1),
    schedulerDynamicConcurrencyEnabled: toBool(pickEnv('DSPHERE_SCHEDULER_DYNAMIC_CONCURRENCY'), false),
    schedulerPrioritySchedulingEnabled: toBool(pickEnv('DSPHERE_SCHEDULER_PRIORITY_SCHEDULING'), false),
    schedulerCreditPolicyEnabled: toBool(pickEnv('DSPHERE_SCHEDULER_CREDIT_POLICY'), false),
    schedulerTaskTypeLimitBrowser: 2,
    schedulerTaskTypeLimitApiFile: 8,
    schedulerTaskTypeLimitLightweight: 12,
    schedulerWorkerPoolSize: 2,
    schedulerWeightManual: 2,
    schedulerWeightRuleScan: 2,
    schedulerWeightRdtask: 2,
    schedulerWeightSkillInstall: 2,
    schedulerWeightQaRun: 3,
    schedulerWeightWebCliRelay: 5,
    relayWorkerTimeoutMs: toInt(pickEnv('DSPHERE_RELAY_WORKER_TIMEOUT_MS'), 5 * 60 * 1000),
    relayInProcess: toBool(pickEnv('DSPHERE_RELAY_IN_PROCESS'), false),
    /** When true, relay execution output is visible in both terminal and sent to server (tee mode). */
    relayLiveOutput: toBool(pickEnv('DSPHERE_RELAY_LIVE_OUTPUT'), true),

    // ── Navigator efficiency flags ──
    /** Replace fixed sleep() calls with event-driven page stability detection. */
    navigatorAdaptiveSettleEnabled: toBool(pickEnv('DSPHERE_NAVIGATOR_ADAPTIVE_SETTLE'), true),
    /** Skip full vision verify for deterministic actions (goto, scroll, type, wait). */
    navigatorTieredVerifyEnabled: toBool(pickEnv('DSPHERE_NAVIGATOR_TIERED_VERIFY'), true),
    /** Run DOM poll, markdown compile, and screenshot concurrently in capturePageState. */
    navigatorParallelCaptureEnabled: toBool(pickEnv('DSPHERE_NAVIGATOR_PARALLEL_CAPTURE'), true),
    /** Combine plan + verify into a single LLM call (requires server-side support). */
    navigatorMergedPlanVerifyEnabled: toBool(pickEnv('DSPHERE_NAVIGATOR_MERGED_PLAN_VERIFY'), false),
    /** Send structural DOM diffs instead of full DOM after step 0. */
    navigatorIncrementalDomEnabled: toBool(pickEnv('DSPHERE_NAVIGATOR_INCREMENTAL_DOM'), true),
    /** Run command-chain steps in-process instead of spawning child CLI processes. */
    inProcessCommandChainEnabled: toBool(pickEnv('DSPHERE_IN_PROCESS_COMMAND_CHAIN'), true),
    /** Cache planner responses keyed by page structure fingerprint. */
    navigatorPlanCacheEnabled: toBool(pickEnv('DSPHERE_NAVIGATOR_PLAN_CACHE'), true),
    /** Use WS-based persistent bridge channel instead of per-action HTTP tasks. */
    navigatorPersistentBridgeEnabled: toBool(pickEnv('DSPHERE_NAVIGATOR_PERSISTENT_BRIDGE'), false),
    /** Replace byte-based DOM truncation with semantic pruning for planner input. */
    navigatorSmartDomPruningEnabled: toBool(pickEnv('DSPHERE_NAVIGATOR_SMART_DOM_PRUNING'), true),
    /** Allow planner to return multi-action sequences for batch execution. */
    navigatorActionLookaheadEnabled: toBool(pickEnv('DSPHERE_NAVIGATOR_ACTION_LOOKAHEAD'), false),
    /** Execute simple action sequences entirely within the browser extension. */
    navigatorExtensionQueueEnabled: toBool(pickEnv('DSPHERE_NAVIGATOR_EXTENSION_QUEUE'), false),
    /** Background validation of cached routes during runner idle ticks. */
    navigatorRoutePrefetchEnabled: toBool(pickEnv('DSPHERE_NAVIGATOR_ROUTE_PREFETCH'), false),
    /** Skip LLM planner for browser tasks when classifier + URL are sufficient to route deterministically. */
    browserNavigateFastPathEnabled: toBool(pickEnv('DSPHERE_BROWSER_NAVIGATE_FAST_PATH'), true),
    /** Fire speculative plan requests during action execution using predicted DOM state. */
    navigatorSpeculativePlanEnabled: toBool(pickEnv('DSPHERE_NAVIGATOR_SPECULATIVE_PLAN'), false),
    /** Route simple navigation steps to a fast/cheap model; complex steps to the full model. */
    navigatorModelRoutingEnabled: toBool(pickEnv('DSPHERE_NAVIGATOR_MODEL_ROUTING'), false),
    /** Stream plan responses and begin action dispatch before full response arrives. */
    navigatorStreamingPlanEnabled: toBool(pickEnv('DSPHERE_NAVIGATOR_STREAMING_PLAN'), false),
    /** Let extension return explicit action-readiness metadata so replay can skip extra settle waits. */
    navigatorExtensionReadinessGateEnabled: toBool(pickEnv('DSPHERE_NAVIGATOR_EXTENSION_READINESS_GATE'), true),
    /** Max extension-side readiness wait per action (ms). */
    navigatorExtensionReadinessGateTimeoutMs: toInt(pickEnv('DSPHERE_NAVIGATOR_EXTENSION_READINESS_GATE_TIMEOUT_MS'), 8000),
    /** Capture filtered fetch/xhr fingerprints per action and use them for deterministic verify. */
    navigatorNetworkVerificationEnabled: toBool(pickEnv('DSPHERE_NAVIGATOR_NETWORK_VERIFY'), true),
    /** Post-action capture window (ms) for network fingerprints. */
    navigatorNetworkVerificationWindowMs: toNonNegativeInt(pickEnv('DSPHERE_NAVIGATOR_NETWORK_VERIFY_WINDOW_MS'), 1200),
    /** Max network events retained per action verification window. */
    navigatorNetworkVerificationMaxEvents: toInt(pickEnv('DSPHERE_NAVIGATOR_NETWORK_VERIFY_MAX_EVENTS'), 40),
    /** Index memory interactions into a local LanceDB vector store for semantic retrieval. */
    memoryVectorIndexEnabled: toBool(pickEnv('DSPHERE_MEMORY_VECTOR_INDEX'), true),
    /** Embedding dimension count (must match the model in use). */
    memoryVectorEmbeddingDimensions: toInt(pickEnv('DSPHERE_MEMORY_VECTOR_DIMENSIONS'), 1536),
    /**
     * Memory embedding backend: 'server' (default) or 'local_qmd'.
     * When 'local_qmd', the CLI uses the external `qmd` tool for on-device
     * embedding and search instead of server-side AI model embeddings.
     * Runtime value can be overridden by Module Model Assignment (local::qmd).
     */
    memoryEmbeddingBackend: pickEnv('DSPHERE_MEMORY_EMBEDDING_BACKEND') || 'server',
    /** Code planner wall timeout (ms). Can be set via web config. Resolved via resolveCodePlannerWallTimeoutMs(). */
    codePlannerTimeoutMs: undefined,
    /** Min field coverage (0-1). Can be set via web config. Resolved via resolveMinFieldCoverage(). */
    minFieldCoverage: undefined,

    /* ── Orchestrator V1 keys (Task 8 SP2) ─────────────────────────────────
     * Claude / workspace / knowledge / Lark configuration for the
     * `dsphere new|finish|export|knowledge|ui` commands. Mirrors plan
     * docs/superpowers/plans/2026-04-15-dsphere-agent-orchestrator-v1.md
     * Task 8 Step 1. `DSPHERE_WORKSPACE_ROOT` is the canonical env; the
     * server also honours `DSPHERE_WORKSPACE_ROOT_DIR` (H1 rework) but the
     * CLI exposes the canonical spelling.
     */
    claudeApiKey: pickEnv('ANTHROPIC_API_KEY') || pickEnv('ANTHROPIC_AUTH_TOKEN') || '',
    claudeBaseUrl: pickEnv('ANTHROPIC_BASE_URL') || 'https://api.anthropic.com',
    claudeModel: pickEnv('ANTHROPIC_MODEL') || 'claude-opus-4-6',
    claudeCustomEnv: parseJsonEnv(pickEnv('DSPHERE_CLAUDE_CUSTOM_ENV')) || {},
    workspaceRootDir: pickEnv('DSPHERE_WORKSPACE_ROOT') || path.join(os.homedir(), 'dsphere', 'workspaces'),
    knowledgeRootDir: pickEnv('DSPHERE_KNOWLEDGE_ROOT') || path.join(os.homedir(), '.dsphere', 'knowledge'),
    /** Default when lease has no `orchestratorEnvironment` (matches workspacePreparer.js). */
    skillCacheRootDir: path.join(os.homedir(), '.dsphere', 'skill-cache'),
    skillMarketRepo: 'https://github.com/multica-ai/ds-skills-market.git',
    larkSpaceId: pickEnv('DSPHERE_LARK_SPACE_ID') || '',
    larkDefaultFolder: pickEnv('DSPHERE_LARK_DEFAULT_FOLDER') || 'PRD产出'
};

/** Workspace id string used for CLI memory ingest/sync (matches interactionRecorder default). */
export const getCliMemoryWorkspaceId = () =>
    String(config.workspaceDir || process.cwd() || '').trim();

export const setRunnerJobFolderPath = (value) => {
    const normalized = String(value || '').trim();
    if (!normalized) {
        config.jobFolderPath = undefined;
        return;
    }
    const resolvedJobFolderPath = resolveRunnerPath(normalized);
    config.jobFolderPath = resolvedJobFolderPath;
    const workspacePaths = resolveWorkspacePathsFromJobFolder(resolvedJobFolderPath);
    if (workspacePaths) {
        config.workspaceDir = workspacePaths.workspaceDir;
        config.logDir = workspacePaths.logDir;
    }
};

/**
 * Returns the platform-appropriate default job folder path using the system
 * user data directory:
 *   Windows → %LOCALAPPDATA%\dsphere-cli
 *   macOS   → ~/Library/Application Support/dsphere-cli
 *   Linux   → ~/.local/share/dsphere-cli
 */
export const resolveDefaultJobFolderPath = () => {
    const home = os.homedir();
    if (process.platform === 'win32') {
        return path.join(process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'dsphere-cli');
    }
    if (process.platform === 'darwin') {
        return path.join(home, 'Library', 'Application Support', 'dsphere-cli');
    }
    return path.join(process.env.XDG_DATA_HOME || path.join(home, '.local', 'share'), 'dsphere-cli');
};

export const applyRemoteRunnerSettings = (settings = {}) => {
    const payload = settings && typeof settings === 'object' ? settings : {};
    const runnerVersion = sanitizeString(payload.runnerVersion);
    if (runnerVersion) config.runnerVersion = runnerVersion;
    config.pollIntervalMs = toInt(payload.pollIntervalMs, config.pollIntervalMs);
    config.heartbeatIntervalMs = toInt(payload.heartbeatIntervalMs, config.heartbeatIntervalMs);
    config.requestTimeoutMs = toInt(payload.requestTimeoutMs, config.requestTimeoutMs);
    config.execTimeoutMs = toInt(payload.execTimeoutMs, config.execTimeoutMs);
    if (typeof payload.keepRunWorkspace === 'boolean') config.keepRunWorkspace = payload.keepRunWorkspace;
    if (typeof payload.verbose === 'boolean') config.verbose = payload.verbose;
    if (typeof payload.headless === 'boolean') config.headless = payload.headless;
    if (typeof payload.agentRuntimeEnabled === 'boolean') {
        config.agentRuntimeEnabled = payload.agentRuntimeEnabled;
    }
    config.automationTimeoutMs = toInt(payload.automationTimeoutMs, config.automationTimeoutMs);
    if (payload.automationRouting && typeof payload.automationRouting === 'object') {
        config.automationRouting = payload.automationRouting;
    }

    // CLI behavior flags
    config.printAiConversation = toBool(payload.printAiConversation, config.printAiConversation);
    config.commandChainCheckpointEnabled = toBool(payload.commandChainCheckpointEnabled, config.commandChainCheckpointEnabled);
    config.isolatedExtractorEnabled = toBool(payload.isolatedExtractorEnabled, config.isolatedExtractorEnabled);

    // OpenTelemetry settings
    config.otelEnabled = toBool(payload.otelEnabled, config.otelEnabled);
    const otelExporter = sanitizeString(payload.otelExporter);
    if (otelExporter) config.otelExporter = otelExporter;
    const otelOtlpEndpoint = sanitizeString(payload.otelOtlpEndpoint);
    if (otelOtlpEndpoint) config.otelOtlpEndpoint = otelOtlpEndpoint;

    // Upload limits
    config.uploadChunkSizeBytes = toInt(payload.uploadChunkSizeBytes, config.uploadChunkSizeBytes);
    config.maxArtifactUploadBytes = toInt(payload.maxArtifactUploadBytes, config.maxArtifactUploadBytes);
    config.schedulerMaxConcurrentGlobal = toInt(payload.schedulerMaxConcurrentGlobal, config.schedulerMaxConcurrentGlobal);
    config.schedulerMaxConcurrentManual = toInt(payload.schedulerMaxConcurrentManual, config.schedulerMaxConcurrentManual);
    config.schedulerMaxConcurrentRuleScan = toInt(payload.schedulerMaxConcurrentRuleScan, config.schedulerMaxConcurrentRuleScan);
    config.schedulerMaxConcurrentRdtask = toInt(payload.schedulerMaxConcurrentRdtask, config.schedulerMaxConcurrentRdtask);
    config.schedulerMaxConcurrentSkillInstall = toInt(payload.schedulerMaxConcurrentSkillInstall, config.schedulerMaxConcurrentSkillInstall);
    config.schedulerMaxConcurrentQaRun = toInt(payload.schedulerMaxConcurrentQaRun, config.schedulerMaxConcurrentQaRun);
    config.schedulerMaxConcurrentWebCliRelay = toInt(
        payload.schedulerMaxConcurrentWebCliRelay,
        config.schedulerMaxConcurrentWebCliRelay
    );
    config.schedulerDynamicConcurrencyEnabled = toBool(
        payload.schedulerDynamicConcurrencyEnabled,
        config.schedulerDynamicConcurrencyEnabled
    );
    config.schedulerPrioritySchedulingEnabled = toBool(
        payload.schedulerPrioritySchedulingEnabled,
        config.schedulerPrioritySchedulingEnabled
    );
    config.schedulerCreditPolicyEnabled = toBool(
        payload.schedulerCreditPolicyEnabled,
        config.schedulerCreditPolicyEnabled
    );
    config.schedulerTaskTypeLimitBrowser = toInt(
        payload.schedulerTaskTypeLimitBrowser,
        config.schedulerTaskTypeLimitBrowser
    );
    config.schedulerTaskTypeLimitApiFile = toInt(
        payload.schedulerTaskTypeLimitApiFile,
        config.schedulerTaskTypeLimitApiFile
    );
    config.schedulerTaskTypeLimitLightweight = toInt(
        payload.schedulerTaskTypeLimitLightweight,
        config.schedulerTaskTypeLimitLightweight
    );
    config.schedulerWorkerPoolSize = toInt(payload.schedulerWorkerPoolSize, config.schedulerWorkerPoolSize);
    config.schedulerWeightManual = toInt(payload.schedulerWeightManual, config.schedulerWeightManual);
    config.schedulerWeightRuleScan = toInt(payload.schedulerWeightRuleScan, config.schedulerWeightRuleScan);
    config.schedulerWeightRdtask = toInt(payload.schedulerWeightRdtask, config.schedulerWeightRdtask);
    config.schedulerWeightSkillInstall = toInt(payload.schedulerWeightSkillInstall, config.schedulerWeightSkillInstall);
    config.schedulerWeightQaRun = toInt(payload.schedulerWeightQaRun, config.schedulerWeightQaRun);
    config.schedulerWeightWebCliRelay = toInt(payload.schedulerWeightWebCliRelay, config.schedulerWeightWebCliRelay);
    config.relayWorkerTimeoutMs = toInt(payload.relayWorkerTimeoutMs, config.relayWorkerTimeoutMs);
    config.relayInProcess = toBool(payload.relayInProcess, config.relayInProcess);
    config.relayLiveOutput = toBool(payload.relayLiveOutput, config.relayLiveOutput);

    // Code planner settings
    const codePlannerTimeoutMs = toInt(payload.codePlannerTimeoutMs, null);
    if (codePlannerTimeoutMs != null) config.codePlannerTimeoutMs = codePlannerTimeoutMs;
    const parsedMinFieldCoverage = Number(payload.minFieldCoverage);
    if (Number.isFinite(parsedMinFieldCoverage) && parsedMinFieldCoverage >= 0 && parsedMinFieldCoverage <= 1) {
        config.minFieldCoverage = parsedMinFieldCoverage;
    }

    // Memory embedding backend
    const memoryEmbeddingBackend = sanitizeString(payload.memoryEmbeddingBackend);
    if (memoryEmbeddingBackend) config.memoryEmbeddingBackend = memoryEmbeddingBackend;

    // Orchestrator workspace paths (override env if remote provides values)
    const workspaceRootDir = sanitizeString(payload.workspaceRootDir);
    if (workspaceRootDir) config.workspaceRootDir = workspaceRootDir;
    const knowledgeRootDir = sanitizeString(payload.knowledgeRootDir);
    if (knowledgeRootDir) config.knowledgeRootDir = knowledgeRootDir;
    const skillCacheRootDir = sanitizeString(payload.skillCacheRootDir);
    if (skillCacheRootDir) config.skillCacheRootDir = skillCacheRootDir;
    const skillMarketRepo = sanitizeString(payload.skillMarketRepo);
    if (skillMarketRepo) config.skillMarketRepo = skillMarketRepo;

    // Lark integration
    const larkSpaceId = sanitizeString(payload.larkSpaceId);
    if (larkSpaceId) config.larkSpaceId = larkSpaceId;
    const larkDefaultFolder = sanitizeString(payload.larkDefaultFolder);
    if (larkDefaultFolder) config.larkDefaultFolder = larkDefaultFolder;

    // Navigator efficiency flags
    config.navigatorAdaptiveSettleEnabled = toBool(payload.navigatorAdaptiveSettleEnabled, config.navigatorAdaptiveSettleEnabled);
    config.navigatorTieredVerifyEnabled = toBool(payload.navigatorTieredVerifyEnabled, config.navigatorTieredVerifyEnabled);
    config.navigatorParallelCaptureEnabled = toBool(payload.navigatorParallelCaptureEnabled, config.navigatorParallelCaptureEnabled);
    config.navigatorMergedPlanVerifyEnabled = toBool(payload.navigatorMergedPlanVerifyEnabled, config.navigatorMergedPlanVerifyEnabled);
    config.navigatorIncrementalDomEnabled = toBool(payload.navigatorIncrementalDomEnabled, config.navigatorIncrementalDomEnabled);
    config.inProcessCommandChainEnabled = toBool(payload.inProcessCommandChainEnabled, config.inProcessCommandChainEnabled);
    config.navigatorPlanCacheEnabled = toBool(payload.navigatorPlanCacheEnabled, config.navigatorPlanCacheEnabled);
    config.navigatorPersistentBridgeEnabled = toBool(payload.navigatorPersistentBridgeEnabled, config.navigatorPersistentBridgeEnabled);
    config.navigatorSmartDomPruningEnabled = toBool(payload.navigatorSmartDomPruningEnabled, config.navigatorSmartDomPruningEnabled);
    config.navigatorActionLookaheadEnabled = toBool(payload.navigatorActionLookaheadEnabled, config.navigatorActionLookaheadEnabled);
    config.navigatorExtensionQueueEnabled = toBool(payload.navigatorExtensionQueueEnabled, config.navigatorExtensionQueueEnabled);
    config.navigatorRoutePrefetchEnabled = toBool(payload.navigatorRoutePrefetchEnabled, config.navigatorRoutePrefetchEnabled);
    config.browserNavigateFastPathEnabled = toBool(payload.browserNavigateFastPathEnabled, config.browserNavigateFastPathEnabled);
    config.navigatorSpeculativePlanEnabled = toBool(payload.navigatorSpeculativePlanEnabled, config.navigatorSpeculativePlanEnabled);
    config.navigatorModelRoutingEnabled = toBool(payload.navigatorModelRoutingEnabled, config.navigatorModelRoutingEnabled);
    config.navigatorStreamingPlanEnabled = toBool(payload.navigatorStreamingPlanEnabled, config.navigatorStreamingPlanEnabled);
    config.navigatorExtensionReadinessGateEnabled = toBool(
        payload.navigatorExtensionReadinessGateEnabled,
        config.navigatorExtensionReadinessGateEnabled
    );
    config.navigatorExtensionReadinessGateTimeoutMs = toInt(
        payload.navigatorExtensionReadinessGateTimeoutMs,
        config.navigatorExtensionReadinessGateTimeoutMs
    );
    config.navigatorNetworkVerificationEnabled = toBool(payload.navigatorNetworkVerificationEnabled, config.navigatorNetworkVerificationEnabled);
    config.navigatorNetworkVerificationWindowMs = toNonNegativeInt(
        payload.navigatorNetworkVerificationWindowMs,
        config.navigatorNetworkVerificationWindowMs
    );
    config.navigatorNetworkVerificationMaxEvents = toInt(
        payload.navigatorNetworkVerificationMaxEvents,
        config.navigatorNetworkVerificationMaxEvents
    );

    // Memory vector index flags
    config.memoryVectorIndexEnabled = toBool(payload.memoryVectorIndexEnabled, config.memoryVectorIndexEnabled);
    config.memoryVectorEmbeddingDimensions = toInt(payload.memoryVectorEmbeddingDimensions, config.memoryVectorEmbeddingDimensions);

    // --- Claude runner credentials --------------------------------
    // env > remote > default, per field. If process.env has the
    // corresponding ANTHROPIC_* variable, the value reaches config.*
    // at module load (see the top of this file where config.claudeApiKey
    // is initialized via `pickEnv(...)`), and from there into the Claude
    // subprocess via claudeStreamExecutor / claudeInteractiveLauncher.
    // So we deliberately do NOT touch config.* when env is non-empty,
    // preserving the module-load value. We only overwrite config.*
    // when env is empty AND the remote payload carries a value.
    const apiKeyEnv = pickEnv('ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN');
    const apiKeyPayload = sanitizeString(payload.claudeApiKey);
    if (!apiKeyEnv && apiKeyPayload) {
        config.claudeApiKey = apiKeyPayload;
    }

    const baseUrlEnv = pickEnv('ANTHROPIC_BASE_URL');
    const baseUrlPayload = sanitizeString(payload.claudeBaseUrl);
    if (!baseUrlEnv && baseUrlPayload) {
        config.claudeBaseUrl = baseUrlPayload;
    }

    const modelEnv = pickEnv('ANTHROPIC_MODEL');
    const modelPayload = sanitizeString(payload.claudeModel);
    if (!modelEnv && modelPayload) {
        config.claudeModel = modelPayload;
    }

    // Claude custom environment (JSON object)
    if (payload.claudeCustomEnv && typeof payload.claudeCustomEnv === 'object') {
        config.claudeCustomEnv = { ...config.claudeCustomEnv, ...payload.claudeCustomEnv };
    }
};
