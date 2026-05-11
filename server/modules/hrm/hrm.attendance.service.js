import { randomUUID } from 'crypto';
import {
    findEmployeeProfileById,
    findEmployeeProfileByUserId,
    listAttendanceRecords,
    upsertAttendanceRecord
} from './hrm.repository.js';
import {
    canManageHrmMaster,
    ensureAuthenticated,
    ensureHrmFeatureEnabled,
    ensureHrmMasterWriteAccess
} from './hrm.acl.js';
import {
    ATTENDANCE_STATUSES,
    mapAttendanceRecord,
    normalizeStatus,
    toDecimal,
    toPagedData
} from './hrm.service.utils.js';

export const listHrmAttendance = async (ctx, query = {}) => {
    ensureHrmFeatureEnabled();
    ensureAuthenticated(ctx);
    const canReadAll = canManageHrmMaster(ctx);
    let teamMemberId = query.teamMemberId || query.employeeProfileId || null;
    if (!canReadAll) {
        const selfProfile = await findEmployeeProfileByUserId(ctx.id);
        if (!selfProfile) {
            return toPagedData({ rows: [], total: 0, page: 1, limit: Number(query.limit) || 20 }, mapAttendanceRecord);
        }
        teamMemberId = selfProfile.id;
    }
    const status = query.status ? normalizeStatus(query.status, ATTENDANCE_STATUSES, 'PRESENT') : null;
    const result = await listAttendanceRecords({
        teamMemberId,
        fromDate: query.fromDate || null,
        toDate: query.toDate || null,
        status,
        page: query.page,
        limit: query.limit
    });
    return toPagedData(result, mapAttendanceRecord);
};

export const upsertHrmAttendance = async (ctx, payload) => {
    ensureHrmFeatureEnabled();
    ensureHrmMasterWriteAccess(ctx);
    const teamMemberId = String(payload.teamMemberId || payload.employeeProfileId || '').trim();
    if (!teamMemberId) throw new Error('teamMemberId is required');
    const profile = await findEmployeeProfileById(teamMemberId);
    if (!profile) {
        const error = new Error('Employee profile not found');
        error.statusCode = 404;
        throw error;
    }
    const workDate = String(payload.workDate || '').trim();
    if (!workDate) throw new Error('workDate is required');
    const status = normalizeStatus(payload.status || 'PRESENT', ATTENDANCE_STATUSES, 'PRESENT');
    await upsertAttendanceRecord({
        id: randomUUID(),
        userId: teamMemberId,
        workDate,
        status,
        checkInAt: payload.checkInAt || null,
        checkOutAt: payload.checkOutAt || null,
        workedHours: toDecimal(payload.workedHours, null),
        remark: payload.remark || null,
        createdBy: ctx.id
    });
    const result = await listAttendanceRecords({
        teamMemberId,
        fromDate: workDate,
        toDate: workDate,
        status: null,
        page: 1,
        limit: 1
    });
    return mapAttendanceRecord(result.rows[0]);
};
