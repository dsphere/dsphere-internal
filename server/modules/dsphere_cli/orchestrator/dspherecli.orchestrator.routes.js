/**
 * dspherecli.orchestrator.routes
 *
 * /api/dsphere/orchestrator/* — Task 2 server endpoints for the new
 * dsphereOrchestrator jobPoller channel. Mounted in server/index.js.
 *
 * Task 8 SP1 additions (this file):
 *   - GET  /dsphere/orchestrator/tasks                      (FU-T6-LIST-01)
 *   - GET  /dsphere/orchestrator/tasks/:taskId              (FU-T6-DETAIL-01)
 *   - POST /dsphere/orchestrator/tasks/:taskId/follow-up    (FU-T6-FOLLOWUP-01)
 *   - POST /dsphere/orchestrator/tasks/:taskId/finish       (plan Task 8 Step 3)
 *   - POST /dsphere/orchestrator/tasks/:taskId/export       (plan Task 8 Step 4)
 *   - POST /dsphere/knowledge/sync                          (plan Task 8 Step 8)
 *   - GET  /dsphere/knowledge/search                        (plan Task 8 Step 8)
 *   - GET  /dsphere/knowledge/fetch                         (plan Task 8 Step 8)
 *
 * All knowledge + orchestrator routes honour tenant isolation by reading
 * `req.resolvedTenant?.id || req.auth?.tenantId || null` inside the
 * controller and threading `tenantId` into the service layer (ARCH-22).
 *
 * Auth model (FU-SEC-01, see mission/notes/task-08-followups.md):
 *   Every endpoint under /dsphere/* requires at minimum that a tenant has
 *   been resolved (subdomain, X-Tenant-Slug header, or authenticated session
 *   cookie) OR that the caller presents an authenticated session. Fully
 *   anonymous callers — no tenant signal and no session — are rejected at
 *   401. This matches the dual-use reality: the CLI authenticates via
 *   DSPHERE_RUNNER_TENANT_SLUG → X-Tenant-Slug, and the Web UI via session
 *   cookie. A future hardening step (FU-SEC-01) introduces a runner-token
 *   handshake so the CLI cannot hit arbitrary tenants merely by knowing a
 *   slug.
 */

import express from 'express';
import * as ctrl from './dspherecli.orchestrator.controller.js';
import {
    syncKnowledgeSource,
    searchKnowledge,
    fetchKnowledgeDoc
} from './dspherecli.knowledgeSync.service.js';
import {
    listKnowledgeSources,
    createKnowledgeSource,
    updateKnowledgeSource,
    deleteKnowledgeSource
} from './knowledgeSources.crud.service.js';
import { evaluatePageAccessIncludesKey } from '../../../middleware/pageAccess.js';
import { PAGE_TECHNICAL_CENTER_KNOWLEDGE_SOURCES_MANAGE } from '../../../config/permissions.js';

const router = express.Router();

const resolveTenantId = (req) => req.resolvedTenant?.id || req.auth?.tenantId || null;

/**
 * Minimum-bar guard applied to every /dsphere/* route below.
 *
 * Reject requests that arrive with no identity signal at all — i.e. no
 * tenant resolved by `resolveTenantFromHost` (subdomain/header/cookie) AND
 * no authenticated user on `req.auth`. This closes the pre-existing case
 * where a random public caller could POST to /knowledge/sync, /tasks, etc.
 * without any tenant scoping.
 *
 * Callers that are legitimate under the current design all satisfy one of
 * the two checks:
 *   - CLI runner → sends X-Tenant-Slug, which populates req.resolvedTenant
 *   - Web UI     → authenticated session, populates req.auth.userId
 *
 * See FU-SEC-01 for the follow-up that hardens the CLI path to a real
 * runner token (parity with existing dspherecli.http.routes.js callers).
 */
const requireTenantOrAuth = (req, res, next) => {
    const hasTenant = Boolean(req.resolvedTenant?.id);
    const hasAuth = Number(req.auth?.userId) > 0;
    if (hasTenant || hasAuth) return next();
    return res.status(401).json({
        error: 'unauthenticated',
        message: 'dsphere orchestrator routes require a tenant slug or authenticated session'
    });
};

router.use(requireTenantOrAuth);

