/**
 * Employee loan advances + writeoffs (052). Replaces purchase_requests.
 * Advances use approval kernel (`loan_advance`) + mirror table `employee_loan_advance_approvals` for legacy list/auth.
 */

import knex from '../../utils/db.js';
import prisma from '../../utils/prisma.js';
import { logAction } from '../../auditService.js';
import { requireTenantId } from '../../utils/tenantScope.js';
import PDFDocument from 'pdfkit';
import path from 'path';
import { fileURLToPath } from 'url';
import { createApprovalInstance, applyTaskAction, cancelApprovalInstanceForDomain } from '../approval_center/kernel/approvalKernel.service.js';
import { resolveApprovalStepsFromStore } from '../approval_center/approvalFlowDefinition.service.js';
import { FLOW_KEYS } from '../approval_center/approvalFlowRegistry.js';
import { syncLoanAdvanceApprovalMirrorFromKernel } from '../approval_center/kernel/approvalKernel.loanAdvanceIntegration.js';
import {
    resolveCounterpartyForAdvanceSubmit,
    buildPayeeSnapshot
} from '../counterparty_entities/counterpartyEntities.service.js';
import { getUserRoleNames as getUserAssignedRoleNames } from '../../utils/userRoles.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CHINESE_FONT_PATH = path.join(__dirname, '../../fonts/NotoSansSC-Regular.ttf');

const ST = {
    advance: {
        draft: 'draft',
        pending_approval: 'pending_approval',
        approved_pending_payment: 'approved_pending_payment',
        paid: 'paid',
        rejected: 'rejected',
        closed: 'closed'
    },
    writeoff: {
        draft: 'draft',
        pending_approval: 'pending_approval',
        approved: 'approved',
        rejected: 'rejected'
    }
};

function parseJsonField(value, defaultValue = null) {
    if (value == null) return defaultValue;
    if (typeof value === 'object') return value;
    if (typeof value === 'string' && value.trim() === '') return defaultValue;
    if (typeof value === 'string') {
        try {
            return JSON.parse(value);
        } catch {
            return defaultValue;
        }
    }
    return defaultValue;
}

/** Invoice ↔ payment order (writeoff) lifecycle: in_flow until posted; posted when writeoff completes. */
const EL_WO_INV = {
    in_flow: 'in_flow',
    posted: 'posted'
};

function normalizeInvoiceFileIds(rawIds) {
    if (!Array.isArray(rawIds)) return [];
    const out = [];
    const seen = new Set();
    for (const raw of rawIds) {
        const id = Number(raw);
        if (!Number.isFinite(id) || id <= 0) continue;
        const n = Math.trunc(id);
        if (seen.has(n)) continue;
        seen.add(n);
        out.push(n);
    }
    return out;
}

async function resolveAdvanceInvoiceSelection({
    trx = knex,
    invoiceFileIds,
    userId,
    tenantId,
    currentAdvanceId = null
}) {
    const ids = normalizeInvoiceFileIds(invoiceFileIds);
    if (ids.length === 0) return { invoiceFileIds: [], invoiceTotalAmount: 0 };

    const uid = Number(userId);
    const rows = await trx('invoices')
        .select(
            'id',
            'amount',
            'employee_loan_writeoff_id',
            'employee_loan_writeoff_invoice_status'
        )
        .whereIn('id', ids)
        .andWhere('user_id', uid)
        .andWhere('tenant_id', tenantId);
    if (rows.length !== ids.length) {
        const err = new Error('One or more selected invoices are missing or inaccessible');
        err.statusCode = 400;
        throw err;
    }

    const writeoffBound = rows.find((r) => {
        const st = String(r.employee_loan_writeoff_invoice_status || '').trim().toLowerCase();
        return st === EL_WO_INV.in_flow || st === EL_WO_INV.posted;
    });
    if (writeoffBound) {
        const err = new Error('One or more selected invoices are already used by a payment order');
        err.statusCode = 400;
        throw err;
    }

    const candidateRows = await trx('employee_loan_advances')
        .select('id', 'invoice_file_ids')
        .where('tenant_id', tenantId)
        .modify((qb) => {
            if (currentAdvanceId != null) qb.whereNot('id', Number(currentAdvanceId));
        });
    const selectedSet = new Set(ids);
    for (const row of candidateRows) {
        const boundIds = normalizeInvoiceFileIds(parseJsonField(row.invoice_file_ids, []));
        if (boundIds.some((x) => selectedSet.has(x))) {
            const err = new Error('One or more selected invoices are already linked to another loan advance');
            err.statusCode = 400;
            throw err;
        }
    }

    let invoiceTotalAmount = 0;
    for (const row of rows) {
        const n = Number(row.amount || 0);
        if (Number.isFinite(n)) invoiceTotalAmount += n;
    }
    return { invoiceFileIds: ids, invoiceTotalAmount };
}

function deriveNeedWriteoff(amount, invoiceFileIds, invoiceTotalAmount) {
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) return true;
    if (!Array.isArray(invoiceFileIds) || invoiceFileIds.length === 0) return true;
    return Number(invoiceTotalAmount || 0) + 0.001 < amt;
}

async function computeInvoiceTotalAmountByAdvanceId(rows, tenantId) {
    const rowList = Array.isArray(rows) ? rows : [];
    const invoiceIds = new Set();
    const invoiceIdsByAdvanceId = new Map();

    for (const row of rowList) {
        const aid = Number(row.id);
        if (!Number.isFinite(aid) || aid <= 0) continue;
        const ids = normalizeInvoiceFileIds(parseJsonField(row.invoice_file_ids, []));
        invoiceIdsByAdvanceId.set(aid, ids);
        for (const id of ids) invoiceIds.add(id);
    }

    if (invoiceIds.size === 0) return new Map();

    const invoiceRows = await knex('invoices')
        .select('id', 'amount')
        .whereIn('id', [...invoiceIds])
        .andWhere('tenant_id', tenantId);
    const amountByInvoiceId = new Map();
    for (const row of invoiceRows) {
        const id = Number(row.id);
        if (!Number.isFinite(id) || id <= 0) continue;
        const amt = Number(row.amount || 0);
        amountByInvoiceId.set(id, Number.isFinite(amt) ? amt : 0);
    }

    const totalByAdvanceId = new Map();
    for (const [advanceId, ids] of invoiceIdsByAdvanceId.entries()) {
        let total = 0;
        for (const id of ids) {
            total += Number(amountByInvoiceId.get(id) || 0);
        }
        totalByAdvanceId.set(advanceId, total);
    }
    return totalByAdvanceId;
}

async function resolveInvoiceIdsForWriteoffPayload(trx, userId, tenantId, invoiceAiSnapshot, invoiceAttachmentRefs) {
    const ids = new Set();
    let snap = invoiceAiSnapshot;
    if (snap == null) {
        snap = null;
    } else if (typeof snap === 'string') {
        try {
            snap = JSON.parse(snap);
        } catch {
            snap = null;
        }
    }
    const raw = snap?.raw;
    if (raw && Array.isArray(raw.libraryInvoiceIds)) {
        for (const x of raw.libraryInvoiceIds) {
            const n = Number(x);
            if (Number.isFinite(n)) ids.add(n);
        }
    }
    if (ids.size === 0 && Array.isArray(invoiceAttachmentRefs) && invoiceAttachmentRefs.length > 0) {
        const rows = await trx('invoices')
            .where({ user_id: userId, tenant_id: tenantId })
            .select('id', 'file_url', 'file_path');
        for (const ref of invoiceAttachmentRefs) {
            const u = String(ref?.url || '').trim();
            if (!u) continue;
            const hit = rows.find((r) => {
                return u.includes(`/api/invoices/${r.id}/preview`) || u.includes(`/invoices/${r.id}/preview`);
            });
            if (hit) ids.add(hit.id);
        }
    }
    return [...ids];
}

async function syncWriteoffInvoiceBindings(trx, writeoffId, userId, tenantId, invoiceAiSnapshot, invoiceAttachmentRefs) {
    const wid = Number(writeoffId);
    const uid = Number(userId);
    const targetIds = await resolveInvoiceIdsForWriteoffPayload(trx, uid, tenantId, invoiceAiSnapshot, invoiceAttachmentRefs);

    await trx('invoices')
        .where('employee_loan_writeoff_id', wid)
        .andWhere('tenant_id', tenantId)
        .where('employee_loan_writeoff_invoice_status', EL_WO_INV.in_flow)
        .update({
            employee_loan_writeoff_id: null,
            employee_loan_writeoff_invoice_status: null,
            updated_at: new Date()
        });

    if (targetIds.length === 0) return;

    const conflict = await trx('invoices')
        .whereIn('id', targetIds)
        .where({ user_id: uid, tenant_id: tenantId })
        .where(function conflictWhere() {
            this.where('employee_loan_writeoff_invoice_status', EL_WO_INV.posted).orWhere(function otherFlow() {
                this.where('employee_loan_writeoff_invoice_status', EL_WO_INV.in_flow).whereNot(
                    'employee_loan_writeoff_id',
                    wid
                );
            });
        })
        .first();
    if (conflict) {
        const err = new Error('One or more invoices are already used by another payment order');
        err.statusCode = 400;
        throw err;
    }

    await trx('invoices').whereIn('id', targetIds).where({ user_id: uid, tenant_id: tenantId }).update({
        employee_loan_writeoff_id: wid,
        employee_loan_writeoff_invoice_status: EL_WO_INV.in_flow,
        updated_at: new Date()
    });
}

