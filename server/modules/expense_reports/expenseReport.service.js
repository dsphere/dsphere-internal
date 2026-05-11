import prisma from '../../utils/prisma.js';
import { requireTenantId, tenantWhere } from '../../utils/tenantScope.js';
import { createApprovalInstance, applyTaskAction, cancelApprovalInstanceForDomain } from '../approval_center/kernel/approvalKernel.service.js';
import { getActiveApprovalFlowDefinition, resolveApprovalStepsFromStore } from '../approval_center/approvalFlowDefinition.service.js';
import { FLOW_KEYS } from '../approval_center/approvalFlowRegistry.js';
import { syncExpenseReportFromKernelInstance } from '../approval_center/kernel/approvalKernel.expenseIntegration.js';
import { sendEmail } from '../../emailService.js';
import { getExpenseReportTemplate } from '../../templates/email.js';
import { logAction } from '../../auditService.js';
import PDFDocument from 'pdfkit';
import fs from 'fs';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const computeDaysInStage = (stageStartAt) => {
    if (!stageStartAt) return 0;
    const start = new Date(stageStartAt);
    if (Number.isNaN(start.getTime())) return 0;
    const diff = Date.now() - start.getTime();
    if (diff <= 0) return 0;
    return Math.floor(diff / MS_PER_DAY);
};

const sendNotification = async (recipientId, subject, htmlContent, tenantId) => {
    try {
        const tid = requireTenantId(tenantId, 'sendNotification');
        const user = await prisma.users.findFirst({
            where: { id: parseInt(recipientId), tenant_id: tid },
            select: { email: true, name: true }
        });
        if (user?.email) {
            await sendEmail(user.email, subject, htmlContent);
        }
    } catch (e) {
        console.error('Failed to send notification to user ' + recipientId, e);
    }
};

const sendNotificationToRole = async (role, subject, htmlContent, tenantId) => {
    try {
        const users = await getUsersByRoleName(role, tenantId);

        for (const user of users) {
            if (user.email) {
                await sendEmail(user.email, subject, htmlContent);
            }
        }
    } catch (e) {
        console.error('Failed to send notification to role ' + role, e);
    }
};

const parseRoleIds = (value) => {
    if (Array.isArray(value)) return value.map((v) => Number(v)).filter((v) => Number.isFinite(v));
    if (typeof value === 'number') return [value];
    if (typeof value === 'string') {
        const trimmed = value.trim();
        if (!trimmed) return [];
        try {
            const parsed = JSON.parse(trimmed);
            if (Array.isArray(parsed)) return parsed.map((v) => Number(v)).filter((v) => Number.isFinite(v));
            if (typeof parsed === 'number') return [parsed];
            return [];
        } catch {
            const num = Number(trimmed);
            return Number.isFinite(num) ? [num] : [];
        }
    }
    return [];
};

const getUsersByRoleName = async (roleName, tenantId) => {
    const tid = requireTenantId(tenantId, 'getUsersByRoleName');
    const roleRecord = await prisma.roles.findFirst({
        where: { name: roleName, tenant_id: tid },
        select: { id: true }
    });
    if (!roleRecord) return [];
    const allUsers = await prisma.users.findMany({
        where: { tenant_id: tid },
        select: { id: true, name: true, email: true, avatar_url: true, role_ids: true }
    });
    return allUsers.filter((u) => parseRoleIds(u.role_ids).includes(Number(roleRecord.id)));
};

const getDefaultRoleMember = async (roleName, tenantId) => {
    const normalizedRoleName = String(roleName || '').trim();
    if (!normalizedRoleName) {
        return { id: null, name: null, avatarUrl: null };
    }
    try {
        const users = await getUsersByRoleName(normalizedRoleName, tenantId);
        const sorted = users
            .map((u) => ({ id: Number(u.id), name: u.name, avatarUrl: u.avatar_url || null }))
            .filter((u) => Number.isFinite(u.id))
            .sort((a, b) => a.id - b.id);
        const first = sorted.length > 0 ? sorted[0] : null;
        return {
            id: first?.id ? Number(first.id) : null,
            name: first?.name || null,
            avatarUrl: first?.avatarUrl || null
        };
    } catch {
        return { id: null, name: null, avatarUrl: null };
    }
};

const resolveExpenseStageFromStep = (step) => {
    if (!step || typeof step !== 'object') return 'Submitted';
    const roleKey = String(step.approver_role || '').trim();
    if (roleKey) return roleKey;
    if (step.approver_id != null && Number.isFinite(Number(step.approver_id))) return 'Supervisor';
    return 'Submitted';
};

const roleMatches = (actualRoles, requiredRole) => {
    const expected = String(requiredRole || '').trim().toLowerCase();
    if (!expected) return false;
    const roles = Array.isArray(actualRoles) ? actualRoles : [actualRoles];
    return roles.some((role) => String(role || '').trim().toLowerCase() === expected);
};

const parseAuditDetails = (details) => {
    if (!details) return null;
    if (typeof details === 'object') return details;
    if (typeof details !== 'string') return null;
    try {
        return JSON.parse(details);
    } catch {
        return null;
    }
};

const normalizeInvoiceSnapshot = (invoice) => {
    const fileName = String(invoice.file_name || 'Invoice').trim();
    return {
        name: fileName,
        url: invoice.file_url || null,
        type: invoice.file_type || '',
        filePath: invoice.file_path || '',
        invoiceAmount: invoice.amount != null ? Number(invoice.amount) : 0,
        invoiceDate: invoice.invoice_date || null,
        invoiceSeller: invoice.seller || null,
        invoiceNumber: invoice.invoice_number || null,
        invoiceType: invoice.invoice_type || null,
        invoiceCity: invoice.city || null,
        category: invoice.category || null,
        subcategory: invoice.subcategory || null,
        parseFailed: Boolean(invoice.parse_failed)
    };
};

const mapReportItemToLegacyClaimShape = (item) => {
    const snapshot = (item.invoice_snapshot && typeof item.invoice_snapshot === 'object') ? item.invoice_snapshot : {};
    const amount = item.amount != null ? Number(item.amount) : Number(snapshot.invoiceAmount || 0);
    const dateValue = snapshot.invoiceDate || item.created_at || null;
    return {
        id: `report-item-${item.id}`,
        user_id: null,
        amount,
        currency: item.currency || 'CNY',
        category: snapshot.category || null,
        subcategory: snapshot.subcategory || null,
        city: snapshot.invoiceCity || null,
        date: dateValue,
        description: snapshot.name || 'Invoice Attachment',
        status: 'Pending',
        attachments: [snapshot],
        report_id: item.report_id,
        created_at: item.created_at,
        updated_at: item.created_at
    };
};

const parseClaimAttachments = (claim) => {
    if (Array.isArray(claim?.attachments)) return claim.attachments;
    if (typeof claim?.attachments === 'string') {
        try {
            const parsed = JSON.parse(claim.attachments);
            return Array.isArray(parsed) ? parsed : [];
        } catch {
            return [];
        }
    }
    return [];
};

