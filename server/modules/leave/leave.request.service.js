/**
 * Leave Request creation and approval handling
 */

import { v4 as uuidv4 } from 'uuid';
import prisma from '../../utils/prisma.js';
import * as leaveRepository from './leave.repository.js';
import { calculateLeaveDuration as calculateDurationFromService } from './leave.duration.service.js';
import { buildDefaultApprovalSteps, getUserRoleNames } from './leave.approval.js';
import {
    applyTaskAction,
    cancelApprovalInstanceForDomain,
    createApprovalInstance
} from '../approval_center/kernel/approvalKernel.service.js';
import { requireTenantId } from '../../utils/tenantScope.js';

const HOURS_PER_DAY = 8;

const toEntitlementDays = (durationHours) => Number(durationHours) / HOURS_PER_DAY;

async function findLeaveRequestByIdScoped(requestId, tenantId = null) {
    const tid = requireTenantId(tenantId, 'leave.findLeaveRequestByIdScoped');
    const where = { id: String(requestId) };
    Object.assign(where, { user: { tenant_id: tid } });
    return prisma.leave_requests.findFirst({ where });
}

async function findCurrentPendingTaskForLeaveRequest(requestId) {
    const inst = await prisma.approval_instances.findUnique({
        where: {
            domain_type_domain_id: { domain_type: 'leave', domain_id: String(requestId) }
        }
    });
    if (!inst || inst.status !== 'RUNNING') {
        return null;
    }
    return prisma.approval_tasks.findFirst({
        where: { instance_id: inst.id, status: 'PENDING' },
        orderBy: { step_no: 'asc' }
    });
}

/**
 * Calculate leave duration in hours between start and end time
 */
export const calculateLeaveDuration = async ({
    leaveTypeId,
    startTime,
    endTime,
    tenantId = null,
    region: _region = 'CN'
}) => {
    const { durationHours } = await calculateDurationFromService({ 
        leaveTypeId, 
        startTime, 
        endTime,
        tenantId
    });
    return { durationHours };
};

/**
 * Create a new leave request with automatic balance freezing
 */
export const createLeaveRequest = async ({
    userId,
    leaveTypeId,
    startTime,
    endTime,
    durationHours,
    reason,
    attachments,
    operatorId,
    tenantId = null
}) => {
    const tid = requireTenantId(tenantId, 'leave.createLeaveRequest');
    const normalizedUserId = Number(userId);
    let normalizedDurationHours = Number(durationHours);

    if (!Number.isFinite(normalizedDurationHours) || normalizedDurationHours <= 0) {
        const computed = await calculateDurationFromService({
            leaveTypeId,
            startTime,
            endTime,
            tenantId: tid,
        });
        normalizedDurationHours = Number(computed?.durationHours || 0);
    }

    if (!Number.isFinite(normalizedDurationHours) || normalizedDurationHours <= 0) {
        throw new Error('Invalid leave duration');
    }

    // 1. Get leave type and check eligibility
    const leaveType = await leaveRepository.getLeaveTypeById(leaveTypeId, tid);
    if (!leaveType || leaveType.status !== 'ACTIVE') {
        throw new Error('Leave type is not active or does not exist');
    }

    // 2. Get applicable entitlements sorted by expiry (earliest first) for deduction
    const entitlements = await leaveRepository.getEntitlementsForFreeze({
        userId: normalizedUserId,
        leaveTypeId,
        onDate: new Date(startTime),
        tenantId: tid
    });

    if (!entitlements || entitlements.length === 0) {
        throw new Error('No available leave balance for this type');
    }

    // 3. Build the deduction plan using entitlement unit (days), not request unit (hours).
    const remainingToDeduct = toEntitlementDays(normalizedDurationHours);
    if (!Number.isFinite(remainingToDeduct) || remainingToDeduct <= 0) {
        throw new Error('Invalid leave duration');
    }
    const freezePlan = [];
    let accumulated = 0;

    for (const ent of entitlements) {
        const available =
            Number(ent.total_amount) -
            Number(ent.used_amount || 0) -
            Number(ent.frozen_amount || 0);

        if (available <= 0) continue;

        const take = Math.min(available, remainingToDeduct - accumulated);
        if (take <= 0) continue;

        freezePlan.push({
            entitlementId: ent.id,
            amount: take,
            version: ent.version || 0
        });

        accumulated += take;
        if (accumulated >= remainingToDeduct) break;
    }

    if (accumulated + 1e-9 < remainingToDeduct) {
        throw new Error(`Insufficient leave balance: needed ${remainingToDeduct} days, available ${accumulated} days`);
    }

    // 4. Build approval steps
    const approvalSteps = await buildDefaultApprovalSteps(normalizedUserId, tid);

    // 5. Create request with frozen balances in transaction
    const requestId = uuidv4();
    const requestData = {
        id: requestId,
        audit_id: uuidv4(),
        user_id: normalizedUserId,
        leave_type_id: leaveTypeId,
        start_time: new Date(startTime),
        end_time: new Date(endTime),
        duration_hours: normalizedDurationHours,
        status: 'PENDING',
        reason: reason || null,
        attachments: Array.isArray(attachments) ? attachments : null,
        deduction_details: freezePlan,
        tenant_id: tid,
        created_by: Number(operatorId)
    };

    await leaveRepository.createLeaveRequestAndFreeze({
        requestData,
        freezePlan,
        operatorId: Number(operatorId),
        tenantId: tid
    });

    const leaveTypeName = leaveType.name || 'Leave';
    await createApprovalInstance({
        domainType: 'leave',
        domainId: requestId,
        title: `Leave: ${leaveTypeName}`,
        applicantUserId: normalizedUserId,
        tenantId: tid,
        tasks: approvalSteps.map((step, i) => ({
            stepNo: i + 1,
            stepKey: `step_${i + 1}`,
            assigneeUserId: step.approver_id != null ? Number(step.approver_id) : null,
            assigneeRole: step.approver_role || null
        }))
    });

    const createdWhere = { id: requestId };
    Object.assign(createdWhere, { user: { tenant_id: tid } });
    return prisma.leave_requests.findFirst({
        where: createdWhere,
        include: { leave_type: true }
    });
};