/* ── Task 2: write-side / lease ─────────────────────────────────────────── */
router.post('/dsphere/orchestrator/tasks', ctrl.postCreateTask);
// Static path MUST be registered before `tasks/:taskId` or Express will treat
// "status" as a UUID-like taskId and hit postUpdateTask (400 task_type, title).
router.post('/dsphere/orchestrator/tasks/status', ctrl.postUpdateStatus);
router.post('/dsphere/orchestrator/tasks/:taskId', ctrl.postUpdateTask);
router.post('/dsphere/orchestrator/lease', ctrl.postLeaseJob);
router.post('/dsphere/orchestrator/messages', ctrl.postAppendMessage);
router.post('/dsphere/orchestrator/runs/complete', ctrl.postCompleteRun);

/* ── Task 8 SP1: read-side + follow-up + finish + export ───────────────── */
router.get('/dsphere/orchestrator/tasks', ctrl.getOrchestratorTasks);
router.get('/dsphere/orchestrator/tasks/:taskId', ctrl.getOrchestratorTaskDetailHandler);
router.post('/dsphere/orchestrator/tasks/:taskId/follow-up', ctrl.postOrchestratorFollowUp);
router.post('/dsphere/orchestrator/tasks/:taskId/finish', ctrl.postOrchestratorFinish);
router.post('/dsphere/orchestrator/tasks/:taskId/export', ctrl.postOrchestratorExport);

/* ── Workspace file browser (read-only) ────────────────────────────────── */
// Gated by the same requireTenantOrAuth applied at the top of this router.
router.get('/dsphere/orchestrator/tasks/:taskId/files', ctrl.getOrchestratorWorkspaceFiles);
router.get('/dsphere/orchestrator/tasks/:taskId/files/content', ctrl.getOrchestratorWorkspaceFileContent);

/* ── Task 8 SP1: knowledge sync / search / fetch ───────────────────────── */
router.post('/dsphere/knowledge/sync', async (req, res) => {
    try {
        const tenantId = resolveTenantId(req);
        const name = req.body?.source || req.body?.name || 'llm-wiki';
        const r = await syncKnowledgeSource({ name, tenantId });
        return res.json(r);
    } catch (e) {
        const code = e?.code;
        if (code === 'unknown_source') return res.status(404).json({ error: String(e.message) });
        if (code === 'unsupported_source' || code === 'invalid_config' || code === 'invalid_source' || code === 'invalid_tenant_id') {
            return res.status(400).json({ error: String(e.message) });
        }
        return res.status(500).json({ error: String(e?.message || e) });
    }
});

router.get('/dsphere/knowledge/search', async (req, res) => {
    try {
        const tenantId = resolveTenantId(req);
        const q = req.query?.q;
        const source = req.query?.source || 'llm-wiki';
        if (typeof q !== 'string' || q.trim() === '') {
            return res.status(400).json({ error: 'q is required' });
        }
        const r = await searchKnowledge({ query: q, source, tenantId });
        return res.json(r);
    } catch (e) {
        const code = e?.code;
        if (code === 'invalid_query' || code === 'query_too_long' || code === 'invalid_source' || code === 'invalid_tenant_id') {
            return res.status(400).json({ error: String(e.message) });
        }
        return res.status(500).json({ error: String(e?.message || e) });
    }
});

router.get('/dsphere/knowledge/fetch', async (req, res) => {
    try {
        const tenantId = resolveTenantId(req);
        const source = req.query?.source || 'llm-wiki';
        const docPath = req.query?.path;
        if (typeof docPath !== 'string' || docPath.trim() === '') {
            return res.status(400).json({ error: 'path is required' });
        }
        const r = await fetchKnowledgeDoc({ source, docPath, tenantId });
        return res.json(r);
    } catch (e) {
        const code = e?.code;
        if (code === 'path_escape' || code === 'invalid_path' || code === 'invalid_source' || code === 'invalid_tenant_id') {
            return res.status(400).json({ error: String(e.message) });
        }
        if (code === 'unknown_source') return res.status(404).json({ error: String(e.message) });
        if (e?.code === 'ENOENT') return res.status(404).json({ error: 'document not found' });
        return res.status(500).json({ error: String(e?.message || e) });
    }
});

/* ── V1 Step 3: knowledge sources CRUD ───────────────────────────────────
 *
 * Read endpoint is open to any authenticated tenant caller (`requireTenantOrAuth`
 * already gates anonymous traffic). Write endpoints require
 * `PAGE_TECHNICAL_CENTER_KNOWLEDGE_SOURCES_MANAGE` in merged session `pageAccess`
 * (see `evaluatePageAccessIncludesKey`).
 *
 * `allowGlobalEdit` is granted when the caller has the manage page-access key.
 */

const canWriteKnowledgeSources = (req) =>
    evaluatePageAccessIncludesKey(req, PAGE_TECHNICAL_CENTER_KNOWLEDGE_SOURCES_MANAGE);

