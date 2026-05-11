/**
 * Leave Controller
 * REST API routes:
 *   router.get('/leave/types', getLeaveTypes)
 *   router.get('/leave/my/types', getMyLeaveTypes)
 *   router.post('/leave/types/bootstrap', bootstrapDefaultLeaveTypes)
 *   router.get('/leave/types/:id', getLeaveTypeById)
 *   router.post('/leave/types', createLeaveType)
 *   router.put('/leave/types/:id', updateLeaveType)
 *   router.put('/leave/types/:id/status', updateLeaveTypeStatus)
 *   router.delete('/leave/types/:id', deleteLeaveType)
 *   router.put('/leave/types/sort', updateLeaveTypesSortOrder)
 *   router.get('/leave/balances', getLeaveBalances)
 *   router.post('/leave/balances/adjust', adjustLeaveBalance)
 *   router.post('/leave/balances/import', importLeaveBalances)
 *   router.post('/leave/balances/generate', generateLeaveBalances)
 *   router.get('/leave/requests/mine', getMyLeaveRequests)
 *   router.post('/leave/requests', createLeaveRequest)
 *   router.get('/leave/requests/:id', getLeaveRequestById)
 *   router.post('/leave/requests/:id/cancel', cancelMyLeaveRequest)
 *   router.post('/leave/requests/:id/approve', approveLeaveRequest)
 *   router.post('/leave/requests/:id/reject', rejectLeaveRequest)
 *   router.get('/leave/requests/approval', listLeaveRequestsForApproval)
 *   router.get('/leave/calculate', calculateLeaveDuration)
 *   router.get('/workdays', getWorkdaysInRange)
 *   router.post('/workdays/bulk', bulkUpsertWorkdays)
 *   router.delete('/workdays', deleteWorkday)
 *   router.get('/leave/balances/report', exportBalanceReport)
 *   router.get('/leave/usage/report', exportUsageReport)
 *   router.post('/leave/settlement/:userId', processEmployeeSettlement)  // req.auth, tenantId filter
 */
import * as leaveService from './leave.service.js';

const tenantIdFromReq = (req) => req.auth?.tenantId || req.resolvedTenant?.id || null;

export const getLeaveTypes = async (req, res, _next) => {
    try {
        if (!req.auth && !req.user) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        const types = await leaveService.getLeaveTypes(tenantIdFromReq(req));
        res.json({ meta: { total: types.length }, data: types });
    } catch (error) {
        console.error('Error fetching leave types:', error);
        res.status(500).json({ error: 'Failed to fetch leave types' });
    }
};

export const getMyLeaveTypes = async (req, res, _next) => {
    try {
        if (!req.auth && !req.user) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        const types = await leaveService.getLeaveTypes(tenantIdFromReq(req));
        const active = (Array.isArray(types) ? types : []).filter(
            (item) => String(item?.status || '').toUpperCase() === 'ACTIVE'
        );
        res.json({ meta: { total: active.length }, data: active });
    } catch (error) {
        console.error('Error fetching my leave types:', error);
        res.status(500).json({ error: 'Failed to fetch leave types' });
    }
};

export const bootstrapDefaultLeaveTypes = async (req, res, _next) => {
    try {
        if (!req.auth && !req.user) {
            return res.status(401).json({ error: 'Unauthorized' });
        }
        const userId = req.user?.id || req.headers['x-user-id'] || 0;
        if (!userId) {
            return res.status(400).json({ error: 'User ID required' });
        }
        const result = await leaveService.bootstrapDefaultLeaveTypes(userId, tenantIdFromReq(req));
        res.json({ data: result });
    } catch (error) {
        console.error('Error bootstrapping leave types:', error);
        res.status(500).json({ error: 'Failed to bootstrap leave types' });
    }
};

export const getLeaveTypeById = async (req, res, next) => {
    try {
        const { id } = req.params;
        const type = await leaveService.getLeaveTypeById(id, tenantIdFromReq(req));
        if (!type) {
            return res.status(404).json({ error: { message: 'Leave type not found' } });
        }
        res.json({ data: type });
    } catch (error) {
        next(error);
    }
};

export const createLeaveType = async (req, res, next) => {
    try {
        const userId = req.user?.id || 0; // Assume auth middleware sets req.user
        const newType = await leaveService.createLeaveType(req.body, userId, tenantIdFromReq(req));
        res.status(201).json({ data: newType });
    } catch (error) {
        next(error);
    }
};

export const updateLeaveType = async (req, res, next) => {
    try {
        const { id } = req.params;
        const userId = req.user?.id || 0;
        const updatedType = await leaveService.updateLeaveType(id, req.body, userId, tenantIdFromReq(req));
        res.json({ data: updatedType });
    } catch (error) {
        next(error);
    }
};