/**
 * Cancel a pending or approved leave request (before start date) and unfreeze balances
 */
export const cancelMyLeaveRequest = async ({ requestId, userId, reason, tenantId = null }) => {
    const tid = requireTenantId(tenantId, 'leave.cancelMyLeaveRequest');
    const request = await findLeaveRequestByIdScoped(requestId, tid);

    if (!request) {
        throw new Error('Request not found');
    }

    if (request.user_id !== Number(userId)) {
        throw new Error('Not authorized to cancel this request');
    }

    if (!['PENDING', 'APPROVED'].includes(request.status)) {
        throw new Error('Cannot cancel request in current status');
    }

    // Already started can't be cancelled without approval
    const now = new Date();
    if (now >= new Date(request.start_time) && request.status === 'APPROVED') {
        throw new Error('Cannot cancel: leave period has already started. Please submit cancellation for approval.');
    }

    let unfreezePlan = request.deduction_details;
    if (unfreezePlan == null) unfreezePlan = [];
    else if (typeof unfreezePlan === 'string') {
        try {
            unfreezePlan = JSON.parse(unfreezePlan || '[]');
        } catch {
            unfreezePlan = [];
        }
    }
    if (!Array.isArray(unfreezePlan)) unfreezePlan = [];

    return prisma.$transaction(async (tx) => {
        await cancelApprovalInstanceForDomain(tx, { domainType: 'leave', domainId: String(request.id), tenantId: tid });
        return leaveRepository.cancelLeaveRequestAndUnfreeze({
            request: { ...request, cancel_reason: reason },
            unfreezePlan,
            operatorId: Number(userId),
            trx: tx,
            tenantId: tid
        });
    });
};

/**
 * Approve a pending leave request at current approval step
 */
export const approveLeaveRequest = async ({ requestId, comments, userId, tenantId = null }) => {
    const tid = requireTenantId(tenantId, 'leave.approveLeaveRequest');
    const normalizedUserId = Number(userId);

    const request = await findLeaveRequestByIdScoped(requestId, tid);
    if (!request) {
        throw new Error('Leave request not found');
    }
    if (request.status !== 'PENDING') {
        throw new Error('Request is no longer pending');
    }

    const task = await findCurrentPendingTaskForLeaveRequest(requestId);
    if (!task) {
        throw new Error('No pending approval steps found');
    }

    return applyTaskAction({
        taskId: task.id,
        actionKey: 'APPROVE',
        actorUserId: normalizedUserId,
        comment: comments != null ? String(comments) : null,
        clientEntry: 'leave_module',
        tenantId: tid
    });
};

/**
 * Reject a pending leave request at current approval step, unfreeze balances
 */
export const rejectLeaveRequest = async ({ requestId, comments, userId, tenantId = null }) => {
    const tid = requireTenantId(tenantId, 'leave.rejectLeaveRequest');
    const normalizedUserId = Number(userId);

    const request = await findLeaveRequestByIdScoped(requestId, tid);
    if (!request) {
        throw new Error('Leave request not found');
    }
    if (request.status !== 'PENDING') {
        throw new Error('Request is no longer pending');
    }

    const task = await findCurrentPendingTaskForLeaveRequest(requestId);
    if (!task) {
        throw new Error('No pending approval steps found');
    }

    return applyTaskAction({
        taskId: task.id,
        actionKey: 'REJECT',
        actorUserId: normalizedUserId,
        comment: comments != null ? String(comments) : null,
        clientEntry: 'leave_module',
        tenantId: tid
    });
};

/**
 * Get my leave requests paginated
 */
export const getMyLeaveRequests = async ({ userId, page, limit, tenantId = null }) => {
    const tid = requireTenantId(tenantId, 'leave.getMyLeaveRequests');
    return leaveRepository.getUserLeaveRequests({
        userId: Number(userId),
        page: Number(page || 1),
        limit: Number(limit || 20),
        tenantId: tid
    });
};

/**
 * Get leave request by ID
 */
export const getLeaveRequestById = async (idOrOpts, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'leave.getLeaveRequestById');
    const id =
        idOrOpts != null && typeof idOrOpts === 'object' && ('requestId' in idOrOpts || 'id' in idOrOpts)
            ? (idOrOpts.requestId ?? idOrOpts.id)
            : idOrOpts;
    if (id == null || id === '') return null;
    return leaveRepository.getLeaveRequestById(id, tid);
};

/**
 * List pending approval requests for current approver
 */
export const listLeaveRequestsForApproval = async ({ userId, userRole, page, limit, tenantId = null }) => {
    const tid = requireTenantId(tenantId, 'leave.listLeaveRequestsForApproval');
    const normalizedUserId = Number(userId);
    const userRoleNames = normalizedUserId ? await getUserRoleNames(normalizedUserId) : [];
    const roleCandidates = new Set([
        ...userRoleNames,
        ...userRoleNames.map((r) => r.toLowerCase())
    ]);
    void userRole;

    return leaveRepository.getLeaveRequestsPendingApproval({
        userId: normalizedUserId,
        approverRoles: Array.from(roleCandidates),
        page: Number(page || 1),
        limit: Number(limit || 20),
        tenantId: tid
    });
};