const appendAuthUserId = (url, userId) => {
    const normalized = String(url || '').trim();
    if (!normalized) return null;
    if (normalized.includes('auth_user_id=')) return normalized;
    const joinChar = normalized.includes('?') ? '&' : '?';
    return `${normalized}${joinChar}auth_user_id=${encodeURIComponent(String(userId))}`;
};

const buildInvoicePreviewUrl = (invoice, userId) => {
    if (!invoice) return null;
    const invoiceId = Number(invoice.id);
    if (Number.isFinite(invoiceId) && invoiceId > 0) {
        return `/api/invoices/${invoiceId}/preview?auth_user_id=${encodeURIComponent(String(userId))}`;
    }
    return appendAuthUserId(invoice.file_url || '', userId);
};

const mapInvoiceToReportInvoice = (invoice, userId, reportId, snapshot = null) => {
    const snap = (snapshot && typeof snapshot === 'object') ? snapshot : {};
    return {
        id: `invoice-${invoice?.id ?? Math.random()}`,
        reportId: String(reportId),
        invoiceId: Number.isFinite(Number(invoice?.id)) ? Number(invoice.id) : null,
        name: snap.name || invoice?.file_name || 'Invoice',
        url: buildInvoicePreviewUrl(invoice, userId) || snap.url || null,
        filePath: snap.filePath || invoice?.file_path || '',
        type: snap.type || invoice?.file_type || '',
        invoiceAmount: snap.invoiceAmount != null ? Number(snap.invoiceAmount) : Number(invoice?.amount || 0),
        invoiceDate: snap.invoiceDate || invoice?.invoice_date || null,
        invoiceSeller: snap.invoiceSeller || invoice?.seller || null,
        invoiceNumber: snap.invoiceNumber || invoice?.invoice_number || null,
        invoiceType: snap.invoiceType || invoice?.invoice_type || null,
        invoiceCity: snap.invoiceCity || invoice?.city || null,
        category: snap.category || invoice?.category || null,
        subcategory: snap.subcategory || invoice?.subcategory || null,
        parseFailed: snap.parseFailed != null ? Boolean(snap.parseFailed) : Boolean(invoice?.parse_failed)
    };
};

async function expenseReportBelongsToTenant(reportId, tenantId) {
    const tw = tenantWhere(requireTenantId(tenantId, 'expenseReportBelongsToTenant'));
    const rows = await prisma.$queryRawUnsafe(
        `SELECT 1 AS ok FROM expense_reports WHERE id = ? AND ${tw.whereClause}`,
        parseInt(reportId, 10),
        ...tw.params
    );
    return Boolean(rows?.length);
}

const findTenantScopedExpenseReport = async (reportId, tenantId, options = {}) => {
    const tid = requireTenantId(tenantId, 'findTenantScopedExpenseReport');
    const parsedId = parseInt(reportId, 10);
    if (!Number.isFinite(parsedId) || parsedId <= 0) return null;
    const where = { ...(options.where || {}), id: parsedId, tenant_id: tid };
    return prisma.expense_reports.findFirst({ ...options, where });
};

const mergeExpenseReportTenant = (baseWhere, tenantScopedIds) => {
    if (!tenantScopedIds || tenantScopedIds.length === 0) return baseWhere;
    const normalizedIds = tenantScopedIds
        .map((id) => Number(id))
        .filter((id) => Number.isSafeInteger(id));
    if (normalizedIds.length === 0) return baseWhere;
    const tid = { id: { in: normalizedIds } };
    if (!baseWhere || Object.keys(baseWhere).length === 0) return tid;
    return { AND: [baseWhere, tid] };
};

/** Narrow invoice/claim rows by strict tenant scope only. */
const scopeInvoiceWhere = (base, tenantId) => {
    const t = requireTenantId(tenantId, 'scopeInvoiceWhere');
    return { AND: [base, { tenant_id: t }] };
};

const scopeExpenseClaimWhere = (base, tenantId) => {
    const t = requireTenantId(tenantId, 'scopeExpenseClaimWhere');
    return { AND: [base, { tenant_id: t }] };
};

const releaseReportInvoices = async (tx, reportId, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'releaseReportInvoices');

    // Verify the report belongs to this tenant before accessing related items
    const tw = tenantWhere(tid);
    const validReport = await tx.$queryRawUnsafe(
        `SELECT 1 AS ok FROM expense_reports WHERE id = ? AND ${tw.whereClause}`,
        parseInt(reportId, 10),
        ...tw.params
    );
    if (!validReport?.length) {
        throw new Error('Report not found or access denied');
    }

    const reportItems = await tx.expense_report_items.findMany({
        where: { report_id: parseInt(reportId), tenant_id: tid },
        select: { invoice_id: true }
    });
    const invoiceIds = reportItems
        .map((item) => Number(item.invoice_id))
        .filter((id) => Number.isFinite(id));
    if (invoiceIds.length > 0) {
        await tx.invoices.updateMany({
            where: scopeInvoiceWhere({ id: { in: invoiceIds } }, tid),
            data: { is_used: false }
        });
    }
};

export const getReports = async (userId, userRolesArg, options = {}, tenantId = null) => {
    requireTenantId(tenantId, 'getReports');
    const {
        page = 1,
        limit = 20,
        search = '',
        tab = ''
    } = options;
    const safePage = Math.max(parseInt(page, 10) || 1, 1);
    const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 20, 1), 100);
    const offset = (safePage - 1) * safeLimit;

    const tw = tenantWhere(tenantId);
    const idRows = await prisma.$queryRawUnsafe(`SELECT id FROM expense_reports WHERE ${tw.whereClause}`, ...tw.params);
    let tenantScopedIds = idRows
        .map((r) => Number(r.id))
        .filter((id) => Number.isSafeInteger(id));
    if (tenantScopedIds.length === 0) {
        return {
            data: [],
            pagination: {
                total: 0,
                page: safePage,
                limit: safeLimit,
                totalPages: 1
            },
            counts: {
                my: 0,
                approval: 0
            }
        };
    }

    const userRoles = Array.isArray(userRolesArg) ? userRolesArg : [userRolesArg];
    const numericUserId = parseInt(userId);
    const finalStates = ['Approved', 'Paid', 'Rejected', 'Draft'];
    const where = {};
    void userRoles;

    if (tab === 'my') {
        where.user_id = numericUserId;
    } else if (tab === 'approval') {
        where.AND = [
            { user_id: { not: numericUserId } },
            { status: { notIn: finalStates } },
            { current_approver_id: numericUserId }
        ];
    } else {
        where.OR = [
            { user_id: numericUserId },
            { current_approver_id: numericUserId }
        ];
    }

    if (search) {
        where.AND = [
            ...(where.AND || []),
            {
                OR: [
                    { title: { contains: search } },
                    { description: { contains: search } },
                    { users_expense_reports_user_idTousers: { name: { contains: search } } }
                ]
            }
        ];
    }

    const myWhere = { user_id: numericUserId };
    const approvalWhere = {
        AND: [
            { user_id: { not: numericUserId } },
            { status: { notIn: finalStates } },
            { current_approver_id: numericUserId }
        ]
    };

    const listWhere = mergeExpenseReportTenant(where, tenantScopedIds);
    const myWhereScoped = mergeExpenseReportTenant(myWhere, tenantScopedIds);
    const approvalWhereScoped = mergeExpenseReportTenant(approvalWhere, tenantScopedIds);

    const [reports, total, myCount, approvalCount] = await Promise.all([
        prisma.expense_reports.findMany({
            where: listWhere,
            include: {
                users_expense_reports_user_idTousers: { select: { name: true, avatar_url: true } },
                _count: { select: { expense_claims: true, expense_report_items: true } }
            },
            orderBy: { created_at: 'desc' },
            skip: offset,
            take: safeLimit
        }),
        prisma.expense_reports.count({ where: listWhere }),
        prisma.expense_reports.count({ where: myWhereScoped }),
        prisma.expense_reports.count({ where: approvalWhereScoped })
    ]);

    const items = reports.map(report => ({
        id: report.id.toString(),
        userId: report.user_id.toString(),
        userName: report.users_expense_reports_user_idTousers?.name,
        userAvatarUrl: report.users_expense_reports_user_idTousers?.avatar_url || null,
        title: report.title,
        description: report.description,
        totalAmount: report.total_amount,
        claimCount: report._count.expense_claims > 0 ? report._count.expense_claims : report._count.expense_report_items,
        currency: report.currency,
        status: report.status,
        createdAt: report.created_at,
        daysInStage: computeDaysInStage(report.updated_at || report.created_at),
        approvalStage: report.approval_stage,
        currentApproverId: report.current_approver_id ? report.current_approver_id.toString() : null,
        rejectionReason: report.rejection_reason
    }));

    return {
        data: items,
        pagination: {
            total,
            page: safePage,
            limit: safeLimit,
            totalPages: Math.max(Math.ceil(total / safeLimit), 1)
        },
        counts: {
            my: myCount,
            approval: approvalCount
        }
    };
};

