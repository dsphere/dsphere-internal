/**
 * iteration_deploy module service
 * External deploy adapter, DB operations, and orchestration for iteration deployments.
 */
import { v4 as uuidv4 } from 'uuid';
import prisma from '../../utils/prisma.js';
import { logAction } from '../../auditService.js';
import { getIterationById } from '../rd_projects/productIteration.service.js';
import { updateRelease } from '../release_history/releaseHistory.service.js';

const EXTERNAL_API_BASE = process.env.EXTERNAL_DEPLOY_API_BASE_URL;
const XINGTIAN_API_TOKEN = process.env.XINGTIAN_API_TOKEN || process.env.EXTERNAL_DEPLOY_API_TOKEN;
const XINGTIAN_FRONTEND_URL = process.env.XINGTIAN_FRONTEND_URL || '';

const XINGTIAN_STATUS_MAP = {
    RUNNING: 'deploying',
    SUCCESS: 'success',
    FAILED: 'failed',
    INTERRUPTED: 'failed',
};

const assertTenantId = (tenantId) => {
    const normalized = String(tenantId || '').trim();
    if (!normalized) {
        const err = new Error('Tenant context is required');
        err.code = 'TENANT_REQUIRED';
        throw err;
    }
    return normalized;
};

// --- External Deploy Adapter (xingtian OpenAPI) ---

function buildHeaders() {
    const headers = { 'Content-Type': 'application/json' };
    if (XINGTIAN_API_TOKEN) {
        headers['XT-API-TOKEN'] = XINGTIAN_API_TOKEN;
    }
    return headers;
}

async function externalFetch(path, options = {}) {
    if (!EXTERNAL_API_BASE) {
        throw new Error('EXTERNAL_DEPLOY_API_BASE_URL is not configured');
    }
    const url = `${EXTERNAL_API_BASE.replace(/\/$/, '')}${path}`;
    const res = await fetch(url, {
        ...options,
        headers: { ...buildHeaders(), ...options.headers },
    });
    if (!res.ok) {
        const text = await res.text();
        let message = `External deploy API error: ${res.status} ${res.statusText}`;
        try {
            const json = JSON.parse(text);
            if (json.message || json.errorMessage) message = json.errorMessage || json.message;
        } catch {
            if (text) message = text.slice(0, 200);
        }
        const err = new Error(message);
        err.statusCode = res.status;
        throw err;
    }
    const text = await res.text().catch(() => '{}');
    const safeText = text.replace(/(:\s*)(\d{16,})(\s*[,}\]])/g, '$1"$2"$3');
    let json;
    try { json = JSON.parse(safeText); } catch { json = {}; }
    if (typeof json === 'object' && json !== null && 'success' in json) {
        if (json.success === false) {
            const err = new Error(json.errorMessage || `External API error: ${json.errorCode || 'UNKNOWN'}`);
            err.statusCode = 400;
            err.code = json.errorCode;
            throw err;
        }
        return json.data !== undefined ? json.data : json;
    }
    return json;
}

const DEFAULT_ENV_TYPES = new Set(['PROD']);
const EXTENDED_ENV_TYPES = new Set(['PRE', 'PROD']);

export async function getEnvironments({ includePre = false } = {}) {
    const allowed = includePre ? EXTENDED_ENV_TYPES : DEFAULT_ENV_TYPES;
    const list = await externalFetch('/environments');
    return (Array.isArray(list) ? list : [])
        .filter(env => allowed.has(env.envType))
        .map(env => ({
            id: env.env,
            name: env.name,
            envType: env.envType,
        }));
}

export async function getApprovers() {
    const list = await externalFetch('/users/approvers');
    return (Array.isArray(list) ? list : []).map(user => ({
        id: user.id,
        name: user.name,
        account: user.account,
    }));
}

export async function getApplications(environment) {
    if (!environment) return [];
    const env = encodeURIComponent(environment);
    const list = await externalFetch(`/environments/${env}/applications`);
    return (Array.isArray(list) ? list : []).map(app => ({
        id: app.appId,
        name: app.appName,
        deployMethod: app.deployMethod || app.appType || 'image',
    }));
}

