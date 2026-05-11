import express from 'express';
import { requireAuthenticatedActor } from '../../middleware/pageAccess.js';
import * as svc from './agenticWorkspace.service.js';

const router = express.Router();

const getUserId = (req) => {
    const id = parseInt(req.headers['x-user-id'] || '', 10);
    return Number.isFinite(id) && id > 0 ? id : null;
};

const handle = (fn) => async (req, res) => {
    try {
        const userId = getUserId(req);
        if (!userId) return res.status(401).json({ error: 'Unauthorized' });
        const result = await fn(req, res, userId);
        if (result !== undefined) res.json(result);
    } catch (err) {
        const status = err.statusCode || 500;
        console.error(`[AgenticWorkspace] ${err.message}`);
        res.status(status).json({ error: err.message || 'Internal server error' });
    }
};

// Workspaces
router.get('/', requireAuthenticatedActor, handle(async (req, _res, userId) => {
    const { limit, offset } = req.query;
    return svc.listWorkspacesForUser(userId, { limit: Number(limit), offset: Number(offset) });
}));

router.post('/', requireAuthenticatedActor, handle(async (req, _res, userId) => {
    return svc.createWorkspace(req.body || {}, userId);
}));

router.get('/:id', requireAuthenticatedActor, handle(async (req, _res, userId) => {
    const ws = await svc.getWorkspaceWithGitRepos(req.params.id, userId);
    if (!ws.workspace) return _res.status(404).json({ error: 'Workspace not found' });
    return ws;
}));

router.put('/:id', requireAuthenticatedActor, handle(async (req, _res, userId) => {
    return svc.updateWorkspace(req.params.id, req.body || {}, userId);
}));

router.delete('/:id', requireAuthenticatedActor, handle(async (req, _res, userId) => {
    return svc.archiveWorkspace(req.params.id, userId);
}));

// Tasks
router.get('/:id/tasks', requireAuthenticatedActor, handle(async (req, _res, userId) => {
    const { limit, offset } = req.query;
    return svc.listTasks(req.params.id, userId, { limit: Number(limit), offset: Number(offset) });
}));

router.post('/:id/tasks', requireAuthenticatedActor, handle(async (req, _res, userId) => {
    return svc.createTask(req.params.id, req.body || {}, userId);
}));

router.post('/:id/tasks/link-rdtasks', requireAuthenticatedActor, handle(async (req, _res, userId) => {
    const { rdTaskIds } = req.body || {};
    return svc.linkRdTasks(req.params.id, rdTaskIds, userId);
}));

router.put('/:id/tasks/:taskId', requireAuthenticatedActor, handle(async (req, _res, userId) => {
    return svc.updateTask(req.params.taskId, req.params.id, req.body || {}, userId);
}));

router.delete('/:id/tasks/:taskId', requireAuthenticatedActor, handle(async (req, _res, userId) => {
    return svc.deleteTask(req.params.taskId, req.params.id, userId);
}));

router.post('/:id/tasks/:taskId/start', requireAuthenticatedActor, handle(async (req, _res, userId) => {
    const { selectedSkillIds } = req.body || {};
    return svc.startExecution(req.params.taskId, req.params.id, userId, { selectedSkillIds });
}));

router.post('/:id/tasks/:taskId/preview-skills', requireAuthenticatedActor, handle(async (req, _res, userId) => {
    return svc.previewSkillsForTask(req.params.taskId, req.params.id, userId);
}));

// Executions
router.get('/:id/executions', requireAuthenticatedActor, handle(async (req, _res, userId) => {
    return svc.listExecutions(req.params.id, userId);
}));

router.get('/:id/executions/:executionId', requireAuthenticatedActor, handle(async (req, _res, userId) => {
    return svc.getExecutionStatus(req.params.executionId, req.params.id, userId);
}));

router.get('/:id/executions/by-task/:taskId', requireAuthenticatedActor, handle(async (req, _res, userId) => {
    const { limit, offset } = req.query;
    return svc.listExecutionsByTask(req.params.taskId, req.params.id, userId, { limit: Number(limit), offset: Number(offset) });
}));

router.post('/:id/executions/:executionId/cancel', requireAuthenticatedActor, handle(async (req, _res, userId) => {
    return svc.cancelExecution(req.params.executionId, req.params.id, userId);
}));

router.put('/:id/executions/:executionId/notes', requireAuthenticatedActor, handle(async (req, _res, userId) => {
    const { notes } = req.body || {};
    return svc.saveExecutionNotes(req.params.executionId, req.params.id, userId, notes);
}));

router.post('/:id/executions/:executionId/confirm', requireAuthenticatedActor, handle(async (req, _res, userId) => {
    const { response, approved } = req.body || {};
    return svc.submitConfirmationResponse(req.params.executionId, req.params.id, userId, { response, approved });
}));

export default router;
