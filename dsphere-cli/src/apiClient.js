import fs, { createReadStream } from 'fs';
import path from 'path';
import { WsClient } from './wsClient.js';
import { config } from './config.js';
import { getSessionUserId, getSessionTenantId, getSessionTenantSlug } from './sessionStore.js';

const DEFAULT_HTTP_TIMEOUT_MS = (() => {
    const raw = Number(process.env.DSPHERE_HTTP_TIMEOUT_MS);
    return Number.isFinite(raw) && raw > 0 ? raw : 60_000;
})();

const buildClientMeta = () => ({
    cliVersion: config.runnerVersion,
    nodeVersion: process.version,
    platform: process.platform,
    pid: process.pid
});

/**
 * Sets headers so `GET/POST /api/dsphere/*` pass `requireTenantContext` (server
 * `middleware/requireTenantContext.js`):
 *   - `X-Tenant-Slug` → resolveTenantFromHost (subdomain/CLI)
 *   - OR `x-tenant-id` + `x-user-id` together → resolveTenantByIdentityHeaders
 *     (must match `users.tenant_id` for that user; no browser cookie on fetch)
 */
const buildOrchestratorTenantHeaders = () => {
    const slug = getSessionTenantSlug();
    const tid = getSessionTenantId();
    const uid = getSessionUserId();
    const out = {};
    if (slug) out['X-Tenant-Slug'] = slug;
    if (tid && uid) {
        out['x-tenant-id'] = tid;
        out['x-user-id'] = uid;
    }
    return out;
};

export class ApiClient {
    constructor() {
        this.ws = new WsClient();
    }

    async request(action, payload = {}) {
        const enriched = {
            ...payload,
            _clientMeta: buildClientMeta()
        };
        return this.ws.request(action, enriched);
    }

    close() {
        this.ws?.close?.();
    }

    async heartbeat(payload) {
        return this.request('runner.heartbeat', payload);
    }

    async leaseNextJob(payload) {
        return this.request('runner.jobs.leaseNext', payload);
    }

    async getRunnerConfig(userId, hostOs) {
        return this.request('runner.config.get', {
            userId: userId ? String(userId) : null,
            hostOs: hostOs ? String(hostOs) : null
        });
    }

    async upsertRunnerConfig(payload = {}) {
        return this.request('runner.config.upsert', payload || {});
    }

    async syncDetectedVibeCodeAgents(payload = {}) {
        return this.request('runner.vibeCodeAgents.syncDetected', payload || {});
    }

    async getRunnerLocalProjects(userId) {
        return this.request('runner.localProjects.list', { userId: userId ? String(userId) : null });
    }

    async createManualJob(payload) {
        return this.request('runner.manualJobs.create', payload || {});
    }

    async listManualJobs(payload = {}) {
        return this.request('runner.manualJobs.list', payload || {});
    }

    async getManualJob(jobId) {
        return this.request('runner.manualJobs.get', { jobId: String(jobId || '') });
    }

    async leaseNextManualJob(payload = {}) {
        return this.request('runner.manualJobs.leaseNext', payload || {});
    }

    async leaseNextWebCliRelayJob(payload = {}) {
        return this.request('runner.webCliRelay.leaseNext', payload || {});
    }

    async completeWebCliRelayJob(payload = {}) {
        return this.request('runner.webCliRelay.complete', payload || {});
    }

    async failWebCliRelayJob(payload = {}) {
        return this.request('runner.webCliRelay.fail', payload || {});
    }

    async appendWebCliRelayLog(payload = {}) {
        return this.request('runner.webCliRelay.appendLog', payload || {});
    }

    async getWebCliRelayJob(payload = {}) {
        return this.request('runner.webCliRelay.get', payload || {});
    }

    async requestRelayConfirmation(payload = {}) {
        return this.request('runner.webCliRelay.requestConfirmation', payload || {});
    }

    async getRelayConfirmationStatus(payload = {}) {
        return this.request('runner.webCliRelay.getConfirmationStatus', payload || {});
    }