export async function triggerDeployExternal(iterationId, iterationName, environment, application, options = {}) {
    const body = {
        env: environment,
        appId: application,
        iterationId,
        iterationName: iterationName || iterationId,
    };
    if (options.deployMethod) body.deployMethod = options.deployMethod;
    if (options.branch) body.branch = options.branch;
    if (options.approverId) body.approverId = options.approverId;
    if (options.applyReason) body.applyReason = options.applyReason;
    const result = await externalFetch('/deploy/trigger', {
        method: 'POST',
        body: JSON.stringify(body),
    });
    return {
        jobId: result.recordId ? String(result.recordId) : null,
        monitorUrl: XINGTIAN_FRONTEND_URL || null,
        status: XINGTIAN_STATUS_MAP[result.status] || 'deploying',
    };
}

export async function getExternalDeployStatus(externalJobId) {
    if (!externalJobId) return { status: 'unknown', message: 'No external job ID' };
    const result = await externalFetch(`/deploy/record/${encodeURIComponent(externalJobId)}/status`);
    return {
        status: XINGTIAN_STATUS_MAP[result.status] || 'deploying',
        message: result.message || (result.version ? `Version: ${result.version}` : null),
    };
}

// --- DB Operations ---

function formatDeployment(row) {
    const r = row ?? {};
    return {
        id: r.id,
        iterationId: r.iteration_id,
        environment: r.environment,
        application: r.application,
        externalJobId: r.external_job_id,
        monitorUrl: r.monitor_url,
        status: r.status,
        triggeredBy: r.triggered_by,
        triggeredByName: r.triggered_by_name,
        triggeredAt: r.triggered_at,
        completedAt: r.completed_at,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
    };
}

export async function createDeployment(data) {
    const tenantId = assertTenantId(data.tenantId);
    const id = uuidv4();
    const now = new Date();
    await prisma.iteration_deployments.create({
        data: {
            id,
            tenant_id: tenantId,
            iteration_id: data.iterationId,
            environment: data.environment,
            application: data.application,
            external_job_id: data.externalJobId ?? null,
            monitor_url: data.monitorUrl ?? null,
            status: data.status ?? 'pending',
            triggered_by: data.triggeredBy ?? null,
            triggered_by_name: data.triggeredByName ?? null,
            triggered_at: data.triggeredAt ?? now,
            completed_at: data.completedAt ?? null,
            created_at: now,
            updated_at: now,
        },
    });
    return getDeploymentById(id, tenantId);
}

export async function getDeploymentById(id, tenantId) {
    const normalizedTenantId = assertTenantId(tenantId);
    const row = await prisma.iteration_deployments.findFirst({
        where: { id, tenant_id: normalizedTenantId },
    });
    return row ? formatDeployment(row) : null;
}

export async function getDeploymentsByIteration(iterationId, tenantId) {
    const normalizedTenantId = assertTenantId(tenantId);
    const latest = await prisma.iteration_deployments.findFirst({
        where: { iteration_id: iterationId, tenant_id: normalizedTenantId },
        orderBy: { created_at: 'desc' },
    });
    if (!latest) return [];
    const batchRows = await prisma.iteration_deployments.findMany({
        where: {
            iteration_id: iterationId,
            tenant_id: normalizedTenantId,
            triggered_at: latest.triggered_at,
        },
        orderBy: { created_at: 'asc' },
    });
    return batchRows.map(formatDeployment);
}

export async function getLatestDeployment(iterationId, tenantId) {
    const normalizedTenantId = assertTenantId(tenantId);
    const rows = await prisma.iteration_deployments.findMany({
        where: { iteration_id: iterationId, tenant_id: normalizedTenantId },
        orderBy: { created_at: 'desc' },
        take: 1,
    });
    return rows.length > 0 ? formatDeployment(rows[0]) : null;
}

export async function updateDeploymentStatus(id, status, completedAt = null, tenantId) {
    const normalizedTenantId = assertTenantId(tenantId);
    const updateData = { status, updated_at: new Date() };
    if (completedAt !== undefined) {
        updateData.completed_at = completedAt;
    }
    await prisma.iteration_deployments.updateMany({
        where: { id, tenant_id: normalizedTenantId },
        data: updateData,
    });
    return getDeploymentById(id, normalizedTenantId);
}

