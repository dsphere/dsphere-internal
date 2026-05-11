// Invoice Service
// Handles business logic for invoice management

import db from '../../utils/db.js';
import { requireTenantId, withTenantId } from '../../utils/tenantScope.js';

const normalizeText = (value) => String(value || '').trim();
const parseJsonArray = (value) => {
    if (Array.isArray(value)) return value;
    if (typeof value === 'string') {
        const raw = value.trim();
        if (!raw) return [];
        try {
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? parsed : [];
        } catch {
            return [];
        }
    }
    return [];
};

const ensureUniqueInvoiceMd5 = async (md5, excludeId = null, tenantId = null) => {
    const normalizedMd5 = normalizeText(md5);
    if (!normalizedMd5) return;

    let query = db('invoices')
        .where('md5', normalizedMd5)
        .modify((qb) => {
            if (tenantId) qb.andWhere('tenant_id', tenantId);
        })
        .first('id', 'file_name');

    if (excludeId !== null && excludeId !== undefined) {
        query = query.whereNot('id', Number(excludeId));
    }

    const duplicated = await query;
    if (duplicated) {
        throw new Error(`Duplicate invoice file detected: MD5 already exists (Invoice ID: ${duplicated.id})`);
    }
};

const ensureUniqueInvoiceNumber = async (invoiceNumber, excludeId = null, tenantId = null) => {
    const normalizedNumber = normalizeText(invoiceNumber);
    if (!normalizedNumber) return;

    let query = db('invoices')
        .where('invoice_number', normalizedNumber)
        .modify((qb) => {
            if (tenantId) qb.andWhere('tenant_id', tenantId);
        })
        .first('id', 'file_name');

    if (excludeId !== null && excludeId !== undefined) {
        query = query.whereNot('id', Number(excludeId));
    }

    const duplicated = await query;
    if (duplicated) {
        throw new Error(`Duplicate invoice number detected: ${normalizedNumber} already exists (Invoice ID: ${duplicated.id})`);
    }
};

/**
 * Get all invoices for a user
 * @param {number} userId - User ID
 * @param {object} filters - Optional filters (is_used, category, date_from, date_to)
 * @returns {Promise<Array>} List of invoices
 */
export async function getInvoices(userId, filters = {}, tenantId = null) {
    const tid = requireTenantId(tenantId, 'getInvoices');
    let query = db('invoices').where({ user_id: userId }).andWhere('tenant_id', tid);

    if (filters.is_used !== undefined) {
        query = query.where({ is_used: filters.is_used });
    }

    if (filters.category) {
        query = query.where({ category: filters.category });
    }

    if (filters.date_from) {
        query = query.where('invoice_date', '>=', filters.date_from);
    }

    if (filters.date_to) {
        query = query.where('invoice_date', '<=', filters.date_to);
    }

    const invoices = await query.orderBy('created_at', 'desc');
    const invoiceIds = invoices.map((inv) => Number(inv.id)).filter((id) => Number.isFinite(id) && id > 0);
    let latestReportByInvoiceId = new Map();

    if (invoiceIds.length > 0) {
        const links = await db('expense_report_items as eri')
            .leftJoin('expense_reports as er', 'er.id', 'eri.report_id')
            .whereIn('eri.invoice_id', invoiceIds)
            .andWhere('er.tenant_id', tid)
            .select(
                'eri.invoice_id',
                'er.id as report_id',
                'er.status as report_status',
                'er.created_at as report_created_at'
            )
            .orderBy([
                { column: 'eri.invoice_id', order: 'asc' },
                { column: 'er.created_at', order: 'desc' },
                { column: 'er.id', order: 'desc' }
            ]);

        for (const row of links) {
            const iid = Number(row.invoice_id);
            if (!Number.isFinite(iid) || latestReportByInvoiceId.has(iid)) continue;
            latestReportByInvoiceId.set(iid, {
                reportId: row.report_id ? Number(row.report_id) : null,
                reportStatus: row.report_status ? String(row.report_status) : null
            });
        }
    }

    let linkedAdvanceByInvoiceId = new Map();
    if (invoiceIds.length > 0) {
        const advances = await db('employee_loan_advances')
            .select('id', 'status', 'need_writeoff', 'invoice_file_ids')
            .where({ user_id: userId })
            .andWhere('tenant_id', tid)
            .whereNotNull('invoice_file_ids')
            .orderBy('id', 'desc');
        for (const adv of advances) {
            const ids = parseJsonArray(adv.invoice_file_ids)
                .map((x) => Number(x))
                .filter((x) => Number.isFinite(x) && x > 0);
            for (const iid of ids) {
                if (!invoiceIds.includes(iid)) continue;
                if (linkedAdvanceByInvoiceId.has(iid)) continue;
                linkedAdvanceByInvoiceId.set(iid, {
                    advanceId: Number(adv.id),
                    advanceStatus: String(adv.status || ''),
                    needWriteoff: adv.need_writeoff == null ? true : Boolean(adv.need_writeoff)
                });
            }
        }
    }

    return invoices.map(inv => {
        const link = latestReportByInvoiceId.get(Number(inv.id));
        const linkedAdvance = linkedAdvanceByInvoiceId.get(Number(inv.id));
        inv.expense_report_id = link?.reportId ?? null;
        inv.expense_report_status = link?.reportStatus ?? null;
        inv.approval_completed = inv.expense_report_status === 'Approved' || inv.expense_report_status === 'Paid';
        inv.employee_loan_advance_id = linkedAdvance?.advanceId ?? null;
        inv.employee_loan_advance_status = linkedAdvance?.advanceStatus ?? null;
        inv.employee_loan_advance_need_writeoff = linkedAdvance?.needWriteoff ?? null;

        if (inv.file_path && inv.file_url && inv.file_url.includes('aliyuncs.com')) {
            // Use local proxy with auth token for direct browser access
            inv.file_url = `/api/invoices/${inv.id}/preview?auth_user_id=${userId}`;
        }
        return inv;
    });
}

