import { randomUUID } from 'crypto';
import * as repo from './hr.repository.js';
import {
    canAccessOkrLevelApi,
    canManageOkrCompany,
    ensureAuthenticated,
    ensureOkrFeatureEnabled,
    ensureOkrObjectiveCreateAccess,
    ensureOkrObjectiveWriteAccess,
    getOkrReadableLevels
} from './hr.acl.js';
import { toNumber, toPagedResult } from './hr.service.shared.js';

const {
    archiveOkrObjective,
    createOkrKrProgressFollowUp,
    createOkrKeyResult,
    createOkrObjective,
    deleteOkrKrProgressFollowUp,
    deleteOkrKeyResult,
    deleteOkrObjective,
    findOkrKrProgressFollowUpById,
    findOkrKeyResultById,
    findOkrObjectiveById,
    findTeamManagerId,
    findUserPrimaryTeamId,
    findUserManagerId,
    getMaxKeyResultSortOrderForObjective,
    getMaxObjectiveSortOrderForLevel,
    isUserInTeam,
    isUserManagingTeam,
    listOkrKeyResultsByObjective,
    listOkrKrProgressFollowUpsByKr,
    listOkrObjectives,
    listUserTeamIds,
    reorderKeyResultsByObjective,
    reorderObjectivesByLevel,
    updateOkrKeyResult,
    updateOkrObjective,
    updateOkrObjectiveProgress
} = repo;

const OBJECTIVE_LEVELS = new Set(['COMPANY', 'TEAM', 'MEMBER']);
const OBJECTIVE_STATUSES = new Set(['Draft', 'Active', 'At Risk', 'Completed', 'Archived']);
const KR_STATUSES = new Set(['Not Started', 'On Track', 'At Risk', 'Completed']);

const normalizeObjectiveLevel = (value) => {
    const normalized = String(value || '').trim().toUpperCase();
    if (!OBJECTIVE_LEVELS.has(normalized)) {
        const error = new Error(`Invalid objective level: ${value}`);
        error.statusCode = 400;
        throw error;
    }
    return normalized;
};

const normalizeObjectiveStatus = (value, fallback = 'Draft') => {
    const normalized = String(value || fallback).trim();
    if (!OBJECTIVE_STATUSES.has(normalized)) {
        const error = new Error(`Invalid objective status: ${value}`);
        error.statusCode = 400;
        throw error;
    }
    return normalized;
};

const normalizeKrStatus = (value, fallback = 'Not Started') => {
    const normalized = String(value || fallback).trim();
    if (!KR_STATUSES.has(normalized)) {
        const error = new Error(`Invalid key result status: ${value}`);
        error.statusCode = 400;
        throw error;
    }
    return normalized;
};

const parseLinkedIds = (row) => {
    if (Array.isArray(row.linkedKeyResultIds)) return row.linkedKeyResultIds;
    if (row.linked_key_result_ids_json) {
        try {
            return JSON.parse(row.linked_key_result_ids_json);
        } catch {
            return [];
        }
    }
    if (row.linked_kr_ids) {
        return String(row.linked_kr_ids).split(',').filter(Boolean);
    }
    return [];
};

const mapFollowUp = (row) => ({
    id: row.id,
    keyResultId: row.key_result_id,
    followUpDate: row.follow_up_date,
    comment: row.comment,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at
});

const mapKeyResult = (row, followUps = []) => {
    const startValue = toNumber(row.start_value, 0);
    const currentValue = toNumber(row.current_value, 0);
    const targetValue = toNumber(row.target_value, 0);
    const denominator = targetValue - startValue;
    const progress = denominator === 0 ? 0 : ((currentValue - startValue) / denominator) * 100;
    return {
        id: row.id,
        objectiveId: row.objective_id,
        title: row.title,
        description: row.description || '',
        unit: row.unit || '%',
        startValue,
        currentValue,
        targetValue,
        progress: Math.max(0, Math.min(100, Number(progress.toFixed(2)))),
        weight: toNumber(row.weight, 1),
        status: row.status,
        confidence: row.confidence,
        sortOrder: Number(row.sort_order || 0),
        followUps,
        createdBy: row.created_by,
        createdAt: row.created_at,
        updatedAt: row.updated_at
    };
};

