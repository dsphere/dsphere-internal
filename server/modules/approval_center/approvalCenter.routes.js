import express from 'express';
import { requireApiPermission } from '../../middleware/pageAccess.js';
import {
  getApprovalCenterRecordDetailByType,
  getApprovalCenterRecords,
  getInstanceTimelineHttp,
  getMyPendingApplications,
  getWorkflowTasks,
  getWorkflowTasksCount,
  getWorkflowHistory,
  getWorkflowParticipated,
  listFlowModulesHttp,
  postWorkflowTaskAction,
} from './approvalCenter.controller.js';
import bpmRoutes from './bpm/bpmRoutes.js';

const router = express.Router();

const approvalCenterGate = requireApiPermission('APPROVAL_CENTER');

// Mount BPM routes under /approval-center/bpm
router.use('/approval-center/bpm', approvalCenterGate, bpmRoutes);
// Record-detail API is reused by Approval Center, Expense, and HR drawers.
const approvalRecordDetailGate = requireApiPermission(['APPROVAL_CENTER', 'EXPENSE_CLAIM', 'HR']);

router.get('/approval-center/flow-modules', approvalCenterGate, listFlowModulesHttp);

router.get('/approval-center', approvalCenterGate, getApprovalCenterRecords);
router.get('/approval-center/tasks/count', approvalCenterGate, getWorkflowTasksCount);
router.get('/approval-center/tasks', approvalCenterGate, getWorkflowTasks);
router.get('/approval-center/my-applications', approvalCenterGate, getMyPendingApplications);
router.get('/approval-center/history', approvalCenterGate, getWorkflowHistory);
router.get('/approval-center/handled', approvalCenterGate, getWorkflowParticipated);
/** Must be registered before `/approval-center/:workflowType/:workflowId` so `instances` is not captured as a workflow type. */
router.get('/approval-center/instances/:instanceId/timeline', approvalCenterGate, getInstanceTimelineHttp);
router.post('/approval-center/tasks/:taskId/actions/:actionKey', approvalCenterGate, postWorkflowTaskAction);
router.get('/approval-center/records/:workflowType/:workflowId', approvalRecordDetailGate, getApprovalCenterRecordDetailByType);
router.get('/approval-center/:workflowType/:workflowId',approvalCenterGate, getApprovalCenterRecordDetailByType);

export default router;
