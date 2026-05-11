export const MEMORY_CATEGORY = {
    CONVERSATIONAL: 'conversational',
    AUTOMATION_EXECUTION: 'automation_execution',
    TASK_ORCHESTRATION: 'task_orchestration',
    CONFIGURATION_MANAGEMENT: 'configuration_management',
    UNKNOWN_FALLBACK: 'unknown_fallback',
    SYSTEM_TRANSPORT: 'system_transport',
    FEEDBACK_QUALITY: 'feedback_quality'
};

export const CALLER_TYPE = {
    HUMAN_CLI: 'human_cli',
    RUNNER_JOB: 'runner_job',
    API_TRIGGER: 'api_trigger',
    INTERNAL_AGENT: 'internal_agent',
    SCHEDULED_TASK: 'scheduled_task'
};

export const SOURCE_CHANNEL = {
    TERMINAL: 'terminal',
    HTTP: 'http',
    WS: 'ws',
    JOB_QUEUE: 'job_queue'
};

const normalizeString = (value) => String(value || '').trim();
const normalizeContentHash = (value) => {
    const raw = normalizeString(value).toLowerCase();
    if (!raw) return null;
    if (!/^[a-f0-9]{8,64}$/.test(raw)) return null;
    return raw;
};

/** Must match DB `cli_memory_items.command_name` (`varchar(128)` in migrations / Prisma). */
export const CLI_MEMORY_COMMAND_NAME_MAX_LENGTH = 128;

/** Must match DB `cli_memory_items.goal_key` (`varchar(191)` in migrations / Prisma). */
export const CLI_MEMORY_GOAL_KEY_MAX_LENGTH = 191;

const truncateCommandName = (value) => {
    const raw = normalizeString(value);
    if (!raw) return '';
    const max = CLI_MEMORY_COMMAND_NAME_MAX_LENGTH;
    if (raw.length <= max) return raw;
    return `${raw.slice(0, max - 1)}…`;
};

const truncateCliMemoryGoalKey = (value) => {
    const raw = normalizeString(value);
    if (!raw) return null;
    const max = CLI_MEMORY_GOAL_KEY_MAX_LENGTH;
    if (raw.length <= max) return raw;
    return `${raw.slice(0, max - 1)}…`;
};

export const normalizeMemoryEnvelope = (envelope = {}) => {
    const payload = envelope?.payload && typeof envelope.payload === 'object' ? envelope.payload : {};
    const userIdRaw = envelope.userId ?? envelope.user_id;
    const userId = userIdRaw != null && String(userIdRaw).trim() !== '' ? String(userIdRaw).trim() : null;
    return {
        interactionId: normalizeString(envelope.interactionId),
        workspaceId: normalizeString(envelope.workspaceId),
        commandName: truncateCommandName(normalizeString(envelope.commandName)),
        callerType: normalizeString(envelope.callerType || CALLER_TYPE.HUMAN_CLI) || CALLER_TYPE.HUMAN_CLI,
        sourceChannel: normalizeString(envelope.sourceChannel || SOURCE_CHANNEL.TERMINAL) || SOURCE_CHANNEL.TERMINAL,
        category: normalizeString(envelope.category || MEMORY_CATEGORY.SYSTEM_TRANSPORT) || MEMORY_CATEGORY.SYSTEM_TRANSPORT,
        status: normalizeString(envelope.status || 'started') || 'started',
        sessionId: normalizeString(envelope.sessionId) || null,
        goalKey: truncateCliMemoryGoalKey(envelope.goalKey),
        latencyMs: Number.isFinite(Number(envelope.latencyMs)) ? Number(envelope.latencyMs) : null,
        qualityScore: Number.isFinite(Number(envelope.qualityScore)) ? Number(envelope.qualityScore) : null,
        privacyClass: normalizeString(envelope.privacyClass || 'internal') || 'internal',
        redactionVersion: normalizeString(envelope.redactionVersion || 'v1') || 'v1',
        contentHash: normalizeContentHash(envelope.contentHash),
        localSequence: Number.isFinite(Number(envelope.localSequence)) ? Number(envelope.localSequence) : null,
        timestamp: normalizeString(envelope.timestamp || new Date().toISOString()) || new Date().toISOString(),
        ...(userId ? { userId } : {}),
        payload
    };
};

export const validateMemoryEnvelope = (envelope = {}) => {
    const normalized = normalizeMemoryEnvelope(envelope);
    if (!normalized.workspaceId) throw new Error('workspaceId is required');
    if (!normalized.commandName) throw new Error('commandName is required');
    return normalized;
};
