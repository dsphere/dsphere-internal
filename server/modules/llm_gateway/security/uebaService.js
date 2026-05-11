import prisma from '../../../utils/prisma.js';
import logger from '../../../utils/logger.js';
import { llmGatewayService } from '../llmGateway.service.js';
import { securityEventService } from './securityEventService.js';
import { gatewayConfigService } from '../gatewayConfig.service.js';

const UEBA_SYSTEM_PROMPT = `You are a security analyst AI specializing in User and Entity Behavior Analytics (UEBA).

Analyze the provided user activity data against their baseline behavior and identify potential security risks.

For each anomaly detected, provide a JSON array with objects containing:
1. eventType: One of UNUSUAL_ACCESS_PATTERN, BULK_DATA_EXPORT, ACCESS_PROBING, AI_ABUSE_PATTERN, AFTER_HOURS_ACTIVITY, SESSION_ANOMALY, PRIVILEGE_ESCALATION, DATA_EXFILTRATION_RISK, COST_ANOMALY
2. severity: HIGH, MEDIUM, or LOW
3. score: Confidence score 0.0-1.0
4. pattern: Brief description of the detected pattern (max 255 chars)
5. evidence: Specific data points supporting the detection
6. signals: Array of contributing behavioral signals

Output ONLY a JSON array of anomalies. Return an empty array [] if no anomalies detected.
Be conservative - only flag clear deviations, not normal work variations.`;

class UEBAService {
    constructor() {
        this.analysisWindowMs = 24 * 60 * 60 * 1000;
        this.baselineWindowDays = 30;
    }

    async getConfig(tenantId) {
        const config = await gatewayConfigService.get(tenantId);
        return config?.security?.ueba || {
            enabled: false,
            analysisIntervalHours: 4,
            baselineWindowDays: 30,
            sensitivityLevel: 'moderate',
            enabledDetectors: [],
            excludedUserIds: [],
        };
    }

    async collectUserActivity(tenantId, userId, windowMs = this.analysisWindowMs) {
        const since = new Date(Date.now() - windowMs);

        const [auditLogs, aiCalls, denials, gatewayReqs, dlpLogs, usage] = await Promise.all([
            this.getAuditLogs(tenantId, userId, since),
            this.getAiCallAudit(tenantId, userId, since),
            this.getAccessDenials(tenantId, userId, since),
            this.getGatewayRequests(tenantId, userId, since),
            this.getDlpLogs(tenantId, userId, since),
            this.getUsageEvents(tenantId, userId, since),
        ]);

        return {
            auditLogs,
            aiCalls,
            denials,
            gatewayReqs,
            dlpLogs,
            usage,
            userId,
            windowMs,
            collectedAt: new Date().toISOString(),
        };
    }

    async getAuditLogs(tenantId, userId, since) {
        try {
            const logs = await prisma.audit_logs?.findMany({
                where: {
                    tenant_id: tenantId,
                    user_id: parseInt(userId, 10) || 0,
                    created_at: { gte: since },
                },
                select: {
                    action: true,
                    entity_type: true,
                    entity_id: true,
                    created_at: true,
                },
                orderBy: { created_at: 'desc' },
                take: 200,
            });
            return logs || [];
        } catch {
            return [];
        }
    }

    async getAiCallAudit(tenantId, userId, since) {
        try {
            const logs = await prisma.ai_call_audit?.findMany({
                where: {
                    tenant_id: tenantId,
                    user_id: String(userId),
                    started_at: { gte: since },
                },
                select: {
                    skill_name: true,
                    duration_ms: true,
                    result_status: true,
                    started_at: true,
                },
                orderBy: { started_at: 'desc' },
                take: 100,
            });
            return logs || [];
        } catch {
            return [];
        }
    }

    async getAccessDenials(tenantId, userId, since) {
        try {
            const denials = await prisma.access_permission_denials?.findMany({
                where: {
                    tenant_id: tenantId,
                    user_id: parseInt(userId, 10) || 0,
                    created_at: { gte: since },
                },
                select: {
                    denial_kind: true,
                    module_code: true,
                    path: true,
                    created_at: true,
                },
                orderBy: { created_at: 'desc' },
                take: 50,
            });
            return denials || [];
        } catch {
            return [];
        }
    }

    async getGatewayRequests(tenantId, userId, since) {
        try {
            const reqs = await prisma.llm_gateway_requests.findMany({
                where: {
                    tenant_id: tenantId,
                    user_id: String(userId),
                    created_at: { gte: since },
                },
                select: {
                    model: true,
                    input_tokens: true,
                    output_tokens: true,
                    status: true,
                    error_code: true,
                    created_at: true,
                },
                orderBy: { created_at: 'desc' },
                take: 100,
            });
            return reqs || [];
        } catch {
            return [];
        }
    }

