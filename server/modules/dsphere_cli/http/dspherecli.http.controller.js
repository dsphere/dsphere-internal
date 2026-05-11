import { randomUUID } from 'crypto';
import * as qaService from '../../qa/qa.service.js';
import * as desktopRunnerService from './dspherecli.service.js';
import * as vibeCodingService from '../vibe/dspherecli.vibeCoding.service.js';
import * as extensionBridgeService from '../extension/extensionBridge.service.js';
import * as crawlHtmlSessionService from '../crawl/crawlHtmlSession.service.js';
import * as browserWorkflowRecordingService from '../extension/browserWorkflowRecording.service.js';
import { STORAGE_QUOTA_EXCEEDED } from '../../tenants/storageQuota.service.js';
import * as cliAutomationRunsService from '../automation/cliAutomationRuns.service.js';
import * as cliMemoryCacheService from '../memory/cliMemoryCache.service.js';
import * as webCliRelayService from '../webcli/webCliRelay.service.js';
import { resolveTenantIdFromUserId } from '../../../utils/tenantScope.js';

const BRIDGE_ERROR_STATUS = {
    bridge_auth_required: 401,
    bridge_task_not_found: 404,
    bridge_task_forbidden: 403,
    bridge_task_not_claimed: 409,
    bridge_task_not_runnable: 409,
    bridge_worker_id_required: 400,
    bridge_worker_capabilities_required: 400,
    bridge_worker_mismatch: 409,
    bridge_task_type_required: 400
};

/** Multi-tenant scope for CLI runner DB rows (fail-open when unset). */
const resolveHttpTenantId = (req) => req.auth?.['tenant_id'] || req.auth?.tenantId || req.resolvedTenant?.id || null;

const resolveHttpTenantIdWithUserFallback = async (req) => {
    const directTenantId = resolveHttpTenantId(req);
    if (directTenantId) return directTenantId;
    const userId = req.auth?.userId || pickBridgeUserId(req);
    return await resolveTenantIdFromUserId(userId);
};

const pickBridgeUserId = (req) => {
    const headerId = req.headers['x-user-id'];
    const bodyId = req.body && typeof req.body === 'object' ? req.body.userId : null;
    const q = req.query && typeof req.query === 'object' ? req.query.userId : null;
    const queryId = Array.isArray(q) ? q[0] : q;
    const raw = headerId ?? bodyId ?? queryId;
    const trimmed = raw != null ? String(raw).trim() : '';
    return trimmed || null;
};

const resolveBridgeActor = (req) => ({
    userId: pickBridgeUserId(req),
    userEmail: req.headers['x-user-email']
        || (req.body && typeof req.body === 'object' ? req.body.userEmail : null)
        || null
});

const sendBridgeError = (res, error, fallbackMessage) => {
    const code = String(error?.code || '').trim() || 'bridge_internal_error';
    const status = BRIDGE_ERROR_STATUS[code] || 500;
    const message = String(error?.message || fallbackMessage || 'Extension bridge request failed');
    res.status(status).json({ errorCode: code, error: message });
};

const VIBE_AGENT_SYNC_RELAY_COMMAND = 'dsphere vibe-agent-sync --json';