const requireKnowledgeSourcesWrite = (req, res, next) => {
    // requireTenantOrAuth above already rejects fully anonymous requests, so
    // reaching here implies SOME identity. We still keep the explicit 401 for
    // the rare case the gate is reordered or an opaque caller bypasses it.
    const hasAuth = Number(req.auth?.userId) > 0
        || Boolean(req.headers?.['x-user-id']);
    if (!hasAuth && !req.resolvedTenant?.id) {
        return res.status(401).json({ error: 'unauthenticated' });
    }
    if (!canWriteKnowledgeSources(req)) {
        return res.status(403).json({
            error: 'knowledge source write requires PAGE_TECHNICAL_CENTER_KNOWLEDGE_SOURCES_MANAGE',
        });
    }
    return next();
};

const mapKnowledgeSourceError = (e, res) => {
    const code = e?.code;
    if (code === 'invalid_name'
        || code === 'invalid_source_type'
        || code === 'invalid_scope'
        || code === 'git_url_required'
        || code === 'invalid_id'
        || code === 'invalid_tenant_id') {
        return res.status(400).json({ error: String(e.message), code });
    }
    if (code === 'duplicate_name') {
        return res.status(409).json({ error: String(e.message), code });
    }
    if (code === 'forbidden') {
        return res.status(403).json({ error: String(e.message), code });
    }
    if (code === 'not_found') {
        return res.status(404).json({ error: String(e.message), code });
    }
    return res.status(500).json({ error: String(e?.message || e) });
};

router.get('/dsphere/knowledge/sources', async (req, res) => {
    try {
        const tenantId = resolveTenantId(req);
        const rows = await listKnowledgeSources({ tenantId });
        return res.json({ data: rows, total: rows.length });
    } catch (e) {
        return mapKnowledgeSourceError(e, res);
    }
});

router.post('/dsphere/knowledge/sources', requireKnowledgeSourcesWrite, async (req, res) => {
    try {
        const callerTenantId = resolveTenantId(req);
        const body = req.body || {};
        // Callers with write access may target a different tenant (or NULL for a
        // global row) by passing tenant_id_override. Other callers are bounced
        // by requireKnowledgeSourcesWrite; we accept the override verbatim
        // including explicit `null`.
        const overrideKey = 'tenant_id_override';
        const hasOverride = Object.prototype.hasOwnProperty.call(body, overrideKey);
        const tenantId = hasOverride ? body[overrideKey] : callerTenantId;
        const createdByUserId = Number(req.auth?.userId) > 0 ? Number(req.auth?.userId) : null;
        const row = await createKnowledgeSource({
            tenantId,
            createdByUserId,
            name: body.name,
            sourceType: body.source_type,
            gitUrl: body.git_url ?? null,
            branch: body.branch ?? null,
            configJson: body.config_json ?? null,
            syncPolicyJson: body.sync_policy_json ?? null,
            scope: body.scope ?? 'global',
            isActive: body.is_active === undefined ? true : Boolean(body.is_active)
        });
        return res.status(201).json(row);
    } catch (e) {
        return mapKnowledgeSourceError(e, res);
    }
});

router.put('/dsphere/knowledge/sources/:id', requireKnowledgeSourcesWrite, async (req, res) => {
    try {
        const tenantId = resolveTenantId(req);
        const id = Number.parseInt(req.params?.id, 10);
        if (!Number.isFinite(id) || id <= 0) {
            return res.status(400).json({ error: 'invalid id' });
        }
        const body = req.body || {};
        const row = await updateKnowledgeSource({
            id,
            tenantId,
            allowGlobalEdit: canWriteKnowledgeSources(req),
            name: body.name,
            gitUrl: body.git_url,
            branch: body.branch,
            configJson: body.config_json,
            syncPolicyJson: body.sync_policy_json,
            scope: body.scope,
            isActive: body.is_active === undefined ? undefined : Boolean(body.is_active)
        });
        return res.json(row);
    } catch (e) {
        return mapKnowledgeSourceError(e, res);
    }
});

router.delete('/dsphere/knowledge/sources/:id', requireKnowledgeSourcesWrite, async (req, res) => {
    try {
        const tenantId = resolveTenantId(req);
        const id = Number.parseInt(req.params?.id, 10);
        if (!Number.isFinite(id) || id <= 0) {
            return res.status(400).json({ error: 'invalid id' });
        }
        const result = await deleteKnowledgeSource({
            id,
            tenantId,
            allowGlobalEdit: canWriteKnowledgeSources(req)
        });
        return res.json(result);
    } catch (e) {
        return mapKnowledgeSourceError(e, res);
    }
});

export default router;