const mapObjective = async (row) => {
    const tenantId = row.tenant_id || null;
    const keyResultRows = (await listOkrKeyResultsByObjective(row.id, tenantId)) || [];
    const keyResults = [];
    for (const keyResultRow of keyResultRows) {
        const followUps = ((await listOkrKrProgressFollowUpsByKr(keyResultRow.id, tenantId)) || []).map(mapFollowUp);
        keyResults.push(mapKeyResult(keyResultRow, followUps));
    }
    return {
        id: row.id,
        title: row.title,
        description: row.description || '',
        level: row.level,
        parentObjectiveId: row.parent_objective_id,
        parentTitle: row.parent_title,
        linkedKeyResultId: row.linked_key_result_id,
        linkedKeyResultTitle: row.linked_kr_title || null,
        linkedKeyResultIds: parseLinkedIds(row),
        linkedKeyResultTitles: row.linked_kr_titles
            ? String(row.linked_kr_titles).split('|||').filter(Boolean)
            : [],
        linkedKeyResultOwnerIds: row.linked_kr_owner_ids
            ? String(row.linked_kr_owner_ids).split(',').filter(Boolean)
            : [],
        linkedKeyResultOwnerNames: row.linked_kr_owner_names
            ? String(row.linked_kr_owner_names).split('|||').filter(Boolean)
            : [],
        ownerUserId: row.owner_user_id,
        ownerName: row.owner_name,
        teamId: row.team_id,
        periodStart: row.period_start,
        periodEnd: row.period_end,
        status: row.status,
        progress: toNumber(row.progress, 0),
        sortOrder: Number(row.sort_order || 0),
        keyResults,
        createdBy: row.created_by,
        createdByName: row.created_by_name,
        archivedAt: row.archived_at,
        createdAt: row.created_at,
        updatedAt: row.updated_at
    };
};

const _canManageObjective = async (ctx, objective) => {
    if (canManageOkrCompany(ctx)) return true;
    const userId = Number(ctx?.id || 0);
    if (!userId) return false;
    if (Number(objective.created_by || objective.createdBy || 0) === userId) return true;
    if (Number(objective.owner_user_id || objective.ownerUserId || 0) === userId) return true;
    const level = String(objective.level || '').toUpperCase();
    if (level === 'COMPANY') return false;
    if (level === 'TEAM') {
        const teamId = objective.team_id || objective.teamId;
        if (!teamId) return false;
        const managerId = await findTeamManagerId(teamId, ctx.tenantId);
        return Number(managerId || 0) === userId || await isUserManagingTeam({ userId, teamId, tenantId: ctx.tenantId });
    }
    if (level === 'MEMBER') {
        const ownerUserId = Number(objective.owner_user_id || objective.ownerUserId || 0);
        if (!ownerUserId) return false;
        const managerId = await findUserManagerId(ownerUserId, ctx.tenantId);
        return Number(managerId || 0) === userId;
    }
    return false;
};

/**
 * Level-scoped OKR READ (e.g. API_OKR_MEMBER_READ) may view nested KRs / follow-ups for objectives at that level.
 * Matches `getOkrObjectives` + `mapObjective` visibility; without this, the UI refetch via GET .../key-results 403s for non-owners.
 * Trims `level` — DB values occasionally carry trailing space, which would fail `OBJECTIVE_LEVELS` and block TEAM reads.
 */
const _canReadOkrObjectiveContent = (ctx, objective) => {
    const level = String(objective?.level || '').trim().toUpperCase();
    if (!OBJECTIVE_LEVELS.has(level)) return false;
    return canAccessOkrLevelApi(ctx, level, 'READ');
};

/**
 * TEAM objectives: members of `objective.team_id` may read KRs if they already have some OKR read scope
 * (e.g. OKR_MEMBER_READ) even when they lack API_OKR_TEAM_READ — matches typical “see my team’s OKRs” expectation.
 */
const _canReadTeamOkrAsMember = async (ctx, objective) => {
    const level = String(objective?.level || '').trim().toUpperCase();
    if (level !== 'TEAM') return false;
    const teamId = objective.team_id ?? objective.teamId;
    if (teamId == null || String(teamId).trim() === '') return false;
    const readable = getOkrReadableLevels(ctx) || [];
    if (readable.length === 0) return false;
    const userId = Number(ctx?.id || 0);
    if (!userId) return false;
    return isUserInTeam({ userId, teamId, tenantId: ctx.tenantId });
};

