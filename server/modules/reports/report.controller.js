import * as reportService from './report.service.js';
import * as reportPdfService from './reportPdf.service.js';
import { reportErrorToSystemLog } from '../../utils/reportErrorToSystemLog.js';
import { hasApiPermissionFromReq } from '../../config/authz.js';

/**
 * Report Controller
 * REST API routes:
 *   router.post('/generate', generateReport)  // req.auth, tenantId filter
 *   router.post('/export/pdf', exportReportPdf)
 *   router.post('/team', generateTeamReport)
 *   router.get('/my-stats', getMyStats)
 */

/**
 * Generate work report for a member
 */
export async function generateReport(req, res) {
    try {
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const { userId, startDate, endDate, reportType, includeAiSummary } = req.body;
        const requestingUserId = req.headers['x-user-id'];

        // Validate inputs
        if (!userId || !startDate || !endDate) {
            return res.status(400).json({ error: 'Missing required parameters' });
        }

        // Authorization: own report, or HR scope (replaces legacy Admin/Manager role checks)
        const canViewReport = parseInt(requestingUserId) === parseInt(userId) ||
            hasApiPermissionFromReq(req, 'HR', 'READ');

        if (!canViewReport) {
            return res.status(403).json({ error: 'Not authorized to view this report' });
        }

        const start = new Date(startDate);
        const end = new Date(endDate);
        if (end.getHours() === 0 && end.getMinutes() === 0) {
            end.setHours(23, 59, 59, 999);
        }

        const report = await reportService.generateMemberReport(
            parseInt(userId),
            start,
            end,
            reportType || 'daily',
            includeAiSummary === true || includeAiSummary === 'true',
            tenantId
        );

        res.json(report);
    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error('Error in generateReport:', error);
        res.status(500).json({ error: 'Failed to generate report' });
    }
}

/**
 * Export report as PDF
 */
export async function exportReportPdf(req, res) {
    try {
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const { userId, startDate, endDate, reportType, includeAiSummary } = req.body;
        const requestingUserId = req.headers['x-user-id'];

        if (!userId || !startDate || !endDate) {
            return res.status(400).json({ error: 'Missing required parameters' });
        }

        const canViewReport = parseInt(requestingUserId) === parseInt(userId) ||
            hasApiPermissionFromReq(req, 'HR', 'READ');

        if (!canViewReport) {
            return res.status(403).json({ error: 'Not authorized to export this report' });
        }

        const start = new Date(startDate);
        const end = new Date(endDate);
        if (end.getHours() === 0 && end.getMinutes() === 0) {
            end.setHours(23, 59, 59, 999);
        }

        const report = await reportService.generateMemberReport(
            parseInt(userId),
            start,
            end,
            reportType || 'daily',
            includeAiSummary === true || includeAiSummary === 'true',
            tenantId
        );

        await reportPdfService.generateMemberReportPdf(report, res);

    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error('Error exporting report PDF:', error);
        if (!res.headersSent) {
            res.status(500).json({ error: 'Failed to export report PDF' });
        }
    }
}

/**
 * Generate team report
 */
export async function generateTeamReport(req, res) {
    try {
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const { userIds, startDate, endDate, reportType } = req.body;
        const _requestingUserId = req.headers['x-user-id'];

        // Validate inputs
        if (!userIds || !Array.isArray(userIds) || !startDate || !endDate) {
            return res.status(400).json({ error: 'Missing required parameters' });
        }

        const canViewTeamReport = hasApiPermissionFromReq(req, 'HR', 'READ');

        if (!canViewTeamReport) {
            return res.status(403).json({ error: 'Not authorized to view team reports' });
        }

        const start = new Date(startDate);
        const end = new Date(endDate);

        const report = await reportService.generateTeamReport(
            userIds.map(id => parseInt(id)),
            start,
            end,
            reportType || 'weekly',
            tenantId
        );

        res.json(report);
    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error('Error in generateTeamReport:', error);
        res.status(500).json({ error: 'Failed to generate team report' });
    }
}

/**
 * Get quick stats for current user
 */
export async function getMyStats(req, res) {
    try {
        const tenantId = req.auth?.tenantId || req.resolvedTenant?.id || null;
        const userId = req.headers['x-user-id'];

        // Get today's stats
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const tomorrow = new Date(today);
        tomorrow.setDate(tomorrow.getDate() + 1);

        const todayReport = await reportService.generateMemberReport(
            parseInt(userId),
            today,
            tomorrow,
            'daily',
            false,
            tenantId
        );

        // Get this week's stats
        const weekStart = new Date(today);
        weekStart.setDate(today.getDate() - today.getDay()); // Start of week (Sunday)

        const weekReport = await reportService.generateMemberReport(
            parseInt(userId),
            weekStart,
            tomorrow,
            'weekly',
            false,
            tenantId
        );

        res.json({
            today: todayReport.summary,
            thisWeek: weekReport.summary
        });
    } catch (error) {
        reportErrorToSystemLog(error, req);
        console.error('Error in getMyStats:', error);
        res.status(500).json({ error: 'Failed to get stats' });
    }
}