async function clearWriteoffInvoiceBindingsInFlow(trx, writeoffId, tenantId) {
    const wid = Number(writeoffId);
    await trx('invoices')
        .where('employee_loan_writeoff_id', wid)
        .andWhere('tenant_id', tenantId)
        .where('employee_loan_writeoff_invoice_status', EL_WO_INV.in_flow)
        .update({
            employee_loan_writeoff_id: null,
            employee_loan_writeoff_invoice_status: null,
            updated_at: new Date()
        });
}

const normRoleKey = (name) => String(name || '').trim().toLowerCase();

const expandApproverRoleCandidatesForQuery = (userRoleName) => {
    const raw = String(userRoleName || '').trim();
    if (!raw) return [];
    const lower = normRoleKey(raw);
    const upper = raw.toUpperCase();
    const cap = `${raw.charAt(0).toUpperCase()}${raw.slice(1)}`;
    return Array.from(new Set([raw, lower, upper, cap]));
};

async function getSupervisorChain(userId) {
    const chain = [];
    let currentUserId = userId;
    for (let i = 0; i < 10; i++) {
        const user = await knex('users').select('id', 'manager_id').where('id', currentUserId).first();
        if (!user || !user.manager_id) break;
        if (chain.includes(user.manager_id)) break;
        chain.push(user.manager_id);
        currentUserId = user.manager_id;
    }
    return chain;
}

function buildAdvanceApprovalSteps(userId) {
    return getSupervisorChain(userId).then(async (chain) => {
        if (!chain.length) {
            const err = new Error(
                'Cannot submit: no supervisor chain found. Ensure manager_id is set in your user profile.'
            );
            err.statusCode = 400;
            throw err;
        }
        const steps = [];
        for (const mid of chain) {
            steps.push({ approver_id: mid, approver_role: null });
        }
        steps.push({ approver_id: null, approver_role: 'Accountant' });
        steps.push({ approver_id: null, approver_role: 'Admin' });
        return steps;
    });
}

function buildWriteoffApprovalSteps() {
    return [{ approver_id: null, approver_role: 'Accountant' }];
}

/** Remove prior kernel row for this advance so a new instance can be created (unique domain). */
async function removeTerminalLoanAdvanceKernelInstanceIfAny(advanceId, tenantId) {
    const aid = String(advanceId);
    const inst = await prisma.approval_instances.findUnique({
        where: { domain_type_domain_id: { domain_type: FLOW_KEYS.LOAN_ADVANCE, domain_id: aid } },
        select: { id: true, status: true, tenant_id: true }
    });
    if (!inst) return;
    if (String(inst.tenant_id) !== String(requireTenantId(tenantId))) return;
    if (inst.status === 'RUNNING') {
        const err = new Error('Advance has an active approval instance; cannot create a new one');
        err.statusCode = 409;
        throw err;
    }
    await prisma.approval_instances.delete({ where: { id: inst.id } });
}

function isApprovalStatusApproved(s) {
    return String(s || '').toLowerCase() === 'approved';
}

function isApprovalStatusPending(s) {
    return String(s || '').toLowerCase() === 'pending';
}

/**
 * Rebuild `employee_loan_advance_approvals` when the applicant's manager chain changes.
 * - No approvals yet: full replace (same shape as submit).
 * - Supervisor prefix already approved: only if those IDs still match the current chain prefix;
 *   then delete Pending rows and append the new supervisor tail + Accountant + Admin.
 * - Any Accountant/Admin step already approved: no-op (avoid corrupting finished chain).
 */
export async function recalculatePendingAdvanceApprovalsForApplicant(applicantUserId, tenantId) {
    const tid = requireTenantId(tenantId, 'employeeLoan.recalculatePendingAdvanceApprovalsForApplicant');
    const uid = parseInt(String(applicantUserId), 10);
    if (!Number.isFinite(uid)) return;
    const advances = await knex('employee_loan_advances')
        .where('user_id', uid)
        .where('status', ST.advance.pending_approval)
        .where('tenant_id', tid)
        .select('id');
    for (const row of advances) {
        try {
            await recalculateSingleAdvanceApprovalsAfterManagerChange(uid, row.id, tid);
        } catch (e) {
            console.error('recalculateSingleAdvanceApprovalsAfterManagerChange', row.id, e);
            try {
                await logAction(
                    uid,
                    null,
                    'UPDATE',
                    'EmployeeLoanAdvance',
                    String(row.id),
                    `Approval recalc after manager change failed: ${e.message || String(e)}`
                );
            } catch (logErr) {
                console.error('audit log failed', logErr);
            }
        }
    }
}

async function recalculateSingleAdvanceApprovalsAfterManagerChange(applicantUserId, advanceId, tenantId) {
    const kernelInst = await prisma.approval_instances.findUnique({
        where: {
            domain_type_domain_id: { domain_type: FLOW_KEYS.LOAN_ADVANCE, domain_id: String(advanceId) }
        },
        select: { id: true, status: true, tenant_id: true }
    });
    if (!kernelInst) return;
    if (String(kernelInst.tenant_id) !== String(requireTenantId(tenantId))) return;
    if (kernelInst.status === 'RUNNING') return;

    await knex.transaction(async (trx) => {
        const adv = await trx('employee_loan_advances').where('id', advanceId).forUpdate().first();
        if (!adv || Number(adv.user_id) !== Number(applicantUserId)) return;
        if (adv.status !== ST.advance.pending_approval) return;
        const approvalTenantId = String(adv.tenant_id || requireTenantId(tenantId));

        const rows = await trx('employee_loan_advance_approvals')
            .where('advance_id', advanceId)
            .orderBy('step_order', 'asc')
            .forUpdate();

        const approvedRows = rows.filter((r) => isApprovalStatusApproved(r.status));
        const pendingRows = rows.filter((r) => isApprovalStatusPending(r.status));
        if (pendingRows.length === 0) return;

        if (approvedRows.some((r) => r.approver_role != null && String(r.approver_role).trim() !== '')) {
            return;
        }

        const approvedSupervisors = approvedRows.filter((r) => r.approver_id != null && r.approver_id !== '');
        const k = approvedSupervisors.length;

        if (k === 0) {
            let steps;
            try {
                steps = await buildAdvanceApprovalSteps(applicantUserId);
            } catch (e) {
                console.warn(
                    `Advance ${advanceId}: cannot rebuild approvals (no supervisor chain): ${e.message || e}`
                );
                return;
            }
            await trx('employee_loan_advance_approvals').where('advance_id', advanceId).del();
            let stepOrder = 1;
            for (const step of steps) {
                await trx('employee_loan_advance_approvals').insert({
                    tenant_id: approvalTenantId,
                    advance_id: advanceId,
                    approver_id: step.approver_id,
                    approver_role: step.approver_role,
                    step_order: stepOrder++,
                    status: 'Pending',
                    updated_at: new Date()
                });
            }
        } else {
            const chain = await getSupervisorChain(applicantUserId);
            const approvedIds = approvedSupervisors.map((r) => Number(r.approver_id));
            const prefix = chain.slice(0, k);
            if (
                prefix.length !== approvedIds.length ||
                !prefix.every((id, i) => Number(id) === Number(approvedIds[i]))
            ) {
                console.warn(
                    `Advance ${advanceId}: supervisor prefix no longer matches org chain after manager change; skip auto-recalc`
                );
                return;
            }

            await trx('employee_loan_advance_approvals').where('advance_id', advanceId).where('status', 'Pending').del();

            const maxOrder = Math.max(...approvedRows.map((r) => Number(r.step_order) || 0));
            let stepOrder = maxOrder + 1;
            const restSupervisors = chain.slice(k);
            for (const mid of restSupervisors) {
                await trx('employee_loan_advance_approvals').insert({
                    tenant_id: approvalTenantId,
                    advance_id: advanceId,
                    approver_id: mid,
                    approver_role: null,
                    step_order: stepOrder++,
                    status: 'Pending',
                    updated_at: new Date()
                });
            }
            await trx('employee_loan_advance_approvals').insert({
                tenant_id: approvalTenantId,
                advance_id: advanceId,
                approver_id: null,
                approver_role: 'Accountant',
                step_order: stepOrder++,
                status: 'Pending',
                updated_at: new Date()
            });
            await trx('employee_loan_advance_approvals').insert({
                tenant_id: approvalTenantId,
                advance_id: advanceId,
                approver_id: null,
                approver_role: 'Admin',
                step_order: stepOrder++,
                status: 'Pending',
                updated_at: new Date()
            });
        }

        try {
            await logAction(
                applicantUserId,
                null,
                'UPDATE',
                'EmployeeLoanAdvance',
                String(advanceId),
                'Recalculated approval steps after applicant manager change'
            );
        } catch (e) {
            console.error('audit log failed', e);
        }
    });
}

function userHasApproverRole(userRoleNames, approverRole) {
    if (!approverRole) return false;
    const target = String(approverRole).trim();
    if (!target) return false;
    if (userRoleNames.includes(target)) return true;
    const tLower = target.toLowerCase();
    if (userRoleNames.some((n) => String(n || '').trim().toLowerCase() === tLower)) return true;
    return false;
}