/**
 * MEMBER objective linking: read KRs on COMPANY/TEAM objectives owned by the user's line manager or
 * the manager of the objective's org team (`teamId` query matches `validateObjectiveLinking` team leader).
 * Allows the create drawer picker without OKR_COMPANY / OKR_TEAM read.
 */
const _canReadOkrKeyResultsForMemberObjectiveLinking = async (ctx, objective, _query = {}) => {
    const userId = Number(ctx?.id || 0);
    if (!userId) return false;
    const level = String(objective?.level || '').trim().toUpperCase();
    if (!['COMPANY', 'TEAM'].includes(level)) return false;
    const objOwner = Number(objective.owner_user_id || objective.ownerUserId || 0);
    if (!objOwner) return false;
    const directMgr = Number((await findUserManagerId(userId, ctx.tenantId)) || 0);
    if (directMgr > 0 && objOwner === directMgr) return true;
    const requestedTeamId = query.teamId ? String(query.teamId).trim() : '';
    if (requestedTeamId) {
        const onTeam = await isUserInTeam({ userId, teamId: requestedTeamId });
        if (!onTeam) return false;
    }
    const teamIdForLeader = requestedTeamId || (await findUserPrimaryTeamId(userId, ctx.tenantId)) || '';
    if (!teamIdForLeader) return false;
    const teamMgr = Number((await findTeamManagerId(teamIdForLeader, ctx.tenantId)) || 0);
    return teamMgr > 0 && objOwner === teamMgr;
};

const ensureObjectiveManagePermission = async (ctx, objective) => {
    ensureOkrObjectiveWriteAccess(ctx, objective);
    if (canManageOkrCompany(ctx)) return;
};

const ensureCreateObjectivePermission = async (ctx, payload) => {
    ensureOkrObjectiveCreateAccess(ctx, payload);
    if (canManageOkrCompany(ctx)) return;
    const userId = Number(ctx?.id || 0);
    const level = normalizeObjectiveLevel(payload.level);
    if (level === 'COMPANY') return;
    if (level === 'TEAM') {
        const teamManagerId = await findTeamManagerId(payload.teamId, ctx.tenantId);
        if (!payload.teamId || Number(teamManagerId || 0) !== userId) {
            const error = new Error('Forbidden');
            error.statusCode = 403;
            throw error;
        }
    }
    if (level === 'MEMBER') {
        const ownerUserId = Number(payload.ownerUserId || userId);
        if (ownerUserId !== userId) {
            const error = new Error('Forbidden');
            error.statusCode = 403;
            throw error;
        }
    }
};

const normalizeLinkedKeyResultIds = (payload) => {
    if (Array.isArray(payload.linkedKeyResultIds) && payload.linkedKeyResultIds.length > 0) {
        return payload.linkedKeyResultIds.filter(Boolean);
    }
    if (payload.linkedKeyResultId) return [payload.linkedKeyResultId];
    return [];
};

const validateObjectiveLinking = async (ctx, payload) => {
    const level = normalizeObjectiveLevel(payload.level);
    const linkedIds = normalizeLinkedKeyResultIds(payload);
    if (level !== 'COMPANY' && linkedIds.length === 0) {
        const error = new Error('Linked key result is required');
        error.statusCode = 400;
        throw error;
    }
    if (level === 'COMPANY') {
        return { linkedKeyResultIds: linkedIds, linkedKeyResultId: linkedIds[0] || null };
    }
    const ownerUserId = Number(payload.ownerUserId || ctx.id);
    const teamManagerId = payload.teamId ? Number(await findTeamManagerId(payload.teamId, ctx.tenantId) || 0) : 0;
    const directManagerId = Number(await findUserManagerId(ownerUserId, ctx.tenantId) || 0);
    for (const linkedId of linkedIds) {
        const linkedKr = await findOkrKeyResultById(linkedId, ctx.tenantId);
        if (!linkedKr) {
            const error = new Error(`Linked key result not found: ${linkedId}`);
            error.statusCode = 404;
            throw error;
        }
        const linkedObjective = await findOkrObjectiveById(linkedKr.objective_id, ctx.tenantId);
        if (!linkedObjective) {
            const error = new Error(`Linked objective not found for key result: ${linkedId}`);
            error.statusCode = 404;
            throw error;
        }
        if (level === 'TEAM' && String(linkedObjective.level || '').toUpperCase() !== 'COMPANY') {
            const error = new Error('Team objective can only link to company key results');
            error.statusCode = 400;
            throw error;
        }
        if (level === 'MEMBER') {
            const linkedOwner = Number(linkedObjective.owner_user_id || 0);
            const allowedOwner = linkedOwner === teamManagerId || linkedOwner === directManagerId;
            const allowedLevel = ['TEAM', 'COMPANY'].includes(String(linkedObjective.level || '').toUpperCase());
            if (!allowedLevel || !allowedOwner) {
                const error = new Error('Forbidden');
                error.statusCode = 403;
                throw error;
            }
        }
    }
    return {
        linkedKeyResultIds: linkedIds,
        linkedKeyResultId: linkedIds[0] || null
    };
};

