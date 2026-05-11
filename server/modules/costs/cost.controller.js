import * as costService from './cost.service.js';
import * as aliyunBillingService from './aliyunBilling.service.js';
import * as aliyunBalanceAlertService from './aliyunBalanceAlert.service.js';
import { reportErrorToSystemLog } from '../../utils/reportErrorToSystemLog.js';

const getTenantId = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

export const getCustomersWithCredentials = async (req, res) => {
    try {
        const tenantId = getTenantId(req);
        const list = await costService.getCustomerIdsWithCredentials(tenantId);
        res.json(list);
    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error(error);
        res.status(500).json({ error: 'Failed to fetch customers with credentials' });
    }
};

export const getCredentials = async (req, res) => {
    try {
        const tenantId = getTenantId(req);
        const { customerId } = req.params;
        await costService.ensureCustomerInTenant(customerId, tenantId);
        const credentials = await costService.getCredentials(customerId, tenantId);
        // Map the result to match the expected output format (camelCase keys)
        // Prisma returns snake_case or whatever matches schema model field names
        // But the original SQL query aliased fields: customer_id as customerId, access_key_id as accessKeyId, created_at as createdAt
        // So we need to map them back.
        const mappedCredentials = credentials.map(c => ({
            id: c.id,
            customerId: c.customer_id,
            provider: c.provider,
            accessKeyId: c.access_key_id,
            region: c.region,
            remark: c.remark,
            createdAt: c.created_at
        }));
        res.json(mappedCredentials);
    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error(error);
        res.status(500).json({ error: 'Failed to fetch credentials' });
    }
};

