/**
 * Web AI chat "CLI mode" → desktop runner executes `dsphere message` locally.
 */
import { randomUUID } from 'crypto';
import pool from '../../../db.js';

const normalizeUserId = (value) => {
    const raw = String(value ?? '').trim();
    if (!raw) return null;
    const n = parseInt(raw, 10);
    return Number.isFinite(n) && n > 0 ? n : null;
};

const rowToJob = (row) => {
    if (!row) return null;
    return {
        id: String(row.id),
        userId: Number(row.user_id),
        clientRequestId: String(row.client_request_id || ''),
        messageText: String(row.message_text || ''),
        status: String(row.status || ''),
        runnerAgentId: row.runner_agent_id != null ? String(row.runner_agent_id) : null,
        exitCode: row.exit_code != null ? Number(row.exit_code) : null,
        resultStdout: row.result_stdout != null ? String(row.result_stdout) : null,
        resultStderr: row.result_stderr != null ? String(row.result_stderr) : null,
        errorMessage: row.error_message != null ? String(row.error_message) : null,
        runningLog: row.running_log != null ? String(row.running_log) : null,
        createdAt: row.created_at,
        updatedAt: row.updated_at
    };
};

/**
 * @param {{ userId: string|number, message: string, clientRequestId: string }} payload
 */
export const enqueueRunnerWebCliRelayJob = async (payload = {}) => {
    const userId = normalizeUserId(payload?.userId);
    if (!userId) throw new Error('userId is required');
    const message = String(payload?.message || '').trim();
    if (!message) throw new Error('message is required');
    const clientRequestId = String(payload?.clientRequestId || '').trim();
    if (!clientRequestId) throw new Error('clientRequestId is required');
    if (clientRequestId.length > 64) throw new Error('clientRequestId is too long');

    const id = randomUUID();
    try {
        await pool.query(
            `
            INSERT INTO runner_web_cli_relay_jobs (
                id, user_id, client_request_id, message_text, status, created_at, updated_at
            ) VALUES (?, ?, ?, ?, 'queued', NOW(), NOW())
            `,
            [id, userId, clientRequestId, message]
        );
    } catch (err) {
        if (String(err?.code || '') === 'ER_DUP_ENTRY') {
            const [existing] = await pool.query(
                `
                SELECT * FROM runner_web_cli_relay_jobs
                WHERE user_id = ? AND client_request_id = ?
                LIMIT 1
                `,
                [userId, clientRequestId]
            );
            if (existing?.length) return rowToJob(existing[0]);
        }
        throw err;
    }
    const [rows] = await pool.query('SELECT * FROM runner_web_cli_relay_jobs WHERE id = ? LIMIT 1', [id]);
    return rowToJob(rows[0]);
};

/**
 * @param {{ userId: string|number, clientRequestId: string }} payload
 */
export const getRunnerWebCliRelayJobForUser = async (payload = {}) => {
    const userId = normalizeUserId(payload?.userId);
    if (!userId) throw new Error('userId is required');
    const clientRequestId = String(payload?.clientRequestId || '').trim();
    if (!clientRequestId) throw new Error('clientRequestId is required');
    const [rows] = await pool.query(
        `
        SELECT * FROM runner_web_cli_relay_jobs
        WHERE user_id = ? AND client_request_id = ?
        LIMIT 1
        `,
        [userId, clientRequestId]
    );
    return rowToJob(rows[0]);
};

/**
 * @param {{ userId: string|number, jobId: string }} payload
 */
export const getRunnerWebCliRelayJobByIdForUser = async (payload = {}) => {
    const userId = normalizeUserId(payload?.userId);
    if (!userId) throw new Error('userId is required');
    const jobId = String(payload?.jobId || '').trim();
    if (!jobId) throw new Error('jobId is required');
    const [rows] = await pool.query(
        `
        SELECT * FROM runner_web_cli_relay_jobs
        WHERE user_id = ? AND id = ?
        LIMIT 1
        `,
        [userId, jobId]
    );
    return rowToJob(rows[0]);
};

/**
 * @param {{ userId: string|number, runnerAgentId?: string }} payload
 */
