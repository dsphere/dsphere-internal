import * as expenseReportService from './expenseReport.service.js';
import { hasExpenseScopeOverride } from '../../config/authz.js';
import prisma from '../../utils/prisma.js';
import express from 'express';

const router = express.Router();

const getTenantId = (req) => req.auth?.['tenant_id'] || req.auth?.tenantId || req.resolvedTenant?.id || null;
const _filterTenantId = (req) => { const t = getTenantId(req); return t; };

const roleCache = new Map();
const ROLE_CACHE_TTL_MS = 5 * 60 * 1000;

const getUserRole = async (userId, tenantId = null) => {
    try {
        const tid = String(tenantId || '').trim();
        if (!tid) return [];
        const cacheKey = `${tid}:${String(userId)}`;
        if (process.env.NODE_ENV !== 'test') {
            const cached = roleCache.get(cacheKey);
            if (cached && cached.expiresAt > Date.now()) {
                return cached.roles;
            }
        }

        const user = await prisma.users.findFirst({
            where: { id: parseInt(userId), tenant_id: tid },
            select: { role_ids: true }
        });

        if (!user?.role_ids) return [];

        let roleIds = user.role_ids;
        if (typeof roleIds === 'string') {
            try { roleIds = JSON.parse(roleIds); } catch { /**/ }
        }

        // Ensure it's an array of numbers
        if (!Array.isArray(roleIds)) {
            // If it's a single number/string (legacy migration edge case), wrap it
            if (typeof roleIds === 'number') roleIds = [roleIds];
            else return [];
        }

        const roles = await prisma.roles.findMany({
            where: { id: { in: roleIds }, tenant_id: tid },
            select: { name: true }
        });

        const roleNames = roles.map(r => r.name);
        if (process.env.NODE_ENV !== 'test') {
            roleCache.set(cacheKey, {
                roles: roleNames,
                expiresAt: Date.now() + ROLE_CACHE_TTL_MS
            });
        }
        return roleNames;
    } catch (error) {
        console.error('Error fetching user roles:', error);
        return [];
    }
};

export const getReports = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const { page, limit, search, tab } = req.query || {};

        const tenantId = getTenantId(req);
        const userRole = await getUserRole(userId, tenantId);
        const reports = await expenseReportService.getReports(userId, userRole, {
            page,
            limit,
            search,
            tab,
            expenseScopeOverride: hasExpenseScopeOverride(req)
        }, tenantId);
        res.json(reports);
    } catch (error) {
        console.error('Error fetching expense reports:', error);
        res.status(500).json({ error: 'Failed to fetch expense reports' });
    }
};

export const getReportInvoices = async (req, res) => {
    try {
        const reportId = req.params.id;
        const userId = req.headers['x-user-id'];
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });

        const tenantId = getTenantId(req);
        const userRole = await getUserRole(userId, tenantId);
        const invoices = await expenseReportService.getReportInvoices(
            reportId,
            userId,
            userRole,
            hasExpenseScopeOverride(req),
            tenantId
        );
        res.json(invoices);
    } catch (error) {
        console.error('Error fetching report invoices:', error);
        if (error.message === 'Report not found') {
            res.status(404).json({ error: error.message });
        } else if (error.message === 'Not authorized to view report invoices') {
            res.status(403).json({ error: error.message });
        } else {
            res.status(500).json({ error: 'Failed to fetch report invoices' });
        }
    }
};

export const getReportApprovalActors = async (req, res) => {
    try {
        const reportId = req.params.id;
        const userId = req.headers['x-user-id'];
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });

        const tenantId = getTenantId(req);
        const userRole = await getUserRole(userId, tenantId);
        const actors = await expenseReportService.getReportApprovalActors(
            reportId,
            userId,
            userRole,
            hasExpenseScopeOverride(req),
            tenantId
        );
        res.json(actors);
    } catch (error) {
        console.error('Error fetching report approval actors:', error);
        if (error.message === 'Report not found') {
            res.status(404).json({ error: error.message });
        } else if (error.message === 'Not authorized to view approval chain') {
            res.status(403).json({ error: error.message });
        } else {
            res.status(500).json({ error: 'Failed to fetch approval actors' });
        }
    }
};

