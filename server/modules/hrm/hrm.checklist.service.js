import { randomUUID } from 'crypto';
import {
    createChecklistInstance,
    createChecklistTask,
    createChecklistTemplate,
    findChecklistInstanceById,
    findChecklistTaskById,
    findChecklistTemplateById,
    findEmployeeProfileById,
    findEmployeeProfileByUserId,
    listChecklistInstances,
    listChecklistTasksByInstanceId,
    listChecklistTemplates,
    updateChecklistInstanceStatus,
    updateChecklistTask
} from './hrm.repository.js';
import {
    canManageHrmMaster,
    ensureAuthenticated,
    ensureHrmFeatureEnabled,
    ensureHrmMasterReadAccess,
    ensureHrmMasterWriteAccess
} from './hrm.acl.js';
import {
    CHECKLIST_CATEGORIES,
    CHECKLIST_TASK_STATUSES,
    mapChecklistInstance,
    mapChecklistTask,
    mapChecklistTemplate,
    normalizeChecklistTemplateJson,
    normalizeStatus,
    toChecklistTasksArray,
    toPagedData
} from './hrm.service.utils.js';

export const listHrmChecklistTemplates = async (ctx, query = {}) => {
    ensureHrmFeatureEnabled();
    ensureHrmMasterReadAccess(ctx);
    const category = query.category ? normalizeStatus(query.category, CHECKLIST_CATEGORIES, 'ONBOARDING') : null;
    const status = query.status ? String(query.status).trim().toUpperCase() : null;
    const result = await listChecklistTemplates({ category, status, page: query.page, limit: query.limit });
    return toPagedData(result, mapChecklistTemplate);
};

export const createHrmChecklistTemplate = async (ctx, payload) => {
    ensureHrmFeatureEnabled();
    ensureHrmMasterWriteAccess(ctx);
    const name = String(payload.name || '').trim();
    if (!name) throw new Error('Checklist template name is required');
    const category = normalizeStatus(payload.category || 'ONBOARDING', CHECKLIST_CATEGORIES, 'ONBOARDING');
    const id = randomUUID();
    await createChecklistTemplate({
        id,
        name,
        category,
        triggerEvent: payload.triggerEvent || null,
        status: String(payload.status || 'ACTIVE').trim().toUpperCase(),
        templateJson: normalizeChecklistTemplateJson(payload.templateJson),
        createdBy: ctx.id
    });
    const created = await findChecklistTemplateById(id);
    return mapChecklistTemplate(created);
};

export const listHrmChecklistInstances = async (ctx, query = {}) => {
    ensureHrmFeatureEnabled();
    ensureAuthenticated(ctx);
    let teamMemberId = query.teamMemberId || query.employeeProfileId || null;
    if (!canManageHrmMaster(ctx)) {
        const selfProfile = await findEmployeeProfileByUserId(ctx.id);
        if (!selfProfile) {
            return toPagedData({ rows: [], total: 0, page: 1, limit: Number(query.limit) || 20 }, mapChecklistInstance);
        }
        teamMemberId = selfProfile.id;
    }
    const result = await listChecklistInstances({
        teamMemberId,
        status: query.status ? String(query.status).trim().toUpperCase() : null,
        instanceType: query.instanceType ? String(query.instanceType).trim().toUpperCase() : null,
        page: query.page,
        limit: query.limit
    });
    return toPagedData(result, mapChecklistInstance);
};

