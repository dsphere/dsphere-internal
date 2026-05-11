import express from 'express';
import * as leaveController from './leave.controller.js';
import { requireApiPermission, requireAuthenticatedActor } from '../../middleware/pageAccess.js';

const router = express.Router();

// --- Admin Routes ---
// All admin routes require authenticated actor
const adminRouter = express.Router();
adminRouter.use(requireAuthenticatedActor);

adminRouter.get('/leave/types', leaveController.getLeaveTypes);
adminRouter.post('/leave/types/bootstrap', leaveController.bootstrapDefaultLeaveTypes);
adminRouter.post('/leave/types', leaveController.createLeaveType);
adminRouter.put('/leave/types/sort', leaveController.updateLeaveTypesSortOrder);
adminRouter.get('/leave/types/:id', leaveController.getLeaveTypeById);
adminRouter.put('/leave/types/:id', leaveController.updateLeaveType);
adminRouter.put('/leave/types/:id/status', leaveController.updateLeaveTypeStatus);
adminRouter.delete('/leave/types/:id', leaveController.deleteLeaveType);
adminRouter.get('/leave/balances', leaveController.getLeaveBalances);
adminRouter.get('/leave/requests/history', leaveController.getLeaveRequestHistory);
adminRouter.post('/leave/balances/adjust', leaveController.adjustLeaveBalance);
adminRouter.post('/leave/balances/import', leaveController.importLeaveBalances);
adminRouter.post('/leave/balances/generate', leaveController.generateLeaveBalances);
adminRouter.get('/leave/export/balances', leaveController.exportBalanceReport);
adminRouter.get('/leave/export/requests', leaveController.exportUsageReport);
adminRouter.post('/leave/settlement/:userId', leaveController.processEmployeeSettlement);

router.use('/admin', requireApiPermission('HR'), adminRouter);

router.get('/leave/types', requireAuthenticatedActor, leaveController.getMyLeaveTypes);
router.post('/leave/calculate-duration', requireAuthenticatedActor, leaveController.calculateLeaveDuration);
router.post('/leave/requests', requireAuthenticatedActor, leaveController.createLeaveRequest);
router.get('/leave/my-requests', requireAuthenticatedActor, leaveController.getMyLeaveRequests);
router.get('/leave/my-balances', requireAuthenticatedActor, leaveController.getMyLeaveBalances);
router.post('/leave/requests/:id/cancel', requireAuthenticatedActor, leaveController.cancelMyLeaveRequest);

router.get('/leave/requests/pending-approval', requireAuthenticatedActor, leaveController.listLeaveRequestsForApproval);
router.get('/leave/requests/:id', requireAuthenticatedActor, leaveController.getLeaveRequestById);
router.post('/leave/requests/:id/approve', requireAuthenticatedActor, leaveController.approveLeaveRequest);
router.post('/leave/requests/:id/reject', requireAuthenticatedActor, leaveController.rejectLeaveRequest);

// --- Calendar Routes ---
router.get('/calendar/workdays', requireAuthenticatedActor, leaveController.getWorkdaysInRange);
router.post('/calendar/workdays', requireAuthenticatedActor, leaveController.bulkUpsertWorkdays);
router.delete('/calendar/workdays', requireAuthenticatedActor, leaveController.deleteWorkday);

export default router;