    async cancelWebCliRelayJob(payload = {}) {
        return this.request('runner.webCliRelay.cancel', payload || {});
    }

    async updateManualJobStatus(payload = {}) {
        return this.request('runner.manualJobs.updateStatus', payload || {});
    }

    async completeManualJob(payload = {}) {
        return this.request('runner.manualJobs.complete', payload || {});
    }

    async failManualJob(payload = {}) {
        return this.request('runner.manualJobs.fail', payload || {});
    }

    async getLatestManual(payload = {}) {
        return this.request('runner.manuals.latest', payload || {});
    }

    async leaseNextRuleScanJob(payload = {}) {
        return this.request('runner.ruleScanJobs.leaseNext', payload || {});
    }

    async completeRuleScanJob(payload = {}) {
        return this.request('runner.ruleScanJobs.complete', payload || {});
    }

    async failRuleScanJob(payload = {}) {
        return this.request('runner.ruleScanJobs.fail', payload || {});
    }

    async saveMemory(payload = {}) {
        return this.request('runner.cli.memory.save', payload || {});
    }

    async getMemory(payload = {}) {
        return this.request('runner.cli.memory.get', payload || {});
    }

    async getMemoryHints(payload = {}) {
        return this.request('runner.cli.memory.hints', payload || {});
    }

    async syncMemoryBatch(payload = {}) {
        return this.request('runner.cli.memory.syncBatch', payload || {});
    }

    async completeRun(runId, payload) {
        return this.request('runner.runs.complete', {
            runId: String(runId),
            data: payload
        });
    }

    async addRunArtifact(runId, payload) {
        return this.request('runner.runs.addArtifact', {
            runId: String(runId),
            data: payload
        });
    }

    /* ── dsphereOrchestrator channel (Task 2) ─────────────────────────────── */
    /**
     * Orchestrator + knowledge JSON routes under `/api/dsphere/*` use
     * `buildOrchestratorTenantHeaders()` so Express sees a tenant. Global
     * `requireTenantContext` rejects with 403 if neither slug nor (tenantId +
     * userId pair) can be resolved. Prefer `X-Tenant-Slug` (env
     * DSPHERE_RUNNER_TENANT_SLUG / session `tenantSlug`); else send both
     * `x-tenant-id` and `x-user-id` (session / DSPHERE_CLI_*_ID).
     */
    async _orchestratorHttp(method, path, body) {
        const base = String(config.serverUrl || '').replace(/\/+$/, '');
        const url = `${base}${path}`;
        const headers = {
            'Content-Type': 'application/json',
            ...buildOrchestratorTenantHeaders()
        };
        const controller = new AbortController();
        const timeoutMs = DEFAULT_HTTP_TIMEOUT_MS;
        const timeoutHandle = setTimeout(() => controller.abort(), timeoutMs);
        let res;
        try {
            res = await fetch(url, {
                method,
                headers,
                body: body === undefined ? undefined : JSON.stringify(body),
                signal: controller.signal
            });
        } catch (fetchErr) {
            if (fetchErr && (fetchErr.name === 'AbortError' || fetchErr.code === 'ABORT_ERR')) {
                const err = new Error(`request timed out after ${timeoutMs}ms`);
                err.code = 'timeout';
                err.cause = fetchErr;
                throw err;
            }
            throw fetchErr;
        } finally {
            clearTimeout(timeoutHandle);
        }
        if (res.status === 204) return null;
        const text = await res.text();
        let parsed = null;
        try { parsed = text ? JSON.parse(text) : null; } catch { parsed = { raw: text }; }
        if (!res.ok) {
            const err = new Error(parsed?.error || `http_${res.status}`);
            err.status = res.status;
            err.body = parsed;
            throw err;
        }
        return parsed;
    }