export async function getActiveDeployments(iterationId, tenantId) {
    const normalizedTenantId = assertTenantId(tenantId);
    return prisma.iteration_deployments.findMany({
        where: {
            iteration_id: iterationId,
            tenant_id: normalizedTenantId,
            status: { in: ['pending', 'deploying'] },
        },
    });
}

export async function hasActiveDeployment(iterationId, tenantId) {
    const rows = await getActiveDeployments(iterationId, tenantId);
    return rows.length > 0;
}

/**
 * Re-check external status for all active deployments of an iteration.
 * Resolves stale records whose external pipeline has already finished.
 * Returns true if any deployment is still genuinely active after reconciliation.
 */
async function reconcileActiveDeployments(iterationId, tenantId) {
    const normalizedTenantId = assertTenantId(tenantId);
    const activeRows = await getActiveDeployments(iterationId, normalizedTenantId);
    if (activeRows.length === 0) return false;

    for (const row of activeRows) {
        const deployment = formatDeployment(row);
        if (!deployment.externalJobId) continue;
        try {
            const ext = await getExternalDeployStatus(deployment.externalJobId);
            const status = ext.status ?? deployment.status;
            if (status === 'success' || status === 'failed') {
                await updateDeploymentStatus(deployment.id, status, new Date(), normalizedTenantId);
                if (status === 'success') {
                    await prisma.$executeRaw`
                        UPDATE product_iterations
                        SET status = 'Published', updated_at = NOW()
                        WHERE id = ${iterationId}
                          AND tenant_id = ${normalizedTenantId}
                    `;
                } else {
                    await prisma.$executeRaw`
                        UPDATE product_iterations
                        SET status = 'PendingRelease', updated_at = NOW()
                        WHERE id = ${iterationId}
                          AND tenant_id = ${normalizedTenantId}
                    `;
                }
                console.log(`Reconciled stale deployment ${deployment.id}: ${deployment.status} → ${status}`);
            }
        } catch (e) {
            const isNotFound = e.statusCode === 404 ||
                (e.message && e.message.includes('没有查询到对应的部署记录'));
            if (!isNotFound) {
                console.error(`Failed to reconcile deployment ${deployment.id}:`, e.message);
            }
        }
    }

    const stillActive = await getActiveDeployments(iterationId, normalizedTenantId);
    return stillActive.length > 0;
}

// --- Orchestration ---

export async function triggerIterationDeploy(iterationId, environment, application, userId, userName, options = {}, tenantId) {
    const normalizedTenantId = assertTenantId(tenantId);
    const hasActive = await hasActiveDeployment(iterationId, normalizedTenantId);
    if (hasActive) {
        const stillBlocked = await reconcileActiveDeployments(iterationId, normalizedTenantId);
        if (stillBlocked) {
            const err = new Error('DEPLOYMENT_IN_PROGRESS');
            err.code = 'DEPLOYMENT_IN_PROGRESS';
            err.message = '该迭代已有进行中的部署，请等待完成或取消后再试';
            throw err;
        }
    }

    const iteration = await getIterationById(iterationId, normalizedTenantId);
    if (!iteration) {
        const err = new Error('Iteration not found');
        err.code = 'NOT_FOUND';
        throw err;
    }

    const iterationName = iteration.name || iterationId;

    let externalResult;
    try {
        externalResult = await triggerDeployExternal(iterationId, iterationName, environment, application, options);
    } catch (e) {
        console.error('External deploy API trigger failed:', e);

        const err = new Error(
            e.message || '外部发布系统暂时不可用，请稍后重试'
        );
        err.code = e.statusCode >= 500 ? 'EXTERNAL_UNAVAILABLE' : 'EXTERNAL_ERROR';
        err.statusCode = e.statusCode >= 400 ? e.statusCode : 502;
        throw err;
    }

    const jobId = externalResult.jobId ?? externalResult.job_id ?? null;
    const monitorUrl = externalResult.monitorUrl ?? externalResult.monitor_url ?? null;
    const extStatus = externalResult.status ?? 'deploying';

    const deployStatus = extStatus === 'success' ? 'success' : extStatus === 'failed' ? 'failed' : 'deploying';

    const deployment = await createDeployment({
        iterationId,
        environment,
        application,
        externalJobId: jobId,
        monitorUrl,
        status: deployStatus,
        triggeredBy: userId ? parseInt(userId, 10) : null,
        triggeredByName: userName ?? null,
        triggeredAt: new Date(),
        tenantId: normalizedTenantId,
    });

    if (deployStatus === 'deploying') {
        await prisma.$executeRaw`
            UPDATE product_iterations
            SET status = 'Deploying', updated_at = NOW()
            WHERE id = ${iterationId}
              AND tenant_id = ${normalizedTenantId}
        `;
    } else if (deployStatus === 'failed') {
        await prisma.$executeRaw`
            UPDATE product_iterations
            SET status = 'PendingRelease', updated_at = NOW()
            WHERE id = ${iterationId}
              AND tenant_id = ${normalizedTenantId}
        `;
    }

    await logAction(
        userId ?? '0',
        userName ?? 'System',
        'TRIGGER_DEPLOY',
        'IterationDeployment',
        deployment.id,
        { iterationId, environment, application }
    );

    return deployment;
}

