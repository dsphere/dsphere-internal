import * as auditService from './audit.service.js';
import * as aiCallAuditService from './aiCallAudit.service.js';
import * as accessPermissionDenialService from './accessPermissionDenial.service.js';

const tenantIdFromReq = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

export const getAuditLogs = async (req, res) => {
    const limit = req.query.limit || 100;
    try {
        const tid = tenantIdFromReq(req);
        if (!tid) {
            return res.status(403).json({ error: 'Tenant context is required' });
        }
        const logs = await auditService.getAuditLogs(limit, tid);
        res.json(logs);
    } catch (error) {
        console.error(error);
        if (error?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to fetch audit logs' });
    }
};

export const getAiCallAuditLogs = async (req, res) => {
    try {
        const tid = tenantIdFromReq(req);
        if (!tid) {
            return res.status(403).json({ error: 'Tenant context is required' });
        }
        const { page, pageSize } = req.query;
        if (page !== undefined && (isNaN(Number(page)) || Number(page) < 1)) {
            return res.status(400).json({ error: 'Invalid page parameter' });
        }
        if (pageSize !== undefined && (isNaN(Number(pageSize)) || Number(pageSize) < 1)) {
            return res.status(400).json({ error: 'Invalid pageSize parameter' });
        }
        const result = await aiCallAuditService.getAiCallAuditLogs(
            {
                page: req.query.page,
                pageSize: req.query.pageSize,
                requestId: req.query.requestId,
                userId: req.query.userId,
                skillName: req.query.skillName,
                source: req.query.source,
                resultStatus: req.query.resultStatus,
                from: req.query.from,
                to: req.query.to,
            },
            tid
        );
        res.json(result);
    } catch (error) {
        console.error(error);
        if (error?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to fetch AI call audit logs' });
    }
};

export const getAccessPermissionDenials = async (req, res) => {
    try {
        const result = await accessPermissionDenialService.getAccessPermissionDenials({
            page: req.query.page,
            pageSize: req.query.pageSize,
            userId: req.query.userId,
            denialKind: req.query.denialKind,
            from: req.query.from,
            to: req.query.to,
            tenantId: tenantIdFromReq(req),
        });
        res.json(result);
    } catch (error) {
        console.error(error);
        if (error?.code === 'TENANT_REQUIRED') {
            return res.status(403).json({ error: error.message });
        }
        res.status(500).json({ error: 'Failed to fetch access permission denials' });
    }
};