export const getReportBankAccount = async (req, res) => {
    try {
        const reportId = req.params.id;
        const userId = req.headers['x-user-id'];
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });

        const tenantId = getTenantId(req);
        const userRole = await getUserRole(userId, tenantId);
        const bankAccount = await expenseReportService.getReportBankAccount(
            reportId,
            userId,
            userRole,
            hasExpenseScopeOverride(req),
            tenantId
        );
        res.json(bankAccount);
    } catch (error) {
        console.error('Error fetching report bank account:', error);
        if (error.message === 'Report not found') {
            res.status(404).json({ error: error.message });
        } else if (error.message === 'Not authorized to view bank account') {
            res.status(403).json({ error: error.message });
        } else {
            res.status(500).json({ error: 'Failed to fetch report bank account' });
        }
    }
};

export const createReport = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        const userName = req.headers['x-user-name']; // Although service uses it for return, mainly
        if (!userId) return res.status(401).json({ error: 'User ID is required' }); // Original code says 401 Unauthorized but message "User ID is required"

        const tenantId = getTenantId(req);
        const report = await expenseReportService.createReport(userId, userName, req.body, tenantId);
        res.status(201).json(report);
    } catch (error) {
        console.error('Error creating expense report:', error);
        if (error?.statusCode === 400) {
            return res.status(400).json({ error: error.message });
        }
        if (
            error.message === 'No claims selected' ||
            error.message === 'No claims or invoices selected' ||
            error.message.includes('not belong to user') ||
            error.message.includes('already used in another report')
        ) {
            res.status(400).json({ error: error.message });
        } else {
            res.status(500).json({ error: 'Failed to create expense report: ' + error.message });
        }
    }
};

export const updateReport = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });

        const tenantId = getTenantId(req);
        const result = await expenseReportService.updateReport(req.params.id, userId, req.body, tenantId);
        res.json(result);
    } catch (error) {
        console.error('Error updating report:', error);
        if (error.message === 'Report not found') {
            res.status(404).json({ error: error.message });
        } else if (error.message === 'Not authorized') { // Original didn't have strict "Not authorized" msg for ownership but implied
            res.status(403).json({ error: error.message }); // 403 or 404 in original? Original 404 if not found AND user_id matches.
            // My service throws "Report not found" if not found, "Not authorized" if user mismatch.
        } else if (error.message === 'Only draft reports can be edited') {
            res.status(400).json({ error: error.message });
        } else {
            res.status(500).json({ error: 'Failed to update report' });
        }
    }
};

export const withdrawReport = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });

        const tenantId = getTenantId(req);
        const result = await expenseReportService.withdrawReport(req.params.id, userId, tenantId);
        res.json(result);
    } catch (error) {
        console.error('Error withdrawing report:', error);
        if (error.message === 'Report not found') {
            res.status(404).json({ error: error.message });
        } else if (error.message === 'Not authorized') {
            // Logic in service checks ownership.
            // If service throws Not Authorized (user mismatch), send 403 or 404? Original 404 if not found for user.
            // I'll stick to 404 if not found for user to be safe/consistent?
            // But my service finds by ID first.
            // Let's send 404 for "Report not found" and 403 (or 404) for ownership.
            // Original: `SELECT * FROM expense_reports WHERE id = ? AND user_id = ?`. Empty -> 404.
            // So if exists but different user -> 404.
            // My service: `findUnique({id})` -> `if (user_id !== userId) throw ...`
            // I will map "Not authorized" to 404 to match original behavior closely if desired, or 403.
            // 403 is more correct HTTP, but 404 is more secure (hides existence).
            // Original sends 404. I will send 404 if I can distinguish?
            // Actually, if I just send 404 for both, it's fine.
            // But for now, I'll send 403 for ownership failure to be explicit in debug, or 404 to match.
            // Let's use 404 for user mismatch if possible, or just 403. 403 is fine.
            res.status(404).json({ error: 'Report not found' });
        } else if (error.message === 'Only submitted reports can be withdrawn') {
            res.status(400).json({ error: error.message });
        } else {
            res.status(500).json({ error: 'Failed to withdraw report' });
        }
    }
};

