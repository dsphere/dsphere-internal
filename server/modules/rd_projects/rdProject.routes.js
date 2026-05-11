import express from 'express';
import * as rdProjectController from './rdProject.controller.js';

const router = express.Router();

// --- Projects ---
router.get('/rd-projects', rdProjectController.getProjects);
router.get('/rd-projects/my-active-count', rdProjectController.getMyActiveProjectCount);
router.get('/rd-projects/customer/:customerId', rdProjectController.getProjectsByCustomer);
router.get('/rd-projects/:projectId/weekly-reports', rdProjectController.getProjectWeeklyReports);
router.post('/rd-projects/:projectId/weekly-reports', rdProjectController.createProjectWeeklyReport);
router.get('/rd-projects/:projectId/task-views', rdProjectController.getTaskViews);
router.put('/rd-projects/:projectId/task-views', rdProjectController.putTaskViews);
router.post('/rd-projects', rdProjectController.createProject);
router.get('/rd-projects/:id/requirements', rdProjectController.getProjectRequirements);
router.put('/rd-projects/:id', rdProjectController.updateProject);
router.delete('/rd-projects/:id', rdProjectController.deleteProject);

// --- Code Reviews ---
router.get('/rd-code-reviews/options', rdProjectController.getCodeReviewOptions);
router.get('/rd-code-reviews', rdProjectController.getCodeReviews);
router.post('/rd-code-reviews', rdProjectController.createCodeReview);
router.put('/rd-code-reviews/:id', rdProjectController.updateCodeReview);

// --- Tasks ---
router.get('/rd-tasks', rdProjectController.getAllTasks);
router.get('/rd-tasks/list', rdProjectController.getTasksPaginated);
router.get('/rd-tasks/my', rdProjectController.getMyTasks); // Must be before /rd-tasks/project/:projectId
router.get('/rd-tasks/starred', rdProjectController.getStarredTasks);
router.get('/rd-tasks/urgent-count', rdProjectController.getUrgentTaskCount);
router.get('/rd-tasks/customer/:customerId', rdProjectController.getTasksByCustomer);
router.get('/rd-tasks/:id/children', rdProjectController.getChildTasks);
router.post('/rd-tasks/:id/flush-activity-buffer', rdProjectController.flushTaskActivityBuffer);
router.get('/rd-tasks/:id', rdProjectController.getTaskById);
router.get('/rd-tasks/project/:projectId', rdProjectController.getTasks);
router.post('/rd-tasks', rdProjectController.createTask);
router.post('/rd-tasks/batch-assign', rdProjectController.batchAssignTasks);
router.put('/rd-tasks/:id', rdProjectController.updateTask);
router.put('/rd-tasks/:id/star', rdProjectController.setTaskStarred);
router.put('/rd-tasks/:id/status', rdProjectController.updateTaskStatus);
router.delete('/rd-tasks/:id', rdProjectController.deleteTask);

// --- Design Docs ---
router.get('/rd-tasks/:taskId/design-docs', rdProjectController.getDesignDocs);
router.put('/rd-tasks/:taskId/design-docs', rdProjectController.upsertDesignDoc);

// --- Follow-ups ---
router.get('/rd-tasks/:taskId/follow-ups', rdProjectController.getFollowUps);
router.post('/rd-tasks/:taskId/follow-ups', rdProjectController.createFollowUp);
router.put('/rd-tasks/follow-ups/:id', rdProjectController.updateFollowUp);
router.delete('/rd-tasks/follow-ups/:id', rdProjectController.deleteFollowUp);

// --- Product Iterations ---
router.get('/product-iterations/suggest-version', rdProjectController.suggestVersion);
router.get('/product-iterations/directory', rdProjectController.getIterationsDirectory);
router.get('/product-iterations/filter-meta', rdProjectController.getIterationListFilterMeta);
router.get('/product-iterations', rdProjectController.getAllIterations);
router.get('/rd-projects/:projectId/iterations', rdProjectController.getProjectIterations);
router.get('/product-iterations/:id', rdProjectController.getIterationById);
router.post('/product-iterations', rdProjectController.createIteration);
router.put('/product-iterations/:id', rdProjectController.updateIteration);
router.post('/product-iterations/:id/send-notification', rdProjectController.sendIterationNotification);
router.delete('/product-iterations/:id', rdProjectController.deleteIteration);

export default router;
