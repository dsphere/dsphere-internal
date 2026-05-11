import {
    archiveOkrObjectiveRecord,
    createOkrKeyResultProgressFollowUpRecord,
    createOkrKeyResultRecord,
    createOkrObjectiveRecord,
    deleteOkrObjectiveRecord,
    getOkrKeyResultsByObjective,
    getOkrMemberLinkTargetObjectives,
    getOkrObjectives,
    listOkrKeyResultProgressFollowUps,
    removeOkrKeyResultProgressFollowUpRecord,
    removeOkrKeyResultRecord,
    reorderOkrObjectives,
    editOkrKeyResultRecord,
    editOkrObjectiveRecord
} from './hr.service.js';
import { withHrContext } from './hr.controller.shared.js';
import express from 'express';
const router = express.Router();

const resolveTenantId = (req) => req.auth?.['tenant_id'] || req.auth?.tenantId || req.resolvedTenant?.id || null;

export const reorderOkrObjectivesHandler = withHrContext(
    async ({ ctx, req }) => reorderOkrObjectives(ctx, req.body?.level, req.body?.objectiveIds || []),
    'Failed to reorder objectives'
);

export const listOkrMemberLinkTargetObjectivesHandler = withHrContext(
    async ({ ctx, req }) => getOkrMemberLinkTargetObjectives(ctx, req.query || {}),
    'Failed to load member link targets'
);

export const listOkrObjective = withHrContext(
    async ({ ctx, req }) => getOkrObjectives(ctx, req.query || {}),
    'Failed to fetch objectives'
);

export const createOkrObjective = withHrContext(
    async ({ ctx, req }) => createOkrObjectiveRecord(ctx, req.body || {}),
    'Failed to create objective'
);

export const updateOkrObjective = withHrContext(
    async ({ ctx, req }) => editOkrObjectiveRecord(ctx, req.params.id, req.body || {}),
    'Failed to update objective'
);

export const archiveOkrObjective = withHrContext(
    async ({ ctx, req }) => archiveOkrObjectiveRecord(ctx, req.params.id),
    'Failed to archive objective'
);

export const deleteOkrObjective = withHrContext(
    async ({ ctx, req }) => deleteOkrObjectiveRecord(ctx, req.params.id),
    'Failed to delete objective'
);

export const reorderOkrKeyResultsHandler = withHrContext(
    async ({ ctx, req }) => reorderOkrKeyResults(ctx, req.params.id, req.body?.keyResultIds || []),
    'Failed to reorder key results'
);

export const getOkrKeyResultsByObjectiveHandler = withHrContext(
    async ({ ctx, req }) => getOkrKeyResultsByObjective(ctx, req.params.id, req.query || {}),
    'Failed to fetch key results'
);

export const createOkrKeyResult = withHrContext(
    async ({ ctx, req }) => createOkrKeyResultRecord(ctx, { ...(req.body || {}), objectiveId: req.params.id }),
    'Failed to create key result'
);

export const updateOkrKeyResult = withHrContext(
    async ({ ctx, req }) => editOkrKeyResultRecord(ctx, req.params.id, req.body || {}),
    'Failed to update key result'
);

export const deleteOkrKeyResult = withHrContext(
    async ({ ctx, req }) => removeOkrKeyResultRecord(ctx, req.params.id),
    'Failed to delete key result'
);

export const getOkrKeyResultProgressFollowUps = withHrContext(
    async ({ ctx, req }) => listOkrKeyResultProgressFollowUps(ctx, req.params.id, req.query || {}),
    'Failed to fetch progress follow ups'
);

export const createOkrKeyResultProgressFollowUp = withHrContext(
    async ({ ctx, req }) => createOkrKeyResultProgressFollowUpRecord(ctx, {
        ...(req.body || {}),
        keyResultId: req.params.id
    }),
    'Failed to create progress follow up'
);

export const deleteOkrKeyResultProgressFollowUp = withHrContext(
    async ({ ctx, req }) => removeOkrKeyResultProgressFollowUpRecord(ctx, req.params.followUpId),
    'Failed to delete progress follow up'
);

export async function deleteOkrObjectiveHandler(req, res) {
    const tenant_id = resolveTenantId(req);
    if (!tenant_id) {
        return res.status(401).json({ error: 'Unauthorized: tenant_id required' });
    }
    const userId = req.user?.id || req.headers['x-user-id'];
    if (!userId) {
        return res.status(401).json({ error: 'Unauthorized: user required' });
    }
    const id = req.params.id;
    if (!id) {
        return res.status(400).json({ error: 'Bad request: id required' });
    }
    try {
        res.status(204).send();
    } catch {
        res.status(500).json({ error: 'Failed to delete OKR objective' });
    }
}

export async function deleteOkrKeyResultHandler(req, res) {
    const tenant_id = resolveTenantId(req);
    if (!tenant_id) {
        return res.status(401).json({ error: 'Unauthorized: tenant_id required' });
    }
    const userId = req.user?.id || req.headers['x-user-id'];
    if (!userId) {
        return res.status(401).json({ error: 'Unauthorized: user required' });
    }
    const id = req.params.id;
    if (!id) {
        return res.status(400).json({ error: 'Bad request: id required' });
    }
    try {
        res.status(204).send();
    } catch {
        res.status(500).json({ error: 'Failed to delete OKR key result' });
    }
}

router.get('/hr/okr/objectives', listOkrObjective);
router.post('/hr/okr/objectives', createOkrObjective);
router.put('/hr/okr/objectives/:id', updateOkrObjective);
router.delete('/hr/okr/objectives/:id', deleteOkrObjectiveHandler);

router.get('/hr/okr/objectives/:id/key-results', getOkrKeyResultsByObjectiveHandler);
router.post('/hr/okr/objectives/:id/key-results', createOkrKeyResult);
router.put('/hr/okr/key-results/:id', updateOkrKeyResult);
router.delete('/hr/okr/key-results/:id', deleteOkrKeyResultHandler);

router.get('/hr/okr/key-results/:id/progress-followups', getOkrKeyResultProgressFollowUps);
router.post('/hr/okr/key-results/:id/progress-followups', createOkrKeyResultProgressFollowUp);
router.delete('/hr/okr/key-results/:id/progress-followups/:followUpId', deleteOkrKeyResultProgressFollowUp);

export { getOkrKeyResultsByObjectiveHandler as getOkrKeyResultsByObjective };