export const getReportClaims = async (reportId, userId, userRolesArg, expenseScopeOverride = false, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'getReportClaims');
    const userRoles = Array.isArray(userRolesArg) ? userRolesArg : [userRolesArg];
    const report = await findTenantScopedExpenseReport(reportId, tid);

    if (!report) throw new Error('Report not found');
    if (!(await expenseReportBelongsToTenant(reportId, tenantId))) throw new Error('Report not found');

    const isOwner = report.user_id === parseInt(userId);
    const isApprover = report.current_approver_id === parseInt(userId);
    void userRoles;
    void expenseScopeOverride;
    if (!isOwner && !isApprover) {
        throw new Error('Not authorized to view these claims');
    }

    const claims = await prisma.expense_claims.findMany({
        where: { report_id: parseInt(reportId), tenant_id: tid },
        orderBy: { date: 'desc' }
    });

    if (claims.length > 0) {
        return claims;
    }

    const reportItems = await prisma.expense_report_items.findMany({
        where: { report_id: parseInt(reportId), tenant_id: tid },
        orderBy: { created_at: 'desc' }
    });

    if (reportItems.length > 0) {
        return reportItems.map(mapReportItemToLegacyClaimShape);
    }

    return claims;
};

export const getReportInvoices = async (reportId, userId, userRolesArg, expenseScopeOverride = false, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'getReportInvoices');
    const userRoles = Array.isArray(userRolesArg) ? userRolesArg : [userRolesArg];
    const report = await findTenantScopedExpenseReport(reportId, tid);

    if (!report) throw new Error('Report not found');
    if (!(await expenseReportBelongsToTenant(reportId, tenantId))) throw new Error('Report not found');

    const isOwner = report.user_id === parseInt(userId);
    const isApprover = report.current_approver_id === parseInt(userId);
    void userRoles;
    void expenseScopeOverride;
    if (!isOwner && !isApprover) {
        throw new Error('Not authorized to view report invoices');
    }

    const reportItems = await prisma.expense_report_items.findMany({
        where: { report_id: parseInt(reportId), tenant_id: tid },
        include: {
            invoices: true
        },
        orderBy: { created_at: 'desc' }
    });

    if (reportItems.length > 0) {
        return reportItems.map((item) => mapInvoiceToReportInvoice(item.invoices, userId, reportId, item.invoice_snapshot));
    }

    const claims = await prisma.expense_claims.findMany({
        where: { report_id: parseInt(reportId), tenant_id: tid },
        orderBy: { date: 'desc' }
    });

    const legacyInvoices = [];
    claims.forEach((claim) => {
        const attachments = parseClaimAttachments(claim);
        attachments.forEach((att, idx) => {
            legacyInvoices.push({
                id: `legacy-${claim.id}-${idx}`,
                reportId: String(reportId),
                invoiceId: null,
                name: att?.name || att?.fileName || att?.originalName || 'Invoice',
                url: att?.url || null,
                filePath: att?.filePath || att?.path || '',
                type: att?.type || '',
                invoiceAmount: att?.invoiceAmount != null ? Number(att.invoiceAmount) : Number(att?.amount || 0),
                invoiceDate: att?.invoiceDate || att?.invoice_date || att?.date || null,
                invoiceSeller: att?.invoiceSeller || att?.seller || att?.sellerName || null,
                invoiceNumber: att?.invoiceNumber || att?.invoice_number || null,
                invoiceType: att?.invoiceType || att?.invoice_type || null,
                invoiceCity: att?.invoiceCity || att?.city || null,
                category: claim.category || null,
                subcategory: claim.subcategory || null,
                parseFailed: Boolean(att?.parseFailed || att?.parse_failed)
            });
        });
    });

    return legacyInvoices;
};