function canAuthorizePendingStep(pendingStep, userId, userRoleNames) {
    if (pendingStep.approver_id != null && pendingStep.approver_id !== '') {
        return Number(pendingStep.approver_id) === Number(userId);
    }
    if (pendingStep.approver_role) {
        return userHasApproverRole(userRoleNames, pendingStep.approver_role);
    }
    return false;
}

async function getAdvanceApprovals(advanceId) {
    const rows = await knex('employee_loan_advance_approvals')
        .leftJoin('users', 'employee_loan_advance_approvals.approver_id', 'users.id')
        .select('employee_loan_advance_approvals.*', 'users.name as approver_name')
        .where('advance_id', advanceId)
        .orderBy('step_order', 'asc');
    return rows.map((a) => ({
        id: a.id,
        advanceId: a.advance_id,
        approverId: a.approver_id,
        approverName: a.approver_name,
        approverRole: a.approver_role,
        stepOrder: a.step_order,
        status: a.status,
        comments: a.comments,
        actedAt: a.acted_at,
        updatedAt: a.updated_at
    }));
}

function mapAdvanceRow(request, approvals = [], invoiceTotalAmount = 0) {
    const payee = parseJsonField(request.payee_snapshot, {}) || {};
    const amt = Number(request.amount);
    const rem = Number(request.remaining_amount);
    const invoiceFileIds = normalizeInvoiceFileIds(parseJsonField(request.invoice_file_ids, []));
    /** 未结清：与 DB `remaining_amount` 一致 = 预付款总额 − 已过账付款单分摊核销累计 */
    const unsettledAmount = rem;
    /** 已被付款单（已过账）分担的金额；仅在已支付/已结清状态下有意义 */
    const settledByWriteoffsAmount =
        request.status === ST.advance.paid || request.status === ST.advance.closed
            ? Math.max(0, amt - rem)
            : 0;
    return {
        id: request.id,
        purpose: request.purpose,
        repaymentNote: request.repayment_note,
        amount: amt,
        currency: request.currency,
        needWriteoff: request.need_writeoff == null ? true : Boolean(request.need_writeoff),
        invoiceTotalAmount: Number(invoiceTotalAmount || 0),
        invoiceFileIds,
        counterpartyEntityId: request.counterparty_entity_id ?? null,
        counterpartyAccountId: request.counterparty_account_id ?? null,
        payeeSnapshot: payee,
        status: request.status,
        remainingAmount: rem,
        unsettledAmount,
        settledByWriteoffsAmount,
        paidAt: request.paid_at,
        paidByUserId: request.paid_by_user_id,
        rejectionReason: request.rejection_reason,
        userId: request.user_id,
        requestedByName: request.requestedByName,
        requestedByAvatarUrl: request.requestedByAvatarUrl || null,
        createdAt: request.created_at,
        updatedAt: request.updated_at,
        advanceApprovals: approvals
    };
}

export async function listAdvances(filters = {}, userId = null, userRole = null, tenantId = null) {
    const tid = requireTenantId(tenantId, 'employeeLoan.listAdvances');
    const uid = userId ? parseInt(userId, 10) : null;
    if (!uid) {
        const err = new Error('Unauthorized');
        err.statusCode = 401;
        throw err;
    }
    const userRoleNames = await getUserAssignedRoleNames(uid);
    const roleCandidatesRaw = Array.from(
        new Set(
            userRoleNames.flatMap((name) => {
                const raw = String(name || '').trim();
                if (!raw) return [];
                const cap = `${raw.charAt(0).toUpperCase()}${raw.slice(1)}`;
                return [...expandApproverRoleCandidatesForQuery(raw), raw, cap];
            }).filter(Boolean)
        )
    );
    const roleCandidates = Array.from(
        new Set(roleCandidatesRaw.map((r) => String(r || '').trim()).filter(Boolean))
    );

    let q = knex('employee_loan_advances')
        .leftJoin('users as requester', 'employee_loan_advances.user_id', 'requester.id')
        .select(
            'employee_loan_advances.*',
            'requester.name as requestedByName',
            'requester.avatar_url as requestedByAvatarUrl'
        )
        .orderBy('employee_loan_advances.created_at', 'desc');
    q = q.where('employee_loan_advances.tenant_id', tid);

    q = q.where(function () {
        this.where('employee_loan_advances.user_id', uid).orWhereExists(function () {
            this.select('*')
                .from('employee_loan_advance_approvals')
                .whereRaw('employee_loan_advance_approvals.advance_id = employee_loan_advances.id')
                .where('employee_loan_advance_approvals.approver_id', uid)
                .where('employee_loan_advance_approvals.status', 'Pending');
        }).orWhereExists(function () {
            this.select('*')
                .from('employee_loan_advance_approvals')
                .whereRaw('employee_loan_advance_approvals.advance_id = employee_loan_advances.id')
                .where('employee_loan_advance_approvals.status', 'Pending');
            if (roleCandidates.length > 0) {
                this.whereIn('employee_loan_advance_approvals.approver_role', roleCandidates);
            } else {
                this.whereRaw('1 = 0');
            }
        });
    });

    if (filters.status) q = q.where('employee_loan_advances.status', filters.status);
    void userRole;
    void filters.userId;

    const rows = await q;
    const invoiceTotalAmountByAdvanceId = await computeInvoiceTotalAmountByAdvanceId(rows, tid);
    return rows.map((r) =>
        mapAdvanceRow(r, [], invoiceTotalAmountByAdvanceId.get(Number(r.id)) || 0)
    );
}

export async function getAdvanceById(id, userId = null, userRole = null, tenantId = null) {
    const tid = requireTenantId(tenantId, 'employeeLoan.getAdvanceById');
    const uid = userId ? parseInt(userId, 10) : null;
    if (!uid) {
        const err = new Error('Unauthorized');
        err.statusCode = 401;
        throw err;
    }

    let requestQuery = knex('employee_loan_advances')
        .leftJoin('users as requester', 'employee_loan_advances.user_id', 'requester.id')
        .select(
            'employee_loan_advances.*',
            'requester.name as requestedByName',
            'requester.avatar_url as requestedByAvatarUrl'
        )
        .where('employee_loan_advances.id', id);
    requestQuery = requestQuery.andWhere('employee_loan_advances.tenant_id', tid);
    const request = await requestQuery.first();

    if (!request) return null;

    const isOwner = Number(request.user_id) === Number(uid);
    let isPendingApprover = false;
    let isHandledApprover = false;
    if (!isOwner) {
        const approvals = await knex('employee_loan_advance_approvals')
            .select('approver_id', 'approver_role', 'status')
            .where('advance_id', id);
        const userRoleNames = await getUserAssignedRoleNames(uid);
        isPendingApprover = approvals.some((step) =>
            String(step.status || '') === 'Pending' &&
            canAuthorizePendingStep(
                { approver_id: step.approver_id, approver_role: step.approver_role },
                uid,
                userRoleNames
            )
        );
        isHandledApprover = approvals.some(
            (step) =>
                Number(step.approver_id) === Number(uid) &&
                ['Approved', 'Rejected'].includes(String(step.status || ''))
        );
    }
    if (!isOwner && !isPendingApprover && !isHandledApprover) {
        const err = new Error('Access denied: You do not have permission to view this advance');
        err.statusCode = 403;
        throw err;
    }
    void userRole;

    const approvals = await getAdvanceApprovals(id);
    const totals = await computeInvoiceTotalAmountByAdvanceId([request], tid);
    return mapAdvanceRow(request, approvals, totals.get(Number(request.id)) || 0);
}

export async function createAdvance(data, userId, tenantId = null) {
    const tid = requireTenantId(tenantId, 'employeeLoan.createAdvance');
    const { invoiceFileIds, invoiceTotalAmount } = await resolveAdvanceInvoiceSelection({
        invoiceFileIds: data.invoiceFileIds,
        userId,
        tenantId: tid
    });
    const needWriteoff = deriveNeedWriteoff(data.amount, invoiceFileIds, invoiceTotalAmount);
    const insertPayload = {
        user_id: userId,
        amount: data.amount,
        currency: data.currency || 'CNY',
        purpose: data.purpose || '',
        repayment_note: data.repaymentNote || null,
        need_writeoff: needWriteoff,
        invoice_file_ids: invoiceFileIds.length > 0 ? JSON.stringify(invoiceFileIds) : null,
        counterparty_entity_id:
            data.counterpartyEntityId != null && data.counterpartyEntityId !== ''
                ? parseInt(data.counterpartyEntityId, 10)
                : null,
        counterparty_account_id:
            data.counterpartyAccountId != null && data.counterpartyAccountId !== ''
                ? parseInt(data.counterpartyAccountId, 10)
                : null,
        payee_snapshot: data.payeeSnapshot != null ? JSON.stringify(data.payeeSnapshot) : null,
        status: ST.advance.draft,
        remaining_amount: 0
    };
    insertPayload.tenant_id = tid;
    const [id] = await knex('employee_loan_advances').insert(insertPayload);
    try {
        await logAction(userId, null, 'CREATE', 'EmployeeLoanAdvance', String(id), `Created employee loan advance ${id}`, null, tid);
    } catch (e) {
        console.error('audit log failed', e);
    }
    return getAdvanceById(id, userId, null, tid);
}