export const updateLeaveTypeStatus = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { status } = req.body;
        const userId = req.user?.id || 0;
        const updatedType = await leaveService.updateLeaveTypeStatus(id, status, userId, tenantIdFromReq(req));
        res.json({ data: updatedType });
    } catch (error) {
        next(error);
    }
};

export const deleteLeaveType = async (req, res, next) => {
    try {
        const { id } = req.params;
        await leaveService.deleteLeaveType(id, tenantIdFromReq(req));
        res.status(204).send();
    } catch (error) {
        next(error);
    }
};

export const updateLeaveTypesSortOrder = async (req, res, next) => {
    try {
        const { items } = req.body; // Array of {id, sort_order}
        await leaveService.updateLeaveTypesSortOrder(items, tenantIdFromReq(req));
        res.json({ data: { success: true } });
    } catch (error) {
        next(error);
    }
};

const resolveOperatorId = (req) => Number(req.user?.id || req.headers['x-user-id'] || 0);

export const getLeaveBalances = async (req, res, next) => {
    try {
        const { userId, leaveTypeId, page, limit } = req.query;
        const result = await leaveService.getLeaveBalances({ userId, leaveTypeId, page, limit, tenantId: tenantIdFromReq(req) });
        res.json({
            meta: {
                total: result.total,
                page: result.page,
                limit: result.limit
            },
            data: result.items
        });
    } catch (error) {
        next(error);
    }
};

export const getLeaveRequestHistory = async (req, res, next) => {
    try {
        const { page, limit } = req.query;
        const result = await leaveService.getLeaveRequestHistory({
            page,
            limit,
            tenantId: tenantIdFromReq(req),
        });
        res.json({
            meta: {
                total: result.total,
                page: result.page,
                limit: result.limit
            },
            data: result.items
        });
    } catch (error) {
        next(error);
    }
};

export const adjustLeaveBalance = async (req, res, next) => {
    try {
        const operatorId = resolveOperatorId(req);
        const adjusted = await leaveService.adjustLeaveBalance({
            tenantId: tenantIdFromReq(req),
            ...req.body,
            operatorId
        });
        res.json({ data: adjusted });
    } catch (error) {
        next(error);
    }
};

export const importLeaveBalances = async (req, res, next) => {
    try {
        const operatorId = resolveOperatorId(req);
        const result = await leaveService.importLeaveBalances({
            rows: req.body?.rows || [],
            tenantId: tenantIdFromReq(req),
            operatorId
        });
        res.json({ data: result });
    } catch (error) {
        next(error);
    }
};

export const generateLeaveBalances = async (req, res, next) => {
    try {
        const operatorId = resolveOperatorId(req);
        const result = await leaveService.generateLeaveBalances({
            year: req.body?.year,
            tenantId: tenantIdFromReq(req),
            operatorId
        });
        res.json({ data: result });
    } catch (error) {
        next(error);
    }
};

const resolveCurrentUserId = (req) => Number(req.auth?.userId || req.user?.id || req.headers['x-user-id'] || 0);

export const calculateLeaveDuration = async (req, res, next) => {
    try {
        const result = await leaveService.calculateLeaveDuration({
            leaveTypeId: req.body?.leaveTypeId,
            startTime: req.body?.startTime,
            endTime: req.body?.endTime,
            tenantId: tenantIdFromReq(req)
        });
        res.json({ data: result });
    } catch (error) {
        next(error);
    }
};

export const createLeaveRequest = async (req, res, next) => {
    try {
        const userId = resolveCurrentUserId(req);
        const created = await leaveService.createLeaveRequest({
            userId,
            leaveTypeId: req.body?.leaveTypeId,
            startTime: req.body?.startTime,
            endTime: req.body?.endTime,
            durationHours: req.body?.durationHours,
            reason: req.body?.reason,
            attachments: req.body?.attachments,
            operatorId: userId,
            tenantId: tenantIdFromReq(req)
        });
        res.status(201).json({ data: created });
    } catch (error) {
        next(error);
    }
};

export const getMyLeaveRequests = async (req, res, next) => {
    try {
        const userId = resolveCurrentUserId(req);
        const { page, limit } = req.query;
        const result = await leaveService.getMyLeaveRequests({
            userId,
            page,
            limit,
            tenantId: tenantIdFromReq(req)
        });
        res.json({
            meta: {
                total: result.total,
                page: result.page,
                limit: result.limit
            },
            data: result.items
        });
    } catch (error) {
        next(error);
    }
};