export const getReportApprovalActors = async (reportId, userId, userRolesArg, expenseScopeOverride = false, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'getReportApprovalActors');
    const userRoles = Array.isArray(userRolesArg) ? userRolesArg : [userRolesArg];
    const report = await findTenantScopedExpenseReport(reportId, tid);
    if (!report) throw new Error('Report not found');
    if (!(await expenseReportBelongsToTenant(reportId, tenantId))) throw new Error('Report not found');

    const isOwner = report.user_id === parseInt(userId);
    const isApprover = report.current_approver_id === parseInt(userId);
    void userRoles;
    void expenseScopeOverride;
    if (!isOwner && !isApprover) {
        throw new Error('Not authorized to view approval chain');
    }

    const logs = await prisma.audit_logs.findMany({
        where: {
            entity_type: 'ExpenseReport',
            entity_id: String(reportId),
            action: { in: ['APPROVE', 'REJECT'] },
            tenant_id: tid
        },
        orderBy: { created_at: 'asc' }
    });

    const userIds = [...new Set(
        logs
            .map((log) => Number(log.user_id))
            .filter((id) => Number.isFinite(id) && id > 0)
    )];
    const users = userIds.length > 0
        ? await prisma.users.findMany({
            where: { id: { in: userIds }, tenant_id: tid },
            select: { id: true, name: true, avatar_url: true }
        })
        : [];
    const nameByUserId = new Map(users.map((u) => [Number(u.id), u.name]));
    const avatarByUserId = new Map(users.map((u) => [Number(u.id), u.avatar_url || null]));

    let managerName = null;
    let accountantName = null;
    let rejectedByName = null;
    let currentApproverName = null;
    let managerAvatarUrl = null;
    let accountantAvatarUrl = null;
    let rejectedByAvatarUrl = null;
    let currentApproverAvatarUrl = null;

    if (report.current_approver_id) {
        const currentApprover = await prisma.users.findFirst({
            where: { id: Number(report.current_approver_id), tenant_id: tid },
            select: { name: true, avatar_url: true }
        }).catch(() => null);
        currentApproverName = currentApprover?.name || null;
        currentApproverAvatarUrl = currentApprover?.avatar_url || null;
    }

    let firstRoleStageKey = null;
    try {
        const flowSteps = await resolveApprovalStepsFromStore(FLOW_KEYS.EXPENSE, Number(report.user_id), tid);
        const firstRoleStep = flowSteps.find((step) => String(step?.approver_role || '').trim());
        firstRoleStageKey = firstRoleStep ? String(firstRoleStep.approver_role).trim() : null;
    } catch {
        firstRoleStageKey = null;
    }

    for (const log of logs) {
        const details = parseAuditDetails(log.details);
        const stage = details?.stage;
        const actorUserId = Number(log.user_id);
        const actorName = (log.user_name && log.user_name !== 'System')
            ? log.user_name
            : (nameByUserId.get(Number(log.user_id)) || null);
        const actorAvatarUrl = Number.isFinite(actorUserId) && actorUserId > 0
            ? (avatarByUserId.get(actorUserId) || null)
            : null;

        if (log.action === 'APPROVE') {
            if (!managerName && firstRoleStageKey && stage === firstRoleStageKey) {
                managerName = actorName;
                managerAvatarUrl = actorAvatarUrl;
            }
            if (!accountantName && stage === 'Approved') {
                accountantName = actorName;
                accountantAvatarUrl = actorAvatarUrl;
            }
        }
        if (log.action === 'REJECT' && !rejectedByName) {
            rejectedByName = actorName;
            rejectedByAvatarUrl = actorAvatarUrl;
        }
    }

    const approveActors = logs
        .filter((log) => log.action === 'APPROVE')
        .map((log) => {
            const actorUserId = Number(log.user_id);
            const actorName = (log.user_name && log.user_name !== 'System')
                ? log.user_name
                : (nameByUserId.get(Number(log.user_id)) || null);
            const actorAvatarUrl = Number.isFinite(actorUserId) && actorUserId > 0
                ? (avatarByUserId.get(actorUserId) || null)
                : null;
            return { name: actorName, avatarUrl: actorAvatarUrl };
        })
        .filter((actor) => Boolean(actor.name));

    // Legacy fallback inference when historical logs are sparse/missing.
    const submitter = await prisma.users.findFirst({
        where: { id: Number(report.user_id), tenant_id: tid },
        select: { manager_id: true }
    }).catch(() => null);
    const submitterManagerName = submitter?.manager_id
        ? await prisma.users.findFirst({
            where: { id: Number(submitter.manager_id), tenant_id: tid },
            select: { name: true, avatar_url: true }
        }).then((u) => ({ name: u?.name || null, avatarUrl: u?.avatar_url || null })).catch(() => null)
        : null;

    if (!managerName) {
        const stage = String(report.approval_stage || '');
        if (stage === 'Supervisor') {
            managerName = currentApproverName || submitterManagerName?.name || null;
            managerAvatarUrl = currentApproverAvatarUrl || submitterManagerName?.avatarUrl || null;
        } else if ([firstRoleStageKey, 'Approved', 'Rejected'].filter(Boolean).includes(stage)) {
            managerName = submitterManagerName?.name || null;
            managerAvatarUrl = submitterManagerName?.avatarUrl || null;
        }
    }

    if (!accountantName) {
        const stage = String(report.approval_stage || '');
        if (firstRoleStageKey && stage === firstRoleStageKey) {
            accountantName = currentApproverName;
            accountantAvatarUrl = currentApproverAvatarUrl;
        } else if (['Approved', 'Rejected'].includes(String(report.approval_stage || ''))) {
            const latestApproveActor = approveActors.length > 0 ? approveActors[approveActors.length - 1] : null;
            accountantName = latestApproveActor?.name || null;
            accountantAvatarUrl = latestApproveActor?.avatarUrl || null;
            if (!accountantName && rejectedByName) {
                accountantName = rejectedByName;
                accountantAvatarUrl = rejectedByAvatarUrl;
            }
        }
    }

    if (!accountantName && firstRoleStageKey) {
        const defaultRoleMember = await getDefaultRoleMember(firstRoleStageKey, tid);
        accountantName = defaultRoleMember.name || null;
        accountantAvatarUrl = defaultRoleMember.avatarUrl || null;
    }

    return {
        managerName,
        accountantName,
        rejectedByName,
        currentApproverName,
        managerAvatarUrl,
        accountantAvatarUrl,
        rejectedByAvatarUrl,
        currentApproverAvatarUrl
    };
};

export const getReportBankAccount = async (reportId, userId, userRolesArg, expenseScopeOverride = false, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'getReportBankAccount');
    const userRoles = Array.isArray(userRolesArg) ? userRolesArg : [userRolesArg];
    const report = await findTenantScopedExpenseReport(reportId, tid);
    if (!report) throw new Error('Report not found');
    if (!(await expenseReportBelongsToTenant(reportId, tenantId))) throw new Error('Report not found');

    const isOwner = report.user_id === parseInt(userId);
    const isApprover = report.current_approver_id === parseInt(userId);
    void userRoles;
    void expenseScopeOverride;
    if (!isOwner && !isApprover) {
        throw new Error('Not authorized to view bank account');
    }

    const reportOwner = await prisma.users.findFirst({
        where: { id: Number(report.user_id), tenant_id: tid },
        select: {
            bank_card_number: true,
            bank_name: true
        }
    });

    return {
        bankCardNumber: reportOwner?.bank_card_number || '',
        bankName: reportOwner?.bank_name || ''
    };
};

