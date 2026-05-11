import { randomUUID } from 'crypto';
import {
    createCompensationChange,
    createPayrollInputBatch,
    createPayrollInputItem,
    deleteCompensationChange,
    findCompensationChangeById,
    findEmployeeProfileById,
    findEmployeeProfileByUserId,
    findLatestPayrollBatchByPeriodMonth,
    listCompensationChanges,
    listPayrollInputBatches,
    updateCompensationChange,
    updateCompensationChangeReview
} from './hrm.repository.js';
import {
    canManageHrmMaster,
    ensureAuthenticated,
    ensureHrmFeatureEnabled,
    ensureHrmMasterReadAccess,
    ensureHrmMasterWriteAccess
} from './hrm.acl.js';
import {
    COMPENSATION_STATUSES,
    mapCompensationChange,
    normalizeStatus,
    toDecimal,
    toPagedData
} from './hrm.service.utils.js';

export const listHrmCompensationChanges = async (ctx, query = {}) => {
    ensureHrmFeatureEnabled();
    ensureAuthenticated(ctx);
    let teamMemberId = query.teamMemberId || query.employeeProfileId || null;
    if (!canManageHrmMaster(ctx)) {
        const selfProfile = await findEmployeeProfileByUserId(ctx.id);
        if (!selfProfile) {
            return toPagedData({ rows: [], total: 0, page: 1, limit: Number(query.limit) || 20 }, mapCompensationChange);
        }
        teamMemberId = selfProfile.id;
    }
    const status = query.status ? normalizeStatus(query.status, COMPENSATION_STATUSES, 'SUBMITTED') : null;
    const result = await listCompensationChanges({
        teamMemberId,
        status,
        page: query.page,
        limit: query.limit
    });
    const maskSensitive = !canManageHrmMaster(ctx);
    return toPagedData(result, (row) => mapCompensationChange(row, { maskSensitive }));
};

export const createHrmCompensationChange = async (ctx, payload) => {
    ensureHrmFeatureEnabled();
    ensureHrmMasterWriteAccess(ctx);
    const teamMemberId = String(payload.teamMemberId || payload.employeeProfileId || '').trim();
    if (!teamMemberId) throw new Error('teamMemberId is required');
    const employee = await findEmployeeProfileById(teamMemberId);
    if (!employee) throw new Error('Employee profile not found');
    const id = randomUUID();
    await createCompensationChange({
        id,
        userId: teamMemberId,
        effectiveDate: payload.effectiveDate,
        currency: payload.currency || 'CNY',
        currentTotal: toDecimal(payload.currentTotal, 0),
        proposedTotal: toDecimal(payload.proposedTotal, 0),
        changeType: String(payload.changeType || 'ADJUSTMENT').trim().toUpperCase(),
        status: 'SUBMITTED',
        reason: payload.reason || null,
        createdBy: ctx.id
    });
    const created = await findCompensationChangeById(id);
    return mapCompensationChange(created);
};

export const approveHrmCompensationChange = async (ctx, id) => {
    ensureHrmFeatureEnabled();
    ensureHrmMasterWriteAccess(ctx);
    const existing = await findCompensationChangeById(id);
    if (!existing) throw new Error('Compensation change not found');
    if (String(existing.status || '').toUpperCase() !== 'SUBMITTED') {
        const error = new Error('Only submitted compensation change can be reviewed');
        error.statusCode = 400;
        throw error;
    }
    await updateCompensationChangeReview({ id, status: 'APPROVED', approvedBy: ctx.id });
    const updated = await findCompensationChangeById(id);
    return mapCompensationChange(updated);
};

export const rejectHrmCompensationChange = async (ctx, id) => {
    ensureHrmFeatureEnabled();
    ensureHrmMasterWriteAccess(ctx);
    const existing = await findCompensationChangeById(id);
    if (!existing) throw new Error('Compensation change not found');
    if (String(existing.status || '').toUpperCase() !== 'SUBMITTED') {
        const error = new Error('Only submitted compensation change can be reviewed');
        error.statusCode = 400;
        throw error;
    }
    await updateCompensationChangeReview({ id, status: 'REJECTED', approvedBy: ctx.id });
    const updated = await findCompensationChangeById(id);
    return mapCompensationChange(updated);
};

export const createHrmPayrollInputBatch = async (ctx, payload) => {
    ensureHrmFeatureEnabled();
    ensureHrmMasterWriteAccess(ctx);
    const periodMonth = String(payload.periodMonth || '').trim();
    if (!/^\d{4}-\d{2}$/.test(periodMonth)) throw new Error('periodMonth must be in YYYY-MM format');
    const latest = await findLatestPayrollBatchByPeriodMonth(periodMonth);
    const snapshotVersion = Number(latest?.snapshot_version || 0) + 1;
    const id = randomUUID();
    await createPayrollInputBatch({
        id,
        name: String(payload.name || `Payroll ${periodMonth} v${snapshotVersion}`).trim(),
        periodMonth,
        status: 'DRAFT',
        snapshotVersion,
        createdBy: ctx.id
    });
    const approvedChanges = await listCompensationChanges({
        teamMemberId: null,
        status: 'APPROVED',
        page: 1,
        limit: 500
    });
    for (const change of approvedChanges.rows) {
        const currentTotal = toDecimal(change.current_total, 0);
        const proposedTotal = toDecimal(change.proposed_total, 0);
        const adjustments = proposedTotal - currentTotal;
        await createPayrollInputItem({
            id: randomUUID(),
            batchId: id,
            userId: change.user_id,
            currency: change.currency || 'CNY',
            basePay: currentTotal,
            adjustments,
            finalPay: proposedTotal,
            sourceChangeId: change.id
        });
    }
    return {
        id,
        periodMonth,
        snapshotVersion,
        itemCount: approvedChanges.rows.length
    };
};

export const listHrmPayrollInputBatches = async (ctx, query = {}) => {
    ensureHrmFeatureEnabled();
    ensureHrmMasterReadAccess(ctx);
    const result = await listPayrollInputBatches({ page: query.page, limit: query.limit });
    return toPagedData(result, (row) => ({
        id: row.id,
        name: row.name,
        periodMonth: row.period_month,
        status: row.status,
        snapshotVersion: Number(row.snapshot_version || 1),
        createdBy: row.created_by,
        createdAt: row.created_at,
        updatedAt: row.updated_at
    }));
};

export const updateHrmCompensationChange = async (ctx, id, payload) => {
    ensureHrmFeatureEnabled();
    ensureHrmMasterWriteAccess(ctx);
    const existing = await findCompensationChangeById(id);
    if (!existing) throw new Error('Compensation change not found');
    if (String(existing.status || '').toUpperCase() === 'APPROVED') {
        const error = new Error('Cannot update an approved compensation change');
        error.statusCode = 400;
        throw error;
    }
    await updateCompensationChange(id, {
        effectiveDate: payload.effectiveDate,
        currentTotal: payload.currentTotal,
        proposedTotal: payload.proposedTotal,
        changeType: payload.changeType,
        reason: payload.reason
    });
    const updated = await findCompensationChangeById(id);
    return mapCompensationChange(updated);
};

export const deleteHrmCompensationChange = async (ctx, id) => {
    ensureHrmFeatureEnabled();
    ensureHrmMasterWriteAccess(ctx);
    const existing = await findCompensationChangeById(id);
    if (!existing) throw new Error('Compensation change not found');
    if (String(existing.status || '').toUpperCase() === 'APPROVED') {
        const error = new Error('Cannot delete an approved compensation change');
        error.statusCode = 400;
        throw error;
    }
    await deleteCompensationChange(id);
    return { id };
};