export const createHrmChecklistInstance = async (ctx, payload) => {
    ensureHrmFeatureEnabled();
    ensureHrmMasterWriteAccess(ctx);
    const templateId = String(payload.templateId || '').trim();
    const teamMemberId = String(payload.teamMemberId || payload.employeeProfileId || '').trim();
    if (!templateId) throw new Error('templateId is required');
    if (!teamMemberId) throw new Error('teamMemberId is required');
    const [template, employee] = await Promise.all([
        findChecklistTemplateById(templateId),
        findEmployeeProfileById(teamMemberId)
    ]);
    if (!template) throw new Error('Checklist template not found');
    if (!employee) throw new Error('Employee profile not found');
    const id = randomUUID();
    await createChecklistInstance({
        id,
        templateId,
        userId: teamMemberId,
        instanceType: String(payload.instanceType || template.category || 'ONBOARDING').trim().toUpperCase(),
        status: 'OPEN',
        dueDate: payload.dueDate || null,
        startedAt: new Date(),
        createdBy: ctx.id
    });
    const templateTasks = toChecklistTasksArray(template.template_json ?? template.templateJson);
    for (let i = 0; i < templateTasks.length; i += 1) {
        const task = templateTasks[i] || {};
        await createChecklistTask({
            id: randomUUID(),
            instanceId: id,
            title: String(task.title || `Task ${i + 1}`).trim(),
            ownerUserId: task.ownerUserId || payload.defaultOwnerUserId || employee.line_manager_user_id || null,
            status: 'TODO',
            dueDate: task.dueDate || payload.dueDate || null,
            remark: task.remark || null,
            sortOrder: i
        });
    }
    const instance = await findChecklistInstanceById(id);
    const tasks = await listChecklistTasksByInstanceId(id);
    return {
        ...mapChecklistInstance(instance),
        tasks: tasks.map(mapChecklistTask)
    };
};

export const updateHrmChecklistTask = async (ctx, taskId, payload) => {
    ensureHrmFeatureEnabled();
    ensureAuthenticated(ctx);
    const existing = await findChecklistTaskById(taskId);
    if (!existing) {
        const error = new Error('Checklist task not found');
        error.statusCode = 404;
        throw error;
    }
    const instance = await findChecklistInstanceById(existing.instance_id);
    if (!instance) {
        const error = new Error('Checklist instance not found');
        error.statusCode = 404;
        throw error;
    }
    const isOwner = Number(existing.owner_user_id || 0) === Number(ctx.id);
    if (!canManageHrmMaster(ctx) && !isOwner) {
        const error = new Error('Forbidden');
        error.statusCode = 403;
        throw error;
    }
    const status = payload.status
        ? normalizeStatus(payload.status, CHECKLIST_TASK_STATUSES, 'TODO')
        : normalizeStatus(existing.status, CHECKLIST_TASK_STATUSES, 'TODO');
    await updateChecklistTask(taskId, {
        ownerUserId: payload.ownerUserId !== undefined ? payload.ownerUserId : existing.owner_user_id,
        status,
        dueDate: payload.dueDate !== undefined ? payload.dueDate : existing.due_date,
        completedAt: status === 'DONE' ? new Date() : null,
        remark: payload.remark !== undefined ? payload.remark : existing.remark
    });
    const tasks = await listChecklistTasksByInstanceId(existing.instance_id);
    const allDone = tasks.length > 0 && tasks.every((task) => String(task.status || '').toUpperCase() === 'DONE');
    await updateChecklistInstanceStatus(existing.instance_id, {
        status: allDone ? 'COMPLETED' : 'OPEN',
        completedAt: allDone ? new Date() : null
    });
    const updated = await findChecklistTaskById(taskId);
    return mapChecklistTask(updated);
};

export const listHrmChecklistTasksByInstanceId = async (ctx, instanceId) => {
    ensureHrmFeatureEnabled();
    ensureAuthenticated(ctx);
    const instance = await findChecklistInstanceById(instanceId);
    if (!instance) {
        const error = new Error('Checklist instance not found');
        error.statusCode = 404;
        throw error;
    }
    if (!canManageHrmMaster(ctx) && Number(instance.user_id || 0) !== Number(ctx.id)) {
        const error = new Error('Forbidden');
        error.statusCode = 403;
        throw error;
    }
    const rows = await listChecklistTasksByInstanceId(instanceId);
    return rows.map(mapChecklistTask);
};