export const createReport = async (userId, userName, data, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'createReport');
    const activeExpenseFlow = await getActiveApprovalFlowDefinition(FLOW_KEYS.EXPENSE, tid);
    if (!activeExpenseFlow) {
        const err = new Error(
            'Expense approval flow is not configured. Please configure it in Approval Center > Flow Definitions.'
        );
        err.statusCode = 400;
        throw err;
    }
    const { title, description, claimIds, invoiceIds } = data;
    const normalizedClaimIds = Array.isArray(claimIds) ? claimIds.map((id) => parseInt(id)).filter(Number.isFinite) : [];
    const normalizedInvoiceIds = Array.isArray(invoiceIds) ? invoiceIds.map((id) => parseInt(id)).filter(Number.isFinite) : [];

    if (normalizedClaimIds.length === 0 && normalizedInvoiceIds.length === 0) {
        throw new Error('No claims selected');
    }

    return await prisma.$transaction(async (tx) => {
        if (normalizedInvoiceIds.length > 0) {
            const invoices = await tx.invoices.findMany({
                where: scopeInvoiceWhere(
                    {
                        id: { in: normalizedInvoiceIds },
                        user_id: parseInt(userId)
                    },
                    tid
                )
            });

            if (invoices.length !== normalizedInvoiceIds.length) {
                throw new Error('Some invoices not found or do not belong to user');
            }

            const blockedInvoice = invoices.find((inv) => Boolean(inv.is_used));
            if (blockedInvoice) {
                throw new Error(`Invoice ${blockedInvoice.id} is already used in another report`);
            }

            const totalAmount = invoices.reduce((sum, inv) => sum + Number(inv.amount || 0), 0);
            const currency = 'CNY';

            const report = await tx.expense_reports.create({
                data: {
                    user_id: parseInt(userId),
                    tenant_id: tid,
                    title,
                    description: description || '',
                    total_amount: totalAmount,
                    currency,
                    status: 'Draft',
                    approval_stage: 'Draft'
                }
            });

            await tx.expense_report_items.createMany({
                data: invoices.map((inv) => ({
                    tenant_id: tid,
                    report_id: report.id,
                    invoice_id: inv.id,
                    amount: inv.amount,
                    currency,
                    invoice_snapshot: normalizeInvoiceSnapshot(inv)
                }))
            });

            await tx.invoices.updateMany({
                where: scopeInvoiceWhere(
                    {
                        id: { in: normalizedInvoiceIds },
                        user_id: parseInt(userId)
                    },
                    tid
                ),
                data: { is_used: true }
            });

            await logAction(userId, userName, 'CREATE', 'ExpenseReport', report.id.toString(), `Created expense report ${report.id}`, null, tid);

            return {
                id: report.id.toString(),
                userId,
                userName,
                title,
                description,
                totalAmount,
                currency,
                status: 'Draft',
                claimCount: invoices.length,
                createdAt: report.created_at
            };
        }

        const claims = await tx.expense_claims.findMany({
            where: scopeExpenseClaimWhere(
                {
                    id: { in: normalizedClaimIds },
                    user_id: parseInt(userId)
                },
                tid
            )
        });

        if (claims.length !== normalizedClaimIds.length) {
            throw new Error('Some claims not found or do not belong to user');
        }

        const currency = claims[0].currency;
        const totalAmount = claims.reduce((sum, claim) => sum + Number(claim.amount), 0);

        const report = await tx.expense_reports.create({
            data: {
                user_id: parseInt(userId),
                tenant_id: tid,
                title,
                description: description || '',
                total_amount: totalAmount,
                currency,
                status: 'Draft',
                approval_stage: 'Draft'
            }
        });

        await tx.expense_claims.updateMany({
            where: scopeExpenseClaimWhere(
                {
                    id: { in: normalizedClaimIds },
                    user_id: parseInt(userId)
                },
                tid
            ),
            data: { report_id: report.id }
        });

        await logAction(userId, userName, 'CREATE', 'ExpenseReport', report.id.toString(), `Created expense report ${report.id}`, null, tid);

        return {
            id: report.id.toString(),
            userId,
            userName,
            title,
            description,
            totalAmount,
            currency,
            status: 'Draft',
            claimCount: claims.length,
            createdAt: report.created_at
        };
    });
};

export const updateReport = async (reportId, userId, data, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'updateReport');
    const { title, description } = data;

    const report = await findTenantScopedExpenseReport(reportId, tid);

    if (!report) throw new Error('Report not found');
    if (!(await expenseReportBelongsToTenant(reportId, tenantId))) throw new Error('Report not found');
    if (report.user_id !== parseInt(userId)) throw new Error('Not authorized');
    if (report.status !== 'Draft') throw new Error('Only draft reports can be edited');

    await prisma.expense_reports.updateMany({
        where: { id: parseInt(reportId), tenant_id: tid },
        data: { title, description }
    });

    await logAction(userId, null, 'UPDATE', 'ExpenseReport', reportId, `Updated expense report ${reportId}`, null, tid);

    return { message: 'Report updated successfully', id: reportId, title, description };
};

export const withdrawReport = async (reportId, userId, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'withdrawReport');
    const report = await findTenantScopedExpenseReport(reportId, tid);

    if (!report) throw new Error('Report not found');
    if (!(await expenseReportBelongsToTenant(reportId, tenantId))) throw new Error('Report not found');
    if (report.user_id !== parseInt(userId)) throw new Error('Not authorized');
    if (report.status !== 'Submitted') throw new Error('Only submitted reports can be withdrawn');

    const inst = await prisma.approval_instances.findUnique({
        where: { domain_type_domain_id: { domain_type: FLOW_KEYS.EXPENSE, domain_id: String(reportId) }, tenant_id: tid }
    });
    if (inst?.status === 'RUNNING') {
        await cancelApprovalInstanceForDomain(prisma, {
            domainType: FLOW_KEYS.EXPENSE,
            domainId: String(reportId),
            tenantId
        });
    }

    await prisma.expense_reports.updateMany({
        where: { id: parseInt(reportId), tenant_id: tid },
        data: {
            status: 'Draft',
            approval_stage: 'Draft',
            current_approver_id: null
        }
    });

    await logAction(userId, null, 'WITHDRAW', 'ExpenseReport', reportId, `Withdrew expense report ${reportId}`, null, tid);

    return { message: 'Report withdrawn successfully', id: reportId, status: 'Draft' };
};

/** Core submit logic — persists domain state + notifications (used by submitReport). */
export const submitExpenseReportCore = async (reportId, userId, userName, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'submitExpenseReportCore');
    const report = await prisma.expense_reports.findUnique({
        where: { id: parseInt(reportId), tenant_id: tid }
    });

    if (!report) throw new Error('Report not found');
    if (report.user_id !== parseInt(userId)) throw new Error('Not authorized');
    if (report.status !== 'Draft' && report.status !== 'Rejected') {
        throw new Error('Only draft or rejected reports can be submitted');
    }

    const uid = parseInt(userId);
    const prevStatus = report.status;
    const prevStage = report.approval_stage;
    const prevApprover = report.current_approver_id;

    await prisma.expense_reports.updateMany({
        where: { id: parseInt(reportId), tenant_id: tid },
        data: {
            status: 'Submitted',
            approval_stage: 'Submitted',
            current_approver_id: null
        }
    });

    let steps;
    try {
        steps = await resolveApprovalStepsFromStore(FLOW_KEYS.EXPENSE, uid, tid);
    } catch (err) {
        await prisma.expense_reports.updateMany({
            where: { id: parseInt(reportId), tenant_id: tid },
            data: {
                status: prevStatus,
                approval_stage: prevStage,
                current_approver_id: prevApprover
            }
        });
        throw err;
    }

    try {
        await createApprovalInstance({
            domainType: FLOW_KEYS.EXPENSE,
            domainId: String(reportId),
            title: `Expense: ${report.title}`,
            applicantUserId: uid,
            tenantId: tid,
            tasks: steps.map((step, i) => ({
                stepNo: i + 1,
                stepKey: `step_${i + 1}`,
                assigneeUserId: step.approver_id != null ? Number(step.approver_id) : null,
                assigneeRole: step.approver_role || null
            }))
        });
    } catch (err) {
        await prisma.expense_reports.updateMany({
            where: { id: parseInt(reportId), tenant_id: tid },
            data: {
                status: prevStatus,
                approval_stage: prevStage,
                current_approver_id: prevApprover
            }
        });
        throw err;
    }

    const inst = await prisma.approval_instances.findUnique({
        where: { domain_type_domain_id: { domain_type: FLOW_KEYS.EXPENSE, domain_id: String(reportId) }, tenant_id: tid }
    });
    if (inst?.id) {
        await syncExpenseReportFromKernelInstance(prisma, inst.id);
    }

    const reportWithUser = { ...report, userName, totalAmount: report.total_amount };
    const fresh = await prisma.expense_reports.findUnique({ where: { id: parseInt(reportId), tenant_id: tid } });
    const firstPendingTask = inst?.id
        ? await prisma.approval_tasks.findFirst({
            where: { instance_id: inst.id, status: 'PENDING', tenant_id: tid },
            orderBy: { step_no: 'asc' }
        })
        : null;
    if (fresh?.current_approver_id && Number.isFinite(Number(fresh.current_approver_id))) {
        const html = getExpenseReportTemplate('SUBMITTED', reportWithUser);
        await sendNotification(fresh.current_approver_id, `需处理：新报销单 ${report.title}`, html, tid);
    } else if (firstPendingTask?.assignee_role) {
        const html = getExpenseReportTemplate('SUBMITTED', reportWithUser);
        await sendNotificationToRole(String(firstPendingTask.assignee_role), `需处理：新报销单 ${report.title}`, html, tenantId);
    }

    await logAction(userId, userName, 'SUBMIT', 'ExpenseReport', reportId, `Submitted expense report ${reportId}`, null, tenantId);

    return {
        message: 'Report submitted successfully',
        id: reportId,
        status: 'Submitted',
        stage: fresh?.approval_stage ?? 'Submitted',
        currentApproverId: fresh?.current_approver_id ?? null
    };
};