    async getDlpLogs(tenantId, userId, since) {
        try {
            const logs = await prisma.llm_gateway_dlp_logs.findMany({
                where: {
                    tenant_id: tenantId,
                    user_id: String(userId),
                    created_at: { gte: since },
                },
                select: {
                    detector_type: true,
                    action_taken: true,
                    findings_count: true,
                    created_at: true,
                },
                orderBy: { created_at: 'desc' },
                take: 50,
            });
            return logs || [];
        } catch {
            return [];
        }
    }

    async getUsageEvents(tenantId, userId, since) {
        try {
            const events = await prisma.usage_events?.findMany({
                where: {
                    tenant_id: tenantId,
                    user_id: parseInt(userId, 10) || 0,
                    occurred_at: { gte: since },
                },
                select: {
                    module: true,
                    function: true,
                    occurred_at: true,
                },
                orderBy: { occurred_at: 'desc' },
                take: 200,
            });
            return events || [];
        } catch {
            return [];
        }
    }

    async buildBaseline(tenantId, userId) {
        const windowStart = new Date(Date.now() - this.baselineWindowDays * 24 * 60 * 60 * 1000);

        const [auditStats, aiCallStats, gatewayStats, dlpStats] = await Promise.all([
            this.getAuditBaseline(tenantId, userId, windowStart),
            this.getAiCallBaseline(tenantId, userId, windowStart),
            this.getGatewayBaseline(tenantId, userId, windowStart),
            this.getDlpBaseline(tenantId, userId, windowStart),
        ]);

        return {
            userId,
            baselineWindowDays: this.baselineWindowDays,
            generatedAt: new Date().toISOString(),
            audit: auditStats,
            aiCalls: aiCallStats,
            gateway: gatewayStats,
            dlp: dlpStats,
        };
    }

    async getAuditBaseline(tenantId, userId, since) {
        try {
            const count = await prisma.audit_logs?.count({
                where: {
                    tenant_id: tenantId,
                    user_id: parseInt(userId, 10) || 0,
                    created_at: { gte: since },
                },
            });
            return { totalActions: count || 0, avgPerDay: (count || 0) / this.baselineWindowDays };
        } catch {
            return { totalActions: 0, avgPerDay: 0 };
        }
    }

    async getAiCallBaseline(tenantId, userId, since) {
        try {
            const count = await prisma.ai_call_audit?.count({
                where: {
                    tenant_id: tenantId,
                    user_id: String(userId),
                    started_at: { gte: since },
                },
            });
            return { totalCalls: count || 0, avgPerDay: (count || 0) / this.baselineWindowDays };
        } catch {
            return { totalCalls: 0, avgPerDay: 0 };
        }
    }

    async getGatewayBaseline(tenantId, userId, since) {
        try {
            const stats = await prisma.llm_gateway_requests.aggregate({
                where: {
                    tenant_id: tenantId,
                    user_id: String(userId),
                    created_at: { gte: since },
                },
                _count: { id: true },
                _sum: { input_tokens: true, output_tokens: true },
            });
            return {
                totalRequests: stats._count.id || 0,
                totalTokens: (stats._sum.input_tokens || 0) + (stats._sum.output_tokens || 0),
                avgRequestsPerDay: (stats._count.id || 0) / this.baselineWindowDays,
            };
        } catch {
            return { totalRequests: 0, totalTokens: 0, avgRequestsPerDay: 0 };
        }
    }

    async getDlpBaseline(tenantId, userId, since) {
        try {
            const count = await prisma.llm_gateway_dlp_logs.count({
                where: {
                    tenant_id: tenantId,
                    user_id: String(userId),
                    created_at: { gte: since },
                },
            });
            return { totalDetections: count || 0, avgPerDay: (count || 0) / this.baselineWindowDays };
        } catch {
            return { totalDetections: 0, avgPerDay: 0 };
        }
    }

    buildAnalysisPrompt(activity, baseline) {
        const summary = {
            currentPeriod: {
                auditActions: activity.auditLogs?.length || 0,
                aiCalls: activity.aiCalls?.length || 0,
                accessDenials: activity.denials?.length || 0,
                gatewayRequests: activity.gatewayReqs?.length || 0,
                dlpDetections: activity.dlpLogs?.length || 0,
                usageEvents: activity.usage?.length || 0,
            },
            baseline: {
                avgAuditActionsPerDay: baseline.audit?.avgPerDay || 0,
                avgAiCallsPerDay: baseline.aiCalls?.avgPerDay || 0,
                avgGatewayRequestsPerDay: baseline.gateway?.avgRequestsPerDay || 0,
                avgDlpDetectionsPerDay: baseline.dlp?.avgPerDay || 0,
            },
            recentActivity: {
                auditActions: (activity.auditLogs || []).slice(0, 10).map(l => ({
                    action: l.action,
                    entityType: l.entity_type,
                    time: l.created_at,
                })),
                accessDenials: (activity.denials || []).slice(0, 5).map(d => ({
                    kind: d.denial_kind,
                    module: d.module_code,
                    path: d.path,
                })),
                dlpDetections: (activity.dlpLogs || []).map(d => ({
                    type: d.detector_type,
                    action: d.action_taken,
                    count: d.findings_count,
                })),
            },
        };

        return `Analyze this user activity for anomalies:

User ID: ${activity.userId}
Analysis Window: ${activity.windowMs / 3600000} hours
Collected At: ${activity.collectedAt}

Activity Summary:
${JSON.stringify(summary, null, 2)}

Compare against the baseline and identify any anomalies.`;
    }