const ensureObjectiveCreator = (ctx, objective) => {
    if (canManageOkrCompany(ctx)) return;
    if (Number(objective?.created_by || objective?.createdBy || 0) !== Number(ctx?.id || 0)) {
        const error = new Error('Forbidden');
        error.statusCode = 403;
        throw error;
    }
};

const ensureKeyResultCreator = (ctx, keyResult) => {
    if (canManageOkrCompany(ctx)) return;
    if (Number(keyResult?.created_by || keyResult?.createdBy || 0) !== Number(ctx?.id || 0)) {
        const error = new Error('Forbidden');
        error.statusCode = 403;
        throw error;
    }
};

const enrichObjectives = async (result) => {
    const mapped = [];
    for (const row of result.rows) {
        mapped.push(await mapObjective(row));
    }
    return toPagedResult({ ...result, rows: mapped }, (value) => value);
};

export const getOkrObjectives = async (ctx, query = {}) => {
    ensureOkrFeatureEnabled();
    ensureAuthenticated(ctx);
    const result = await listOkrObjectives({
        tenantId: ctx.tenantId,
        level: query.level ? normalizeObjectiveLevel(query.level) : null,
        levels: Array.isArray(query.levels) ? query.levels.map(normalizeObjectiveLevel) : null,
        ownerUserId: query.ownerUserId ? Number(query.ownerUserId) : null,
        teamId: query.teamId || null,
        status: Array.isArray(query.status) ? query.status.map((value) => normalizeObjectiveStatus(value)) : (query.status ? [normalizeObjectiveStatus(query.status)] : null),
        periodStart: query.periodStart || null,
        periodEnd: query.periodEnd || null,
        progressMin: query.progressMin != null ? toNumber(query.progressMin) : null,
        progressMax: query.progressMax != null ? toNumber(query.progressMax) : null,
        keyword: query.keyword || null,
        krStatus: Array.isArray(query.krStatus) ? query.krStatus.map((value) => normalizeKrStatus(value)) : (query.krStatus ? [normalizeKrStatus(query.krStatus)] : null),
        krProgressMin: query.krProgressMin != null ? toNumber(query.krProgressMin) : null,
        krProgressMax: query.krProgressMax != null ? toNumber(query.krProgressMax) : null,
        page: query.page,
        limit: query.limit
    });
    return enrichObjectives(result);
};

export const createOkrObjectiveRecord = async (ctx, payload) => {
    ensureOkrFeatureEnabled();
    await ensureCreateObjectivePermission(ctx, payload);
    const linking = await validateObjectiveLinking(ctx, payload);
    const id = randomUUID();
    const level = normalizeObjectiveLevel(payload.level);
    const sortOrder = payload.sortOrder || await (typeof getMaxObjectiveSortOrderForLevel === 'function'
        ? getMaxObjectiveSortOrderForLevel(level, ctx.tenantId)
        : 0);
    await createOkrObjective({
        id,
        title: payload.title,
        description: payload.description || '',
        level,
        parentObjectiveId: payload.parentObjectiveId || null,
        linkedKeyResultId: linking.linkedKeyResultId,
        linkedKeyResultIds: linking.linkedKeyResultIds,
        ownerUserId: Number(payload.ownerUserId || ctx.id),
        teamId: payload.teamId || null,
        periodStart: payload.periodStart ? payload.periodStart.slice(0, 10) : null,
        periodEnd: payload.periodEnd ? payload.periodEnd.slice(0, 10) : null,
        status: normalizeObjectiveStatus(payload.status, 'Draft'),
        progress: toNumber(payload.progress, 0),
        sortOrder,
        createdBy: ctx.id,
        tenantId: ctx.tenantId
    });
    return mapObjective(await findOkrObjectiveById(id, ctx.tenantId));
};