/**
 * Get a single invoice by ID
 * @param {number} id - Invoice ID
 * @param {number} userId - User ID (for authorization)
 * @returns {Promise<object|null>} Invoice object or null
 */
export async function getInvoiceById(id, userId, tenantId = null) {
    const tid = requireTenantId(tenantId, 'getInvoiceById');
    const invoice = await db('invoices')
        .where({ id, user_id: userId })
        .andWhere('tenant_id', tid)
        .first();

    if (invoice && invoice.file_path && invoice.file_url && invoice.file_url.includes('aliyuncs.com')) {
        invoice.file_url = `/api/invoices/${invoice.id}/preview?auth_user_id=${userId}`;
    }

    return invoice;
}

/**
 * Get invoice for preview with expense-approver access.
 * Allows owner access and current approver access for linked expense reports.
 * @param {number} id - Invoice ID
 * @param {number} viewerUserId - Viewer user ID
 * @returns {Promise<object|null>} Invoice object or null
 */
export async function getInvoiceByIdForPreview(id, viewerUserId, tenantId = null) {
    const tid = requireTenantId(tenantId, 'getInvoiceByIdForPreview');
    const invoice = await db('invoices')
        .where({ id })
        .andWhere('tenant_id', tid)
        .first();

    if (!invoice) {
        return null;
    }

    const normalizedViewerId = Number(viewerUserId);
    if (!Number.isFinite(normalizedViewerId) || normalizedViewerId <= 0) {
        return null;
    }
    const isOwner = Number(invoice.user_id) === normalizedViewerId;

    if (!isOwner) {
        const reportLink = await db('expense_report_items as eri')
            .join('expense_reports as er', 'er.id', 'eri.report_id')
            .where('eri.invoice_id', id)
            .andWhere('er.tenant_id', tid)
            .andWhere('er.current_approver_id', normalizedViewerId)
            .first('er.id');

        let hasWriteoffAccess = false;
        const writeoffId = Number(invoice.employee_loan_writeoff_id);
        if (!reportLink && Number.isFinite(writeoffId) && writeoffId > 0) {
            const directWriteoffParticipant = await db('employee_loan_writeoff_approvals as woa')
                .join('employee_loan_writeoffs as w', 'w.id', 'woa.writeoff_id')
                .where('woa.writeoff_id', writeoffId)
                .andWhere('w.tenant_id', tid)
                .andWhere('woa.approver_id', normalizedViewerId)
                .whereIn('woa.status', ['Pending', 'Approved', 'Rejected'])
                .first('woa.id');
            hasWriteoffAccess = Boolean(directWriteoffParticipant);

            if (!hasWriteoffAccess) {
                const viewer = await db('users')
                    .where({ id: normalizedViewerId })
                    .andWhere('tenant_id', tid)
                    .first('role_ids');
                const roleIds = parseJsonArray(viewer?.role_ids)
                    .map((x) => Number(x))
                    .filter((x) => Number.isFinite(x) && x > 0);

                if (roleIds.length > 0) {
                    const roleNames = [];
                    for (const roleId of roleIds) {
                        const role = await db('roles')
                            .where({ id: roleId })
                            .andWhere('tenant_id', tid)
                            .first('name');
                        const roleName = String(role?.name || '').trim();
                        if (roleName) roleNames.push(roleName);
                    }
                    if (roleNames.length > 0) {
                        const roleBasedPendingStep = await db('employee_loan_writeoff_approvals as woa')
                            .join('employee_loan_writeoffs as w', 'w.id', 'woa.writeoff_id')
                            .where('woa.writeoff_id', writeoffId)
                            .andWhere('w.tenant_id', tid)
                            .andWhere('woa.status', 'Pending')
                            .whereIn('woa.approver_role', roleNames)
                            .first('woa.id');
                        hasWriteoffAccess = Boolean(roleBasedPendingStep);
                    }
                }
            }
        }

        if (!reportLink && !hasWriteoffAccess) {
            return null;
        }
    }

    if (invoice.file_path && invoice.file_url && invoice.file_url.includes('aliyuncs.com')) {
        invoice.file_url = `/api/invoices/${invoice.id}/preview?auth_user_id=${normalizedViewerId}`;
    }

    return invoice;
}