export async function updateAdvance(id, data, userId, userRole = null, tenantId = null) {
    const tid = requireTenantId(tenantId, 'employeeLoan.updateAdvance');
    const existing = await knex('employee_loan_advances')
        .select('user_id', 'status', 'amount', 'invoice_file_ids')
        .where('id', id)
        .andWhere('tenant_id', tid)
        .first();
    if (!existing) throw new Error('Advance not found');
    if (Number(existing.user_id) !== Number(userId)) {
        throw new Error('Access denied: You can only update your own advances');
    }
    const payloadKeys = Object.keys(data || {}).filter((k) => data[k] !== undefined);
    const invoiceOnlyUpdate = payloadKeys.length > 0 && payloadKeys.every((k) => k === 'invoiceFileIds');
    if (existing.status !== ST.advance.draft && existing.status !== ST.advance.rejected && !invoiceOnlyUpdate) {
        throw new Error('Cannot update: only draft/rejected can edit base fields; non-draft allows invoice update only');
    }
    const patch = { updated_at: new Date() };
    if (data.amount != null) patch.amount = data.amount;
    if (data.currency != null) patch.currency = data.currency;
    if (data.purpose != null) patch.purpose = data.purpose;
    if (data.repaymentNote !== undefined) patch.repayment_note = data.repaymentNote;
    if (data.counterpartyEntityId !== undefined) {
        patch.counterparty_entity_id =
            data.counterpartyEntityId != null && data.counterpartyEntityId !== ''
                ? parseInt(data.counterpartyEntityId, 10)
                : null;
    }
    if (data.counterpartyAccountId !== undefined) {
        patch.counterparty_account_id =
            data.counterpartyAccountId != null && data.counterpartyAccountId !== ''
                ? parseInt(data.counterpartyAccountId, 10)
                : null;
    }
    if (data.payeeSnapshot !== undefined) {
        patch.payee_snapshot = data.payeeSnapshot == null ? null : JSON.stringify(data.payeeSnapshot);
    }
    const shouldRecomputeNeedWriteoff = data.amount != null || data.invoiceFileIds !== undefined;
    if (data.invoiceFileIds !== undefined) {
        const { invoiceFileIds } = await resolveAdvanceInvoiceSelection({
            invoiceFileIds: data.invoiceFileIds,
            userId: existing.user_id,
            tenantId: tid,
            currentAdvanceId: id
        });
        patch.invoice_file_ids = invoiceFileIds.length > 0 ? JSON.stringify(invoiceFileIds) : null;
    }
    if (shouldRecomputeNeedWriteoff) {
        const nextInvoiceIds =
            data.invoiceFileIds !== undefined
                ? normalizeInvoiceFileIds(data.invoiceFileIds)
                : normalizeInvoiceFileIds(parseJsonField(existing.invoice_file_ids, []));
        const { invoiceTotalAmount } = await resolveAdvanceInvoiceSelection({
            invoiceFileIds: nextInvoiceIds,
            userId: existing.user_id,
            tenantId: tid,
            currentAdvanceId: id
        });
        const nextAmount = data.amount != null ? data.amount : existing.amount;
        patch.need_writeoff = deriveNeedWriteoff(nextAmount, nextInvoiceIds, invoiceTotalAmount);
    }
    await knex('employee_loan_advances').where('id', id).andWhere('tenant_id', tid).update(patch);
    try {
        await logAction(userId, null, 'UPDATE', 'EmployeeLoanAdvance', String(id), `Updated employee loan advance ${id}`, null, tid);
    } catch (e) {
        console.error('audit log failed', e);
    }
    return getAdvanceById(id, userId, userRole, tid);
}

export async function deleteAdvance(id, userId, _userRole = null, tenantId = null) {
    const tid = requireTenantId(tenantId, 'employeeLoan.deleteAdvance');
    const existing = await knex('employee_loan_advances')
        .select('user_id', 'status')
        .where('id', id)
        .andWhere('tenant_id', tid)
        .first();
    if (!existing) throw new Error('Advance not found');
    if (Number(existing.user_id) !== Number(userId)) {
        throw new Error('Access denied');
    }
    if (existing.status !== ST.advance.draft) {
        throw new Error('Cannot delete: only draft advances can be deleted');
    }
    await knex('employee_loan_advances').where('id', id).andWhere('tenant_id', tid).del();
    try {
        await logAction(userId, null, 'DELETE', 'EmployeeLoanAdvance', String(id), `Deleted employee loan advance ${id}`, null, tid);
    } catch (e) {
        console.error('audit log failed', e);
    }
}

export async function getFirstPendingAdvanceApproverId(advanceId) {
    const row = await knex('employee_loan_advance_approvals')
        .where({ advance_id: advanceId, status: 'Pending' })
        .orderBy('step_order', 'asc')
        .first();
    return row?.approver_id != null ? String(row.approver_id) : null;
}

