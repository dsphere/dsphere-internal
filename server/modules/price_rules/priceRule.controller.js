import * as priceRuleService from './priceRule.service.js';
import { hasApiPermissionFromReq } from '../../config/authz.js';

const assertPriceRulesAccess = (req, res) => {
    if (!hasApiPermissionFromReq(req, 'SETTINGS', 'READ')) {
        res.status(403).json({ error: 'Forbidden: insufficient permissions for price rules' });
        return false;
    }
    return true;
};

export const getAllPriceRules = async (req, res) => {
    if (!assertPriceRulesAccess(req, res)) return;
    try {
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const rules = await priceRuleService.getAllPriceRules(tenantId);
        res.json(rules);
    } catch (error) {
        console.error(error);
        if (error?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to fetch price rules' });
    }
};

export const savePriceRules = async (req, res) => {
    if (!assertPriceRulesAccess(req, res)) return;
    const userId = '0'; // Default system ID or from auth if available
    const userName = req.headers['x-user-name'] || 'System';
    const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;

    try {
        if (!tenantId) {
            return res.status(403).json({ error: 'Tenant context is required' });
        }
        const result = await priceRuleService.savePriceRules(req.body, userId, userName, tenantId);
        res.json(result);
    } catch (error) {
        console.error(error);
        if (error?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to save price rules' });
    }
};