export const submitReport = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        const userName = req.headers['x-user-name'];
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });

        const tenantId = getTenantId(req);
        const result = await expenseReportService.submitReport(req.params.id, userId, userName, tenantId);
        res.json(result);
    } catch (error) {
        console.error('Error submitting report:', error);
        if (error?.statusCode === 400) res.status(400).json({ error: error.message });
        else if (error.message === 'Report not found') res.status(404).json({ error: error.message });
        else if (error.message === 'Not authorized') res.status(404).json({ error: 'Report not found' }); // Match original 404
        else if (error.message.includes('Only draft')) res.status(400).json({ error: error.message });
        else res.status(500).json({ error: 'Failed to submit report' });
    }
};

export const approveReport = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });

        const userName = req.headers['x-user-name'];
        const tenantId = getTenantId(req);
        const userRole = await getUserRole(userId, tenantId);
        const result = await expenseReportService.approveReport(
            req.params.id,
            userId,
            userRole,
            userName,
            hasExpenseScopeOverride(req),
            tenantId
        );
        res.json(result);
    } catch (error) {
        console.error('Error approving report:', error);
        if (error.message === 'Report not found') res.status(404).json({ error: error.message });
        else if (error.message.includes('Not authorized') || error.message.includes('Only accountants')) res.status(403).json({ error: error.message });
        else if (error.message.includes('not in a pending approval')) res.status(400).json({ error: error.message });
        else res.status(500).json({ error: 'Failed to approve report' });
    }
};

export const rejectReport = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });

        const tenantId = getTenantId(req);
        const result = await expenseReportService.rejectReport(req.params.id, userId, req.body.reason, tenantId);
        res.json(result);
    } catch (error) {
        console.error('Error rejecting report:', error);
        if (error.message === 'Report not found') res.status(404).json({ error: error.message });
        else res.status(500).json({ error: 'Failed to reject report' });
    }
};

export const deleteReport = async (req, res) => {
    try {
        const userId = req.headers['x-user-id'];
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });

        const tenantId = getTenantId(req);
        const result = await expenseReportService.deleteReport(req.params.id, userId, tenantId);
        res.json(result);
    } catch (error) {
        console.error('Error deleting report:', error);
        if (error.message === 'Report not found') res.status(404).json({ error: error.message });
        else if (error.message === 'Not authorized') res.status(404).json({ error: 'Report not found' });
        else res.status(500).json({ error: 'Failed to delete report' });
    }
};

export const generateReportPdf = async (req, res) => {
    try {
        const tenantId = getTenantId(req);
        const lang = String(req.query?.lang || 'zh').toLowerCase() === 'en' ? 'en' : 'zh';
        const doc = await expenseReportService.generateReportPdf(req.params.id, tenantId, lang);
        const utf8Name = lang === 'zh' ? `报销单_${req.params.id}.pdf` : `Expense_Report_${req.params.id}.pdf`;
        const asciiFallbackName = `Expense_Report_${req.params.id}.pdf`;
        const encoded = encodeURIComponent(utf8Name);

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${asciiFallbackName}"; filename*=UTF-8''${encoded}`);

        doc.pipe(res);
        doc.end();
    } catch (error) {
        console.error('PDF Generation Error:', error);
        res.status(500).json({ error: error.message });
    }
};

router.get('/expense-reports', getReports);
router.get('/expense-reports/:id', getReports);
router.post('/expense-reports', createReport);
router.put('/expense-reports/:id', updateReport);
router.delete('/expense-reports/:id', deleteReport);
router.get('/expense-reports/:id/pdf', generateReportPdf);