export const editOkrObjectiveRecord = async (ctx, id, payload) => {
    ensureOkrFeatureEnabled();
    const existing = await findOkrObjectiveById(id, ctx.tenantId);
    if (!existing) throw new Error('Objective not found');
    ensureObjectiveCreator(ctx, existing);
    const mergedPayload = {
        ...existing,
        ...payload,
        level: payload.level || existing.level,
        ownerUserId: payload.ownerUserId || existing.owner_user_id,
        teamId: payload.teamId !== undefined ? payload.teamId : existing.team_id,
        linkedKeyResultId: payload.linkedKeyResultId !== undefined ? payload.linkedKeyResultId : existing.linked_key_result_id,
        linkedKeyResultIds: Array.isArray(payload.linkedKeyResultIds) ? payload.linkedKeyResultIds : parseLinkedIds(existing)
    };
    const linking = await validateObjectiveLinking(ctx, mergedPayload);
    const level = normalizeObjectiveLevel(payload.level || existing.level);
    await updateOkrObjective(id, {
        title: payload.title || existing.title,
        description: payload.description ?? existing.description ?? '',
        level,
        parentObjectiveId: payload.parentObjectiveId !== undefined ? payload.parentObjectiveId : existing.parent_objective_id,
        linkedKeyResultId: linking.linkedKeyResultId,
        linkedKeyResultIds: linking.linkedKeyResultIds,
        ownerUserId: Number(payload.ownerUserId || existing.owner_user_id),
        teamId: payload.teamId !== undefined ? payload.teamId : existing.team_id,
        periodStart: payload.periodStart ? payload.periodStart.slice(0, 10) : existing.period_start,
        periodEnd: payload.periodEnd ? payload.periodEnd.slice(0, 10) : existing.period_end,
        status: normalizeObjectiveStatus(payload.status || existing.status),
        progress: toNumber(payload.progress, existing.progress),
        tenantId: ctx.tenantId
    });
    return mapObjective(await findOkrObjectiveById(id, ctx.tenantId));
};

export const archiveOkrObjectiveRecord = async (ctx, id) => {
    ensureOkrFeatureEnabled();
    const existing = await findOkrObjectiveById(id, ctx.tenantId);
    if (!existing) throw new Error('Objective not found');
    ensureObjectiveCreator(ctx, existing);
    const linkedKeyResults = await listOkrKeyResultsByObjective(id, ctx.tenantId);
    if ((linkedKeyResults || []).length > 0) {
        const error = new Error('Objective cannot be deleted because it still has linked key results');
        error.statusCode = 400;
        throw error;
    }
    await archiveOkrObjective(id, ctx.tenantId);
    return mapObjective(await findOkrObjectiveById(id, ctx.tenantId));
};

export const removeOkrObjectiveRecord = async (ctx, id) => {
    ensureOkrFeatureEnabled();
    const existing = await findOkrObjectiveById(id, ctx.tenantId);
    if (!existing) throw new Error('Objective not found');
    ensureObjectiveCreator(ctx, existing);
    const linkedKeyResults = await listOkrKeyResultsByObjective(id, ctx.tenantId);
    if ((linkedKeyResults || []).length > 0) {
        const error = new Error('Objective cannot be deleted because it still has linked key results');
        error.statusCode = 400;
        throw error;
    }
    await deleteOkrObjective(id, ctx.tenantId);
    return { id };
};

export const reorderOkrObjectives = async (ctx, level, objectiveIds) => {
    ensureOkrFeatureEnabled();
    const normalizedLevel = normalizeObjectiveLevel(level);
    if (!Array.isArray(objectiveIds) || objectiveIds.length === 0) throw new Error('objectiveIds is required');
    for (const objectiveId of objectiveIds) {
        const objective = await findOkrObjectiveById(objectiveId, ctx.tenantId);
        if (!objective) throw new Error(`Objective not found: ${objectiveId}`);
        if (String(objective.level || '').toUpperCase() !== normalizedLevel) throw new Error('All objectives must have the same level');
        await ensureObjectiveManagePermission(ctx, objective);
    }
    await reorderObjectivesByLevel(normalizedLevel, objectiveIds, ctx.tenantId);
    return { success: true };
};

