/**
 * iteration_deploy controller
 * Handles HTTP request/response for deploy endpoints.
 * Tenant support: tenantId filter via req.auth.tenantId
 * REST API routes:
 *   router.get('/deploy/environments', getEnvironments)                  // req.auth
 *   router.get('/deploy/approvers', getApprovers)                        // req.auth
 *   router.get('/deploy/applications', getApplications)                  // req.auth
 *   router.post('/deploy/trigger', triggerDeploy)                         // req.auth, tenantId: req
 *   router.get('/deploy/status/:id', getDeployStatus)                    // req.auth, tenantId filter
 *   router.put('/deploy/status/:id', updateDeployStatus)                 // req.auth, tenantId: req
 *   router.delete('/deploy/status/:id', cancelDeployment)                 // req.auth, tenantId filter
 *   router.post('/deploy/confirm/:id', confirmComplete)                   // req.auth, tenantId: req
 *   router.get('/deploy/iterations/:iterationId', getIterationDeployments) // req.auth, tenantId filter
 *   router.get('/deploy/iterations/:iterationId/latest', getLatestDeployment) // req.auth, tenantId filter
 */
import * as deployService from './iterationDeploy.service.js';
import { safeDecodeIdentityHeader } from '../../utils/safeDecodeIdentityHeader.js';

const EXTERNAL_API_BASE = process.env.EXTERNAL_DEPLOY_API_BASE_URL;
const DEPLOY_ENABLED = String(process.env.DEPLOY_INTEGRATION_ENABLED || 'true').toLowerCase() !== 'false';
const XINGTIAN_FRONTEND_URL = process.env.XINGTIAN_FRONTEND_URL || '';

const getTenantId = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

const _ensureAuthorized = (req, res, next) => {
    const userId = req.headers['x-user-id'];
    if (!userId) {
        return res.status(401).json({ error: 'Unauthorized: missing user identification' });
    }
    next();
};

function ensureDeployEnabled(req, res, next) {
    if (!DEPLOY_ENABLED || !EXTERNAL_API_BASE) {
        return res.status(503).json({
            code: 'DEPLOY_INTEGRATION_DISABLED',
            message: '发布集成未启用',
        });
    }
    next();
}

export const getEnvironments = async (req, res) => {
    try {
        if (!req.auth && !req.headers['x-user-id']) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        const includePre = req.query.includePre === 'true';
        const data = await deployService.getEnvironments({ includePre });
        res.json(data);
    } catch (error) {
        console.error('Error fetching deploy environments:', error);
        const status = error.statusCode >= 400 ? error.statusCode : 502;
        res.status(status).json({
            error: error.message || '外部发布系统暂时不可用，请稍后重试',
        });
    }
};

export const getApprovers = async (req, res) => {
    try {
        if (!req.auth && !req.headers['x-user-id']) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        const data = await deployService.getApprovers();
        res.json(data);
    } catch (error) {
        console.error('Error fetching deploy approvers:', error);
        const status = error.statusCode >= 400 ? error.statusCode : 502;
        res.status(status).json({
            error: error.message || '外部发布系统暂时不可用，请稍后重试',
        });
    }
};

export const getApplications = async (req, res) => {
    try {
        if (!req.auth && !req.headers['x-user-id']) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        const environment = req.query.environment;
        if (!environment) {
            return res.status(400).json({ error: 'environment query parameter is required' });
        }
        const data = await deployService.getApplications(environment);
        res.json(data);
    } catch (error) {
        console.error('Error fetching deploy applications:', error);
        const status = error.statusCode >= 400 ? error.statusCode : 502;
        res.status(status).json({
            error: error.message || '外部发布系统暂时不可用，请稍后重试',
        });
    }
};