    /**
     * Public JSON-over-HTTP helper used by Task 8 SP2 CLI commands.
     *
     * Delegates to the existing `_orchestratorHttp` implementation so the
     * tenant headers (slug and/or x-tenant-id + x-user-id) and JSON error
     * unwrapping match Task 8 CLI commands.
     *
     * `/api/dsphere/*` still uses global `requireTenantContext`: a tenant must
     * be resolved (slug or identity headers). No browser cookie is sent on
     * these fetches; use `buildOrchestratorTenantHeaders` + session file.
     */
    async requestJson(method, path, body = undefined) {
        return this._orchestratorHttp(method, path, body);
    }

    /* ── Task 8 SP2: orchestrator read/lifecycle helpers ───────────────── */
    async listOrchestratorTasks({ status, taskType, limit } = {}) {
        const params = new URLSearchParams();
        if (status) params.set('status', String(status));
        if (taskType) params.set('task_type', String(taskType));
        if (limit != null) params.set('limit', String(limit));
        const qs = params.toString();
        const path = `/api/dsphere/orchestrator/tasks${qs ? `?${qs}` : ''}`;
        return this._orchestratorHttp('GET', path);
    }

    async getOrchestratorTaskDetail(taskId) {
        return this._orchestratorHttp('GET', `/api/dsphere/orchestrator/tasks/${encodeURIComponent(taskId)}`);
    }

    async addOrchestratorFollowUp(taskId, prompt) {
        return this._orchestratorHttp('POST', `/api/dsphere/orchestrator/tasks/${encodeURIComponent(taskId)}/follow-up`, { prompt });
    }

    async finishOrchestratorTask(taskId) {
        return this._orchestratorHttp('POST', `/api/dsphere/orchestrator/tasks/${encodeURIComponent(taskId)}/finish`, {});
    }

    async exportOrchestratorTask(taskId, { target = 'lark', spaceId, folder } = {}) {
        return this._orchestratorHttp('POST', `/api/dsphere/orchestrator/tasks/${encodeURIComponent(taskId)}/export`, {
            target,
            space_id: spaceId || null,
            folder: folder || null
        });
    }

    /* ── Task 8 SP2: knowledge sync/search/fetch ───────────────────────── */
    async syncKnowledge(source = 'llm-wiki') {
        return this._orchestratorHttp('POST', '/api/dsphere/knowledge/sync', { source });
    }

    async searchKnowledge(query, source) {
        const params = new URLSearchParams();
        params.set('q', String(query));
        if (source) params.set('source', String(source));
        return this._orchestratorHttp('GET', `/api/dsphere/knowledge/search?${params.toString()}`);
    }

    async fetchKnowledgeDoc(docPath, source) {
        const params = new URLSearchParams();
        params.set('path', String(docPath));
        if (source) params.set('source', String(source));
        return this._orchestratorHttp('GET', `/api/dsphere/knowledge/fetch?${params.toString()}`);
    }

    async createOrchestratorTask({
        userId,
        taskType,
        title,
        specJson,
        interactionMode = 'web',
        parentTaskId = null,
        cliRuntimeId,
        vibeCodeAgentId,
    }) {
        return this._orchestratorHttp('POST', '/api/dsphere/orchestrator/tasks', {
            user_id: userId,
            task_type: taskType,
            title,
            spec_json: specJson || {},
            interaction_mode: interactionMode,
            parent_task_id: parentTaskId,
            cli_runtime_id: cliRuntimeId,
            vibe_code_agent_id: vibeCodeAgentId,
        });
    }

    async leaseNextOrchestratorJob({ daemonId, agentId, capabilities }) {
        return this._orchestratorHttp('POST', '/api/dsphere/orchestrator/lease', {
            daemon_id: daemonId,
            agent_id: agentId,
            capabilities: capabilities || {}
        });
    }

    async updateOrchestratorTaskStatus({ taskId, status }) {
        return this._orchestratorHttp('POST', '/api/dsphere/orchestrator/tasks/status', {
            task_id: taskId,
            status
        });
    }