export const leaseNextRunnerWebCliRelayJob = async (payload = {}) => {
    const userId = normalizeUserId(payload?.userId);
    if (!userId) throw new Error('userId is required');
    const runnerAgentId = String(payload?.runnerAgentId || '').trim() || null;

    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();
        const [rows] = await conn.query(
            `
            SELECT id FROM runner_web_cli_relay_jobs
            WHERE user_id = ? AND status = 'queued'
            ORDER BY created_at ASC
            LIMIT 1
            FOR UPDATE
            `,
            [userId]
        );
        if (!rows.length) {
            await conn.commit();
            return null;
        }
        const jobId = rows[0].id;
        await conn.query(
            `
            UPDATE runner_web_cli_relay_jobs
            SET status = 'running',
                runner_agent_id = ?,
                updated_at = NOW()
            WHERE id = ?
            `,
            [runnerAgentId, jobId]
        );
        await conn.commit();
        const [full] = await pool.query('SELECT * FROM runner_web_cli_relay_jobs WHERE id = ? LIMIT 1', [jobId]);
        return rowToJob(full[0]);
    } catch (err) {
        await conn.rollback();
        throw err;
    } finally {
        conn.release();
    }
};

const RELAY_LOG_MAX_TOTAL_CHARS = 512 * 1024;
const RELAY_LOG_MAX_CHUNK_CHARS = 24 * 1024;

/**
 * @param {{ jobId: string, userId: string|number, exitCode: number, stdout?: string, stderr?: string }} payload
 */
export const completeRunnerWebCliRelayJob = async (payload = {}) => {
    const userId = normalizeUserId(payload?.userId);
    if (!userId) throw new Error('userId is required');
    const jobId = String(payload?.jobId || '').trim();
    if (!jobId) throw new Error('jobId is required');
    const exitCode = Number(payload?.exitCode ?? 0);
    const stdout = payload?.stdout != null ? String(payload.stdout) : '';
    const stderr = payload?.stderr != null ? String(payload.stderr) : '';
    const finalChunk = [stdout, stderr].filter(Boolean).join('\n').slice(0, RELAY_LOG_MAX_CHUNK_CHARS);

    const [res] = await pool.query(
        `
        UPDATE runner_web_cli_relay_jobs
        SET status = 'completed',
            exit_code = ?,
            result_stdout = ?,
            result_stderr = ?,
            error_message = NULL,
            running_log = RIGHT(CONCAT(COALESCE(running_log, ''), ?), ?),
            updated_at = NOW()
        WHERE id = ? AND user_id = ? AND status = 'running'
        `,
        [Number.isFinite(exitCode) ? exitCode : 1, stdout, stderr, finalChunk, RELAY_LOG_MAX_TOTAL_CHARS, jobId, userId]
    );
    if (!res.affectedRows) {
        throw new Error('Job not found or not in running state');
    }
    const [rows] = await pool.query('SELECT * FROM runner_web_cli_relay_jobs WHERE id = ? LIMIT 1', [jobId]);
    return rowToJob(rows[0]);
};

/**
 * Append UTF-8 text to the running job log (runner → server → web poll).
 * @param {{ jobId: string, userId: string|number, chunk: string }} payload
 */
export const appendRunnerWebCliRelayLog = async (payload = {}) => {
    const userId = normalizeUserId(payload?.userId);
    const jobId = String(payload?.jobId || '').trim();
    if (!userId) throw new Error('userId is required');
    if (!jobId) throw new Error('jobId is required');
    let chunk = String(payload?.chunk ?? '');
    if (!chunk) return { ok: true, appended: 0 };
    if (chunk.length > RELAY_LOG_MAX_CHUNK_CHARS) {
        chunk = chunk.slice(0, RELAY_LOG_MAX_CHUNK_CHARS);
    }

    const [res] = await pool.query(
        `
        UPDATE runner_web_cli_relay_jobs
        SET running_log = RIGHT(CONCAT(COALESCE(running_log, ''), ?), ?),
            updated_at = NOW()
        WHERE id = ? AND user_id = ? AND status = 'running'
        `,
        [chunk, RELAY_LOG_MAX_TOTAL_CHARS, jobId, userId]
    );
    return { ok: true, appended: chunk.length, affectedRows: res.affectedRows || 0 };
};

/**
 * @param {{ jobId: string, userId: string|number, message: string }} payload
 */
