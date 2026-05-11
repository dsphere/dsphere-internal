import { v4 as uuidv4 } from 'uuid';
import llmGatewayService from './llmGateway.service.js';
import { hasApiPermissionFromReq } from '../../config/authz.js';
import { gatewayConfigService } from './gatewayConfig.service.js';

const tenantIdFromReq = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;
const userIdFromReq = (req) => req.auth?.userId || req.headers['x-user-id'] || req.user?.id || null;
const ensureSettingsPermission = (req, res, verb = 'READ') => {
    if (hasApiPermissionFromReq(req, 'SETTINGS', verb)) return true;
    const actionLabel = String(verb || 'READ').toLowerCase();
    res.status(403).json({ error: `Access denied. Settings ${actionLabel} permission required.` });
    return false;
};

class LLMGatewayController {
    async invoke(req, res) {
        try {
            if (!ensureSettingsPermission(req, res, 'EDIT')) return;
            const tenantId = tenantIdFromReq(req);
            const userId = userIdFromReq(req);
            const requestId = req.headers['x-request-id'] || uuidv4();

            if (!tenantId) {
                return res.status(400).json({ error: 'Tenant context is required' });
            }

            const { model, messages, prompt, temperature, max_tokens, tools, tool_choice, operation, moduleKey } = req.body;

            if (!messages && !prompt) {
                return res.status(400).json({ error: 'Either messages or prompt is required' });
            }

            const result = await llmGatewayService.invoke({
                model,
                messages,
                prompt,
                temperature,
                max_tokens,
                tools,
                tool_choice,
                metadata: {
                    tenantId,
                    userId,
                    requestId,
                    operation: operation || 'api_invoke',
                    moduleKey: moduleKey || null,
                },
            });

            res.json(result);
        } catch (error) {
            console.error('LLM Gateway invoke error:', error);
            
            if (error.code === 'TENANT_REQUIRED') {
                return res.status(403).json({ error: error.message });
            }
            if (error.code === 'POLICY_BLOCKED') {
                return res.status(403).json({ 
                    error: error.message, 
                    code: 'POLICY_BLOCKED',
                    policyId: error.policyId 
                });
            }
            if (error.code === 'RATE_LIMITED') {
                return res.status(429).json({ error: error.message, code: 'RATE_LIMITED' });
            }
            if (error.code === 'GATEWAY_DISABLED') {
                return res.status(503).json({ error: error.message, code: 'GATEWAY_DISABLED' });
            }
            if (error.code === 'DLP_BLOCKED') {
                return res.status(403).json({ 
                    error: error.message, 
                    code: 'DLP_BLOCKED',
                    findings: error.findings 
                });
            }
            if (error.code === 'ADAPTER_NOT_FOUND') {
                return res.status(400).json({ error: error.message });
            }
            if (error.code === 'VALIDATION_ERROR') {
                return res.status(400).json({ error: error.message, code: 'VALIDATION_ERROR' });
            }
            
            res.status(500).json({ error: 'Failed to process LLM request' });
        }
    }

    async invokeStream(req, res) {
        try {
            if (!ensureSettingsPermission(req, res, 'EDIT')) return;
            const tenantId = tenantIdFromReq(req);
            const userId = userIdFromReq(req);
            const requestId = req.headers['x-request-id'] || uuidv4();

            if (!tenantId) {
                return res.status(400).json({ error: 'Tenant context is required' });
            }

            const { model, messages, prompt, temperature, max_tokens, tools, tool_choice, operation, moduleKey } = req.body;

            res.setHeader('Content-Type', 'text/event-stream');
            res.setHeader('Cache-Control', 'no-cache');
            res.setHeader('Connection', 'keep-alive');
            res.setHeader('X-Request-Id', requestId);

            const stream = llmGatewayService.invokeStream({
                model,
                messages,
                prompt,
                temperature,
                max_tokens,
                tools,
                tool_choice,
                stream: true,
                metadata: {
                    tenantId,
                    userId,
                    requestId,
                    operation: operation || 'api_stream',
                    moduleKey: moduleKey || null,
                },
            });

            for await (const chunk of stream) {
                res.write(`data: ${JSON.stringify(chunk)}\n\n`);
            }

            res.write('data: [DONE]\n\n');
            res.end();
        } catch (error) {
            console.error('LLM Gateway stream error:', error);
            
            if (!res.headersSent) {
                if (error.code === 'POLICY_BLOCKED' || error.code === 'DLP_BLOCKED') {
                    return res.status(403).json({ 
                        error: error.message, 
                        code: error.code 
                    });
                }
                if (error.code === 'RATE_LIMITED') {
                    return res.status(429).json({ error: error.message, code: error.code });
                }
                if (error.code === 'GATEWAY_DISABLED') {
                    return res.status(503).json({ error: error.message, code: error.code });
                }
                if (error.code === 'VALIDATION_ERROR') {
                    return res.status(400).json({ error: error.message, code: error.code });
                }
                return res.status(500).json({ error: 'Failed to process LLM stream request' });
            }
            
            res.write(`data: ${JSON.stringify({ error: error.message, code: error.code })}\n\n`);
            res.end();
        }
    }

    async getStatus(req, res) {
        try {
            const tenantId = tenantIdFromReq(req);
            const config = tenantId ? await gatewayConfigService.get(tenantId) : null;
            res.json({
                status: 'ok',
                enabled: config ? config.enabled : process.env.LLM_GATEWAY_ENABLED === 'true',
                dlpEnabled: config ? config.dlpEnabled : process.env.LLM_GATEWAY_DLP_ENABLED === 'true',
                timestamp: new Date().toISOString(),
            });
        } catch (error) {
            console.error('LLM Gateway status error:', error);
            res.status(500).json({ error: 'Failed to get gateway status' });
        }
    }

    async getConfig(req, res) {
        try {
            if (!ensureSettingsPermission(req, res, 'READ')) return;
            const tenantId = tenantIdFromReq(req);
            if (!tenantId) {
                return res.status(400).json({ error: 'Tenant context is required' });
            }
            const config = await gatewayConfigService.get(tenantId);
            return res.json(config);
        } catch (error) {
            console.error('LLM Gateway getConfig error:', error);
            if (error.code === 'TENANT_REQUIRED') {
                return res.status(403).json({ error: error.message });
            }
            return res.status(500).json({ error: 'Failed to load LLM gateway config' });
        }
    }

    async updateConfig(req, res) {
        try {
            if (!ensureSettingsPermission(req, res, 'EDIT')) return;
            const tenantId = tenantIdFromReq(req);
            const userId = userIdFromReq(req);
            if (!tenantId) {
                return res.status(400).json({ error: 'Tenant context is required' });
            }
            const config = await gatewayConfigService.update(tenantId, req.body || {}, userId);
            return res.json(config);
        } catch (error) {
            console.error('LLM Gateway updateConfig error:', error);
            if (error.code === 'TENANT_REQUIRED') {
                return res.status(403).json({ error: error.message });
            }
            return res.status(500).json({ error: 'Failed to update LLM gateway config' });
        }
    }
}

export default new LLMGatewayController();
