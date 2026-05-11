import pool from '../../../db.js';
import { decryptApiKey } from '../../../utils/apiKeyEncryption.js';
import { requireTenantId } from '../../../utils/tenantScope.js';
import { getModuleAssignment, pickEndpoint } from '../../../utils/aiModelHelper.js';

const RUNNER_CREDENTIAL_MODULE_KEY = 'dsphere_cli_runner_credential';

/**
 * Look up the `ai_model_configs` row that the admin bound to the CLI-runner
 * module (via Technical Center → AI 模型 → module assignment table, which
 * writes to `system_settings` keyed `ai_module_model.<moduleKey>`), decrypt
 * its api_key, and return the trio the CLI subprocess needs.
 *
 * Never throws on user-fixable conditions (missing assignment, inactive row,
 * missing api_key, bad ciphertext, DB error). Returns null with a warn log
 * so callers can fall through to env-var handling.
 *
 * @param {string|null} [tenantId] - Tenant scope used for both the system_settings
 *   lookup (now tenant-scoped) and the v1 ciphertext decryption key derivation.
 * @returns {Promise<null | {apiKey: string, baseUrl: string, model: string}>}
 */
export const selectClaudeRunnerCredential = async (tenantId = null) => {
    let assignment;
    try {
        assignment = await getModuleAssignment(RUNNER_CREDENTIAL_MODULE_KEY, tenantId);
    } catch (error) {
        console.warn(
            `[runner-credential] module-assignment lookup failed: ${error.message}`
        );
        return null;
    }
    if (!assignment) return null;

    const { provider, modelName } = assignment;
    let rows;
    try {
        [rows] = await pool.query(
            `SELECT id, api_key, base_url, model_name, is_active, endpoints
             FROM ai_model_configs
             WHERE LOWER(provider) = ? AND model_name = ?
             LIMIT 1`,
            [provider, modelName]
        );
    } catch (error) {
        console.warn(
            `[runner-credential] ai_model_configs lookup failed: ${error.message}`
        );
        return null;
    }

    if (!rows || rows.length === 0) {
        console.warn(
            `[runner-credential] assigned model not found: ${provider}::${modelName}`
        );
        return null;
    }

    const row = rows[0];
    if (!row.is_active) {
        console.warn(
            `[runner-credential] assigned model inactive (id=${row.id}, ${provider}::${modelName})`
        );
        return null;
    }

    const plaintext = await decryptApiKey(row.api_key, tenantId);
    if (!plaintext) {
        console.warn(
            `[runner-credential] failed to decrypt claude credential (id=${row.id})`
        );
        return null;
    }

    const endpointUrl = pickEndpoint(row, 'anthropic');
    if (!endpointUrl) {
        console.warn(
            `[runner-credential] row has no 'anthropic' endpoint (id=${row.id}, ${provider}::${modelName}); admin must add one in AI Model settings`
        );
        return null;
    }

    return {
        apiKey: plaintext,
        baseUrl: endpointUrl,
        model: String(row.model_name || ''),
    };
};

/**
 * Task-scoped variant. Reads ao_tasks.spec_json.model_id and resolves the
 * credential by id (not by module binding). Returns null with a warn on any
 * user-fixable failure (task missing, spec invalid, model missing/inactive,
 * decrypt fail, no anthropic endpoint).
 *
 * @param {string|null} tenantId
 * @param {string} taskId
 * @returns {Promise<null | {apiKey: string, baseUrl: string, model: string}>}
 */
export const selectClaudeRunnerCredentialForTask = async (tenantId, taskId) => {
    if (!taskId) {
        console.warn('[runner-credential-task] taskId is required');
        return null;
    }
    let scopedTenantId;
    try {
        scopedTenantId = requireTenantId(tenantId, 'selectClaudeRunnerCredentialForTask');
    } catch {
        console.warn('[runner-credential-task] tenantId is required');
        return null;
    }
    let taskRows;
    try {
        [taskRows] = await pool.query(
            `SELECT spec_json FROM ao_tasks WHERE id = ? LIMIT 1`,
            [taskId]
        );
    } catch (err) {
        console.warn(`[runner-credential-task] ao_tasks lookup failed: ${err.message}`);
        return null;
    }
    if (!taskRows || taskRows.length === 0) {
        console.warn(`[runner-credential-task] task not found: ${taskId}`);
        return null;
    }
    let spec = taskRows[0].spec_json;
    if (typeof spec === 'string') {
        try { spec = JSON.parse(spec); } catch { spec = null; }
    }
    const modelId = spec && typeof spec === 'object' ? String(spec.model_id || '').trim() : '';
    if (!modelId) {
        console.warn(`[runner-credential-task] task ${taskId} has no spec_json.model_id`);
        return null;
    }
    let modelRows;
    try {
        [modelRows] = await pool.query(
            `SELECT id, api_key, model_name, is_active, endpoints
               FROM ai_model_configs
              WHERE id = ?
              LIMIT 1`,
            [modelId]
        );
    } catch (err) {
        console.warn(`[runner-credential-task] ai_model_configs lookup failed: ${err.message}`);
        return null;
    }
    if (!modelRows || modelRows.length === 0) {
        console.warn(`[runner-credential-task] model ${modelId} not found (task ${taskId})`);
        return null;
    }
    const row = modelRows[0];
    if (!row.is_active) {
        console.warn(`[runner-credential-task] model ${modelId} is inactive (task ${taskId})`);
        return null;
    }
    const plaintext = await decryptApiKey(row.api_key, scopedTenantId);
    if (!plaintext) {
        console.warn(`[runner-credential-task] failed to decrypt model ${modelId} (task ${taskId})`);
        return null;
    }
    const endpointUrl = pickEndpoint(row, 'anthropic');
    if (!endpointUrl) {
        console.warn(
            `[runner-credential-task] model ${modelId} has no anthropic endpoint (task ${taskId})`
        );
        return null;
    }
    return {
        apiKey: plaintext,
        baseUrl: endpointUrl,
        model: String(row.model_name || ''),
    };
};