export const failRunnerWebCliRelayJob = async (payload = {}) => {
    const userId = normalizeUserId(payload?.userId);
    if (!userId) throw new Error('userId is required');
    const jobId = String(payload?.jobId || '').trim();
    if (!jobId) throw new Error('jobId is required');
    const message = String(payload?.message || 'failed').trim() || 'failed';

    const [res] = await pool.query(
        `
        UPDATE runner_web_cli_relay_jobs
        SET status = 'failed',
            error_message = ?,
            updated_at = NOW()
        WHERE id = ? AND user_id = ? AND status = 'running'
        `,
        [message.slice(0, 8000), jobId, userId]
    );
    if (!res.affectedRows) {
        throw new Error('Job not found or not in running state');
    }
    const [rows] = await pool.query('SELECT * FROM runner_web_cli_relay_jobs WHERE id = ? LIMIT 1', [jobId]);
    return rowToJob(rows[0]);
};

/**
 * Cancel relay job by client request id.
 * - queued -> cancelled
 * - running -> cancelled (runner should cooperatively abort)
 * - terminal -> no-op
 * @param {{ userId: string|number, clientRequestId: string, reason?: string }} payload
 */
export const cancelRunnerWebCliRelayJobForUser = async (payload = {}) => {
    const userId = normalizeUserId(payload?.userId);
    if (!userId) throw new Error('userId is required');
    const clientRequestId = String(payload?.clientRequestId || '').trim();
    if (!clientRequestId) throw new Error('clientRequestId is required');
    const reason = String(payload?.reason || 'Cancelled by user').trim() || 'Cancelled by user';

    const [rows] = await pool.query(
        `
        SELECT * FROM runner_web_cli_relay_jobs
        WHERE user_id = ? AND client_request_id = ?
        LIMIT 1
        `,
        [userId, clientRequestId]
    );
    if (!rows.length) return null;
    const current = rowToJob(rows[0]);
    const status = String(current?.status || '').toLowerCase();
    if (['completed', 'failed', 'cancelled'].includes(status)) {
        return current;
    }
    await pool.query(
        `
        UPDATE runner_web_cli_relay_jobs
        SET status = 'cancelled',
            error_message = ?,
            updated_at = NOW()
        WHERE id = ? AND user_id = ? AND status IN ('queued', 'running')
        `,
        [reason.slice(0, 8000), current.id, userId]
    );
    const [latestRows] = await pool.query('SELECT * FROM runner_web_cli_relay_jobs WHERE id = ? LIMIT 1', [current.id]);
    return rowToJob(latestRows[0]);
};

/**
 * Request user confirmation for a running relay job (called by CLI).
 * Sets confirmation_status = 'pending' and stores prompt/context.
 * @param {{ userId: string|number, jobId: string, prompt: string, context?: object }} payload
 */
export const requestRelayConfirmation = async (payload = {}) => {
    const userId = normalizeUserId(payload?.userId);
    if (!userId) throw new Error('userId is required');
    const jobId = String(payload?.jobId || '').trim();
    if (!jobId) throw new Error('jobId is required');
    const prompt = String(payload?.prompt || '').trim();
    if (!prompt) throw new Error('prompt is required');
    const context = payload?.context || null;

    const [rows] = await pool.query(
        'SELECT * FROM runner_web_cli_relay_jobs WHERE id = ? AND user_id = ? LIMIT 1',
        [jobId, userId]
    );
    if (!rows.length) throw new Error('Job not found');
    const job = rows[0];
    if (job.status !== 'running') throw new Error('Job is not running');

    await pool.query(
        `UPDATE runner_web_cli_relay_jobs
         SET confirmation_status = 'pending',
             confirmation_prompt = ?,
             confirmation_context = ?,
             updated_at = NOW()
         WHERE id = ?`,
        [prompt, context ? JSON.stringify(context) : null, jobId]
    );

    return { ok: true, jobId, confirmationStatus: 'pending' };
};

/**
 * Get confirmation status for a relay job (CLI polls this).
 * @param {{ userId: string|number, jobId: string }} payload
 */
export const getRelayConfirmationStatus = async (payload = {}) => {
    const userId = normalizeUserId(payload?.userId);
    if (!userId) throw new Error('userId is required');
    const jobId = String(payload?.jobId || '').trim();
    if (!jobId) throw new Error('jobId is required');

    const [rows] = await pool.query(
        `SELECT confirmation_status, confirmation_response, confirmation_responded_at
         FROM runner_web_cli_relay_jobs
         WHERE id = ? AND user_id = ?
         LIMIT 1`,
        [jobId, userId]
    );
    if (!rows.length) throw new Error('Job not found');

    const row = rows[0];
    return {
        confirmationStatus: row.confirmation_status || null,
        confirmationResponse: row.confirmation_response || null,
        confirmationRespondedAt: row.confirmation_responded_at || null,
    };
};