/**
 * Create a new invoice
 * @param {object} invoiceData - Invoice data
 * @returns {Promise<object>} Created invoice
 */
export async function createInvoice(invoiceData, tenantId = null) {
    const tid = requireTenantId(tenantId, 'createInvoice');
    // Format date if provided (convert ISO string to YYYY-MM-DD)
    // Convert empty strings to null for nullable fields
    const formattedData = { ...invoiceData };

    // Handle invoice_date: convert empty string to null, or format valid dates
    if (formattedData.invoice_date !== undefined) {
        if (formattedData.invoice_date === '' || formattedData.invoice_date === null) {
            formattedData.invoice_date = null;
        } else {
            const date = new Date(formattedData.invoice_date);
            formattedData.invoice_date = date.toISOString().split('T')[0]; // YYYY-MM-DD
        }
    }

    // Convert empty strings to null for other nullable fields
    const nullableFields = ['invoice_number', 'seller', 'invoice_type', 'city', 'category', 'subcategory', 'notes'];
    nullableFields.forEach(field => {
        if (formattedData[field] === '') {
            formattedData[field] = null;
        }
    });

    await ensureUniqueInvoiceMd5(formattedData.md5, null, tid);
    await ensureUniqueInvoiceNumber(formattedData.invoice_number, null, tid);

    const [id] = await db('invoices').insert(withTenantId(formattedData, tid));
    return await db('invoices').where({ id }).first();
}

/**
 * Update an invoice
 * @param {number} id - Invoice ID
 * @param {number} userId - User ID (for authorization)
 * @param {object} updates - Fields to update
 * @returns {Promise<object|null>} Updated invoice or null
 */
export async function updateInvoice(id, userId, updates, tenantId = null) {
    const tid = requireTenantId(tenantId, 'updateInvoice');
    const invoice = await getInvoiceById(id, userId, tid);
    if (!invoice) {
        return null;
    }

    // Format date if provided (convert ISO string to YYYY-MM-DD)
    // Convert empty strings to null for nullable fields
    const formattedUpdates = { ...updates };

    // Handle invoice_date: convert empty string to null, or format valid dates
    if (formattedUpdates.invoice_date !== undefined) {
        if (formattedUpdates.invoice_date === '' || formattedUpdates.invoice_date === null) {
            formattedUpdates.invoice_date = null;
        } else {
            const date = new Date(formattedUpdates.invoice_date);
            formattedUpdates.invoice_date = date.toISOString().split('T')[0]; // YYYY-MM-DD
        }
    }

    // Convert empty strings to null for other nullable fields
    const nullableFields = ['invoice_number', 'seller', 'invoice_type', 'city', 'category', 'subcategory', 'notes'];
    nullableFields.forEach(field => {
        if (formattedUpdates[field] === '') {
            formattedUpdates[field] = null;
        }
    });

    await ensureUniqueInvoiceMd5(formattedUpdates.md5, id, tid);
    await ensureUniqueInvoiceNumber(formattedUpdates.invoice_number, id, tid);

    await db('invoices')
        .where({ id, user_id: userId })
        .modify((qb) => {
            qb.andWhere('tenant_id', tid);
        })
        .update({
            ...formattedUpdates,
            updated_at: db.fn.now()
        });

    return await getInvoiceById(id, userId, tid);
}