    async appendOrchestratorMessage({ taskId, runId, msgType, contentJson }) {
        return this._orchestratorHttp('POST', '/api/dsphere/orchestrator/messages', {
            task_id: taskId,
            run_id: runId,
            msg_type: msgType,
            content_json: contentJson || {}
        });
    }

    async completeOrchestratorRun({ runId, status, costTokensIn, costTokensOut, costUsd, sessionId }) {
        return this._orchestratorHttp('POST', '/api/dsphere/orchestrator/runs/complete', {
            run_id: runId,
            status,
            cost_tokens_in: costTokensIn,
            cost_tokens_out: costTokensOut,
            cost_usd: costUsd,
            session_id: typeof sessionId === 'string' ? sessionId : undefined,
        });
    }

    async uploadFile(localPath, folder = 'qa-runner-artifacts') {
        const fileName = path.basename(localPath);
        const fileBuffer = await fs.promises.readFile(localPath);
        return this.request('upload.file', {
            fileName,
            folder,
            fileContentBase64: fileBuffer.toString('base64')
        });
    }

    /**
     * Chunked upload over WS (avoids buffering entire file + single giant JSON message).
     * Falls back to {@link uploadFile} when the server returns `not_supported`.
     *
     * @param {string} localPath
     * @param {string} [folder]
     * @param {{ chunkSizeBytes?: number, maxBytes?: number, fileName?: string }} [options]
     */
    async uploadFileStreaming(localPath, folder = 'qa-runner-artifacts', options = {}) {
        const STREAM_TIMEOUT_MS = 600_000;
        const maxBytes = Number(options.maxBytes ?? config.maxArtifactUploadBytes);
        const stat = await fs.promises.stat(localPath);
        if (Number.isFinite(maxBytes) && maxBytes > 0 && stat.size > maxBytes) {
            const err = new Error(`file_too_large: ${stat.size} bytes (max ${maxBytes})`);
            err.code = 'file_too_large';
            throw err;
        }
        let requestedChunk = Number(options.chunkSizeBytes ?? config.uploadChunkSizeBytes);
        if (!Number.isFinite(requestedChunk) || requestedChunk < 16_384) requestedChunk = 512_000;
        requestedChunk = Math.min(8_388_608, Math.floor(requestedChunk));

        let init;
        try {
            init = await this.request(
                'upload.file.initChunked',
                { chunkSizeBytes: requestedChunk },
                STREAM_TIMEOUT_MS
            );
        } catch (e) {
            if (e && e.code === 'not_supported') {
                return this.uploadFile(localPath, folder);
            }
            throw e;
        }
        const uploadId = String(init?.uploadId || '').trim();
        if (!uploadId) {
            return this.uploadFile(localPath, folder);
        }
        const serverChunk = Number(init?.chunkSizeBytes);
        const highWaterMark = Number.isFinite(serverChunk) && serverChunk > 0
            ? Math.min(8_388_608, Math.floor(serverChunk))
            : requestedChunk;

        const stream = createReadStream(localPath, { highWaterMark });
        let chunkIndex = 0;
        /** @type {Buffer} */
        let pending = Buffer.alloc(0);
        const flushPiece = async (piece) => {
            if (!piece.length) return;
            await this.request(
                'upload.file.chunk',
                {
                    uploadId,
                    chunkIndex,
                    chunkBase64: piece.toString('base64')
                },
                STREAM_TIMEOUT_MS
            );
            chunkIndex += 1;
        };
        for await (const chunk of stream) {
            pending = Buffer.concat([pending, Buffer.from(chunk)]);
            while (pending.length >= highWaterMark) {
                await flushPiece(pending.subarray(0, highWaterMark));
                pending = pending.subarray(highWaterMark);
            }
        }
        await flushPiece(pending);

        const finalFileName = options.fileName || path.basename(localPath);
        return this.request(
            'upload.file.commitChunked',
            {
                uploadId,
                fileName: finalFileName,
                folder
            },
            STREAM_TIMEOUT_MS
        );
    }
}