/** Persist advance submission: approval rows + status (used by submitAdvance). */
export async function submitAdvanceDomain(id, userId, tenantId = null) {
    const tid = requireTenantId(tenantId, 'employeeLoan.submitAdvanceDomain');
    let requestQuery = knex('employee_loan_advances').where('id', id);
    requestQuery = requestQuery.andWhere('tenant_id', tid);
    const request = await requestQuery.first();
    if (!request) throw new Error('Advance not found');
    if (Number(request.user_id) !== Number(userId)) {
        const err = new Error('Only the applicant can submit this advance');
        err.statusCode = 403;
        throw err;
    }
    if (request.status !== ST.advance.draft && request.status !== ST.advance.rejected) {
        const err = new Error('Only draft or rejected advances can be submitted');
        err.statusCode = 400;
        throw err;
    }
    if (!request.counterparty_entity_id || !request.counterparty_account_id) {
        const err = new Error('Select counterparty entity and account before submitting');
        err.statusCode = 400;
        throw err;
    }
    const { entity, account } = await resolveCounterpartyForAdvanceSubmit(
        request.user_id,
        request.counterparty_entity_id,
        request.counterparty_account_id,
        tid
    );
    const payeeSnapshotJson = JSON.stringify(buildPayeeSnapshot(entity, account));
    const prevStatus = request.status;
    const uid = Number(request.user_id);

    const steps = await resolveApprovalStepsFromStore(FLOW_KEYS.LOAN_ADVANCE, uid, tid);

    await removeTerminalLoanAdvanceKernelInstanceIfAny(id, tid);

    await knex.transaction(async (trx) => {
        await trx('employee_loan_advance_approvals').where('advance_id', id).del();
        const nextAdvancePatch = {
            status: ST.advance.pending_approval,
            rejection_reason: null,
            payee_snapshot: payeeSnapshotJson,
            updated_at: new Date()
        };
        await trx('employee_loan_advances')
            .where('id', id)
            .andWhere('tenant_id', tid)
            .update(nextAdvancePatch);
    });

    try {
        await createApprovalInstance({
            domainType: FLOW_KEYS.LOAN_ADVANCE,
            domainId: String(id),
            title: `Loan advance #${id}`,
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
        await knex.transaction(async (trx) => {
            await trx('employee_loan_advance_approvals').where('advance_id', id).del();
            await trx('employee_loan_advances').where('id', id).andWhere('tenant_id', tid).update({
                status: prevStatus,
                updated_at: new Date()
            });
        });
        throw err;
    }

    await syncLoanAdvanceApprovalMirrorFromKernel(id);

    const updated = await getAdvanceById(id, userId, null, tid);
    try {
        await logAction(
            request.user_id,
            null,
            'SUBMIT',
            'EmployeeLoanAdvance',
            String(id),
            `Submitted employee loan advance ${id}`
        );
    } catch (e) {
        console.error('audit log failed', e);
    }
    return updated;
}

export async function submitAdvance(id, userId, tenantId = null) {
    return submitAdvanceDomain(id, userId, tenantId);
}

/**
 * Applicant withdraws from pending approval back to draft (clears approval rows).
 */
export async function withdrawAdvance(id, userId, tenantId = null) {
    const tid = requireTenantId(tenantId, 'employeeLoan.withdrawAdvance');
    const adv = await knex('employee_loan_advances').where('id', id).andWhere('tenant_id', tid).first();
    if (!adv) {
        const err = new Error('Advance not found');
        err.statusCode = 404;
        throw err;
    }
    if (Number(adv.user_id) !== Number(userId)) {
        const err = new Error('Only the applicant can withdraw this advance');
        err.statusCode = 403;
        throw err;
    }
    if (adv.status !== ST.advance.pending_approval) {
        const err = new Error('Only advances pending approval can be withdrawn');
        err.statusCode = 400;
        throw err;
    }
    const inst = await prisma.approval_instances.findUnique({
        where: { domain_type_domain_id: { domain_type: FLOW_KEYS.LOAN_ADVANCE, domain_id: String(id) } }
    });
    if (inst?.status === 'RUNNING') {
        await cancelApprovalInstanceForDomain(prisma, {
            domainType: FLOW_KEYS.LOAN_ADVANCE,
            domainId: String(id),
            tenantId: tid
        });
    }
    await knex.transaction(async (trx) => {
        await trx('employee_loan_advance_approvals').where('advance_id', id).del();
        await trx('employee_loan_advances').where('id', id).andWhere('tenant_id', tid).update({
            status: ST.advance.draft,
            updated_at: new Date()
        });
    });
    const updated = await getAdvanceById(id, userId, null, tid);
    try {
        await logAction(userId, null, 'WITHDRAW', 'EmployeeLoanAdvance', String(id), `Withdrawn employee loan advance ${id}`, null, tid);
    } catch (e) {
        console.error('audit log failed', e);
    }
    return updated;
}

export async function approveAdvance(id, userId, userName, tenantId = null) {
    const tid = requireTenantId(tenantId, 'employeeLoan.approveAdvance');
    const kernelInst = await prisma.approval_instances.findUnique({
        where: { domain_type_domain_id: { domain_type: FLOW_KEYS.LOAN_ADVANCE, domain_id: String(id) } }
    });
    if (kernelInst && kernelInst.status === 'RUNNING') {
        const task = await prisma.approval_tasks.findFirst({
            where: { instance_id: kernelInst.id, status: 'PENDING' },
            orderBy: { step_no: 'asc' }
        });
        if (!task) {
            const err = new Error('Advance is not waiting for approval');
            err.statusCode = 400;
            throw err;
        }

        await applyTaskAction({
            taskId: task.id,
            actionKey: 'APPROVE',
            actorUserId: userId,
            comment: null,
            clientEntry: 'employee_loan_module',
            tenantId: tid
        });

        const updated = await getAdvanceById(id, userId, null, tid);
        try {
            await logAction(
                userId,
                userName,
                'APPROVE',
                'EmployeeLoanAdvance',
                String(id),
                `Approved step on employee loan advance ${id}`
            );
        } catch (e) {
            console.error('audit log failed', e);
        }
        return updated;
    }

    const userRoleNames = await getUserAssignedRoleNames(userId);

    await knex.transaction(async (trx) => {
        const adv = await trx('employee_loan_advances').where('id', id).andWhere('tenant_id', tid).forUpdate().first();
        if (!adv) {
            const err = new Error('Advance not found');
            err.statusCode = 404;
            throw err;
        }
        if (adv.status !== ST.advance.pending_approval) {
            const err = new Error('Advance is not waiting for approval');
            err.statusCode = 400;
            throw err;
        }

        const pendingStep = await trx('employee_loan_advance_approvals')
            .where('advance_id', id)
            .where('status', 'Pending')
            .orderBy('step_order', 'asc')
            .first();
        if (!pendingStep) {
            const err = new Error('No pending approval steps found');
            err.statusCode = 400;
            throw err;
        }

        const earlierPending = await trx('employee_loan_advance_approvals')
            .where('advance_id', id)
            .where('status', 'Pending')
            .where('step_order', '<', pendingStep.step_order)
            .first();
        if (earlierPending) {
            const err = new Error('Earlier approval steps must be completed first');
            err.statusCode = 409;
            throw err;
        }

        if (!canAuthorizePendingStep(pendingStep, userId, userRoleNames)) {
            const err = new Error(
                `You are not authorized to approve this step (${pendingStep.approver_role || pendingStep.approver_id})`
            );
            err.statusCode = 403;
            throw err;
        }

        await trx('employee_loan_advance_approvals')
            .where('id', pendingStep.id)
            .update({
                status: 'Approved',
                acted_at: new Date(),
                comments: `Approved by ${userName || userId}`,
                updated_at: new Date()
            });

        const nextStep = await trx('employee_loan_advance_approvals')
            .where('advance_id', id)
            .where('step_order', '>', pendingStep.step_order)
            .orderBy('step_order', 'asc')
            .first();

        if (!nextStep) {
            await trx('employee_loan_advances')
                .where('id', id)
                .andWhere('tenant_id', tid)
                .update({
                    status: ST.advance.approved_pending_payment,
                    updated_at: new Date()
                });
        }
    });

    const updated = await getAdvanceById(id, userId, null, tid);
    try {
        await logAction(
            userId,
            userName,
            'APPROVE',
            'EmployeeLoanAdvance',
            String(id),
            `Approved step on employee loan advance ${id}`
        );
    } catch (e) {
        console.error('audit log failed', e);
    }
    return updated;
}

export async function rejectAdvance(id, userId, userName, reason, tenantId = null) {
    const tid = requireTenantId(tenantId, 'employeeLoan.rejectAdvance');
    const adv = await knex('employee_loan_advances').where('id', id).andWhere('tenant_id', tid).first();
    if (!adv) throw new Error('Advance not found');
    if (adv.status !== ST.advance.pending_approval) {
        const err = new Error('Only advances in pending approval can be rejected');
        err.statusCode = 400;
        throw err;
    }

    const kernelInst = await prisma.approval_instances.findUnique({
        where: { domain_type_domain_id: { domain_type: FLOW_KEYS.LOAN_ADVANCE, domain_id: String(id) } }
    });
    if (kernelInst && kernelInst.status === 'RUNNING') {
        const task = await prisma.approval_tasks.findFirst({
            where: { instance_id: kernelInst.id, status: 'PENDING' },
            orderBy: { step_no: 'asc' }
        });
        if (!task) {
            const err = new Error('No pending approval step to reject');
            err.statusCode = 400;
            throw err;
        }

        await applyTaskAction({
            taskId: task.id,
            actionKey: 'REJECT',
            actorUserId: userId,
            comment: reason != null ? String(reason) : null,
            clientEntry: 'employee_loan_module',
            tenantId: tid
        });

        const updated = await getAdvanceById(id, userId, null, tid);
        try {
            await logAction(
                userId,
                userName,
                'REJECT',
                'EmployeeLoanAdvance',
                String(id),
                `Rejected employee loan advance ${id}${reason ? `: ${reason}` : ''}`
            );
        } catch (e) {
            console.error('audit log failed', e);
        }
        return updated;
    }

    const pendingStep = await knex('employee_loan_advance_approvals')
        .where('advance_id', id)
        .where('status', 'Pending')
        .orderBy('step_order', 'asc')
        .first();

    const userRoleNames = await getUserAssignedRoleNames(userId);
    if (!pendingStep) {
        const err = new Error('No pending approval step to reject');
        err.statusCode = 400;
        throw err;
    }
    if (!canAuthorizePendingStep(pendingStep, userId, userRoleNames)) {
        const err = new Error('You are not authorized to reject at this step');
        err.statusCode = 403;
        throw err;
    }

    await knex.transaction(async (trx) => {
        if (pendingStep) {
            await trx('employee_loan_advance_approvals')
                .where('id', pendingStep.id)
                .update({
                    status: 'Rejected',
                    acted_at: new Date(),
                    comments: reason || null,
                    updated_at: new Date()
                });
        }
        await trx('employee_loan_advances')
            .where('id', id)
            .andWhere('tenant_id', tid)
            .update({
                status: ST.advance.rejected,
                rejection_reason: reason || null,
                updated_at: new Date()
            });
    });

    const updated = await getAdvanceById(id, userId, null, tid);
    try {
        await logAction(
            userId,
            userName,
            'REJECT',
            'EmployeeLoanAdvance',
            String(id),
            `Rejected employee loan advance ${id}${reason ? `: ${reason}` : ''}`
        );
    } catch (e) {
        console.error('audit log failed', e);
    }
    return updated;
}

export async function confirmPaid(id, userId, userName, tenantId = null) {
    const tid = requireTenantId(tenantId, 'employeeLoan.confirmPaid');
    const canConfirmByWorkflowParticipation = await prisma.approval_tasks.findFirst({
        where: {
            instance: {
                is: {
                    domain_type: FLOW_KEYS.LOAN_ADVANCE,
                    domain_id: String(id)
                }
            },
            OR: [
                { assignee_user_id: Number(userId) },
                { actions: { some: { actor_user_id: Number(userId) } } }
            ]
        },
        select: { id: true }
    });
    if (!canConfirmByWorkflowParticipation) {
        const err = new Error('Only workflow participants can confirm payment');
        err.statusCode = 403;
        throw err;
    }

    const adv = await knex('employee_loan_advances').where('id', id).andWhere('tenant_id', tid).first();
    if (!adv) throw new Error('Advance not found');
    if (adv.status !== ST.advance.approved_pending_payment) {
        throw new Error('Advance is not waiting for payment confirmation');
    }

    const remainingBefore = Number(adv.remaining_amount || 0);
    const amt = Number(adv.amount);

    await knex('employee_loan_advances')
        .where('id', id)
        .andWhere('tenant_id', tid)
        .update({
            status: ST.advance.paid,
            paid_at: new Date(),
            paid_by_user_id: userId,
            remaining_amount: amt,
            updated_at: new Date()
        });

    try {
        await logAction(userId, userName, 'UPDATE', 'EmployeeLoanAdvance', String(id), {
            kind: 'remaining_amount_change',
            fromStatus: ST.advance.approved_pending_payment,
            toStatus: ST.advance.paid,
            remainingBefore: String(remainingBefore.toFixed(2)),
            remainingAfter: String(amt.toFixed(2)),
            currency: adv.currency,
            note: 'cashier_confirm_paid'
        });
    } catch (e) {
        console.error('audit log failed', e);
    }

    return getAdvanceById(id, userId, null, tid);
}

export async function listEligibleAdvancesForWriteoff(userId, tenantId = null) {
    const tid = requireTenantId(tenantId, 'employeeLoan.listEligibleAdvancesForWriteoff');
    let query = knex('employee_loan_advances')
        .where('user_id', userId)
        .where('status', ST.advance.paid)
        .where('need_writeoff', 1)
        .where('remaining_amount', '>', 0)
        .orderBy('created_at', 'desc');
    query = query.andWhere('tenant_id', tid);
    const rows = await query;
    return rows.map((r) => ({
        id: r.id,
        amount: Number(r.amount),
        remainingAmount: Number(r.remaining_amount),
        currency: r.currency,
        purpose: r.purpose,
        status: r.status,
        paidAt: r.paid_at ?? null
    }));
}

async function getWriteoffAllocations(writeoffId) {
    return knex('employee_loan_writeoff_allocations as wa')
        .join('employee_loan_advances as adv', 'wa.advance_id', 'adv.id')
        .where('wa.writeoff_id', writeoffId)
        .orderBy('wa.sequence_order', 'asc')
        .select(
            'wa.id',
            'wa.advance_id',
            'wa.sequence_order',
            'wa.allocated_amount',
            'adv.purpose',
            'adv.currency',
            'adv.amount as advance_amount',
            'adv.status as advance_status',
            'adv.remaining_amount',
            'adv.paid_at'
        );
}

function mapWriteoffRow(wo, allocations = [], approvals = []) {
    return {
        id: wo.id,
        userId: wo.user_id,
        totalAmount: Number(wo.total_amount),
        invoiceAttachmentRefs: parseJsonField(wo.invoice_attachment_refs, []),
        description: wo.description,
        invoiceAiSnapshot: parseJsonField(wo.invoice_ai_snapshot, null),
        status: wo.status,
        postedAt: wo.posted_at,
        rejectionReason: wo.rejection_reason,
        createdAt: wo.created_at,
        updatedAt: wo.updated_at,
        allocations: allocations.map((a) => {
            const row = {
                id: a.id,
                advanceId: a.advance_id,
                sequenceOrder: a.sequence_order,
                allocatedAmount: Number(a.allocated_amount),
                advance: {
                    purpose: a.purpose ?? null,
                    currency: a.currency ?? null,
                    originalAmount: a.advance_amount != null ? Number(a.advance_amount) : null,
                    status: a.advance_status ?? null,
                    remainingAmount: a.remaining_amount != null ? Number(a.remaining_amount) : null,
                    paidAt: a.paid_at ?? null
                }
            };
            return row;
        }),
        writeoffApprovals: approvals
    };
}

function statusLabelZh(type, status) {
    const key = String(status || '').trim().toLowerCase();
    if (type === 'advance') {
        const labels = {
            draft: '草稿',
            pending_approval: '审批中',
            approved_pending_payment: '待付款',
            paid: '已付款',
            rejected: '已驳回',
            closed: '已结清'
        };
        return labels[key] || String(status || '-');
    }
    const labels = {
        draft: '草稿',
        pending_approval: '审批中',
        approved: '已通过',
        rejected: '已驳回'
    };
    return labels[key] || String(status || '-');
}

function moneyText(amount, currency = 'CNY') {
    const n = Number(amount || 0);
    const symbol = String(currency || 'CNY').toUpperCase() === 'USD' ? '$' : '¥';
    return `${symbol}${n.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function createChinesePdfDocument() {
    const doc = new PDFDocument({ margin: 50, size: 'A4' });
    doc.registerFont('NotoSansSC', CHINESE_FONT_PATH);
    doc.font('NotoSansSC');
    return doc;
}

export async function generateAdvancePdf(id, userId, userRole = null, tenantId = null) {
    const row = await getAdvanceById(id, userId, userRole, tenantId);
    if (!row) {
        const err = new Error('Advance not found');
        err.statusCode = 404;
        throw err;
    }

    const doc = createChinesePdfDocument();
    let y = 56;

    doc.fontSize(20).fillColor('#1f2937').text('员工借款预付款单（官方）', 50, y);
    y += 28;
    doc.fontSize(10).fillColor('#6b7280').text(`生成时间：${new Date().toLocaleString('zh-CN')}`, 50, y);
    y += 22;
    doc.moveTo(50, y).lineTo(545, y).strokeColor('#d1d5db').stroke();
    y += 14;

    doc.fontSize(11).fillColor('#111827');
    doc.text(`单号：#${row.id}`, 50, y);
    doc.text(`状态：${statusLabelZh('advance', row.status)}`, 280, y);
    y += 20;
    doc.text(`申请人：${row.requestedByName || '-'}`, 50, y);
    doc.text(`币种：${row.currency || 'CNY'}`, 280, y);
    y += 20;
    doc.text(`金额：${moneyText(row.amount, row.currency)}`, 50, y);
    doc.text(`发票累计：${moneyText(row.invoiceTotalAmount || 0, row.currency)}`, 280, y);
    y += 20;
    doc.text(`未结清：${moneyText(row.unsettledAmount || row.remainingAmount || 0, row.currency)}`, 50, y);
    doc.text(`是否需冲销：${row.needWriteoff === false ? '否' : '是'}`, 280, y);
    y += 20;
    doc.text(`创建时间：${row.createdAt ? new Date(row.createdAt).toLocaleString('zh-CN') : '-'}`, 50, y);
    y += 24;

    doc.fontSize(11).fillColor('#111827').text('借款用途', 50, y);
    y += 16;
    doc.fontSize(10).fillColor('#374151').text(String(row.purpose || '-'), 50, y, { width: 495 });
    y = doc.y + 16;

    doc.fontSize(11).fillColor('#111827').text('还款备注', 50, y);
    y += 16;
    doc.fontSize(10).fillColor('#374151').text(String(row.repaymentNote || '-'), 50, y, { width: 495 });
    y = doc.y + 16;

    const steps = Array.isArray(row.advanceApprovals) ? row.advanceApprovals : [];
    doc.fontSize(11).fillColor('#111827').text('审批流程', 50, y);
    y += 16;
    if (steps.length === 0) {
        doc.fontSize(10).fillColor('#6b7280').text('暂无审批记录', 50, y);
    } else {
        for (const step of steps) {
            if (y > 760) {
                doc.addPage();
                y = 56;
            }
            const approver = step.approverName || step.approverRole || '-';
            doc
                .fontSize(10)
                .fillColor('#374151')
                .text(`第 ${step.stepOrder} 步 · ${approver} · ${String(step.status || '-')}`, 50, y);
            y += 16;
        }
    }

    return doc;
}

export async function generateWriteoffPdf(id, userId, userRole = null, tenantId = null) {
    const row = await getWriteoffById(id, userId, userRole, tenantId);
    if (!row) {
        const err = new Error('Writeoff not found');
        err.statusCode = 404;
        throw err;
    }

    const doc = createChinesePdfDocument();
    let y = 56;

    doc.fontSize(20).fillColor('#1f2937').text('借款冲销付款单（官方）', 50, y);
    y += 28;
    doc.fontSize(10).fillColor('#6b7280').text(`生成时间：${new Date().toLocaleString('zh-CN')}`, 50, y);
    y += 22;
    doc.moveTo(50, y).lineTo(545, y).strokeColor('#d1d5db').stroke();
    y += 14;

    doc.fontSize(11).fillColor('#111827');
    doc.text(`单号：#${row.id}`, 50, y);
    doc.text(`状态：${statusLabelZh('writeoff', row.status)}`, 280, y);
    y += 20;
    doc.text(`付款总额：${moneyText(row.totalAmount, 'CNY')}`, 50, y);
    doc.text(`过账时间：${row.postedAt ? new Date(row.postedAt).toLocaleString('zh-CN') : '-'}`, 280, y);
    y += 24;

    doc.fontSize(11).fillColor('#111827').text('说明', 50, y);
    y += 16;
    doc.fontSize(10).fillColor('#374151').text(String(row.description || '-'), 50, y, { width: 495 });
    y = doc.y + 16;

    doc.fontSize(11).fillColor('#111827').text('冲销明细', 50, y);
    y += 16;
    doc.fontSize(10).fillColor('#111827');
    doc.text('序号', 50, y);
    doc.text('预付款单ID', 90, y);
    doc.text('用途', 175, y);
    doc.text('冲销金额', 470, y, { width: 75, align: 'right' });
    y += 12;
    doc.moveTo(50, y).lineTo(545, y).strokeColor('#d1d5db').stroke();
    y += 8;

    const allocations = Array.isArray(row.allocations) ? row.allocations : [];
    if (allocations.length === 0) {
        doc.fontSize(10).fillColor('#6b7280').text('暂无冲销分配记录', 50, y);
        y += 16;
    } else {
        for (const item of allocations) {
            if (y > 760) {
                doc.addPage();
                y = 56;
            }
            doc.fontSize(10).fillColor('#374151');
            doc.text(String(item.sequenceOrder || '-'), 50, y);
            doc.text(String(item.advanceId || '-'), 90, y);
            doc.text(String(item.advance?.purpose || '-'), 175, y, { width: 270, ellipsis: true });
            doc.text(moneyText(item.allocatedAmount || 0, item.advance?.currency || 'CNY'), 470, y, {
                width: 75,
                align: 'right'
            });
            y += 18;
        }
    }

    y += 8;
    doc.fontSize(11).fillColor('#111827').text('审批流程', 50, y);
    y += 16;
    const steps = Array.isArray(row.writeoffApprovals) ? row.writeoffApprovals : [];
    if (steps.length === 0) {
        doc.fontSize(10).fillColor('#6b7280').text('暂无审批记录', 50, y);
    } else {
        for (const step of steps) {
            if (y > 760) {
                doc.addPage();
                y = 56;
            }
            const approver = step.approverName || step.approverRole || '-';
            doc
                .fontSize(10)
                .fillColor('#374151')
                .text(`第 ${step.stepOrder} 步 · ${approver} · ${String(step.status || '-')}`, 50, y);
            y += 16;
        }
    }

    return doc;
}

async function getWriteoffApprovals(writeoffId) {
    const rows = await knex('employee_loan_writeoff_approvals')
        .leftJoin('users', 'employee_loan_writeoff_approvals.approver_id', 'users.id')
        .select('employee_loan_writeoff_approvals.*', 'users.name as approver_name')
        .where('writeoff_id', writeoffId)
        .orderBy('step_order', 'asc');
    return rows.map((a) => ({
        id: a.id,
        approverId: a.approver_id,
        approverName: a.approver_name,
        approverRole: a.approver_role,
        stepOrder: a.step_order,
        status: a.status,
        comments: a.comments,
        actedAt: a.acted_at
    }));
}

export async function getWriteoffById(id, userId = null, userRole = null, tenantId = null) {
    const tid = requireTenantId(tenantId, 'employeeLoan.getWriteoffById');
    const uid = userId ? parseInt(userId, 10) : null;
    if (!uid) {
        const err = new Error('Unauthorized');
        err.statusCode = 401;
        throw err;
    }

    let writeoffQuery = knex('employee_loan_writeoffs').where('id', id);
    writeoffQuery = writeoffQuery.andWhere('tenant_id', tid);
    const wo = await writeoffQuery.first();
    if (!wo) return null;

    const isOwner = Number(wo.user_id) === Number(uid);
    let isPendingApprover = false;
    let isHandledApprover = false;
    if (!isOwner) {
        const approvals = await knex('employee_loan_writeoff_approvals')
            .select('approver_id', 'approver_role', 'status')
            .where('writeoff_id', id);
        const userRoleNames = await getUserAssignedRoleNames(uid);
        isPendingApprover = approvals.some((step) =>
            String(step.status || '') === 'Pending' &&
            canAuthorizePendingStep(
                { approver_id: step.approver_id, approver_role: step.approver_role },
                uid,
                userRoleNames
            )
        );
        isHandledApprover = approvals.some(
            (step) =>
                Number(step.approver_id) === Number(uid) &&
                ['Approved', 'Rejected'].includes(String(step.status || ''))
        );
    }
    if (!isOwner && !isPendingApprover && !isHandledApprover) {
        const err = new Error('Access denied: You do not have permission to view this writeoff');
        err.statusCode = 403;
        throw err;
    }
    void userRole;

    const allocs = await getWriteoffAllocations(id);
    const approvals = await getWriteoffApprovals(id);
    return mapWriteoffRow(wo, allocs, approvals);
}

export async function listWriteoffs(filters = {}, userId = null, userRole = null, tenantId = null) {
    const tid = requireTenantId(tenantId, 'employeeLoan.listWriteoffs');
    const uid = userId ? parseInt(userId, 10) : null;
    if (!uid) {
        const err = new Error('Unauthorized');
        err.statusCode = 401;
        throw err;
    }
    const userRoleNames = await getUserAssignedRoleNames(uid);
    const roleCandidates = Array.from(
        new Set(
            userRoleNames.flatMap((name) => {
                const raw = String(name || '').trim();
                if (!raw) return [];
                const cap = `${raw.charAt(0).toUpperCase()}${raw.slice(1)}`;
                return [...expandApproverRoleCandidatesForQuery(raw), raw, cap];
            }).filter(Boolean)
        )
    );

    let q = knex('employee_loan_writeoffs').orderBy('created_at', 'desc');
    q = q.where('employee_loan_writeoffs.tenant_id', tid);
    q = q.where(function () {
        this.where('employee_loan_writeoffs.user_id', uid)
            .orWhereExists(function () {
                this.select('*')
                    .from('employee_loan_writeoff_approvals')
                    .whereRaw('employee_loan_writeoff_approvals.writeoff_id = employee_loan_writeoffs.id')
                    .where('employee_loan_writeoff_approvals.approver_id', uid)
                    .where('employee_loan_writeoff_approvals.status', 'Pending');
            })
            .orWhereExists(function () {
                this.select('*')
                    .from('employee_loan_writeoff_approvals')
                    .whereRaw('employee_loan_writeoff_approvals.writeoff_id = employee_loan_writeoffs.id')
                    .where('employee_loan_writeoff_approvals.status', 'Pending');
                if (roleCandidates.length > 0) {
                    this.whereIn('employee_loan_writeoff_approvals.approver_role', roleCandidates);
                } else {
                    this.whereRaw('1 = 0');
                }
            });
    });
    if (filters.status) q = q.where('employee_loan_writeoffs.status', filters.status);
    void userRole;
    const rows = await q;
    const out = [];
    for (const wo of rows) {
        const allocs = await getWriteoffAllocations(wo.id);
        out.push(mapWriteoffRow(wo, allocs, []));
    }
    return out;
}

export async function createWriteoff(data, userId, tenantId = null) {
    const tid = requireTenantId(tenantId, 'employeeLoan.createWriteoff');
    const total = Number(data.totalAmount);
    if (!Number.isFinite(total) || total <= 0) throw new Error('Invalid totalAmount');

    const id = await knex.transaction(async (trx) => {
        const [wid] = await trx('employee_loan_writeoffs').insert({
            user_id: userId,
            total_amount: total,
            invoice_attachment_refs:
                data.invoiceAttachmentRefs != null ? JSON.stringify(data.invoiceAttachmentRefs) : null,
            description: data.description || null,
            invoice_ai_snapshot:
                data.invoiceAiSnapshot != null ? JSON.stringify(data.invoiceAiSnapshot) : null,
            status: ST.writeoff.draft,
            tenant_id: tid
        });

        const allocations = Array.isArray(data.allocations) ? data.allocations : [];
        let seq = 1;
        for (const a of allocations) {
            await trx('employee_loan_writeoff_allocations').insert({
                writeoff_id: wid,
                advance_id: a.advanceId,
                sequence_order: a.sequenceOrder != null ? a.sequenceOrder : seq,
                allocated_amount: a.allocatedAmount
            });
            seq += 1;
        }
        await syncWriteoffInvoiceBindings(
            trx,
            wid,
            userId,
            tid,
            data.invoiceAiSnapshot,
            data.invoiceAttachmentRefs
        );
        return wid;
    });

    try {
        await logAction(userId, null, 'CREATE', 'EmployeeLoanWriteoff', String(id), `Created writeoff ${id}`, null, tid);
    } catch (e) {
        console.error('audit log failed', e);
    }
    return getWriteoffById(id, userId, null, tid);
}

export async function updateWriteoff(id, data, userId, userRole = null, tenantId = null) {
    const tid = requireTenantId(tenantId, 'employeeLoan.updateWriteoff');
    const existing = await knex('employee_loan_writeoffs').where('id', id).andWhere('tenant_id', tid).first();
    if (!existing) throw new Error('Writeoff not found');
    if (Number(existing.user_id) !== Number(userId)) throw new Error('Access denied');
    if (existing.status !== ST.writeoff.draft && existing.status !== ST.writeoff.rejected) {
        throw new Error('Only draft or rejected writeoffs can be edited');
    }

    await knex.transaction(async (trx) => {
        await trx('employee_loan_writeoff_allocations').where('writeoff_id', id).del();
        const patch = { updated_at: new Date() };
        if (data.totalAmount != null) patch.total_amount = data.totalAmount;
        if (data.invoiceAttachmentRefs !== undefined) {
            patch.invoice_attachment_refs =
                data.invoiceAttachmentRefs == null ? null : JSON.stringify(data.invoiceAttachmentRefs);
        }
        if (data.description !== undefined) patch.description = data.description;
        if (data.invoiceAiSnapshot !== undefined) {
            patch.invoice_ai_snapshot =
                data.invoiceAiSnapshot == null ? null : JSON.stringify(data.invoiceAiSnapshot);
        }
        await trx('employee_loan_writeoffs').where('id', id).andWhere('tenant_id', tid).update(patch);
        const allocations = Array.isArray(data.allocations) ? data.allocations : [];
        let seq = 1;
        for (const a of allocations) {
            await trx('employee_loan_writeoff_allocations').insert({
                writeoff_id: id,
                advance_id: a.advanceId,
                sequence_order: a.sequenceOrder != null ? a.sequenceOrder : seq,
                allocated_amount: a.allocatedAmount
            });
            seq += 1;
        }
        const snapForSync =
            data.invoiceAiSnapshot !== undefined ? data.invoiceAiSnapshot : parseJsonField(existing.invoice_ai_snapshot, null);
        const refsForSync =
            data.invoiceAttachmentRefs !== undefined
                ? data.invoiceAttachmentRefs
                : parseJsonField(existing.invoice_attachment_refs, []);
        await syncWriteoffInvoiceBindings(trx, id, userId, tid, snapForSync, refsForSync);
    });

    return getWriteoffById(id, userId, userRole, tid);
}

export async function submitWriteoff(id, userId, tenantId = null) {
    const tid = requireTenantId(tenantId, 'employeeLoan.submitWriteoff');
    let writeoffQuery = knex('employee_loan_writeoffs').where('id', id);
    writeoffQuery = writeoffQuery.andWhere('tenant_id', tid);
    const wo = await writeoffQuery.first();
    if (!wo) throw new Error('Writeoff not found');
    if (Number(wo.user_id) !== Number(userId)) {
        const err = new Error('Only the applicant can submit this writeoff');
        err.statusCode = 403;
        throw err;
    }
    if (wo.status !== ST.writeoff.draft && wo.status !== ST.writeoff.rejected) {
        const err = new Error('Only draft or rejected writeoffs can be submitted');
        err.statusCode = 400;
        throw err;
    }

    const allocs = await getWriteoffAllocations(id);
    if (allocs.length === 0) throw new Error('At least one allocation is required');

    let sum = 0;
    for (const a of allocs) sum += Number(a.allocated_amount);
    if (sum > Number(wo.total_amount) + 0.01) {
        const err = new Error('Allocation sum cannot exceed payment total');
        err.statusCode = 400;
        throw err;
    }

    const sorted = [...allocs].sort((x, y) => Number(x.sequence_order) - Number(y.sequence_order));
    for (const a of sorted) {
        const adv = await knex('employee_loan_advances').where('id', a.advance_id).andWhere('tenant_id', tid).first();
        if (!adv || Number(adv.user_id) !== Number(wo.user_id)) {
            throw new Error('Invalid advance on writeoff');
        }
        if (adv.status !== ST.advance.paid) {
            throw new Error('Advance must be in paid status');
        }
        const rem = Number(adv.remaining_amount);
        const alloc = Number(a.allocated_amount);
        if (alloc > rem + 0.01) {
            throw new Error(`Allocation exceeds remaining for advance ${adv.id}`);
        }
    }

    const steps = buildWriteoffApprovalSteps();
    await knex.transaction(async (trx) => {
        await trx('employee_loan_writeoff_approvals').where('writeoff_id', id).del();
        let stepOrder = 1;
        for (const step of steps) {
            await trx('employee_loan_writeoff_approvals').insert({
                writeoff_id: id,
                approver_id: step.approver_id,
                approver_role: step.approver_role,
                step_order: stepOrder++,
                status: 'Pending',
                updated_at: new Date()
            });
        }
        await trx('employee_loan_writeoffs')
            .where('id', id)
            .update({ status: ST.writeoff.pending_approval, rejection_reason: null, updated_at: new Date() });
    });

    try {
        await logAction(wo.user_id, null, 'SUBMIT', 'EmployeeLoanWriteoff', String(id), `Submitted writeoff ${id}`, null, tid);
    } catch (e) {
        console.error('audit log failed', e);
    }

    return getWriteoffById(id, userId, null, tid);
}

/**
 * Applicant withdraws writeoff from pending approval back to draft (clears approval rows).
 */
export async function withdrawWriteoff(id, userId, tenantId = null) {
    const tid = requireTenantId(tenantId, 'employeeLoan.withdrawWriteoff');
    const wo = await knex('employee_loan_writeoffs').where('id', id).andWhere('tenant_id', tid).first();
    if (!wo) {
        const err = new Error('Writeoff not found');
        err.statusCode = 404;
        throw err;
    }
    if (Number(wo.user_id) !== Number(userId)) {
        const err = new Error('Only the applicant can withdraw this writeoff');
        err.statusCode = 403;
        throw err;
    }
    if (wo.status !== ST.writeoff.pending_approval) {
        const err = new Error('Only writeoffs pending approval can be withdrawn');
        err.statusCode = 400;
        throw err;
    }
    await knex.transaction(async (trx) => {
        await trx('employee_loan_writeoff_approvals').where('writeoff_id', id).del();
        await trx('employee_loan_writeoffs').where('id', id).andWhere('tenant_id', tid).update({
            status: ST.writeoff.draft,
            updated_at: new Date()
        });
    });
    const updated = await getWriteoffById(id, userId, null, tid);
    try {
        await logAction(userId, null, 'WITHDRAW', 'EmployeeLoanWriteoff', String(id), `Withdrawn writeoff ${id}`, null, tid);
    } catch (e) {
        console.error('audit log failed', e);
    }
    return updated;
}

async function postWriteoffTx(trx, writeoffId, tenantId) {
    const wo = await trx('employee_loan_writeoffs').where('id', writeoffId).andWhere('tenant_id', tenantId).forUpdate().first();
    if (!wo) throw new Error('Writeoff not found');

    const allocs = await trx('employee_loan_writeoff_allocations')
        .where('writeoff_id', writeoffId)
        .orderBy('sequence_order', 'asc');

    let sum = 0;
    for (const a of allocs) sum += Number(a.allocated_amount);
    if (sum > Number(wo.total_amount) + 0.01) {
        throw new Error('Allocation sum cannot exceed payment total');
    }

    for (const a of allocs) {
        const adv = await trx('employee_loan_advances').where('id', a.advance_id).andWhere('tenant_id', tenantId).forUpdate().first();
        if (!adv || Number(adv.user_id) !== Number(wo.user_id)) throw new Error('Invalid advance');
        if (adv.status !== ST.advance.paid) throw new Error('Advance not active');
        const rem = Number(adv.remaining_amount);
        const alloc = Number(a.allocated_amount);
        if (alloc > rem + 0.01) throw new Error('Insufficient remaining balance');

        const newRem = rem - alloc;
        await trx('employee_loan_advances')
            .where('id', adv.id)
            .andWhere('tenant_id', tenantId)
            .update({
                remaining_amount: newRem,
                status: newRem <= 0.001 ? ST.advance.closed : ST.advance.paid,
                updated_at: new Date()
            });
    }

    await trx('employee_loan_writeoffs')
        .where('id', writeoffId)
        .andWhere('tenant_id', tenantId)
        .update({
            status: ST.writeoff.approved,
            posted_at: new Date(),
            updated_at: new Date()
        });

    await trx('invoices')
        .where('employee_loan_writeoff_id', writeoffId)
        .andWhere('tenant_id', tenantId)
        .where('employee_loan_writeoff_invoice_status', EL_WO_INV.in_flow)
        .update({
            employee_loan_writeoff_invoice_status: EL_WO_INV.posted,
            updated_at: new Date()
        });
}

export async function approveWriteoff(id, userId, userName, tenantId = null) {
    const tid = requireTenantId(tenantId, 'employeeLoan.approveWriteoff');
    const userRoleNames = await getUserAssignedRoleNames(userId);

    await knex.transaction(async (trx) => {
        const wo = await trx('employee_loan_writeoffs').where('id', id).andWhere('tenant_id', tid).forUpdate().first();
        if (!wo) {
            const err = new Error('Writeoff not found');
            err.statusCode = 404;
            throw err;
        }
        if (wo.status !== ST.writeoff.pending_approval) {
            const err = new Error('Writeoff is not waiting for approval');
            err.statusCode = 400;
            throw err;
        }

        const pendingStep = await trx('employee_loan_writeoff_approvals')
            .where('writeoff_id', id)
            .where('status', 'Pending')
            .orderBy('step_order', 'asc')
            .first();
        if (!pendingStep) {
            const err = new Error('No pending approval steps found');
            err.statusCode = 400;
            throw err;
        }

        if (!canAuthorizePendingStep(pendingStep, userId, userRoleNames)) {
            const err = new Error('Not authorized to approve this writeoff');
            err.statusCode = 403;
            throw err;
        }

        await trx('employee_loan_writeoff_approvals')
            .where('id', pendingStep.id)
            .update({
                status: 'Approved',
                acted_at: new Date(),
                comments: `Approved by ${userName || userId}`,
                updated_at: new Date()
            });

        const next = await trx('employee_loan_writeoff_approvals')
            .where('writeoff_id', id)
            .where('step_order', '>', pendingStep.step_order)
            .orderBy('step_order', 'asc')
            .first();

        if (!next) {
            await postWriteoffTx(trx, id, tid);
        }
    });

    const updated = await getWriteoffById(id, userId, null, tid);
    try {
        await logAction(userId, userName, 'APPROVE', 'EmployeeLoanWriteoff', String(id), `Approved writeoff ${id}`, null, tid);
    } catch (e) {
        console.error('audit log failed', e);
    }
    return updated;
}

export async function rejectWriteoff(id, userId, userName, reason, tenantId = null) {
    const tid = requireTenantId(tenantId, 'employeeLoan.rejectWriteoff');
    const wo = await knex('employee_loan_writeoffs').where('id', id).andWhere('tenant_id', tid).first();
    if (!wo) throw new Error('Writeoff not found');
    if (wo.status !== ST.writeoff.pending_approval) {
        const err = new Error('Only writeoffs pending approval can be rejected');
        err.statusCode = 400;
        throw err;
    }

    const pendingStep = await knex('employee_loan_writeoff_approvals')
        .where('writeoff_id', id)
        .where('status', 'Pending')
        .orderBy('step_order', 'asc')
        .first();
    const userRoleNames = await getUserAssignedRoleNames(userId);
    if (!pendingStep) {
        const err = new Error('No pending approval step to reject');
        err.statusCode = 400;
        throw err;
    }
    if (!canAuthorizePendingStep(pendingStep, userId, userRoleNames)) {
        const err = new Error('Not authorized');
        err.statusCode = 403;
        throw err;
    }

    await knex.transaction(async (trx) => {
        if (pendingStep) {
            await trx('employee_loan_writeoff_approvals')
                .where('id', pendingStep.id)
                .update({
                    status: 'Rejected',
                    acted_at: new Date(),
                    comments: reason || null,
                    updated_at: new Date()
                });
        }
        await trx('employee_loan_writeoffs')
            .where('id', id)
            .andWhere('tenant_id', tid)
            .update({
                status: ST.writeoff.rejected,
                rejection_reason: reason || null,
                updated_at: new Date()
            });
        await clearWriteoffInvoiceBindingsInFlow(trx, id, tid);
    });

    return getWriteoffById(id, userId, null, tid);
}
