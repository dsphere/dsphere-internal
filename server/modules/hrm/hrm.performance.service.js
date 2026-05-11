import { randomUUID } from 'crypto';
import {
    createPerformanceCycle,
    createPerformanceReview,
    findEmployeeProfileById,
    findPerformanceCycleById,
    listPerformanceCycles
} from './hrm.repository.js';
import {
    canManageHrmMaster,
    ensureAuthenticated,
    ensureHrmFeatureEnabled,
    ensureHrmMasterWriteAccess
} from './hrm.acl.js';
import {
    mapPerformanceCycle,
    normalizeStatus,
    PERFORMANCE_CYCLE_STATUSES,
    toDecimal,
    toPagedData
} from './hrm.service.utils.js';

export const listHrmPerformanceCycles = async (ctx, query = {}) => {
    ensureHrmFeatureEnabled();
    ensureAuthenticated(ctx);
    const status = query.status ? normalizeStatus(query.status, PERFORMANCE_CYCLE_STATUSES, 'OPEN') : null;
    const result = await listPerformanceCycles({ status, page: query.page, limit: query.limit });
    return toPagedData(result, mapPerformanceCycle);
};

export const createHrmPerformanceCycle = async (ctx, payload) => {
    ensureHrmFeatureEnabled();
    ensureHrmMasterWriteAccess(ctx);
    const name = String(payload.name || '').trim();
    if (!name) throw new Error('Performance cycle name is required');
    if (!payload.periodStart || !payload.periodEnd) throw new Error('periodStart and periodEnd are required');
    const id = randomUUID();
    await createPerformanceCycle({
        id,
        name,
        periodStart: payload.periodStart,
        periodEnd: payload.periodEnd,
        status: normalizeStatus(payload.status || 'OPEN', PERFORMANCE_CYCLE_STATUSES, 'OPEN'),
        createdBy: ctx.id
    });
    const created = await findPerformanceCycleById(id);
    return mapPerformanceCycle(created);
};

export const createHrmPerformanceReview = async (ctx, payload) => {
    ensureHrmFeatureEnabled();
    ensureAuthenticated(ctx);
    const cycleId = String(payload.cycleId || '').trim();
    const teamMemberId = String(payload.teamMemberId || payload.employeeProfileId || '').trim();
    if (!cycleId || !teamMemberId) throw new Error('cycleId and teamMemberId are required');
    const [cycle, employee] = await Promise.all([
        findPerformanceCycleById(cycleId),
        findEmployeeProfileById(teamMemberId)
    ]);
    if (!cycle) throw new Error('Performance cycle not found');
    if (!employee) throw new Error('Employee profile not found');
    if (!canManageHrmMaster(ctx) && Number(employee.user_id) !== Number(ctx.id)) {
        const error = new Error('Forbidden');
        error.statusCode = 403;
        throw error;
    }
    const id = randomUUID();
    await createPerformanceReview({
        id,
        cycleId,
        userId: teamMemberId,
        reviewerUserId: Number(payload.reviewerUserId || ctx.id),
        score: payload.score !== undefined ? toDecimal(payload.score, null) : null,
        status: String(payload.status || 'SUBMITTED').trim().toUpperCase(),
        summary: payload.summary || null,
        createdBy: ctx.id
    });
    return { id, cycleId, teamMemberId, status: String(payload.status || 'SUBMITTED').trim().toUpperCase() };
};
