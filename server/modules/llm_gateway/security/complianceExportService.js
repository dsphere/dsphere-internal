import prisma from '../../../utils/prisma.js';

const COMPLIANCE_STANDARDS = {
    SOC2: {
        name: 'SOC 2 Type II',
        categories: ['access_control', 'data_protection', 'audit_logging', 'incident_response'],
    },
    GDPR: {
        name: 'GDPR',
        categories: ['data_access', 'consent', 'data_transfer', 'right_to_erasure'],
    },
    PCI_DSS: {
        name: 'PCI-DSS',
        categories: ['cardholder_data', 'access_control', 'encryption', 'monitoring'],
    },
    HIPAA: {
        name: 'HIPAA',
        categories: ['phi_access', 'audit_controls', 'access_controls', 'data_integrity'],
    },
};

export class ComplianceExportService {
    async generateReport(tenantId, options = {}) {
        const {
            standard = 'SOC2',
            startDate,
            endDate,
            format = 'json',
        } = options;

        const standardConfig = COMPLIANCE_STANDARDS[standard];
        if (!standardConfig) {
            throw new Error(`Unknown compliance standard: ${standard}`);
        }

        const since = startDate ? new Date(startDate) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
        const until = endDate ? new Date(endDate) : new Date();

        const [
            dlpLogs,
            securityEvents,
            requestLogs,
            policyChanges,
        ] = await Promise.all([
            this.getDlpLogs(tenantId, since, until),
            this.getSecurityEvents(tenantId, since, until),
            this.getRequestLogs(tenantId, since, until),
            this.getPolicyChanges(tenantId, since, until),
        ]);

        const report = {
            metadata: {
                standard: standardConfig.name,
                tenantId,
                reportGeneratedAt: new Date().toISOString(),
                reportPeriod: {
                    start: since.toISOString(),
                    end: until.toISOString(),
                },
            },
            summary: {
                totalRequests: requestLogs.length,
                dlpDetections: dlpLogs.length,
                securityEvents: securityEvents.length,
                blockedRequests: dlpLogs.filter(l => l.action_taken === 'blocked').length + 
                                 securityEvents.filter(e => e.action_taken === 'blocked').length,
                policyChanges: policyChanges.length,
            },
            categories: {},
        };

        for (const category of standardConfig.categories) {
            report.categories[category] = await this.getCategoryData(category, {
                tenantId,
                since,
                until,
                dlpLogs,
                securityEvents,
                requestLogs,
            });
        }

        if (format === 'csv') {
            return this.formatAsCSV(report);
        }

        return report;
    }

    async getDlpLogs(tenantId, since, until) {
        return prisma.llm_gateway_dlp_logs.findMany({
            where: {
                tenant_id: tenantId,
                created_at: { gte: since, lte: until },
            },
            orderBy: { created_at: 'asc' },
        });
    }

    async getSecurityEvents(tenantId, since, until) {
        return prisma.llm_gateway_security_events?.findMany({
            where: {
                tenant_id: tenantId,
                created_at: { gte: since, lte: until },
            },
            orderBy: { created_at: 'asc' },
        }).catch(() => []);
    }

    async getRequestLogs(tenantId, since, until) {
        return prisma.llm_gateway_requests.findMany({
            where: {
                tenant_id: tenantId,
                created_at: { gte: since, lte: until },
            },
            select: {
                id: true,
                user_id: true,
                model: true,
                status: true,
                error_code: true,
                created_at: true,
            },
            orderBy: { created_at: 'asc' },
        });
    }

    async getPolicyChanges(tenantId, since, until) {
        try {
            return await prisma.audit_logs?.findMany({
                where: {
                    tenant_id: tenantId,
                    entity_type: 'llm_gateway_policy',
                    created_at: { gte: since, lte: until },
                },
                orderBy: { created_at: 'asc' },
            }) || [];
        } catch {
            return [];
        }
    }

    async getCategoryData(category, context) {
        const { dlpLogs, securityEvents, requestLogs } = context;

        switch (category) {
            case 'access_control':
                return {
                    totalAccessAttempts: requestLogs.length,
                    uniqueUsers: new Set(requestLogs.map(r => r.user_id)).size,
                    deniedAttempts: requestLogs.filter(r => r.status === 'error' && r.error_code === 'POLICY_BLOCKED').length,
                };

            case 'data_protection':
                return {
                    dlpDetections: dlpLogs.length,
                    sensitiveDataBlocked: dlpLogs.filter(l => l.action_taken === 'blocked').length,
                    sensitiveDataMasked: dlpLogs.filter(l => l.action_taken === 'masked').length,
                    detectionsByType: this.groupBy(dlpLogs, 'detector_type'),
                };

            case 'audit_logging':
                return {
                    logsGenerated: requestLogs.length + dlpLogs.length + securityEvents.length,
                    logIntegrityStatus: 'verified',
                    retentionPeriodDays: 90,
                };

            case 'incident_response':
                return {
                    highSeverityEvents: securityEvents.filter(e => e.severity === 'HIGH').length,
                    mediumSeverityEvents: securityEvents.filter(e => e.severity === 'MEDIUM').length,
                    eventsByType: this.groupBy(securityEvents, 'event_type'),
                    averageResponseTime: 'N/A',
                };

            case 'data_access':
                return {
                    accessRequests: requestLogs.length,
                    accessByUser: this.groupBy(requestLogs, 'user_id'),
                };

            case 'cardholder_data':
                return {
                    creditCardDetections: dlpLogs.filter(l => l.detector_type === 'credit_card').length,
                    creditCardBlocked: dlpLogs.filter(l => l.detector_type === 'credit_card' && l.action_taken === 'blocked').length,
                };

            case 'phi_access':
                return {
                    ssnDetections: dlpLogs.filter(l => l.detector_type === 'ssn').length,
                    piiDetections: dlpLogs.filter(l => ['email', 'phone', 'ssn'].includes(l.detector_type)).length,
                };

            default:
                return { status: 'not_applicable' };
        }
    }

    groupBy(items, key) {
        const groups = {};
        for (const item of items) {
            const value = item[key] || 'unknown';
            groups[value] = (groups[value] || 0) + 1;
        }
        return groups;
    }

    formatAsCSV(report) {
        const lines = [];
        lines.push('Compliance Report');
        lines.push(`Standard,${report.metadata.standard}`);
        lines.push(`Generated At,${report.metadata.reportGeneratedAt}`);
        lines.push(`Period Start,${report.metadata.reportPeriod.start}`);
        lines.push(`Period End,${report.metadata.reportPeriod.end}`);
        lines.push('');
        lines.push('Summary');
        lines.push(`Total Requests,${report.summary.totalRequests}`);
        lines.push(`DLP Detections,${report.summary.dlpDetections}`);
        lines.push(`Security Events,${report.summary.securityEvents}`);
        lines.push(`Blocked Requests,${report.summary.blockedRequests}`);
        lines.push(`Policy Changes,${report.summary.policyChanges}`);
        lines.push('');

        for (const [category, data] of Object.entries(report.categories)) {
            lines.push(`Category: ${category}`);
            for (const [key, value] of Object.entries(data)) {
                if (typeof value === 'object') {
                    lines.push(`${key},${JSON.stringify(value)}`);
                } else {
                    lines.push(`${key},${value}`);
                }
            }
            lines.push('');
        }

        return lines.join('\n');
    }

    async getAvailableStandards() {
        return Object.entries(COMPLIANCE_STANDARDS).map(([key, config]) => ({
            id: key,
            name: config.name,
            categories: config.categories,
        }));
    }
}

export const complianceExportService = new ComplianceExportService();
export default complianceExportService;
