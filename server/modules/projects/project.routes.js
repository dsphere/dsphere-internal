import express from 'express';
import {
  getProjects,
  getMyActiveProjectCount,
  getProjectsByCustomer,
  getRelatedProjectCustomers,
  getProjectEvents,
  createProjectEvent,
  updateProjectEvent,
  deleteProjectEvent,
  createProject,
  updateProject,
  deleteProject,
  getProjectEventTags,
  createProjectEventTag,
  updateProjectEventTag,
  deleteProjectEventTag
} from './project.controller.js';
import {
  getPOCTrials,
  getPOCTrial,
  createPOCTrial,
  updatePOCTrial,
  deletePOCTrial
} from './pocTrial.controller.js';
import {
  getScheduleEvents,
  getScheduleEvent,
  createScheduleEvent,
  updateScheduleEvent,
  deleteScheduleEvent
} from './scheduleEvent.controller.js';
import * as documentController from './projectDocument.controller.js';
import {
  getBusinessPlanRecords,
  getBusinessPlanRecord,
  createBusinessPlanRecord,
  updateBusinessPlanRecord,
  deleteBusinessPlanRecord
} from './businessPlan.controller.js';
import {
  getProjectRequirements,
  createProjectRequirement,
  updateProjectRequirement,
  deleteProjectRequirement
} from './requirement.controller.js';
import {
  getMeetingMinutes,
  getMeetingMinutesById,
  createMeetingMinutes,
  updateMeetingMinutes,
  deleteMeetingMinutes
} from './meetingMinutes.controller.js';
import {
  getProjectChecklist,
  upsertProjectChecklist,
  exportProjectChecklistPdf,
  exportProjectChecklistPdfAsync
} from './projectChecklist.controller.js';
import {
  getDeploymentHistories,
  createDeploymentHistory,
  updateDeploymentHistory,
  deleteDeploymentHistory,
  exportDeploymentHistoryResourcesPdf,
  exportOfficialDeploymentPdf,
  exportDeploymentHistoryResourcesPdfAsync,
  exportOfficialDeploymentPdfAsync
} from './deploymentHistory.controller.js';
import { getProjectAsyncJobStatus } from './asyncJob.controller.js';
import {
  getDeploymentResources,
  createDeploymentResource,
  updateDeploymentResource,
  deleteDeploymentResource
} from './deploymentResource.controller.js';
import deliveryPhaseRoutes from './deliveryPhase.routes.js';
import * as projectDeliveryFunctionListController from './projectDeliveryFunctionList.controller.js';

const router = express.Router();

router.get('/my-active-count', getMyActiveProjectCount);
router.get('/', getProjects);
router.get('/related-customers', getRelatedProjectCustomers);
router.get('/customer/:customerId', getProjectsByCustomer);
router.post('/', createProject);
router.put('/:id', updateProject);
router.delete('/:id', deleteProject);

router.get('/event-tags', getProjectEventTags);
router.post('/event-tags', createProjectEventTag);
router.put('/event-tags/:tagId', updateProjectEventTag);
router.delete('/event-tags/:tagId', deleteProjectEventTag);

router.get('/:id/events', getProjectEvents);
router.post('/:id/events', createProjectEvent);
router.put('/:id/events/:eventId', updateProjectEvent);
router.delete('/:id/events/:eventId', deleteProjectEvent);

// POC Trial routes
router.get('/:projectId/poc-trials', getPOCTrials);
router.post('/:projectId/poc-trials', createPOCTrial);

// Individual POC trial operations (moved to separate base path to avoid conflicts)
router.get('/poc-trials/:id', getPOCTrial);
router.put('/poc-trials/:id', updatePOCTrial);
router.delete('/poc-trials/:id', deletePOCTrial);

// Schedule Event routes
router.get('/:projectId/schedule-events', getScheduleEvents);
router.post('/:projectId/schedule-events', createScheduleEvent);

// Individual schedule event operations
router.get('/schedule-events/:id', getScheduleEvent);
router.put('/schedule-events/:id', updateScheduleEvent);
router.delete('/schedule-events/:id', deleteScheduleEvent);

// Meeting Minutes routes
router.get('/:projectId/meeting-minutes', getMeetingMinutes);
router.post('/:projectId/meeting-minutes', createMeetingMinutes);
router.get('/meeting-minutes/:id', getMeetingMinutesById);
router.put('/meeting-minutes/:id', updateMeetingMinutes);
router.delete('/meeting-minutes/:id', deleteMeetingMinutes);

// Project global checklist routes
router.get('/:projectId/checklist', getProjectChecklist);
router.put('/:projectId/checklist', upsertProjectChecklist);
router.get('/:projectId/checklist/export-pdf', exportProjectChecklistPdf);
router.post('/:projectId/checklist/export-pdf/async', exportProjectChecklistPdfAsync);

// Delivery phase (交付过程) routes
router.use('/:projectId/delivery-phase', deliveryPhaseRoutes);

// Project delivery function lists (私有化部署 Tab - 交付功能清单)
router.get('/:projectId/delivery-function-lists', projectDeliveryFunctionListController.list);
router.post('/:projectId/delivery-function-lists', projectDeliveryFunctionListController.create);
router.get('/:projectId/delivery-function-lists/:id/preview', projectDeliveryFunctionListController.preview);
router.put('/:projectId/delivery-function-lists/:id', projectDeliveryFunctionListController.update);
router.delete('/:projectId/delivery-function-lists/:id', projectDeliveryFunctionListController.remove);

// Global deployment history routes (Sales Projects > Deployment tab)
router.get('/deployment-histories', getDeploymentHistories);
router.post('/deployment-histories', createDeploymentHistory);
router.put('/deployment-histories/:id', updateDeploymentHistory);
router.delete('/deployment-histories/:id', deleteDeploymentHistory);
router.get('/deployment-histories/:id/export-resources-pdf', exportDeploymentHistoryResourcesPdf);
router.get('/deployment-histories/:id/export-official-pdf', exportOfficialDeploymentPdf);
router.post('/deployment-histories/:id/export-resources-pdf/async', exportDeploymentHistoryResourcesPdfAsync);
router.post('/deployment-histories/:id/export-official-pdf/async', exportOfficialDeploymentPdfAsync);
router.get('/async-jobs/:jobId', getProjectAsyncJobStatus);
router.get('/deployment-resources', getDeploymentResources);
router.post('/deployment-resources', createDeploymentResource);
router.put('/deployment-resources/:id', updateDeploymentResource);
router.delete('/deployment-resources/:id', deleteDeploymentResource);

// Project Document routes
router.get('/:projectId/documents', documentController.getProjectDocuments);
router.post('/:projectId/documents/upload', documentController.upload.single('file'), documentController.createUploadDocument);
router.post('/:projectId/documents/url', documentController.createUrlDocument);

// Individual document operations
router.get('/documents/:id', documentController.getDocument);
router.put('/documents/:id', documentController.updateDocument);
router.delete('/documents/:id', documentController.deleteDocument);

// Business Plan routes
router.get('/:projectId/business-plan', getBusinessPlanRecords);
router.post('/:projectId/business-plan', createBusinessPlanRecord);
router.get('/business-plan/:id', getBusinessPlanRecord);
router.put('/business-plan/:id', updateBusinessPlanRecord);
router.delete('/business-plan/:id', deleteBusinessPlanRecord);

// Requirement routes
router.get('/:projectId/requirements', getProjectRequirements);
router.post('/:projectId/requirements', createProjectRequirement);
router.put('/:projectId/requirements/:id', updateProjectRequirement);
router.delete('/requirements/:id', deleteProjectRequirement);

export default router;