export const createOkrKeyResultRecord = async (ctx, objectiveIdOrPayload, maybePayload) => {
    ensureOkrFeatureEnabled();
    const payload = typeof objectiveIdOrPayload === 'string'
        ? { ...(maybePayload || {}), objectiveId: objectiveIdOrPayload }
        : (objectiveIdOrPayload || {});
    const objectiveId = payload.objectiveId;
    const objective = await findOkrObjectiveById(objectiveId, ctx.tenantId);
    if (!objective) throw new Error('Objective not found');
    if (String(objective.level || '').toUpperCase() === 'TEAM') {
        const teamManagerId = await findTeamManagerId(objective.team_id, ctx.tenantId);
        if (!canManageOkrCompany(ctx) && Number(teamManagerId || 0) !== Number(ctx.id || 0)) {
            const error = new Error('Forbidden');
            error.statusCode = 403;
            throw error;
        }
    } else {
        await ensureObjectiveManagePermission(ctx, objective);
    }
    const id = randomUUID();
    const sortOrder = payload.sortOrder || await (typeof getMaxKeyResultSortOrderForObjective === 'function'
        ? getMaxKeyResultSortOrderForObjective(objectiveId, ctx.tenantId)
        : 0);
    await createOkrKeyResult({
        id,
        objectiveId,
        title: payload.title,
        description: payload.description || '',
        unit: payload.unit || '%',
        startValue: toNumber(payload.startValue, 0),
        currentValue: toNumber(payload.currentValue, 0),
        targetValue: toNumber(payload.targetValue, 0),
        weight: toNumber(payload.weight, 1),
        status: normalizeKrStatus(payload.status, 'Not Started'),
        confidence: payload.confidence || null,
        sortOrder,
        createdBy: ctx.id,
        tenantId: ctx.tenantId
    });
    return mapKeyResult(await findOkrKeyResultById(id, ctx.tenantId), []);
};

export const editOkrKeyResultRecord = async (ctx, id, payload) => {
    ensureOkrFeatureEnabled();
    const existing = await findOkrKeyResultById(id, ctx.tenantId);
    if (!existing) throw new Error('Key result not found');
    const objective = await findOkrObjectiveById(existing.objective_id, ctx.tenantId);
    if (!objective) throw new Error('Objective not found');
    ensureKeyResultCreator(ctx, existing);
    const nextObjectiveId = payload.objectiveId || existing.objective_id;
    if (nextObjectiveId !== existing.objective_id) {
        const nextObjective = await findOkrObjectiveById(nextObjectiveId, ctx.tenantId);
        if (!nextObjective) throw new Error('Objective not found');
    }
    await updateOkrKeyResult(id, {
        objectiveId: nextObjectiveId,
        title: payload.title || existing.title,
        description: payload.description ?? existing.description ?? '',
        unit: payload.unit || existing.unit || '%',
        startValue: toNumber(payload.startValue, existing.start_value),
        currentValue: toNumber(payload.currentValue, existing.current_value),
        targetValue: toNumber(payload.targetValue, existing.target_value),
        weight: toNumber(payload.weight, existing.weight),
        status: normalizeKrStatus(payload.status || existing.status),
        confidence: payload.confidence !== undefined ? payload.confidence : existing.confidence,
        tenantId: ctx.tenantId
    });
    if (nextObjectiveId !== existing.objective_id) {
        await updateOkrObjectiveProgress(existing.objective_id, 0, ctx.tenantId);
        await updateOkrObjectiveProgress(nextObjectiveId, 0, ctx.tenantId);
    }
    const followUps = ((await listOkrKrProgressFollowUpsByKr(id, ctx.tenantId)) || []).map(mapFollowUp);
    return mapKeyResult(await findOkrKeyResultById(id, ctx.tenantId), followUps);
};

export const removeOkrKeyResultRecord = async (ctx, id) => {
    ensureOkrFeatureEnabled();
    const existing = await findOkrKeyResultById(id, ctx.tenantId);
    if (!existing) throw new Error('Key result not found');
    const objective = await findOkrObjectiveById(existing.objective_id, ctx.tenantId);
    if (!objective) throw new Error('Objective not found');
    await ensureObjectiveManagePermission(ctx, objective);
    await deleteOkrKeyResult(id, ctx.tenantId);
    await updateOkrObjectiveProgress(existing.objective_id, 0, ctx.tenantId);
    return { success: true };
};