export const submitReport = async (reportId, userId, userName, tenantId = null) => {
    return submitExpenseReportCore(reportId, userId, userName, tenantId);
};

const approveReportLegacy = async (reportId, approverId, approverRolesArg, approverName = null, expenseScopeOverride = false, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'approveReportLegacy');
    const report = await findTenantScopedExpenseReport(reportId, tid);

    if (!report) throw new Error('Report not found');
    if (!(await expenseReportBelongsToTenant(reportId, tenantId))) throw new Error('Report not found');

    const uid = Number(report.user_id);
    const steps = await resolveApprovalStepsFromStore(FLOW_KEYS.EXPENSE, uid, tenantId);
    if (!Array.isArray(steps) || steps.length === 0) {
        throw new Error('Report is not in a pending approval state');
    }

    let currentStepIndex = -1;
    if (report.current_approver_id != null) {
        currentStepIndex = steps.findIndex(
            (step) => step.approver_id != null && Number(step.approver_id) === Number(report.current_approver_id)
        );
    }
    if (currentStepIndex < 0) {
        const stage = String(report.approval_stage || '').trim();
        currentStepIndex = steps.findIndex((step) => String(step.approver_role || '').trim() === stage);
    }
    if (currentStepIndex < 0) {
        currentStepIndex = 0;
    }
    const currentStep = steps[currentStepIndex];
    if (!currentStep) {
        throw new Error('Report is not in a pending approval state');
    }

    if (!expenseScopeOverride) {
        if (currentStep.approver_id != null) {
            if (Number(currentStep.approver_id) !== Number(approverId)) {
                throw new Error('Not authorized to approve this report');
            }
        } else if (currentStep.approver_role) {
            if (!roleMatches(approverRolesArg, currentStep.approver_role)) {
                throw new Error('Not authorized to approve this report');
            }
        } else if (report.current_approver_id !== parseInt(approverId)) {
            throw new Error('Not authorized to approve this report');
        }
    }

    const nextStep = steps[currentStepIndex + 1] || null;
    let nextStage = report.approval_stage;
    let nextStatus = report.status;
    let nextApprover = null;
    if (nextStep) {
        nextStage = resolveExpenseStageFromStep(nextStep);
        nextApprover = nextStep.approver_id != null ? Number(nextStep.approver_id) : null;
        if ((nextApprover == null || !Number.isFinite(nextApprover)) && nextStep.approver_role) {
            const defaultRoleMember = await getDefaultRoleMember(nextStep.approver_role, tenantId);
            nextApprover = defaultRoleMember.id;
        }
    } else {
        nextStage = 'Approved';
        nextStatus = 'Approved';
    }

    await prisma.expense_reports.updateMany({
        where: { id: parseInt(reportId), tenant_id: tid },
        data: {
            status: nextStatus,
            approval_stage: nextStage,
            current_approver_id: nextApprover
        }
    });

    const reportMapped = { ...report, totalAmount: report.total_amount };
    if (nextStatus !== 'Approved' && nextStep) {
        const html = getExpenseReportTemplate('APPROVED_MANAGER', reportMapped);
        if (nextApprover != null && Number.isFinite(Number(nextApprover))) {
            await sendNotification(nextApprover, `需处理：报销单 ${report.title} 待处理`, html, tenantId);
        } else if (nextStep.approver_role) {
            await sendNotificationToRole(String(nextStep.approver_role), `需处理：报销单 ${report.title} 待处理`, html, tenantId);
        }
    } else if (nextStatus === 'Approved') {
        const html = getExpenseReportTemplate('APPROVED_FINAL', reportMapped);
        await sendNotification(report.user_id, `报销单已批准：${report.title}`, html, tenantId);
    }

    await logAction(
        approverId,
        approverName,
        'APPROVE',
        'ExpenseReport',
        reportId,
        { message: `Approved expense report ${reportId}`, stage: nextStage }
    );

    return { message: 'Report approved successfully', id: reportId, status: nextStatus, stage: nextStage };
};

export const approveReport = async (reportId, approverId, approverRolesArg, approverName = null, expenseScopeOverride = false, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'approveReport');
    const report = await findTenantScopedExpenseReport(reportId, tid);

    if (!report) throw new Error('Report not found');
    if (!(await expenseReportBelongsToTenant(reportId, tenantId))) throw new Error('Report not found');

    const inst = await prisma.approval_instances.findUnique({
        where: { domain_type_domain_id: { domain_type: FLOW_KEYS.EXPENSE, domain_id: String(reportId) }, tenant_id: tid }
    });

    if (inst && inst.status === 'RUNNING') {
        const task = await prisma.approval_tasks.findFirst({
            where: { instance_id: inst.id, status: 'PENDING', tenant_id: tid },
            orderBy: { step_no: 'asc' }
        });
        if (!task) {
            throw new Error('Report is not in a pending approval state');
        }

        await applyTaskAction({
            taskId: task.id,
            actionKey: 'APPROVE',
            actorUserId: approverId,
            comment: null,
            clientEntry: 'expense_module',
            tenantId: tid,
            authorizationContext: {
                expenseLegacy: {
                    expenseScopeOverride: Boolean(expenseScopeOverride)
                }
            }
        });

        await logAction(
            approverId,
            approverName,
            'APPROVE',
            'ExpenseReport',
            reportId,
            { message: `Approved expense report ${reportId}`, kernel: true }
        );

        const fresh = await prisma.expense_reports.findFirst({ where: { id: parseInt(reportId), tenant_id: tid } });
        const reportMapped = { ...report, totalAmount: report.total_amount };
        const pendingTask = await prisma.approval_tasks.findFirst({
            where: { instance_id: inst.id, status: 'PENDING', tenant_id: tid },
            orderBy: { step_no: 'asc' }
        });

        if (fresh?.status === 'Approved') {
            const html = getExpenseReportTemplate('APPROVED_FINAL', reportMapped);
        await sendNotification(report.user_id, `报销单已批准：${report.title}`, html, tenantId);
        } else if (fresh?.status === 'Submitted') {
            const html = getExpenseReportTemplate('APPROVED_MANAGER', reportMapped);
            if (fresh?.current_approver_id && Number.isFinite(Number(fresh.current_approver_id))) {
                await sendNotification(fresh.current_approver_id, `需处理：报销单 ${report.title} 待处理`, html, tenantId);
            } else if (pendingTask?.assignee_role) {
                await sendNotificationToRole(String(pendingTask.assignee_role), `需处理：报销单 ${report.title} 待处理`, html, tenantId);
            }
        }

        return {
            message: 'Report approved successfully',
            id: reportId,
            status: fresh?.status ?? report.status,
            stage: fresh?.approval_stage ?? report.approval_stage
        };
    }

    return approveReportLegacy(reportId, approverId, approverRolesArg, approverName, expenseScopeOverride, tenantId);
};

