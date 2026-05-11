import express from 'express';
import multer from 'multer';
import * as controller from './hrm.controller.js';

const router = express.Router();
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 }
});

router.get('/organizations', controller.listOrganizations);
router.post('/organizations', controller.createOrganization);
router.patch('/organizations/:id', controller.updateOrganization);

router.get('/employees', controller.listEmployeeProfiles);
router.post('/employees', controller.createEmployeeProfile);
router.get('/employees/export', controller.exportEmployeeProfiles);
router.post('/employees/parse-excel', upload.single('file'), controller.parseEmployeeExcel);
router.post('/employees/import', controller.importEmployeeProfiles);
router.patch('/employees/:id', controller.updateEmployeeProfile);
router.get('/employees/:id/lifecycle-history', controller.getEmployeeLifecycleHistory);

router.get('/attendance', controller.listAttendance);
router.post('/attendance', controller.upsertAttendance);

router.get('/checklists/templates', controller.listChecklistTemplates);
router.post('/checklists/templates', controller.createChecklistTemplate);
router.get('/checklists/instances', controller.listChecklistInstances);
router.post('/checklists/instances', controller.createChecklistInstance);
router.get('/checklists/instances/:id/tasks', controller.listChecklistTasksByInstanceId);
router.patch('/checklists/tasks/:id', controller.updateChecklistTask);

router.get('/performance/cycles', controller.listPerformanceCycles);
router.post('/performance/cycles', controller.createPerformanceCycle);
router.post('/performance/reviews', controller.createPerformanceReview);

router.get('/compensation/changes', controller.listCompensationChanges);
router.post('/compensation/changes', controller.createCompensationChange);
router.post('/compensation/changes/:id/approve', controller.approveCompensationChange);
router.post('/compensation/changes/:id/reject', controller.rejectCompensationChange);

router.get('/payroll-input/batches', controller.listPayrollInputBatches);
router.post('/payroll-input/batches', controller.createPayrollInputBatch);

export default router;