export const triggerDeploy = async (req, res) => {
    try {
        const tenantId = getTenantId(req);
        const { iterationId, environment, applications, application, deployMethod, branch, approverId, applyReason } = req.body || {};
        if (!iterationId || !environment) {
            return res.status(400).json({
                error: 'iterationId and environment are required',
            });
        }

        const appList = Array.isArray(applications) && applications.length > 0
            ? applications
            : application
                ? [{ application, deployMethod, branch }]
                : [];

        if (appList.length === 0) {
            return res.status(400).json({
                error: 'At least one application is required',
            });
        }

        const userId = req.headers['x-user-id'];
        if (!userId) {
            return res.status(401).json({ error: 'Unauthorized: missing user identification' });
        }
        const userName = req.headers['x-user-name']
            ? (safeDecodeIdentityHeader(req.headers['x-user-name']).trim() || 'Unknown')
            : 'Unknown';

        const results = [];
        for (const app of appList) {
            const deployment = await deployService.triggerIterationDeploy(
                iterationId,
                environment,
                app.application,
                userId,
                userName,
                { deployMethod: app.deployMethod, branch: app.branch, approverId, applyReason },
                tenantId
            );
            results.push(deployment);
        }

        const first = results[0];
        res.status(201).json({
            id: first.id,
            iterationId: first.iterationId,
            environment: first.environment,
            application: first.application,
            externalJobId: first.externalJobId,
            monitorUrl: first.monitorUrl || XINGTIAN_FRONTEND_URL,
            status: first.status,
            triggeredAt: first.triggeredAt,
            deployments: results.map((d) => ({
                id: d.id,
                application: d.application,
                externalJobId: d.externalJobId,
                monitorUrl: d.monitorUrl,
                status: d.status,
            })),
        });
    } catch (error) {
        if (error.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: error.message });
        }
        if (error.code === 'DEPLOYMENT_IN_PROGRESS') {
            return res.status(409).json({
                code: error.code,
                message: error.message,
            });
        }
        if (error.code === 'NOT_FOUND') {
            return res.status(404).json({ error: error.message || 'Iteration not found' });
        }
        console.error('Error triggering deploy:', error);
        const status = error.statusCode >= 400 ? error.statusCode : 500;
        res.status(status).json({
            error: error.message || 'Failed to trigger deployment',
        });
    }
};

export const getDeployStatus = async (req, res) => {
    try {
        const tenantId = getTenantId(req);
        const { id } = req.params;
        const deployment = await deployService.checkDeployStatus(id, tenantId);
        if (!deployment) {
            return res.status(404).json({ error: 'Deployment not found' });
        }
        res.json({
            id: deployment.id,
            status: deployment.status,
            message: null,
            monitorUrl: deployment.monitorUrl || XINGTIAN_FRONTEND_URL,
        });
    } catch (error) {
        if (error.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: error.message });
        }
        console.error('Error fetching deploy status:', error);
        res.status(500).json({ error: 'Failed to fetch deployment status' });
    }
};

export const confirmComplete = async (req, res) => {
    try {
        const tenantId = getTenantId(req);
        const { id } = req.params;
        const userId = req.headers['x-user-id'];
        if (!userId) {
            return res.status(401).json({ error: 'Unauthorized: missing user identification' });
        }
        const userName = req.headers['x-user-name']
            ? (safeDecodeIdentityHeader(req.headers['x-user-name']).trim() || 'Unknown')
            : 'Unknown';

        const result = await deployService.confirmComplete(id, userId, userName, tenantId);
        res.json(result);
    } catch (error) {
        if (error.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: error.message });
        }
        if (error.code === 'NOT_FOUND') {
            return res.status(404).json({ error: 'Deployment not found' });
        }
        console.error('Error confirming deploy complete:', error);
        res.status(500).json({ error: 'Failed to confirm deployment complete' });
    }
};

export const getIterationDeployments = async (req, res) => {
    try {
        const tenantId = getTenantId(req);
        const { iterationId } = req.params;
        const deployments = await deployService.getDeploymentsByIteration(iterationId, tenantId);
        const monitorUrl = (deployments.length > 0 ? deployments[0].monitorUrl : '') || XINGTIAN_FRONTEND_URL;
        res.json({
            iterationId,
            monitorUrl,
            deployments: deployments.map((d) => ({
                id: d.id,
                application: d.application,
                environment: d.environment,
                externalJobId: d.externalJobId,
                status: d.status,
                triggeredAt: d.triggeredAt,
                completedAt: d.completedAt,
            })),
        });
    } catch (error) {
        if (error.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: error.message });
        }
        console.error('Error fetching iteration deployments:', error);
        res.status(500).json({ error: 'Failed to fetch deployments' });
    }
};

export const getLatestDeployment = async (req, res) => {
    try {
        const tenantId = getTenantId(req);
        const { iterationId } = req.params;
        const deployment = await deployService.getLatestDeployment(iterationId, tenantId);
        if (!deployment) {
            return res.status(404).json({ error: 'No deployment found for this iteration' });
        }
        res.json({
            id: deployment.id,
            iterationId: deployment.iterationId,
            environment: deployment.environment,
            application: deployment.application,
            monitorUrl: deployment.monitorUrl,
            status: deployment.status,
            triggeredAt: deployment.triggeredAt,
            completedAt: deployment.completedAt,
        });
    } catch (error) {
        if (error.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: error.message });
        }
        console.error('Error fetching latest deployment:', error);
        res.status(500).json({ error: 'Failed to fetch latest deployment' });
    }
};

export { ensureDeployEnabled };