export const rejectReport = async (reportId, userId, reason, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'rejectReport');
    const report = await findTenantScopedExpenseReport(reportId, tid);

    if (!report) throw new Error('Report not found');
    if (!(await expenseReportBelongsToTenant(reportId, tenantId))) throw new Error('Report not found');

    const inst = await prisma.approval_instances.findUnique({
        where: { domain_type_domain_id: { domain_type: FLOW_KEYS.EXPENSE, domain_id: String(reportId) }, tenant_id: tid }
    });

    if (inst && inst.status === 'RUNNING') {
        const task = await prisma.approval_tasks.findFirst({
            where: { instance_id: inst.id, status: 'PENDING', tenant_id: tid },
            orderBy: { step_no: 'asc' }
        });
        if (!task) {
            throw new Error('Report is not in a pending approval state');
        }

        await applyTaskAction({
            taskId: task.id,
            actionKey: 'REJECT',
            actorUserId: userId,
            comment: reason != null ? String(reason) : null,
            clientEntry: 'expense_module',
            tenantId: tid
        });

        await prisma.$transaction(async (tx) => {
            await releaseReportInvoices(tx, reportId, tid);
        });

        const reportMapped = { ...report, totalAmount: report.total_amount };
        const html = getExpenseReportTemplate('REJECTED', reportMapped, reason);
        await sendNotification(report.user_id, `报销单已驳回：${report.title}`, html, tenantId);

        await logAction(
            userId,
            null,
            'REJECT',
            'ExpenseReport',
            reportId,
            { message: `Rejected expense report ${reportId}`, reason }
        );

        return { message: 'Report rejected and claims released', id: reportId, status: 'Rejected' };
    }

    await prisma.$transaction(async (tx) => {
        await tx.expense_claims.updateMany({
            where: scopeExpenseClaimWhere({ report_id: parseInt(reportId) }, tid),
            data: { status: 'Pending', report_id: null }
        });
        await releaseReportInvoices(tx, reportId, tid);

        await tx.expense_reports.update({
            where: { id: parseInt(reportId), tenant_id: tid },
            data: {
                status: 'Rejected',
                approval_stage: 'Rejected',
                current_approver_id: null,
                rejection_reason: reason || null
            }
        });
    });

    const reportMapped = { ...report, totalAmount: report.total_amount };
    const html = getExpenseReportTemplate('REJECTED', reportMapped, reason);
    await sendNotification(report.user_id, `报销单已驳回：${report.title}`, html, tenantId);

    await logAction(
        userId,
        null,
        'REJECT',
        'ExpenseReport',
        reportId,
        { message: `Rejected expense report ${reportId}`, reason }
    );

    return { message: 'Report rejected and claims released', id: reportId, status: 'Rejected' };
};

export const deleteReport = async (reportId, userId, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'deleteReport');
    const report = await findTenantScopedExpenseReport(reportId, tid);

    if (!report) throw new Error('Report not found');
    if (!(await expenseReportBelongsToTenant(reportId, tenantId))) throw new Error('Report not found');
    if (report.user_id !== parseInt(userId)) throw new Error('Not authorized');

    await prisma.$transaction(async (tx) => {
        await tx.expense_claims.updateMany({
            where: scopeExpenseClaimWhere({ report_id: parseInt(reportId) }, tid),
            data: { report_id: null }
        });
        await releaseReportInvoices(tx, reportId, tid);

        await tx.expense_reports.delete({
            where: { id: parseInt(reportId), tenant_id: tid }
        });
    });

    await logAction(userId, null, 'DELETE', 'ExpenseReport', reportId, `Deleted expense report ${reportId}`, null, tid);

    return { message: 'Report deleted successfully' };
};

import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const getPdfLabels = (useZh) => {
    if (useZh) {
        return {
            generatedAt: '生成时间',
            title: '报销单摘要',
            reportTitle: '报销标题',
            reportNo: '单号',
            status: '状态',
            submitter: '提交人',
            createdDate: '创建日期',
            totalAmount: '总金额',
            date: '日期',
            category: '类别',
            description: '说明',
            amount: '金额',
            invoiceDetails: '发票详情',
            fileName: '文件名',
            invoiceNo: '发票号',
            seller: '销售方',
            noInvoices: '未附发票。'
        };
    }
    return {
        generatedAt: 'Generated At',
        title: 'Expense Report Summary',
        reportTitle: 'Report Title',
        reportNo: 'Report No.',
        status: 'Status',
        submitter: 'Submitter',
        createdDate: 'Created Date',
        totalAmount: 'Total Amount',
        date: 'Date',
        category: 'Category',
        description: 'Description',
        amount: 'Amount',
        invoiceDetails: 'Invoice Details',
        fileName: 'File Name',
        invoiceNo: 'Invoice No.',
        seller: 'Seller',
        noInvoices: 'No invoice attachments.'
    };
};

