import crypto from 'crypto';

const ENV_KEY = 'DSPHERE_CLI_AUTOMATION_SESSION_ID';

/**
 * Session id for automation_execution memory rows: reuse when parent (e.g. message checkpoint) sets env.
 */
export const resolveAutomationSessionIdForRecording = () => {
    const fromEnv = String(process.env[ENV_KEY] || '').trim();
    if (fromEnv) return fromEnv;
    return crypto.randomUUID();
};
