import { securityDashboardService } from './securityDashboardService.js';
import { securityEventService } from './securityEventService.js';
import { complianceExportService } from './complianceExportService.js';
import { securityPipelineOrchestrator } from './defenseInDepth.js';
import logger from '../../../utils/logger.js';
import { hasApiPermissionFromReq } from '../../../config/authz.js';

const getTenantId = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;
const ensureSettingsReadPermission = (req, res) => {
    if (hasApiPermissionFromReq(req, 'SETTINGS', 'READ')) return true;
    res.status(403).json({ error: 'Access denied. Settings read permission required.' });
    return false;
};

export const securityController = {
    async getDashboardStats(req, res) {
        try {
            if (!ensureSettingsReadPermission(req, res)) return;
            const tenantId = getTenantId(req);
            if (!tenantId) {
                return res.status(400).json({ error: 'Tenant context required' });
            }

            const period = req.query.period || '7d';
            if (!['7d', '30d', '90d'].includes(period)) {
                return res.status(400).json({ error: 'Invalid period. Use 7d, 30d, or 90d' });
            }

            const stats = await securityDashboardService.getStats(tenantId, { period });
            return res.json(stats);
        } catch (error) {
            logger.error('security_dashboard_stats_error', {
                error: error?.message || error?.toString?.() || 'Unknown error',
                stack: error?.stack,
                name: error?.name,
            });
            return res.status(500).json({ error: 'Failed to load dashboard stats' });
        }
    },

    async listSecurityEvents(req, res) {
        try {
            if (!ensureSettingsReadPermission(req, res)) return;
            const tenantId = getTenantId(req);
            if (!tenantId) {
                return res.status(400).json({ error: 'Tenant context required' });
            }

            const params = {
                page: parseInt(req.query.page, 10) || 1,
                pageSize: Math.min(parseInt(req.query.pageSize, 10) || 20, 100),
                eventType: req.query.eventType || undefined,
                severity: req.query.severity || undefined,
                startDate: req.query.startDate || undefined,
                endDate: req.query.endDate || undefined,
                userId: req.query.userId || undefined,
            };

            const result = await securityEventService.list(tenantId, params);
            return res.json(result);
        } catch (error) {
            logger.error('security_events_list_error', {
                error: error?.message || String(error),
            });
            return res.status(500).json({ error: 'Failed to load security events' });
        }
    },

    async getSecurityEvent(req, res) {
        try {
            if (!ensureSettingsReadPermission(req, res)) return;
            const tenantId = getTenantId(req);
            if (!tenantId) {
                return res.status(400).json({ error: 'Tenant context required' });
            }

            const { id } = req.params;
            const event = await securityEventService.getById(tenantId, id);

            if (!event) {
                return res.status(404).json({ error: 'Security event not found' });
            }

            return res.json(event);
        } catch (error) {
            logger.error('security_event_get_error', {
                error: error?.message || String(error),
            });
            return res.status(500).json({ error: 'Failed to get security event' });
        }
    },

    async getComplianceStandards(req, res) {
        try {
            if (!ensureSettingsReadPermission(req, res)) return;
            const standards = await complianceExportService.getAvailableStandards();
            return res.json({ standards });
        } catch (error) {
            logger.error('compliance_standards_error', {
                error: error?.message || String(error),
            });
            return res.status(500).json({ error: 'Failed to get compliance standards' });
        }
    },

    async generateComplianceReport(req, res) {
        try {
            if (!ensureSettingsReadPermission(req, res)) return;
            const tenantId = getTenantId(req);
            if (!tenantId) {
                return res.status(400).json({ error: 'Tenant context required' });
            }

            const { standard, startDate, endDate, format } = req.query;

            const report = await complianceExportService.generateReport(tenantId, {
                standard: standard || 'SOC2',
                startDate,
                endDate,
                format: format || 'json',
            });

            if (format === 'csv') {
                res.setHeader('Content-Type', 'text/csv');
                res.setHeader('Content-Disposition', `attachment; filename=compliance-report-${standard || 'SOC2'}.csv`);
                return res.send(report);
            }

            return res.json(report);
        } catch (error) {
            logger.error('compliance_report_error', {
                error: error?.message || String(error),
            });
            return res.status(500).json({ error: 'Failed to generate compliance report' });
        }
    },

    async getSecurityStatus(req, res) {
        try {
            if (!ensureSettingsReadPermission(req, res)) return;
            const tenantId = getTenantId(req);
            if (!tenantId) {
                return res.status(400).json({ error: 'Tenant context required' });
            }

            const status = securityPipelineOrchestrator.getSecurityStatus();
            return res.json(status);
        } catch (error) {
            logger.error('security_status_error', {
                error: error?.message || String(error),
            });
            return res.status(500).json({ error: 'Failed to get security status' });
        }
    },
};

export default securityController;