    async analyzeWithLLM(tenantId, userId, activity, baseline) {
        const prompt = this.buildAnalysisPrompt(activity, baseline);

        try {
            const result = await llmGatewayService.invoke({
                model: 'gpt-4o-mini',
                messages: [
                    { role: 'system', content: UEBA_SYSTEM_PROMPT },
                    { role: 'user', content: prompt },
                ],
                metadata: {
                    tenantId,
                    operation: 'ueba_analysis',
                    moduleKey: 'security_ueba',
                    userId: 'system',
                },
                temperature: 0.1,
                max_tokens: 2000,
            });

            const content = result?.choices?.[0]?.message?.content || '[]';
            return this.parseAnalysisResult(content, userId);
        } catch (error) {
            logger.error('ueba_llm_analysis_failed', {
                tenantId,
                userId,
                error: error?.message || String(error),
            });
            return { anomalies: [], error: error?.message };
        }
    }

    parseAnalysisResult(content, userId) {
        try {
            const jsonMatch = content.match(/\[[\s\S]*\]/);
            if (!jsonMatch) {
                return { anomalies: [], raw: content };
            }

            const anomalies = JSON.parse(jsonMatch[0]);
            if (!Array.isArray(anomalies)) {
                return { anomalies: [], raw: content };
            }

            return {
                anomalies: anomalies.map(a => ({
                    userId,
                    eventType: a.eventType,
                    severity: a.severity || 'MEDIUM',
                    score: parseFloat(a.score) || 0.5,
                    pattern: String(a.pattern || '').slice(0, 255),
                    evidence: a.evidence,
                    signals: a.signals || [],
                })),
            };
        } catch (error) {
            logger.warn('ueba_parse_result_failed', { error: error?.message, content });
            return { anomalies: [], parseError: error?.message };
        }
    }

    async generateSecurityEvents(tenantId, analysisResult) {
        if (!analysisResult.anomalies || analysisResult.anomalies.length === 0) {
            return [];
        }

        const events = analysisResult.anomalies.map(anomaly => ({
            tenant_id: tenantId,
            user_id: anomaly.userId,
            event_type: anomaly.eventType,
            severity: anomaly.severity,
            action_taken: 'logged',
            pattern_matched: anomaly.pattern,
            sample_text: JSON.stringify(anomaly.evidence),
            threat_score: anomaly.score,
            metadata: {
                source: 'ueba_analysis',
                signals: anomaly.signals,
            },
        }));

        await securityEventService.createMany(tenantId, events);
        return events;
    }

    async runAnalysis(tenantId, userId) {
        const config = await this.getConfig(tenantId);
        if (!config.enabled) {
            return { skipped: true, reason: 'UEBA disabled' };
        }

        if (config.excludedUserIds?.includes(String(userId))) {
            return { skipped: true, reason: 'User excluded' };
        }

        logger.info('ueba_analysis_started', { tenantId, userId });

        const [activity, baseline] = await Promise.all([
            this.collectUserActivity(tenantId, userId),
            this.buildBaseline(tenantId, userId),
        ]);

        const hasActivity = (
            (activity.auditLogs?.length || 0) > 0 ||
            (activity.aiCalls?.length || 0) > 0 ||
            (activity.gatewayReqs?.length || 0) > 0
        );

        if (!hasActivity) {
            return { skipped: true, reason: 'No recent activity' };
        }

        const analysisResult = await this.analyzeWithLLM(tenantId, userId, activity, baseline);

        if (analysisResult.anomalies.length > 0) {
            const filteredAnomalies = analysisResult.anomalies.filter(a =>
                config.enabledDetectors.includes(a.eventType)
            );

            if (filteredAnomalies.length > 0) {
                analysisResult.anomalies = filteredAnomalies;
                await this.generateSecurityEvents(tenantId, analysisResult);
            }
        }

        logger.info('ueba_analysis_completed', {
            tenantId,
            userId,
            anomaliesFound: analysisResult.anomalies?.length || 0,
        });

        return {
            success: true,
            userId,
            anomaliesFound: analysisResult.anomalies?.length || 0,
        };
    }
}

export const uebaService = new UEBAService();
export default uebaService;