export const reorderOkrKeyResults = async (ctx, objectiveId, keyResultIds) => {
    ensureOkrFeatureEnabled();
    if (!Array.isArray(keyResultIds) || keyResultIds.length === 0) throw new Error('keyResultIds is required');
    const objective = await findOkrObjectiveById(objectiveId, ctx.tenantId);
    if (!objective) throw new Error('Objective not found');
    await ensureObjectiveManagePermission(ctx, objective);
    await reorderKeyResultsByObjective(objectiveId, keyResultIds, ctx.tenantId);
    return { success: true };
};

export const addOkrKrProgressFollowUpRecord = async (ctx, payload) => {
    ensureOkrFeatureEnabled();
    const keyResult = await findOkrKeyResultById(payload.keyResultId, ctx.tenantId);
    if (!keyResult) throw new Error('Key result not found');
    const objective = await findOkrObjectiveById(keyResult.objective_id, ctx.tenantId);
    if (!objective) throw new Error('Objective not found');
    await ensureObjectiveManagePermission(ctx, objective);
    const id = randomUUID();
    await createOkrKrProgressFollowUp({
        id,
        keyResultId: payload.keyResultId,
        followUpDate: payload.followUpDate,
        comment: payload.comment,
        createdBy: ctx.id,
        tenantId: ctx.tenantId
    });
    return mapFollowUp(await findOkrKrProgressFollowUpById(id, ctx.tenantId));
};

export const removeOkrKrProgressFollowUpRecord = async (ctx, id) => {
    ensureOkrFeatureEnabled();
    const followUp = await findOkrKrProgressFollowUpById(id, ctx.tenantId);
    if (!followUp) throw new Error('Follow up not found');
    const keyResult = await findOkrKeyResultById(followUp.key_result_id, ctx.tenantId);
    if (!keyResult) throw new Error('Key result not found');
    const objective = await findOkrObjectiveById(keyResult.objective_id, ctx.tenantId);
    if (!objective) throw new Error('Objective not found');
    await ensureObjectiveManagePermission(ctx, objective);
    await deleteOkrKrProgressFollowUp(id, ctx.tenantId);
    return { success: true };
};

export const getManageableTeamIds = async (ctx) => {
    ensureOkrFeatureEnabled();
    if (canManageOkrCompany(ctx)) {
        return { data: [] };
    }
    return { data: await listUserTeamIds(ctx.id, ctx.tenantId) };
};

export const deleteOkrObjectiveRecord = removeOkrObjectiveRecord;

export const getOkrMemberLinkTargetObjectives = async (ctx, _query = {}) => {
    ensureOkrFeatureEnabled();
    ensureAuthenticated(ctx);
    const result = await listOkrObjectives({
        tenantId: ctx.tenantId,
        level: null,
        levels: ['COMPANY', 'TEAM'],
        ownerUserId: null,
        teamId: null,
        status: null,
        periodStart: null,
        periodEnd: null,
        progressMin: null,
        progressMax: null,
        keyword: null,
        krStatus: null,
        krProgressMin: null,
        krProgressMax: null,
        page: 1,
        limit: 200
    });
    return enrichObjectives(result);
};

export const getOkrKeyResultsByObjective = async (ctx, objectiveId, _query = {}) => {
    ensureOkrFeatureEnabled();
    ensureAuthenticated(ctx);
    const objective = await findOkrObjectiveById(objectiveId, ctx.tenantId);
    if (!objective) throw new Error('Objective not found');
    const rows = await listOkrKeyResultsByObjective(objectiveId, ctx.tenantId);
    const data = [];
    for (const row of rows) {
        const followUps = (await listOkrKrProgressFollowUpsByKr(row.id, ctx.tenantId)).map(mapFollowUp);
        data.push(mapKeyResult(row, followUps));
    }
    return { data };
};

export const listOkrKeyResultProgressFollowUps = async (ctx, keyResultId, _query = {}) => {
    ensureOkrFeatureEnabled();
    ensureAuthenticated(ctx);
    const keyResult = await findOkrKeyResultById(keyResultId, ctx.tenantId);
    if (!keyResult) throw new Error('Key result not found');
    return { data: (await listOkrKrProgressFollowUpsByKr(keyResultId, ctx.tenantId)).map(mapFollowUp) };
};

export const createOkrKeyResultProgressFollowUpRecord = addOkrKrProgressFollowUpRecord;
export const removeOkrKeyResultProgressFollowUpRecord = removeOkrKrProgressFollowUpRecord;