export const upsertRunnerHeartbeat = async (req, res) => {
    try {
        const tenantId = resolveHttpTenantId(req);
        const resolvedUserId = req.body?.userId || req.query?.userId || req.headers['x-user-id'] || req.auth?.userId || null;
        const runner = await desktopRunnerService.upsertRunnerHeartbeat(req.body || {}, resolvedUserId, tenantId);
        res.json(runner);
    } catch (error) {
        console.error('Error upserting QA runner heartbeat:', error);
        if (
            error.message === 'machineName is required'
            || error.message === 'userId is required'
            || error.message === 'user not found'
            || error.code === 'TENANT_REQUIRED'
        ) {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to update runner heartbeat' });
    }
};

export const getRunnerAgentStatus = async (req, res) => {
    try {
        const result = await desktopRunnerService.getRunnerAgentStatus(resolveHttpTenantId(req));
        res.json(result);
    } catch (error) {
        console.error('Error fetching runner agent status:', error);
        if (error.code === 'TENANT_REQUIRED') {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to fetch runner agent status' });
    }
};

export const listRunnerAgents = async (req, res) => {
    try {
        const headerUserId = req.headers['x-user-id'] || null;
        const queryUserId = req.query.userId || null;
        const resolvedUserId = queryUserId || headerUserId;
        if (!resolvedUserId) {
            return res.status(400).json({ error: 'userId is required' });
        }
        const rows = await desktopRunnerService.listRunnerAgents(resolveHttpTenantId(req));
        res.json(rows || []);
    } catch (error) {
        console.error('Error listing runner agents:', error);
        if (error.code === 'TENANT_REQUIRED') {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to list runner agents' });
    }
};

export const getRunnerConfig = async (req, res) => {
    try {
        const headerUserId = req.headers['x-user-id'] || null;
        const queryUserId = req.query.userId || null;
        const resolvedUserId = queryUserId || headerUserId;
        const hostOs = req.query.hostOs || null;
        const config = await desktopRunnerService.getRunnerConfig(resolvedUserId, { hostOs }, resolveHttpTenantId(req));
        res.json(config || null);
    } catch (error) {
        console.error('Error fetching QA runner config:', error);
        if (error.message === 'userId is required') {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to fetch runner config' });
    }
};

export const listRunnerConfigs = async (req, res) => {
    try {
        const headerUserId = req.headers['x-user-id'] || null;
        const queryUserId = req.query.userId || null;
        const resolvedUserId = queryUserId || headerUserId;
        const rows = await desktopRunnerService.listRunnerConfigs(resolvedUserId, resolveHttpTenantId(req));
        res.json(rows || []);
    } catch (error) {
        console.error('Error listing QA runner configs:', error);
        if (error.message === 'userId is required') {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to list runner configs' });
    }
};

export const upsertRunnerConfig = async (req, res) => {
    try {
        const headerUserId = req.headers['x-user-id'] || null;
        const queryUserId = req.query.userId || null;
        const bodyUserId = req.body?.userId || null;
        const resolvedUserId = bodyUserId || queryUserId || headerUserId;
        const config = await desktopRunnerService.upsertRunnerConfig(req.body || {}, resolvedUserId, resolveHttpTenantId(req));
        res.json(config);
    } catch (error) {
        console.error('Error saving QA runner config:', error);
        if (
            error.message === 'userId is required'
            || error.message === 'jobFolderPath is required'
            || error.message === 'userRole is invalid'
            || error.message === 'user not found'
        ) {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to save runner config' });
    }
};

export const getRunnerLocalProjects = async (req, res) => {
    try {
        const headerUserId = req.headers['x-user-id'] || null;
        const queryUserId = req.query.userId || null;
        const resolvedUserId = queryUserId || headerUserId;
        const rows = await desktopRunnerService.getRunnerLocalProjects(resolvedUserId, resolveHttpTenantId(req));
        res.json(rows || []);
    } catch (error) {
        console.error('Error fetching QA runner local projects:', error);
        if (error.message === 'userId is required') {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to fetch local projects' });
    }
};

export const upsertRunnerLocalProject = async (req, res) => {
    try {
        const headerUserId = req.headers['x-user-id'] || null;
        const queryUserId = req.query.userId || null;
        const bodyUserId = req.body?.userId || null;
        const resolvedUserId = bodyUserId || queryUserId || headerUserId;
        const row = await desktopRunnerService.upsertRunnerLocalProject(req.body || {}, resolvedUserId, resolveHttpTenantId(req));
        res.json(row);
    } catch (error) {
        console.error('Error saving QA runner local project:', error);
        if (
            error.message === 'userId is required'
            || error.message === 'projectName is required'
            || error.message === 'projectPath is required'
            || error.message === 'runnerAgentId is invalid'
            || error.message === 'userName is required'
            || error.message === 'systemType must be windows, macos, or linux'
            || error.message === 'user not found'
        ) {
            return res.status(400).json({ error: error.message });
        }
        if (error.message === 'Local project not found') {
            return res.status(404).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to save local project' });
    }
};

export const getRunnerClientConfigs = async (req, res) => {
    try {
        const headerUserId = req.headers['x-user-id'] || null;
        const queryUserId = req.query.userId || null;
        const resolvedUserId = queryUserId || headerUserId;
        const rows = await desktopRunnerService.getRunnerClientConfigs(resolvedUserId, resolveHttpTenantId(req));
        res.json(rows || []);
    } catch (error) {
        console.error('Error fetching QA runner client configs:', error);
        if (error.message === 'userId is required') {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to fetch runner client configs' });
    }
};

export const upsertRunnerClientConfig = async (req, res) => {
    try {
        const headerUserId = req.headers['x-user-id'] || null;
        const queryUserId = req.query.userId || null;
        const bodyUserId = req.body?.userId || null;
        const resolvedUserId = bodyUserId || queryUserId || headerUserId;
        const row = await desktopRunnerService.upsertRunnerClientConfig(req.body || {}, resolvedUserId, resolveHttpTenantId(req));
        res.json(row);
    } catch (error) {
        console.error('Error saving QA runner client config:', error);
        if (
            error.message === 'userId is required'
            || error.message === 'user not found'
            || error.message === 'systemType is invalid'
            || error.message === 'runnerFileName is required'
            || error.message === 'runnerFilePath is required'
        ) {
            return res.status(400).json({ error: error.message });
        }
        if (error.message === 'Runner client config not found') {
            return res.status(404).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to save runner client config' });
    }
};

export const getBrowserExtensionConfigs = async (req, res) => {
    try {
        const headerUserId = req.headers['x-user-id'] || null;
        const queryUserId = req.query.userId || null;
        const resolvedUserId = queryUserId || headerUserId;
        const rows = await desktopRunnerService.getBrowserExtensionConfigs(resolvedUserId, resolveHttpTenantId(req));
        res.json(rows || []);
    } catch (error) {
        console.error('Error fetching DSphere browser extension configs:', error);
        if (error.message === 'userId is required') {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to fetch browser extension configs' });
    }
};

export const upsertBrowserExtensionConfig = async (req, res) => {
    try {
        const headerUserId = req.headers['x-user-id'] || null;
        const queryUserId = req.query.userId || null;
        const bodyUserId = req.body?.userId || null;
        const resolvedUserId = bodyUserId || queryUserId || headerUserId;
        const row = await desktopRunnerService.upsertBrowserExtensionConfig(req.body || {}, resolvedUserId, resolveHttpTenantId(req));
        res.json(row);
    } catch (error) {
        console.error('Error saving DSphere browser extension config:', error);
        if (
            error.message === 'userId is required'
            || error.message === 'user not found'
            || error.message === 'browser is invalid'
            || error.message === 'version is required'
            || error.message === 'fileName is required'
            || error.message === 'filePath is required'
        ) {
            return res.status(400).json({ error: error.message });
        }
        if (error.message === 'Browser extension config not found') {
            return res.status(404).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to save browser extension config' });
    }
};

export const createRunnerRdtaskJob = async (req, res) => {
    try {
        const headerUserId = req.headers['x-user-id'] || null;
        const queryUserId = req.query.userId || null;
        const bodyUserId = req.body?.userId || null;
        const resolvedUserId = bodyUserId || queryUserId || headerUserId;
        const result = await desktopRunnerService.createRunnerRdtaskJob(req.body || {}, resolvedUserId, resolveHttpTenantId(req));
        res.status(201).json(result);
    } catch (error) {
        console.error('Error dispatching runner RDTASK job:', error);
        if (
            error.message === 'userId is required'
            || error.message === 'runner config not found'
            || error.message === 'desktop runner is not running'
        ) {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to dispatch RDTASK job' });
    }
};

export const createRunnerRuleScanJob = async (req, res) => {
    try {
        const headerUserId = req.headers['x-user-id'] || null;
        const queryUserId = req.query.userId || null;
        const bodyUserId = req.body?.userId || null;
        const resolvedUserId = bodyUserId || queryUserId || headerUserId;
        const result = await desktopRunnerService.createRunnerRuleScanJob(req.body || {}, resolvedUserId, resolveHttpTenantId(req));
        res.status(201).json(result);
    } catch (error) {
        console.error('Error dispatching runner rule scan job:', error);
        if (
            error.message === 'userId is required'
            || error.message === 'runner config not found'
            || error.message === 'productLineId or productLineName is required'
            || error.message === 'product line not found'
        ) {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to dispatch rule scan job' });
    }
};

export const getRunnerChannelsHealth = async (req, res) => {
    try {
        const headerUserId = req.headers['x-user-id'] || null;
        const queryUserId = req.query.userId || null;
        const resolvedUserId = queryUserId || headerUserId;
        const health = await desktopRunnerService.getRunnerChannelsHealth(resolvedUserId, resolveHttpTenantId(req));
        res.json(health);
    } catch (error) {
        console.error('Error fetching runner channels health:', error);
        if (
            error.message === 'userId is required'
            || error.message === 'runner config not found'
        ) {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to fetch runner channels health' });
    }
};

export const convertRunnerRequirementToInstruction = async (req, res) => {
    try {
        const result = await desktopRunnerService.convertRequirementToAiCodingInstruction({
            ...(req.body || {}),
            tenantId: resolveHttpTenantId(req),
            userId: req.auth?.userId || req.headers['x-user-id'] || null,
        });
        res.json(result);
    } catch (error) {
        console.error('Error converting requirement to AI coding instruction:', error);
        if (error.message === 'requirementText is required') {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to convert requirement to AI coding instruction' });
    }
};

export const getVibeCodingRulesConfig = async (req, res) => {
    try {
        const headerUserId = req.headers['x-user-id'] || null;
        const queryUserId = req.query.userId || null;
        const authUserId = req.auth?.userId != null ? String(req.auth.userId) : null;
        const resolvedUserId = queryUserId || headerUserId || authUserId || null;
        const config = await desktopRunnerService.getVibeCodingRulesConfig(resolvedUserId);
        res.json(config || { rules: [] });
    } catch (error) {
        console.error('Error fetching vibe coding rules config:', error);
        res.status(500).json({ error: 'Failed to fetch vibe coding rules config' });
    }
};

export const upsertVibeCodingRulesConfig = async (_req, res) => {
    res.status(410).json({
        error: 'Bulk save is removed. Use POST/PUT/DELETE /api/dspherecli/vibe-coding-global-rules instead.'
    });
};

export const listVibeCodeAgentsHttp = async (req, res) => {
    try {
        const uid = pickBridgeUserId(req) || (req.auth?.userId != null ? String(req.auth.userId) : null);
        if (!uid) {
            return res.status(401).json({ error: 'Authentication required' });
        }
        const agents = await vibeCodingService.listVibeCodeAgentsForUser(uid);
        res.json({ agents });
    } catch (error) {
        console.error('Error listing vibe code agents:', error);
        if (error.message === 'userId is required') {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to list vibe code agents' });
    }
};

export const upsertVibeCodeAgentHttp = async (req, res) => {
    try {
        const uid = pickBridgeUserId(req) || (req.auth?.userId != null ? String(req.auth.userId) : null);
        if (!uid) {
            return res.status(401).json({ error: 'Authentication required' });
        }
        const saved = await vibeCodingService.upsertVibeCodeAgent(req.body || {}, uid);
        res.json(saved);
    } catch (error) {
        console.error('Error saving vibe code agent:', error);
        const msg = String(error?.message || '');
        if (
            msg === 'userId is required'
            || msg === 'user not found'
            || msg.includes('invalid agent')
            || msg.includes('platform must')
            || msg.includes('agent name')
            || msg.includes('Another row already')
        ) {
            return res.status(400).json({ error: msg });
        }
        res.status(500).json({ error: 'Failed to save vibe code agent' });
    }
};

export const deleteVibeCodeAgentHttp = async (req, res) => {
    try {
        const uid = pickBridgeUserId(req) || (req.auth?.userId != null ? String(req.auth.userId) : null);
        if (!uid) {
            return res.status(401).json({ error: 'Authentication required' });
        }
        const result = await vibeCodingService.deleteVibeCodeAgent(req.params.id, uid);
        res.json(result);
    } catch (error) {
        console.error('Error deleting vibe code agent:', error);
        if (error.message === 'userId is required' || error.message === 'agent id is required') {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to delete vibe code agent' });
    }
};

export const requestVibeCodeAgentSyncHttp = async (req, res) => {
    try {
        const uid = pickBridgeUserId(req) || (req.auth?.userId != null ? String(req.auth.userId) : null);
        if (!uid) {
            return res.status(401).json({ error: 'Authentication required' });
        }
        const clientRequestId = `vibe-agent-sync-${randomUUID().slice(0, 12)}`;
        const job = await webCliRelayService.enqueueRunnerWebCliRelayJob({
            userId: uid,
            clientRequestId,
            message: VIBE_AGENT_SYNC_RELAY_COMMAND
        });
        res.status(202).json({
            ok: true,
            clientRequestId,
            job: {
                id: String(job?.id || ''),
                status: String(job?.status || 'queued')
            }
        });
    } catch (error) {
        console.error('Error requesting vibe code agent sync:', error);
        const message = String(error?.message || 'Failed to request vibe code agent sync');
        if (message.includes('userId is required') || message.includes('message is required') || message.includes('clientRequestId is required')) {
            return res.status(400).json({ error: message });
        }
        res.status(500).json({ error: 'Failed to request vibe code agent sync' });
    }
};

export const testVibeCodeAgentConnectionHttp = async (req, res) => {
    try {
        const uid = pickBridgeUserId(req) || (req.auth?.userId != null ? String(req.auth.userId) : null);
        if (!uid) {
            return res.status(401).json({ error: 'Authentication required' });
        }
        const agentId = String(req.params.id || '').trim();
        if (!agentId) {
            return res.status(400).json({ error: 'agent id is required' });
        }
        const agent = await vibeCodingService.getVibeCodeAgentByIdForUser(agentId, uid);
        if (!agent) {
            return res.status(404).json({ error: 'agent not found' });
        }
        const clientRequestId = `agent-ping-${randomUUID().slice(0, 12)}`;
        const job = await webCliRelayService.enqueueRunnerWebCliRelayJob({
            userId: uid,
            clientRequestId,
            message: 'dsphere status --json'
        });
        res.status(202).json({
            ok: true,
            clientRequestId,
            agentId,
            job: {
                id: String(job?.id || ''),
                status: String(job?.status || 'queued')
            }
        });
    } catch (error) {
        console.error('Error testing vibe code agent connection:', error);
        res.status(500).json({ error: 'Failed to test agent connection' });
    }
};

export const listVibeCodingGlobalRulesHttp = async (_req, res) => {
    try {
        const rules = await vibeCodingService.listGlobalVibeRules();
        res.json({ rules });
    } catch (error) {
        console.error('Error listing global vibe rules:', error);
        res.status(500).json({ error: 'Failed to list global vibe rules' });
    }
};

export const createVibeCodingGlobalRuleHttp = async (req, res) => {
    try {
        const uid = pickBridgeUserId(req) || (req.auth?.userId != null ? String(req.auth.userId) : null);
        if (!uid) {
            return res.status(401).json({ error: 'Authentication required' });
        }
        const row = await vibeCodingService.createGlobalVibeRule(req.body || {}, uid);
        res.status(201).json(row);
    } catch (error) {
        console.error('Error creating global vibe rule:', error);
        const msg = String(error?.message || '');
        if (
            msg === 'userId is required'
            || msg === 'vibe coding rule type is invalid'
            || msg.includes('required')
        ) {
            return res.status(400).json({ error: msg });
        }
        res.status(500).json({ error: 'Failed to create global vibe rule' });
    }
};

export const updateVibeCodingGlobalRuleHttp = async (req, res) => {
    try {
        const row = await vibeCodingService.updateGlobalVibeRule(req.params.id, req.body || {});
        res.json(row);
    } catch (error) {
        console.error('Error updating global vibe rule:', error);
        const msg = String(error?.message || '');
        if (msg === 'rule id is required' || msg === 'rule not found' || msg.includes('required')) {
            return res.status(400).json({ error: msg });
        }
        res.status(500).json({ error: 'Failed to update global vibe rule' });
    }
};

export const deleteVibeCodingGlobalRuleHttp = async (req, res) => {
    try {
        const result = await vibeCodingService.deleteGlobalVibeRule(req.params.id);
        res.json(result);
    } catch (error) {
        console.error('Error deleting global vibe rule:', error);
        if (error.message === 'rule id is required') {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to delete global vibe rule' });
    }
};

export const ingestCliMemoryItems = async (req, res) => {
    try {
        const headerUserId = req.headers['x-user-id'] || null;
        const bodyUserId = req.body?.userId || null;
        const resolvedUserId = bodyUserId || headerUserId;
        const result = await desktopRunnerService.ingestCliMemoryItems(req.body || {}, resolvedUserId, resolveHttpTenantId(req));
        res.status(201).json(result);
    } catch (error) {
        console.error('Error ingesting CLI memory items:', error);
        if (
            error.message === 'workspaceId is required'
            || error.message === 'commandName is required'
        ) {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to ingest CLI memory items' });
    }
};

export const listCliAutomationRuns = async (req, res) => {
    try {
        const headerUserId = req.headers['x-user-id'] || null;
        const queryUserId = req.query.userId || null;
        const resolvedUserId = queryUserId || headerUserId;
        if (!resolvedUserId) {
            return res.status(400).json({ error: 'userId is required' });
        }
        const paged = String(req.query.paged || '').trim() === '1';
        if (paged) {
            const result = await cliAutomationRunsService.listAutomationRunsPaged({
                userId: resolvedUserId,
                page: req.query.page,
                pageSize: req.query.pageSize
            });
            return res.json(result);
        }
        const rows = await cliAutomationRunsService.listAutomationRuns({
            userId: resolvedUserId,
            limit: req.query.limit,
            offset: req.query.offset
        });
        res.json(rows || []);
    } catch (error) {
        console.error('Error listing CLI automation runs:', error);
        if (error.message === 'userId is required') {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to list automation runs' });
    }
};

export const getCliAutomationRunDetail = async (req, res) => {
    try {
        const headerUserId = req.headers['x-user-id'] || null;
        const queryUserId = req.query.userId || null;
        const resolvedUserId = queryUserId || headerUserId;
        if (!resolvedUserId) {
            return res.status(400).json({ error: 'userId is required' });
        }
        const sessionId = String(req.params.sessionId || '').trim();
        if (!sessionId) {
            return res.status(400).json({ error: 'sessionId is required' });
        }
        const detail = await cliAutomationRunsService.getAutomationRunDetail({
            userId: resolvedUserId,
            sessionId
        });
        res.json(detail);
    } catch (error) {
        console.error('Error fetching CLI automation run detail:', error);
        if (error.message === 'userId is required' || error.message === 'sessionId is required') {
            return res.status(400).json({ error: error.message });
        }
        if (error.code === 'automation_run_not_found') {
            return res.status(404).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to load automation run' });
    }
};

export const queryCliMemoryItems = async (req, res) => {
    try {
        const headerUserId = req.headers['x-user-id'] || null;
        const queryUserId = req.query.userId || null;
        const resolvedUserId = queryUserId || headerUserId;
        const rows = await desktopRunnerService.queryCliMemoryItems({
            workspaceId: req.query.workspaceId,
            userId: resolvedUserId,
            commandName: req.query.commandName,
            callerType: req.query.callerType,
            category: req.query.category,
            goalKey: req.query.goalKey,
            limit: req.query.limit,
            offset: req.query.offset,
            searchText: req.query.searchText
        }, resolvedUserId, resolveHttpTenantId(req));
        res.json(rows || []);
    } catch (error) {
        console.error('Error querying CLI memory items:', error);
        if (error.message === 'workspaceId is required') {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to query CLI memory items' });
    }
};

export const queryCliMemoryHints = async (req, res) => {
    try {
        const headerUserId = req.headers['x-user-id'] || null;
        const queryUserId = req.query.userId || null;
        const resolvedUserId = queryUserId || headerUserId;
        const result = await desktopRunnerService.queryCliMemoryHints({
            workspaceId: req.query.workspaceId,
            goal: req.query.goal,
            commandName: req.query.commandName,
            callerType: req.query.callerType,
            userId: resolvedUserId,
            limit: req.query.limit
        }, resolveHttpTenantId(req));
        res.json(result || { hints: [] });
    } catch (error) {
        console.error('Error querying CLI memory hints:', error);
        if (error.message === 'workspaceId is required') {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to query CLI memory hints' });
    }
};

export const upsertCliMemoryFeedback = async (req, res) => {
    try {
        const headerUserId = req.headers['x-user-id'] || null;
        const bodyUserId = req.body?.reviewerId || null;
        const resolvedUserId = bodyUserId || headerUserId;
        const result = await desktopRunnerService.upsertCliMemoryFeedback(req.body || {}, resolvedUserId, resolveHttpTenantId(req));
        res.json(result);
    } catch (error) {
        console.error('Error upserting CLI memory feedback:', error);
        if (
            error.message === 'workspaceId is required'
            || error.message === 'targetInteractionId is required'
        ) {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to save CLI memory feedback' });
    }
};

export const syncCliMemoryBatch = async (req, res) => {
    try {
        const headerUserId = req.headers['x-user-id'] || null;
        const bodyUserId = req.body?.userId || null;
        const resolvedUserId = bodyUserId || headerUserId;
        const result = await desktopRunnerService.syncCliMemoryBatch(req.body || {}, resolvedUserId, resolveHttpTenantId(req));
        res.json(result);
    } catch (error) {
        console.error('Error syncing CLI memory batch:', error);
        if (error.message === 'workspaceId is required') {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to sync CLI memory batch' });
    }
};

export const createExtensionBridgeTask = async (req, res) => {
    try {
        const task = extensionBridgeService.createTaskSession(req.body || {}, resolveBridgeActor(req));
        console.info('[extension-bridge] create', {
            taskSessionId: task.taskSessionId,
            userId: task.createdByUserId,
            taskType: task.taskType,
            correlationId: task.correlationId
        });
        res.status(201).json(task);
    } catch (error) {
        console.error('Error creating extension bridge task:', error);
        sendBridgeError(res, error, 'Failed to create extension bridge task');
    }
};

export const registerExtensionBridgeWorker = async (req, res) => {
    try {
        const worker = extensionBridgeService.registerExtensionWorker(req.body || {}, resolveBridgeActor(req));
        res.status(201).json(worker);
    } catch (error) {
        console.error('Error registering extension bridge worker:', error);
        sendBridgeError(res, error, 'Failed to register extension bridge worker');
    }
};

export const planExtensionBridgeTask = async (req, res) => {
    try {
        const actor = resolveBridgeActor(req);
        const payload = {
            ...(req.body || {}),
            userId: actor.userId
        };
        const plan = await desktopRunnerService.planExtensionBridgeTask(payload);
        res.json(plan);
    } catch (error) {
        console.error('Error planning extension bridge task:', error);
        if (String(error?.message || '') === 'goal is required') {
            return res.status(400).json({ errorCode: 'bridge_goal_required', error: 'goal is required' });
        }
        sendBridgeError(res, error, 'Failed to plan extension bridge task');
    }
};

export const claimExtensionBridgeTask = async (req, res) => {
    try {
        const task = extensionBridgeService.claimNextTaskSession(req.body || {}, resolveBridgeActor(req));
        if (task) {
            console.info('[extension-bridge] claim', {
                taskSessionId: task.taskSessionId,
                userId: task.createdByUserId,
                taskType: task.taskType,
                workerId: task.claimedByWorkerId
            });
        }
        res.json({ task: task || null });
    } catch (error) {
        console.error('Error claiming extension bridge task:', error);
        sendBridgeError(res, error, 'Failed to claim extension bridge task');
    }
};

export const heartbeatExtensionBridgeTask = async (req, res) => {
    try {
        const payload = {
            taskId: req.params.id,
            workerId: req.body?.workerId,
            progressEvent: req.body?.progressEvent,
            progressEvents: req.body?.progressEvents
        };
        const task = extensionBridgeService.heartbeatTaskSession(payload, resolveBridgeActor(req));
        res.json(task);
    } catch (error) {
        console.error('Error heartbeat extension bridge task:', error);
        sendBridgeError(res, error, 'Failed to heartbeat extension bridge task');
    }
};

export const completeExtensionBridgeTask = async (req, res) => {
    try {
        const payload = {
            taskId: req.params.id,
            workerId: req.body?.workerId,
            result: req.body?.result
        };
        const task = extensionBridgeService.completeTaskSession(payload, resolveBridgeActor(req));
        console.info('[extension-bridge] complete', {
            taskSessionId: task.taskSessionId,
            userId: task.createdByUserId,
            taskType: task.taskType,
            workerId: task.claimedByWorkerId
        });
        res.json(task);
    } catch (error) {
        console.error('Error completing extension bridge task:', error);
        sendBridgeError(res, error, 'Failed to complete extension bridge task');
    }
};

export const failExtensionBridgeTask = async (req, res) => {
    try {
        const payload = {
            taskId: req.params.id,
            workerId: req.body?.workerId,
            error: req.body?.error,
            result: req.body?.result
        };
        const task = extensionBridgeService.failTaskSession(payload, resolveBridgeActor(req));
        console.info('[extension-bridge] fail', {
            taskSessionId: task.taskSessionId,
            userId: task.createdByUserId,
            taskType: task.taskType,
            workerId: task.claimedByWorkerId,
            errorCode: task.error?.code
        });
        res.json(task);
    } catch (error) {
        console.error('Error failing extension bridge task:', error);
        sendBridgeError(res, error, 'Failed to fail extension bridge task');
    }
};

export const cancelExtensionBridgeTask = async (req, res) => {
    try {
        const payload = {
            taskId: req.params.id,
            reason: req.body?.reason,
            source: req.body?.source
        };
        const task = extensionBridgeService.cancelTaskSession(payload, resolveBridgeActor(req));
        console.info('[extension-bridge] cancel-requested', {
            taskSessionId: task.taskSessionId,
            userId: task.createdByUserId,
            taskType: task.taskType,
            source: payload.source || 'unknown'
        });
        res.json(task);
    } catch (error) {
        console.error('Error cancelling extension bridge task:', error);
        sendBridgeError(res, error, 'Failed to cancel extension bridge task');
    }
};

export const getExtensionBridgeTask = async (req, res) => {
    try {
        const task = extensionBridgeService.getTaskSessionById({ taskId: req.params.id }, resolveBridgeActor(req));
        res.json(task);
    } catch (error) {
        console.error('Error fetching extension bridge task:', error);
        sendBridgeError(res, error, 'Failed to fetch extension bridge task');
    }
};

export const releaseExtensionBridgePlannerDomCache = async (req, res) => {
    try {
        const out = extensionBridgeService.releaseExtensionBridgePlannerDomCache(
            { taskId: req.params.id },
            resolveBridgeActor(req)
        );
        res.json(out);
    } catch (error) {
        console.error('Error releasing extension bridge planner DOM cache:', error);
        sendBridgeError(res, error, 'Failed to release planner DOM cache');
    }
};

export const submitExtensionCliPlannerStepRequest = async (req, res) => {
    try {
        const payload = {
            taskId: req.params.id,
            workerId: req.body?.workerId,
            step: req.body?.step,
            domAttempt: req.body?.domAttempt,
            planPayload: req.body?.planPayload
        };
        const out = extensionBridgeService.submitCliPlannerStepRequest(payload, resolveBridgeActor(req));
        res.json(out);
    } catch (error) {
        console.error('Error submitting cli-planner-step-request:', error);
        if (String(error?.code || '') === 'cli_planner_request_conflict') {
            return res.status(409).json({
                errorCode: 'cli_planner_request_conflict',
                error: String(error?.message || 'conflict')
            });
        }
        sendBridgeError(res, error, 'Failed to submit cli planner step request');
    }
};

export const submitExtensionCliPlannerStepResponse = async (req, res) => {
    try {
        const payload = {
            taskId: req.params.id,
            seq: req.body?.seq,
            plannerResponse: req.body?.plannerResponse,
            error: req.body?.error
        };
        const task = extensionBridgeService.submitCliPlannerStepResponse(payload, resolveBridgeActor(req));
        res.json(task);
    } catch (error) {
        console.error('Error submitting cli-planner-step-response:', error);
        sendBridgeError(res, error, 'Failed to submit cli planner step response');
    }
};

export const leaseNextRunJob = async (req, res) => {
    try {
        const run = await desktopRunnerService.leaseNextRunJob(req.body || {}, resolveHttpTenantId(req));
        res.json(run ? { job: run } : { job: null });
    } catch (error) {
        console.error('Error leasing next QA run job:', error);
        if (error.message === 'runnerAgentId is required') {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to lease next run job' });
    }
};

export const createTestRun = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'] || null;
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const run = await qaService.createTestRun(req.body || {}, userId, tenantId);
        res.status(201).json(run);
    } catch (error) {
        console.error('Error creating QA test run:', error);
        if (
            error.message === 'testCaseId is required'
            || error.message === 'script source type is invalid'
            || error.message === 'stepNumber is invalid'
            || error.message === 'No runnable automation script found'
        ) {
            return res.status(400).json({ error: error.message });
        }
        if (error.message === 'Test case not found') {
            return res.status(404).json({ error: 'Test case not found' });
        }
        res.status(500).json({ error: 'Failed to create test run' });
    }
};

export const getTestRuns = async (req, res) => {
    try {
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const result = await qaService.getTestRuns({
            page: req.query.page,
            limit: req.query.limit,
            status: req.query.status,
            inventoryId: req.query.inventoryId,
            testCaseId: req.query.testCaseId
        }, tenantId);
        res.json(result);
    } catch (error) {
        console.error('Error fetching QA test runs:', error);
        res.status(500).json({ error: 'Failed to fetch test runs' });
    }
};

export const getTestRunById = async (req, res) => {
    try {
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const run = await qaService.getTestRunById(req.params.id, tenantId);
        res.json(run);
    } catch (error) {
        console.error('Error fetching QA test run:', error);
        if (error.message === 'Run not found') {
            return res.status(404).json({ error: 'Run not found' });
        }
        res.status(500).json({ error: 'Failed to fetch test run' });
    }
};

export const rerunTestRun = async (req, res) => {
    try {
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const existingRun = await qaService.getTestRunById(req.params.id, tenantId);
        if (!existingRun) return res.status(404).json({ error: 'Run not found' });
        const userId = req.headers['x-user-id'] || null;
        const newRun = await qaService.createTestRun({
            testCaseId: existingRun.testCaseId || existingRun.test_case_id,
            source: existingRun.source || 'case',
            inventoryId: existingRun.inventoryId || existingRun.inventory_id || undefined,
        }, userId, tenantId);
        res.status(201).json(newRun);
    } catch (error) {
        console.error('Error rerunning QA test run:', error);
        res.status(500).json({ error: 'Failed to rerun test' });
    }
};

export const getTestRunsByTestCaseId = async (req, res) => {
    try {
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const rows = await qaService.getTestRunsByTestCaseId(req.params.id, tenantId);
        res.json(rows);
    } catch (error) {
        console.error('Error fetching QA test runs by case id:', error);
        res.status(500).json({ error: 'Failed to fetch test runs' });
    }
};

export const completeRunJob = async (req, res) => {
    try {
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const run = await qaService.completeRunJob(req.params.id, req.body || {}, tenantId);
        res.json(run);
    } catch (error) {
        console.error('Error completing QA run job:', error);
        if (error.message === 'run status is invalid') {
            return res.status(400).json({ error: error.message });
        }
        if (error.message === 'Run not found') {
            return res.status(404).json({ error: 'Run not found' });
        }
        res.status(500).json({ error: 'Failed to complete run job' });
    }
};

export const addRunArtifact = async (req, res) => {
    try {
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const artifact = await qaService.addRunArtifact(req.params.id, req.body || {}, tenantId);
        res.status(201).json(artifact);
    } catch (error) {
        console.error('Error adding QA run artifact:', error);
        if (error.message === 'artifactType and fileName are required') {
            return res.status(400).json({ error: error.message });
        }
        if (error.message === 'Run not found') {
            return res.status(404).json({ error: 'Run not found' });
        }
        res.status(500).json({ error: 'Failed to add run artifact' });
    }
};

export const deleteRunJob = async (req, res) => {
    try {
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        await qaService.deleteRunJob(req.params.id, tenantId);
        res.status(204).send();
    } catch (error) {
        console.error('Error deleting QA run job:', error);
        if (error.message === 'Run not found') {
            return res.status(404).json({ error: 'Run not found' });
        }
        res.status(500).json({ error: 'Failed to delete run job' });
    }
};

const pickRecordingUserId = (req) => {
    const authId = req.auth?.userId;
    const headerId = req.headers['x-user-id'];
    const bodyId = req.body && typeof req.body === 'object' ? req.body.userId : null;
    const q = req.query && typeof req.query === 'object' ? req.query.userId : null;
    const queryId = Array.isArray(q) ? q[0] : q;
    const raw = authId ?? headerId ?? bodyId ?? queryId;
    const trimmed = raw != null ? String(raw).trim() : '';
    return trimmed || null;
};

export const createBrowserWorkflowRecording = async (req, res) => {
    try {
        const userId = pickRecordingUserId(req);
        const row = await browserWorkflowRecordingService.createBrowserWorkflowRecording(userId, req.body || {}, resolveHttpTenantId(req));
        res.status(201).json(row);
    } catch (error) {
        console.error('Error creating browser workflow recording:', error);
        if (error?.code === STORAGE_QUOTA_EXCEEDED) {
            return res.status(403).json({
                error: error.message || 'Storage quota exceeded',
                code: STORAGE_QUOTA_EXCEEDED
            });
        }
        if (
            error.message === 'userId is required'
            || error.message === 'taskDescription is required'
            || error.message === 'steps must be a non-empty array'
            || String(error.message || '').includes('steps[')
            || error.message === 'taskDescription is too long'
            || String(error.message || '').includes('steps cannot exceed')
        ) {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to save browser workflow recording' });
    }
};

export const getBrowserRecordingsPlannerContext = async (req, res) => {
    try {
        const userId = pickRecordingUserId(req);
        const workspaceId = String(req.query.workspaceId || '').trim();
        const goal = String(req.query.goal || '').trim();
        const pageUrl = String(req.query.pageUrl || '').trim();
        if (!workspaceId || !goal) {
            return res.status(400).json({ error: 'workspaceId and goal query parameters are required' });
        }
        const hintLimit = Math.min(32, Math.max(1, parseInt(String(req.query.hintLimit || '8'), 10) || 8));
        const ctx = await browserWorkflowRecordingService.buildExtensionPlannerContext(userId, {
            workspaceId,
            goal,
            pageUrl,
            hintLimit
        }, resolveHttpTenantId(req));
        res.json(ctx);
    } catch (error) {
        console.error('Error building browser recordings planner context:', error);
        if (error.message === 'userId is required') {
            return res.status(401).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to build planner context' });
    }
};

export const getBrowserWorkflowReplayCandidate = async (req, res) => {
    try {
        const userId = pickRecordingUserId(req);
        const workspaceId = String(req.query.workspaceId || '').trim();
        const goal = String(req.query.goal || '').trim();
        const startUrl = String(req.query.startUrl || '').trim();
        const targetPattern = String(req.query.targetPattern || '').trim();
        const recordingId = String(req.query.recordingId || '').trim();
        const sourceIdentity = String(req.query.sourceIdentity || '').trim();
        if (!workspaceId || !goal || !startUrl) {
            return res.status(400).json({ error: 'workspaceId, goal, and startUrl query parameters are required' });
        }
        const candidate = await browserWorkflowRecordingService.getBrowserWorkflowReplayCandidate(userId, {
            workspaceId,
            goal,
            startUrl,
            targetPattern,
            recordingId,
            sourceIdentity
        }, resolveHttpTenantId(req));
        res.json(candidate || null);
    } catch (error) {
        console.error('Error building browser workflow replay candidate:', error);
        if (error.message === 'userId is required') {
            return res.status(401).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to build replay candidate' });
    }
};

export const listBrowserWorkflowRecordings = async (req, res) => {
    try {
        const userId = pickRecordingUserId(req);
        const paged = String(req.query.paged || '').trim() === '1';
        if (paged) {
            const result = await browserWorkflowRecordingService.listBrowserWorkflowRecordingsPaged(userId, {
                page: req.query.page,
                pageSize: req.query.pageSize,
                search: req.query.search,
                sourceIdentity: req.query.sourceIdentity
            }, resolveHttpTenantId(req));
            return res.json(result);
        }
        const rows = await browserWorkflowRecordingService.listBrowserWorkflowRecordings(userId, {
            limit: req.query.limit,
            offset: req.query.offset,
            search: req.query.search,
            sourceIdentity: req.query.sourceIdentity
        }, resolveHttpTenantId(req));
        res.json(rows);
    } catch (error) {
        console.error('Error listing browser workflow recordings:', error);
        if (error.message === 'userId is required') {
            return res.status(401).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to list browser workflow recordings' });
    }
};

export const getBrowserWorkflowRecordingById = async (req, res) => {
    try {
        const userId = pickRecordingUserId(req);
        const row = await browserWorkflowRecordingService.getBrowserWorkflowRecordingById(userId, req.params.id, resolveHttpTenantId(req));
        res.json(row);
    } catch (error) {
        console.error('Error fetching browser workflow recording:', error);
        if (error.message === 'userId is required') {
            return res.status(401).json({ error: error.message });
        }
        if (error.message === 'Recording not found') {
            return res.status(404).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to fetch browser workflow recording' });
    }
};

export const deleteBrowserWorkflowRecordingById = async (req, res) => {
    try {
        const userId = pickRecordingUserId(req);
        const result = await browserWorkflowRecordingService.deleteBrowserWorkflowRecordingById(userId, req.params.id, resolveHttpTenantId(req));
        res.json(result);
    } catch (error) {
        console.error('Error deleting browser workflow recording:', error);
        if (error.message === 'userId is required' || error.message === 'recording id is required') {
            return res.status(401).json({ error: error.message });
        }
        if (error.message === 'Recording not found') {
            return res.status(404).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to delete browser workflow recording' });
    }
};

/**
 * Web AI chat: same top-level planner as `dsphere message` / runner.cli.unknownCommand.plan.
 * Returns suggested terminal commands; execution stays on the user's machine.
 */
export const planWebCliAssistant = async (req, res) => {
    try {
        const message = String(req.body?.message || '').trim();
        if (!message) {
            return res.status(400).json({ error: 'message is required' });
        }
        const pageContextRaw = req.body?.pageContext != null ? String(req.body.pageContext) : '';
        const pageContext = pageContextRaw.slice(0, 12_000);
        const { getWebCliAssistantCatalogText } = await import('../webcli/webCliAssistantCatalog.js');
        const cliHelpCatalog = await getWebCliAssistantCatalogText();
        const commandText = pageContext
            ? `[Context from web app page]:\n${pageContext}\n\n[User message]:\n${message}`
            : `User message (web app — DSphere CLI assistant mode):\n${message}`;
        const tenantId = await resolveHttpTenantIdWithUserFallback(req);
        const result = await desktopRunnerService.planUnknownCliCommand({
            commandText,
            cliHelpCatalog
        }, tenantId);
        res.json({ ok: true, ...result });
    } catch (error) {
        console.error('Error in planWebCliAssistant:', error);
        res.status(500).json({ error: String(error?.message || 'CLI assistant planning failed') });
    }
};

/**
 * Conversational AI assistant (non-CLI mode).
 * General-purpose chat — does NOT try to map input to CLI commands.
 */
export const chatWebAssistant = async (req, res) => {
    try {
        const message = String(req.body?.message || '').trim();
        if (!message) {
            return res.status(400).json({ error: 'message is required' });
        }
        const history = Array.isArray(req.body?.history) ? req.body.history : [];
        const tenantId = await resolveHttpTenantIdWithUserFallback(req);
        const result = await desktopRunnerService.chatWebAssistant({ message, history }, tenantId);
        res.json({ ok: true, ...result });
    } catch (error) {
        console.error('Error in chatWebAssistant:', error);
        res.status(500).json({ error: String(error?.message || 'AI assistant chat failed') });
    }
};

/** Queue a line for local `dsphere start` to run as `dsphere message --message ...`. */
export const enqueueWebCliRelay = async (req, res) => {
    try {
        const userId = req.auth?.userId;
        if (userId == null || Number(userId) <= 0) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        const message = String(req.body?.message || '').trim();
        if (!message) {
            return res.status(400).json({ error: 'message is required' });
        }
        const clientRequestId = String(req.body?.clientRequestId || '').trim();
        if (!clientRequestId) {
            return res.status(400).json({ error: 'clientRequestId is required' });
        }
        const pageContextRaw = req.body?.pageContext != null ? String(req.body.pageContext) : '';
        const pageContext = pageContextRaw.slice(0, 12_000);
        const fullMessage = pageContext
            ? `[Context from web app page]:\n${pageContext}\n\n[User message]:\n${message}`
            : message;
        const job = await webCliRelayService.enqueueRunnerWebCliRelayJob({
            userId: String(userId),
            message: fullMessage,
            clientRequestId
        });
        res.json({
            ok: true,
            job: {
                id: job.id,
                clientRequestId: job.clientRequestId,
                status: job.status
            }
        });
    } catch (error) {
        console.error('Error in enqueueWebCliRelay:', error);
        res.status(400).json({ error: String(error?.message || 'enqueue failed') });
    }
};

const CRAWL_HTML_ERROR_STATUS = {
    crawl_html_auth_required: 401,
    crawl_html_session_not_found: 404,
    crawl_html_session_forbidden: 403,
    crawl_html_session_not_active: 409,
    crawl_html_url_required: 400,
    crawl_html_page_not_found: 404,
    crawl_html_log_message_required: 400
};

const sendCrawlHtmlError = (res, error, fallbackMessage) => {
    const code = String(error?.code || '').trim() || 'crawl_html_internal_error';
    const status = CRAWL_HTML_ERROR_STATUS[code] || 500;
    const message = String(error?.message || fallbackMessage || 'Crawl HTML request failed');
    res.status(status).json({ errorCode: code, error: message });
};

export const createCrawlHtmlSession = async (req, res) => {
    try {
        const session = crawlHtmlSessionService.createCrawlHtmlSession(
            req.body || {},
            resolveBridgeActor(req)
        );
        res.status(201).json(session);
    } catch (error) {
        sendCrawlHtmlError(res, error, 'Failed to create crawl HTML session');
    }
};

export const getCrawlHtmlSession = async (req, res) => {
    try {
        const session = crawlHtmlSessionService.getCrawlHtmlSession(
            { sessionId: req.params.id },
            resolveBridgeActor(req)
        );
        res.json(session);
    } catch (error) {
        const code = String(error?.code || '').trim();
        if (code === 'crawl_html_session_not_found') {
            // Browser extension polling treats a missing in-memory session as an
            // expired/stopped capture session, not as an API error.
            return res.json({
                sessionId: String(req.params?.id || '').trim(),
                status: 'expired',
                createdByUserId: null,
                createdAt: null,
                updatedAt: null,
                stoppedAt: null,
                pageCount: 0,
                archivedCount: 0,
                lastArchivedPageId: null,
                pages: []
            });
        }
        sendCrawlHtmlError(res, error, 'Failed to get crawl HTML session');
    }
};

export const findActiveCrawlHtmlSession = async (req, res) => {
    try {
        const session = crawlHtmlSessionService.findActiveSessionForUser(resolveBridgeActor(req));
        res.json({ session: session || null });
    } catch (error) {
        sendCrawlHtmlError(res, error, 'Failed to find active crawl HTML session');
    }
};

export const ingestCrawlHtmlPage = async (req, res) => {
    try {
        const result = crawlHtmlSessionService.ingestCrawlHtmlPage({
            sessionId: req.params.id,
            url: req.body?.url,
            pageTitle: req.body?.pageTitle,
            html: req.body?.html,
            navHtml: req.body?.navHtml,
            capturePhase: req.body?.capturePhase
        }, resolveBridgeActor(req));
        res.status(201).json(result);
    } catch (error) {
        sendCrawlHtmlError(res, error, 'Failed to ingest crawl HTML page');
    }
};

export const getCrawlHtmlPendingPages = async (req, res) => {
    try {
        const result = crawlHtmlSessionService.getPendingPages(
            {
                sessionId: req.params.id,
                sinceLogSeq: req.query?.sinceLogSeq
            },
            resolveBridgeActor(req)
        );
        res.json(result);
    } catch (error) {
        sendCrawlHtmlError(res, error, 'Failed to get pending pages');
    }
};

export const appendCrawlHtmlSessionLog = async (req, res) => {
    try {
        const result = crawlHtmlSessionService.appendCrawlHtmlSessionLog(
            {
                sessionId: req.params.id,
                level: req.body?.level,
                message: req.body?.message,
                at: req.body?.at
            },
            resolveBridgeActor(req)
        );
        res.status(201).json(result);
    } catch (error) {
        sendCrawlHtmlError(res, error, 'Failed to append crawl HTML log');
    }
};

export const markCrawlHtmlPageArchived = async (req, res) => {
    try {
        const result = crawlHtmlSessionService.markPageArchived({
            sessionId: req.params.id,
            pageId: req.params.pageId,
            compiledMarkdown: req.body?.compiledMarkdown
        }, resolveBridgeActor(req));
        res.json(result);
    } catch (error) {
        sendCrawlHtmlError(res, error, 'Failed to mark page archived');
    }
};

export const markCrawlHtmlPageCaptureComplete = async (req, res) => {
    try {
        const result = crawlHtmlSessionService.markPageCaptureComplete({
            sessionId: req.params.id,
            pageId: req.params.pageId
        }, resolveBridgeActor(req));
        res.json(result);
    } catch (error) {
        sendCrawlHtmlError(res, error, 'Failed to mark page capture complete');
    }
};

export const stopCrawlHtmlSession = async (req, res) => {
    try {
        const session = crawlHtmlSessionService.stopCrawlHtmlSession({
            sessionId: req.params.id,
            reason: req.body?.reason
        }, resolveBridgeActor(req));
        res.json(session);
    } catch (error) {
        sendCrawlHtmlError(res, error, 'Failed to stop crawl HTML session');
    }
};

export const getWebCliRelayStatus = async (req, res) => {
    try {
        const userId = req.auth?.userId;
        if (userId == null || Number(userId) <= 0) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        const clientRequestId = String(req.query?.clientRequestId || '').trim();
        if (!clientRequestId) {
            return res.status(400).json({ error: 'clientRequestId is required' });
        }
        const job = await webCliRelayService.getRunnerWebCliRelayJobForUser({
            userId: String(userId),
            clientRequestId
        });
        if (!job) {
            return res.status(404).json({ error: 'not_found' });
        }
        res.json({ ok: true, job });
    } catch (error) {
        console.error('Error in getWebCliRelayStatus:', error);
        res.status(500).json({ error: String(error?.message || 'status failed') });
    }
};

export const cancelWebCliRelay = async (req, res) => {
    try {
        const userId = req.auth?.userId;
        if (userId == null || Number(userId) <= 0) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        const clientRequestId = String(req.body?.clientRequestId || '').trim();
        if (!clientRequestId) {
            return res.status(400).json({ error: 'clientRequestId is required' });
        }
        const reason = String(req.body?.reason || 'Cancelled by user').trim() || 'Cancelled by user';
        const job = await webCliRelayService.cancelRunnerWebCliRelayJobForUser({
            userId: String(userId),
            clientRequestId,
            reason
        });
        if (!job) {
            return res.status(404).json({ error: 'not_found' });
        }
        res.json({ ok: true, job });
    } catch (error) {
        console.error('Error in cancelWebCliRelay:', error);
        res.status(500).json({ error: String(error?.message || 'cancel failed') });
    }
};

export const syncCliMemoryCache = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'] || req.body?.userId || null;
        const workspaceId = String(req.body?.workspaceId || '').trim();
        if (!workspaceId) return res.status(400).json({ error: 'workspaceId is required' });
        const result = await cliMemoryCacheService.syncCacheEntries({
            entries: req.body?.entries || [],
            userId,
            workspaceId
        });
        res.json({ ok: true, ...result });
    } catch (error) {
        console.error('Error syncing CLI memory cache:', error);
        if (error.code === 'bad_request') return res.status(400).json({ error: error.message });
        res.status(500).json({ error: 'Failed to sync memory cache' });
    }
};

export const listCliMemoryCache = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'] || req.query?.userId || null;
        if (!userId) return res.status(400).json({ error: 'userId is required' });
        const paged = String(req.query?.paged || '').trim() === '1';
        if (paged) {
            const result = await cliMemoryCacheService.listCacheEntriesPaged({
                userId,
                cacheType: req.query?.cacheType || null,
                page: req.query?.page,
                pageSize: req.query?.pageSize
            });
            return res.json(result);
        }
        const rows = await cliMemoryCacheService.listCacheEntries({
            userId,
            cacheType: req.query?.cacheType || null,
            limit: req.query?.limit,
            offset: req.query?.offset
        });
        res.json(rows);
    } catch (error) {
        console.error('Error listing CLI memory cache:', error);
        if (error.code === 'bad_request') return res.status(400).json({ error: error.message });
        res.status(500).json({ error: 'Failed to list memory cache' });
    }
};

export const pullCliMemoryCache = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'] || req.query?.userId || null;
        const workspaceId = String(req.query?.workspaceId || '').trim();
        if (!workspaceId) return res.status(400).json({ error: 'workspaceId is required' });
        const sinceVersion = req.query?.sinceVersion || 0;
        const rows = await cliMemoryCacheService.pullCacheEntries({
            userId,
            workspaceId,
            sinceVersion,
            limit: req.query?.limit
        });
        res.json(rows);
    } catch (error) {
        console.error('Error pulling CLI memory cache:', error);
        if (error.code === 'bad_request') return res.status(400).json({ error: error.message });
        res.status(500).json({ error: 'Failed to pull memory cache' });
    }
};

export const deleteCliMemoryCacheEntry = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'] || req.query?.userId || null;
        if (!userId) return res.status(400).json({ error: 'userId is required' });
        const result = await cliMemoryCacheService.deleteCacheEntry({
            id: req.params.id,
            userId
        });
        res.json({ ok: true, ...result });
    } catch (error) {
        console.error('Error deleting CLI memory cache entry:', error);
        if (error.code === 'bad_request') return res.status(400).json({ error: error.message });
        res.status(500).json({ error: 'Failed to delete memory cache entry' });
    }
};

export const getCliMemoryCacheSharedUsers = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'] || req.query?.userId || null;
        if (!userId) return res.status(400).json({ error: 'userId is required' });
        const users = await cliMemoryCacheService.getCacheEntrySharedUsers({
            id: req.params.id,
            userId
        });
        res.json(users);
    } catch (error) {
        console.error('Error getting CLI memory cache shared users:', error);
        if (error.code === 'bad_request') return res.status(400).json({ error: error.message });
        res.status(500).json({ error: 'Failed to get shared users' });
    }
};

export const shareCliMemoryCacheEntry = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'] || req.query?.userId || null;
        if (!userId) return res.status(400).json({ error: 'userId is required' });
        const targetUserIds = req.body?.targetUserIds;
        if (!Array.isArray(targetUserIds) || targetUserIds.length === 0) {
            return res.status(400).json({ error: 'targetUserIds is required' });
        }
        const result = await cliMemoryCacheService.shareCacheEntry({
            id: req.params.id,
            sourceUserId: userId,
            targetUserIds
        });
        res.json({ ok: true, ...result });
    } catch (error) {
        console.error('Error sharing CLI memory cache entry:', error);
        if (error.code === 'bad_request') return res.status(400).json({ error: error.message });
        if (error.code === 'not_found') return res.status(404).json({ error: error.message });
        res.status(500).json({ error: 'Failed to share memory cache entry' });
    }
};

import express from 'express';
const router = express.Router();

router.post('/dspherecli/heartbeat', upsertRunnerHeartbeat);
router.get('/dspherecli/runner-status', getRunnerAgentStatus);
router.get('/dspherecli/runner-agents', listRunnerAgents);
router.post('/dspherecli/jobs/next', leaseNextRunJob);
router.get('/dspherecli/config/list', listRunnerConfigs);
router.get('/dspherecli/config', getRunnerConfig);
router.put('/dspherecli/config', upsertRunnerConfig);
router.get('/dspherecli/local-projects', getRunnerLocalProjects);
router.post('/dspherecli/local-projects', upsertRunnerLocalProject);
router.get('/dspherecli/client-configs', getRunnerClientConfigs);
router.post('/dspherecli/client-configs', upsertRunnerClientConfig);
router.get('/dspherecli/browser-extension-configs', getBrowserExtensionConfigs);
router.post('/dspherecli/browser-extension-configs', upsertBrowserExtensionConfig);
router.get('/dspherecli/channels/health', getRunnerChannelsHealth);
router.post('/dspherecli/rdtask-jobs', createRunnerRdtaskJob);
router.post('/dspherecli/rule-scan-jobs', createRunnerRuleScanJob);
router.post('/dspherecli/coding-instruction', convertRunnerRequirementToInstruction);
router.get('/dspherecli/vibe-coding-rules', getVibeCodingRulesConfig);
router.put('/dspherecli/vibe-coding-rules', upsertVibeCodingRulesConfig);
router.get('/dspherecli/vibe-code-agents', listVibeCodeAgentsHttp);
router.post('/dspherecli/vibe-code-agents', upsertVibeCodeAgentHttp);
router.delete('/dspherecli/vibe-code-agents/:id', deleteVibeCodeAgentHttp);
router.post('/dspherecli/vibe-code-agents/:id/test-connection', testVibeCodeAgentConnectionHttp);
router.post('/dspherecli/vibe-code-agents/sync-now', requestVibeCodeAgentSyncHttp);
router.get('/dspherecli/vibe-coding-global-rules', listVibeCodingGlobalRulesHttp);
router.post('/dspherecli/vibe-coding-global-rules', createVibeCodingGlobalRuleHttp);
router.put('/dspherecli/vibe-coding-global-rules/:id', updateVibeCodingGlobalRuleHttp);
router.delete('/dspherecli/vibe-coding-global-rules/:id', deleteVibeCodingGlobalRuleHttp);
router.post('/dspherecli/memory/ingest', ingestCliMemoryItems);
router.get('/dspherecli/memory/query', queryCliMemoryItems);
router.get('/dspherecli/memory/hints', queryCliMemoryHints);
router.post('/dspherecli/memory/feedback', upsertCliMemoryFeedback);
router.post('/dspherecli/memory/sync-batch', syncCliMemoryBatch);
router.get('/dspherecli/automation-runs', listCliAutomationRuns);
router.get('/dspherecli/automation-runs/:sessionId', getCliAutomationRunDetail);
router.get('/dspherecli/memory-cache', listCliMemoryCache);
router.get('/dspherecli/memory-cache/pull', pullCliMemoryCache);
router.delete('/dspherecli/memory-cache/:id', deleteCliMemoryCacheEntry);
router.get('/dspherecli/memory-cache/:id/shared-users', getCliMemoryCacheSharedUsers);
router.post('/dspherecli/memory-cache/:id/share', shareCliMemoryCacheEntry);
router.post('/dspherecli/extension-bridge/tasks', createExtensionBridgeTask);
router.get('/dspherecli/extension-bridge/tasks/:id', getExtensionBridgeTask);
router.post('/dspherecli/extension-bridge/plan', planExtensionBridgeTask);
router.post('/dspherecli/extension-bridge/tasks/claim', claimExtensionBridgeTask);
router.post('/dspherecli/extension-bridge/tasks/:id/heartbeat', heartbeatExtensionBridgeTask);
router.post('/dspherecli/extension-bridge/tasks/:id/complete', completeExtensionBridgeTask);
router.post('/dspherecli/extension-bridge/tasks/:id/cancel', cancelExtensionBridgeTask);
router.post('/dspherecli/extension-bridge/tasks/:id/fail', failExtensionBridgeTask);
router.post('/dspherecli/extension-bridge/workers/register', registerExtensionBridgeWorker);
router.post('/dspherecli/crawl-html-sessions', createCrawlHtmlSession);
router.get('/dspherecli/crawl-html-sessions/active', findActiveCrawlHtmlSession);
router.get('/dspherecli/crawl-html-sessions/:id', getCrawlHtmlSession);
router.post('/dspherecli/crawl-html-sessions/:id/pages', ingestCrawlHtmlPage);
router.get('/dspherecli/crawl-html-sessions/:id/pages/pending', getCrawlHtmlPendingPages);
router.post('/dspherecli/crawl-html-sessions/:id/log', appendCrawlHtmlSessionLog);
router.post('/dspherecli/crawl-html-sessions/:id/pages/:pageId/archived', markCrawlHtmlPageArchived);
router.post('/dspherecli/crawl-html-sessions/:id/pages/:pageId/capture-complete', markCrawlHtmlPageCaptureComplete);
router.post('/dspherecli/crawl-html-sessions/:id/stop', stopCrawlHtmlSession);
router.post('/dspherecli/browser-recordings', createBrowserWorkflowRecording);
router.get('/dspherecli/browser-recordings', listBrowserWorkflowRecordings);
router.get('/dspherecli/browser-recordings/planner-context', getBrowserRecordingsPlannerContext);
router.get('/dspherecli/browser-recordings/replay-candidate', getBrowserWorkflowReplayCandidate);
router.get('/dspherecli/browser-recordings/:id', getBrowserWorkflowRecordingById);
router.delete('/dspherecli/browser-recordings/:id', deleteBrowserWorkflowRecordingById);
router.post('/runs', createTestRun);
router.get('/runs', getTestRuns);
router.get('/runs/:id', getTestRunById);
router.get('/test-cases/:id/runs', getTestRunsByTestCaseId);
router.post('/runs/:id/complete', completeRunJob);
router.post('/runs/:id/rerun', rerunTestRun);
router.post('/runs/:id/artifacts', addRunArtifact);
router.delete('/runs/:id', deleteRunJob);