export const cancelMyLeaveRequest = async (req, res, next) => {
    try {
        const userId = resolveCurrentUserId(req);
        const updated = await leaveService.cancelMyLeaveRequest({
            requestId: req.params?.id,
            userId,
            reason: req.body?.reason,
            tenantId: tenantIdFromReq(req)
        });
        res.json({ data: updated });
    } catch (error) {
        next(error);
    }
};

export const getMyLeaveBalances = async (req, res, next) => {
    try {
        const userId = resolveCurrentUserId(req);
        const result = await leaveService.getMyLeaveBalances(userId, tenantIdFromReq(req));
        res.json({ data: result });
    } catch (error) {
        next(error);
    }
};

export const getLeaveRequestById = async (req, res, next) => {
    try {
        const userId = resolveCurrentUserId(req);
        const userRole = req.headers['x-user-role'];
        const result = await leaveService.getLeaveRequestById(
            {
                requestId: req.params?.id,
                userId,
                userRole
            },
            tenantIdFromReq(req)
        );
        res.json({ data: result });
    } catch (error) {
        next(error);
    }
};

export const approveLeaveRequest = async (req, res, next) => {
    try {
        const userId = resolveCurrentUserId(req);
        const result = await leaveService.approveLeaveRequest({
            requestId: req.params?.id,
            userId,
            comments: req.body?.comments,
            tenantId: tenantIdFromReq(req)
        });
        res.json({ data: result });
    } catch (error) {
        next(error);
    }
};

export const rejectLeaveRequest = async (req, res, next) => {
    try {
        const userId = resolveCurrentUserId(req);
        const result = await leaveService.rejectLeaveRequest({
            requestId: req.params?.id,
            userId,
            comments: req.body?.comments,
            tenantId: tenantIdFromReq(req)
        });
        res.json({ data: result });
    } catch (error) {
        next(error);
    }
};

export const listLeaveRequestsForApproval = async (req, res, next) => {
    try {
        const userId = resolveCurrentUserId(req);
        const userRole = req.headers['x-user-role'];
        const { page, limit } = req.query;
        const result = await leaveService.listLeaveRequestsForApproval({
            userId,
            userRole,
            page,
            limit,
            tenantId: tenantIdFromReq(req)
        });
        res.json({
            meta: {
                total: result.total,
                page: result.page,
                limit: result.limit
            },
            data: result.items
        });
    } catch (error) {
        next(error);
    }
};

// --- Calendar Controller ---
export const getWorkdaysInRange = async (req, res, next) => {
    try {
        const { region, from, to } = req.query;
        const result = await leaveService.getWorkdaysInRange(region, new Date(from), new Date(to));
        res.json({ data: result });
    } catch (error) {
        next(error);
    }
};

export const bulkUpsertWorkdays = async (req, res, next) => {
    try {
        const { items } = req.body;
        const result = await leaveService.bulkUpsertWorkdays(items);
        res.json({ data: result });
    } catch (error) {
        next(error);
    }
};

export const deleteWorkday = async (req, res, next) => {
    try {
        const { region, date } = req.query;
        const result = await leaveService.deleteWorkday(region, new Date(date));
        res.json({ data: result });
    } catch (error) {
        next(error);
    }
};

// --- Export Controllers ---
export const exportBalanceReport = async (req, res, next) => {
    try {
        const { userId, leaveTypeId } = req.query;
        const buffer = await leaveService.exportBalanceReport({
            userId: userId ? Number(userId) : null,
            leaveTypeId
        });
        const dateStr = new Date().toISOString().slice(0, 10);
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename=leave_balance_report_${dateStr}.xlsx`);
        res.send(buffer);
    } catch (error) {
        next(error);
    }
};

export const exportUsageReport = async (req, res, next) => {
    try {
        const { year, month, userId, leaveTypeId } = req.query;
        const buffer = await leaveService.exportUsageReport({
            year: year ? Number(year) : null,
            month: month ? Number(month) : null,
            userId: userId ? Number(userId) : null,
            leaveTypeId
        });
        const dateStr = new Date().toISOString().slice(0, 10);
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename=leave_usage_report_${dateStr}.xlsx`);
        res.send(buffer);
    } catch (error) {
        next(error);
    }
};

export const processEmployeeSettlement = async (req, res, next) => {
    try {
        const { userId } = req.params;
        const { dailySalary, discountRate } = req.body;
        const result = await leaveService.processEmployeeLeaveSettlement(
            Number(userId),
            Number(dailySalary),
            Number(discountRate || 1.0)
        );
        res.json({ data: result });
    } catch (error) {
        next(error);
    }
};