export async function checkDeployStatus(deploymentId, tenantId) {
    const normalizedTenantId = assertTenantId(tenantId);
    const deployment = await getDeploymentById(deploymentId, normalizedTenantId);
    if (!deployment) return null;

    if (deployment.status !== 'pending' && deployment.status !== 'deploying') {
        return deployment;
    }

    const externalJobId = deployment.externalJobId;
    if (!externalJobId) return deployment;

    try {
        const ext = await getExternalDeployStatus(externalJobId);
        const status = ext.status ?? deployment.status;
        const completedAt = (status === 'success' || status === 'failed') ? new Date() : null;
        await updateDeploymentStatus(deploymentId, status, completedAt, normalizedTenantId);

        if (status === 'success') {
            await prisma.$executeRaw`
                UPDATE product_iterations
                SET status = 'Published', updated_at = NOW()
                WHERE id = ${deployment.iterationId}
                  AND tenant_id = ${normalizedTenantId}
            `;

            const releases = await prisma.release_history.findMany({
                where: { iteration_id: deployment.iterationId, tenant_id: normalizedTenantId },
            });
            for (const r of releases) {
                try {
                    await updateRelease(r.id, { status: 'released' });
                } catch (e) {
                    console.error('Failed to sync release_history status:', e);
                }
            }

            await logAction(
                '0', 'System',
                'DEPLOY_SUCCESS_POLLED',
                'IterationDeployment',
                deploymentId,
                { iterationId: deployment.iterationId }
            );
        } else if (status === 'failed') {
            await prisma.$executeRaw`
                UPDATE product_iterations
                SET status = 'PendingRelease', updated_at = NOW()
                WHERE id = ${deployment.iterationId}
                  AND tenant_id = ${normalizedTenantId}
            `;
        }

        return getDeploymentById(deploymentId, normalizedTenantId);
    } catch (e) {
        const isNotFound = e.statusCode === 404 ||
            (e.message && e.message.includes('没有查询到对应的部署记录'));
        if (isNotFound) {
            // Pipeline not yet created — deployment is likely awaiting approval
            return deployment;
        }
        console.error('External deploy status check failed:', e);
        return deployment;
    }
}

export async function confirmComplete(deploymentId, userId, userName, tenantId) {
    const normalizedTenantId = assertTenantId(tenantId);
    const deployment = await getDeploymentById(deploymentId, normalizedTenantId);
    if (!deployment) {
        const err = new Error('Deployment not found');
        err.code = 'NOT_FOUND';
        throw err;
    }

    const iterationId = deployment.iterationId;
    const now = new Date();

    await updateDeploymentStatus(deploymentId, 'success', now, normalizedTenantId);

    await prisma.$executeRaw`
        UPDATE product_iterations
        SET status = 'Published', updated_at = ${now}
        WHERE id = ${iterationId}
          AND tenant_id = ${normalizedTenantId}
    `;

    const releases = await prisma.release_history.findMany({
        where: { iteration_id: iterationId, tenant_id: normalizedTenantId },
    });
    for (const r of releases) {
        try {
            await updateRelease(r.id, { status: 'released' });
        } catch (e) {
            console.error('Failed to sync release_history status:', e);
        }
    }

    await logAction(
        userId ?? '0',
        userName ?? 'System',
        'CONFIRM_DEPLOY_COMPLETE',
        'IterationDeployment',
        deploymentId,
        { iterationId }
    );

    return { success: true, iterationStatus: 'Published' };
}