export const saveCredential = async (req, res) => {
    try {
        const tenantId = getTenantId(req);
        const { customerId } = req.params;
        // In a real app, userId and userName would come from the authenticated user
        // For now, we'll mock or extract if available, but the original code didn't have auth middleware visible in the route file
        // We'll pass 'System' or similar if not available
        const userId = req.user ? req.user.id : '0'; 
        const userName = req.user ? req.user.username : 'System';

        await costService.ensureCustomerInTenant(customerId, tenantId);
        await costService.saveCredential(customerId, req.body, userId, userName, tenantId);
        res.json({ success: true });
    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error(error);
        if (error.message === 'Missing required fields') {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to save credential' });
    }
};

export const deleteCredential = async (req, res) => {
    try {
        const tenantId = getTenantId(req);
        const { customerId, credentialId } = req.params;
        const userId = req.user ? req.user.id : '0';
        const userName = req.user ? req.user.username : 'System';

        await costService.ensureCustomerInTenant(customerId, tenantId);
        await costService.deleteCredential(customerId, credentialId, userId, userName, tenantId);
        res.json({ success: true });
    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error(error);
        if (error.message === 'Credential not found') {
            return res.status(404).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to delete credential' });
    }
};

export const getCostAnalytics = async (req, res) => {
    try {
        const tenantId = getTenantId(req);
        const { customerId } = req.params;
        await costService.ensureCustomerInTenant(customerId, tenantId);
        const analytics = await costService.getCostAnalytics(customerId, req.query, tenantId);
        res.json(analytics);
    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error(error);
        res.status(500).json({ error: 'Failed to fetch cost analytics' });
    }
};

export const importCosts = async (req, res) => {
    try {
        const tenantId = getTenantId(req);
        const { customerId } = req.params;
        // Mock user
        const userId = req.user ? req.user.id : '0';
        const userName = req.user ? req.user.username : 'System';

        await costService.ensureCustomerInTenant(customerId, tenantId);
        const result = await costService.importCosts(customerId, req.body, userId, userName, tenantId);
        res.json(result);
    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error("Import failed", error);
        if (error.message === 'No items to import') {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: 'Import failed' });
    }
};

const handleAliyunBillingError = (req, res, error, fallbackMessage) => {
    reportErrorToSystemLog(error, req);
    console.error(fallbackMessage, error);
    const statusCode = error.statusCode || error.response?.status || 500;
    res.status(statusCode).json({
        error: error.message || fallbackMessage
    });
};

export const getAliyunBalance = async (req, res) => {
    try {
        const tenantId = getTenantId(req);
        await costService.ensureCustomerInTenant(req.params.customerId, tenantId);
        const data = await aliyunBillingService.getAliyunBalance(req.params.customerId, req.query);
        res.json(data);
    } catch (error) {
        handleAliyunBillingError(req, res, error, 'Failed to fetch Aliyun balance');
    }
};

export const getAliyunPackages = async (req, res) => {
    try {
        const tenantId = getTenantId(req);
        await costService.ensureCustomerInTenant(req.params.customerId, tenantId);
        const data = await aliyunBillingService.getAliyunPackages(req.params.customerId, req.query);
        res.json(data);
    } catch (error) {
        handleAliyunBillingError(req, res, error, 'Failed to fetch Aliyun packages');
    }
};

export const getAliyunPackageStats = async (req, res) => {
    try {
        const tenantId = getTenantId(req);
        await costService.ensureCustomerInTenant(req.params.customerId, tenantId);
        const data = await aliyunBillingService.getAliyunPackageStats(req.params.customerId, req.query);
        res.json(data);
    } catch (error) {
        handleAliyunBillingError(req, res, error, 'Failed to fetch Aliyun package stats');
    }
};

export const getAliyunPackageDetail = async (req, res) => {
    try {
        const tenantId = getTenantId(req);
        await costService.ensureCustomerInTenant(req.params.customerId, tenantId);
        const data = await aliyunBillingService.getAliyunPackageDetail(req.params.customerId, req.params.instanceId);
        res.json(data);
    } catch (error) {
        handleAliyunBillingError(req, res, error, 'Failed to fetch Aliyun package detail');
    }
};

export const getAliyunPackageUsage = async (req, res) => {
    try {
        const tenantId = getTenantId(req);
        await costService.ensureCustomerInTenant(req.params.customerId, tenantId);
        const data = await aliyunBillingService.getAliyunPackageUsage(req.params.customerId, req.params.instanceId, req.query);
        res.json(data);
    } catch (error) {
        handleAliyunBillingError(req, res, error, 'Failed to fetch Aliyun package usage');
    }
};

export const getAliyunSavingsPlans = async (req, res) => {
    try {
        const tenantId = getTenantId(req);
        await costService.ensureCustomerInTenant(req.params.customerId, tenantId);
        const data = await aliyunBillingService.getAliyunSavingsPlans(req.params.customerId, req.query);
        res.json(data);
    } catch (error) {
        handleAliyunBillingError(req, res, error, 'Failed to fetch Aliyun savings plans');
    }
};

export const getAliyunCommodityList = async (req, res) => {
    try {
        const tenantId = getTenantId(req);
        await costService.ensureCustomerInTenant(req.params.customerId, tenantId);
        const data = await aliyunBillingService.getAliyunCommodityList(req.params.customerId, req.query);
        res.json(data);
    } catch (error) {
        handleAliyunBillingError(req, res, error, 'Failed to fetch Aliyun commodity list');
    }
};

export const getAliyunSavingsDeductLog = async (req, res) => {
    try {
        const tenantId = getTenantId(req);
        await costService.ensureCustomerInTenant(req.params.customerId, tenantId);
        const data = await aliyunBillingService.getAliyunSavingsDeductLog(req.params.customerId, req.query);
        res.json(data);
    } catch (error) {
        handleAliyunBillingError(req, res, error, 'Failed to fetch Aliyun savings deduct log');
    }
};

export const getAliyunSavingsDiscount = async (req, res) => {
    try {
        const tenantId = getTenantId(req);
        await costService.ensureCustomerInTenant(req.params.customerId, tenantId);
        const data = await aliyunBillingService.getAliyunSavingsDiscount(req.params.customerId, req.query);
        res.json(data);
    } catch (error) {
        handleAliyunBillingError(req, res, error, 'Failed to fetch Aliyun savings discount');
    }
};

export const getAliyunBalanceAlertConfig = async (req, res) => {
    try {
        const tenantId = getTenantId(req);
        await costService.ensureCustomerInTenant(req.params.customerId, tenantId);
        const data = await aliyunBalanceAlertService.getAliyunBalanceAlertConfig(
            req.params.customerId,
            req.query.credentialId
        );
        res.json(data);
    } catch (error) {
        handleAliyunBillingError(req, res, error, 'Failed to fetch Aliyun balance alert config');
    }
};

export const saveAliyunBalanceAlertConfig = async (req, res) => {
    try {
        const tenantId = getTenantId(req);
        await costService.ensureCustomerInTenant(req.params.customerId, tenantId);
        const userId = req.user ? req.user.id : '0';
        const userName = req.user ? req.user.username : 'System';
        const data = await aliyunBalanceAlertService.saveAliyunBalanceAlertConfig(
            req.params.customerId,
            req.query.credentialId,
            req.body,
            userId,
            userName
        );
        res.json(data);
    } catch (error) {
        handleAliyunBillingError(req, res, error, 'Failed to save Aliyun balance alert config');
    }
};