export const generateReportPdf = async (reportId, tenantId = null, lang = 'zh') => {
    const tid = requireTenantId(tenantId, 'generateReportPdf');
    const report = await prisma.expense_reports.findFirst({
        where: { id: parseInt(reportId), tenant_id: tid },
        include: {
            users_expense_reports_user_idTousers: { select: { name: true, email: true } },
            expense_claims: { orderBy: { date: 'asc' } },
            expense_report_items: { orderBy: { created_at: 'asc' } }
        }
    });

    if (!report) throw new Error('Report not found');

    const doc = new PDFDocument({ margin: 50 });
    const normalizedClaims = (Array.isArray(report.expense_claims) && report.expense_claims.length > 0)
        ? report.expense_claims
        : (Array.isArray(report.expense_report_items) ? report.expense_report_items : []).map(mapReportItemToLegacyClaimShape);

    const requestedLang = String(lang || 'zh').toLowerCase() === 'en' ? 'en' : 'zh';
    const locale = requestedLang === 'zh' ? 'zh-CN' : 'en-US';
    // Register Chinese font only when available; fallback to built-in Helvetica to avoid 500.
    const fontPath = path.join(__dirname, '../../fonts/NotoSansSC-Regular.ttf');
    const canUseChineseFont = requestedLang === 'zh' && fs.existsSync(fontPath);
    const useZh = requestedLang === 'zh' && canUseChineseFont;
    if (requestedLang === 'zh' && !canUseChineseFont) {
        console.warn(
            `[expense-report-pdf] zh font missing, fallback to Helvetica. expected_font_path=${fontPath} report_id=${reportId}`
        );
    }
    const labels = getPdfLabels(useZh);
    if (canUseChineseFont) {
        doc.registerFont('NotoSansSC', fontPath);
    }
    const fontName = canUseChineseFont ? 'NotoSansSC' : 'Helvetica';

    // --- Header ---
    doc.font(fontName)
        .fillColor('#444444')
        .fontSize(20)
        .text(labels.title, 50, 57)
        .fontSize(10)
        .text(`${labels.generatedAt}: ${new Date().toLocaleDateString(locale)}`, 200, 65, { align: 'right' });

    doc.moveDown();
    doc.strokeColor('#aaaaaa').lineWidth(1).moveTo(50, 80).lineTo(550, 80).stroke();

    // --- Report Details ---
    const userName = report.users_expense_reports_user_idTousers?.name || 'Unknown';
    const userEmail = report.users_expense_reports_user_idTousers?.email || '';

    let y = 100;
    doc.fillColor('#000000').fontSize(12).font(fontName);
    doc.text(`${labels.reportTitle}: ${report.title}`, 50, y);
    y += 20;

    doc.fontSize(10);
    doc.text(`${labels.reportNo}: #${report.id}`, 50, y);
    doc.text(`${labels.status}: ${report.status}`, 300, y);
    y += 15;

    doc.text(`${labels.submitter}: ${userName} (${userEmail})`, 50, y);
    doc.text(`${labels.createdDate}: ${report.created_at ? new Date(report.created_at).toLocaleDateString(locale) : '-'}`, 300, y);
    y += 15;

    doc.font(fontName);
    const currencySymbol = report.currency === 'CNY' ? '¥' : '$';
    doc.text(`${labels.totalAmount}: ${currencySymbol}${Number(report.total_amount).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, 50, y);
    y += 30;

    // --- Claims Table Header ---
    doc.strokeColor('#aaaaaa').lineWidth(1).moveTo(50, y).lineTo(550, y).stroke();
    y += 10;

    doc.font(fontName).fontSize(10);
    doc.text(labels.date, 50, y);
    doc.text(labels.category, 130, y);
    doc.text(labels.description, 230, y);
    doc.text(labels.amount, 480, y, { width: 70, align: 'right' });

    y += 15;
    doc.strokeColor('#aaaaaa').lineWidth(1).moveTo(50, y).lineTo(550, y).stroke();
    y += 10;

    // --- Claims Rows ---
    doc.font(fontName).fontSize(10);

    for (const claim of normalizedClaims) {
        // Check for page break
        if (y > 700) {
            doc.addPage();
            y = 50;
        }

        const dateStr = claim.date ? new Date(claim.date).toLocaleDateString(locale) : '-';
        const category = claim.category || '-';
        const description = claim.description || '-';
        const amountStr = `${currencySymbol}${Number(claim.amount).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

        doc.text(dateStr, 50, y);
        doc.text(category, 130, y);

        // Handle potentially long description
        doc.text(description, 230, y, { width: 220, ellipsis: true });

        doc.text(amountStr, 480, y, { width: 70, align: 'right' });

        y += 20;
    }

    // --- Footer line ---
    doc.strokeColor('#aaaaaa').lineWidth(1).moveTo(50, y).lineTo(550, y).stroke();

    // --- Detailed Invoices ---
    // --- Invoice Details Table ---

    // Ensure we have enough space for the header or start a new page
    if (y > 650) {
        doc.addPage();
        y = 50;
    } else {
        y += 40;
    }

    doc.font(fontName).fontSize(14).fillColor('#444444');
    doc.text(labels.invoiceDetails, 50, y);
    y += 30;

    // Table Header
    doc.fontSize(9).fillColor('#000000');
    doc.text(labels.category, 50, y);
    doc.text(labels.fileName, 130, y);
    doc.text(labels.invoiceNo, 230, y);
    doc.text(labels.date, 310, y);
    doc.text(labels.seller, 380, y);
    doc.text(labels.amount, 480, y, { width: 70, align: 'right' });

    y += 15;
    doc.strokeColor('#aaaaaa').lineWidth(1).moveTo(50, y).lineTo(550, y).stroke();
    y += 10;

    let hasInvoices = false;

    for (const claim of normalizedClaims) {
        const attachments = parseClaimAttachments(claim);

        if (Array.isArray(attachments) && attachments.length > 0) {
            hasInvoices = true;
            for (const att of attachments) {
                if (y > 720) {
                    doc.addPage();
                    y = 50; // Restart y at top of new page
                    // Re-print header for continuity
                    doc.fontSize(9).fillColor('#000000');
                    doc.text(labels.category, 50, y);
                    doc.text(labels.fileName, 130, y);
                    doc.text(labels.invoiceNo, 230, y);
                    doc.text(labels.date, 310, y);
                    doc.text(labels.seller, 380, y);
                    doc.text(labels.amount, 480, y, { width: 70, align: 'right' });
                    y += 15;
                    doc.strokeColor('#aaaaaa').lineWidth(1).moveTo(50, y).lineTo(550, y).stroke();
                    y += 10;
                }

                const category = claim.category || '-';
                const fileName = att.name || att.fileName || att.originalName || 'Untitled';
                const invoiceNo = att.invoiceNumber || att.invoice_number || '-';

                let invoiceDate = '-';
                const dateVal = att.date || att.invoiceDate || att.invoice_date;
                if (dateVal) {
                    try {
                        invoiceDate = new Date(dateVal).toLocaleDateString(locale);
                    } catch { /* ignore */ }
                }

                const seller = att.seller || att.sellerName || att.invoiceSeller || '-';

                let amountStr = '-';
                const amt = att.amount || att.totalAmount || att.invoiceAmount;
                if (amt !== undefined && amt !== null && amt !== '') {
                    amountStr = `${currencySymbol}${Number(amt).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
                }

                doc.fontSize(9).fillColor('#000000');
                doc.text(category, 50, y, { width: 75, ellipsis: true });
                doc.text(fileName, 130, y, { width: 95, ellipsis: true });
                doc.text(invoiceNo, 230, y, { width: 75, ellipsis: true });
                doc.text(invoiceDate, 310, y, { width: 65, ellipsis: true });
                doc.text(seller, 380, y, { width: 95, ellipsis: true });
                doc.text(amountStr, 480, y, { width: 70, align: 'right' });

                y += 20;
            }
        }
    }

    if (!hasInvoices) {
        doc.fontSize(10).fillColor('#666666').text(labels.noInvoices, 50, y);
    }

    return doc;
};