/**
 * Delete an invoice
 * @param {number} id - Invoice ID
 * @param {number} userId - User ID (for authorization)
 * @returns {Promise<boolean>} True if deleted, false if not found
 */
export async function deleteInvoice(id, userId, tenantId = null) {
    const tid = requireTenantId(tenantId, 'deleteInvoice');
    const invoice = await getInvoiceById(id, userId, tid);
    if (!invoice) {
        return false;
    }

    // Don't allow deletion if invoice is already used in an expense flow
    if (invoice.is_used) {
        throw new Error('Cannot delete invoice that is used in an expense report');
    }
    const elSt = invoice.employee_loan_writeoff_invoice_status;
    if (elSt === 'posted' || elSt === 'in_flow') {
        throw new Error('Cannot delete invoice that is used in a payment order');
    }

    await db('invoices')
        .where({ id, user_id: userId })
        .andWhere('tenant_id', tid)
        .del();
    return true;
}

/**
 * Mark invoice as used/unused
 * @param {number} id - Invoice ID
 * @param {number} userId - User ID
 * @param {boolean} isUsed - Whether invoice is used
 * @param {number|null} expenseClaimId - Expense claim ID
 * @returns {Promise<object|null>} Updated invoice or null
 */
export async function markInvoiceAsUsed(id, userId, isUsed, expenseClaimId = null, tenantId = null) {
    return await updateInvoice(id, userId, {
        is_used: isUsed,
        expense_claim_id: expenseClaimId
    }, tenantId);
}

/**
 * Get invoice statistics for a user
 * @param {number} userId - User ID
 * @returns {Promise<object>} Statistics object
 */
export async function getInvoiceStats(userId, tenantId = null) {
    const tid = requireTenantId(tenantId, 'getInvoiceStats');
    const stats = await db('invoices')
        .where({ user_id: userId })
        .andWhere('tenant_id', tid)
        .select(
            db.raw('COUNT(*) as total'),
            db.raw('COUNT(CASE WHEN is_used = 1 THEN 1 END) as used'),
            db.raw(
                'COUNT(CASE WHEN is_used = 0 AND employee_loan_writeoff_invoice_status IS NULL THEN 1 END) as unused'
            ),
            db.raw('COUNT(CASE WHEN parse_failed = 1 THEN 1 END) as parse_failed'),
            db.raw(
                'SUM(CASE WHEN is_used = 0 AND employee_loan_writeoff_invoice_status IS NULL AND amount IS NOT NULL THEN amount ELSE 0 END) as total_unused_amount'
            )
        )
        .first();

    return {
        total: parseInt(stats.total) || 0,
        used: parseInt(stats.used) || 0,
        unused: parseInt(stats.unused) || 0,
        parseFailed: parseInt(stats.parse_failed) || 0,
        totalUnusedAmount: parseFloat(stats.total_unused_amount) || 0
    };
}

/**
 * Batch delete invoices
 * @param {Array<number>} ids - List of Invoice IDs
 * @param {number} userId - User ID (for authorization)
 * @returns {Promise<object>} Result { count: number }
 */
export async function batchDeleteInvoices(ids, userId, tenantId = null) {
    if (!ids || ids.length === 0) return { count: 0 };
    const tid = requireTenantId(tenantId, 'batchDeleteInvoices');

    // Check if any are used (expense claim) or locked by employee loan payment order
    const usedInvoices = await db('invoices')
        .whereIn('id', ids)
        .where({ user_id: userId, is_used: true }) // Assuming boolean true works in Knex/DB, or 1
        .andWhere('tenant_id', tid)
        .select('id');

    const elLocked = await db('invoices')
        .whereIn('id', ids)
        .where({ user_id: userId })
        .andWhere('tenant_id', tid)
        .whereIn('employee_loan_writeoff_invoice_status', ['in_flow', 'posted'])
        .select('id');

    const excludeIds = [...usedInvoices.map((inv) => inv.id), ...elLocked.map((r) => r.id)];
    const idsToDelete = ids.filter(id => !excludeIds.includes(id));

    if (idsToDelete.length === 0) return { count: 0 };

    const count = await db('invoices')
        .whereIn('id', idsToDelete)
        .where({ user_id: userId })
        .andWhere('tenant_id', tid)
        .del();

    return { count };
}
