/**
 * P1 审批内核仓储层：approval_instances / approval_tasks / approval_task_actions / approval_domain_bindings
 * 仅数据访问，不含业务状态机（见 approvalKernel.service P2）。
 */
import prisma from '../../../utils/prisma.js';

/**
 * @param {import('@prisma/client').Prisma.approval_instancesCreateInput} data
 */
export async function createInstance(data) {
    return prisma.approval_instances.create({ data });
}

export async function findInstanceById(id) {
    return prisma.approval_instances.findUnique({
        where: { id: String(id) },
        include: { tasks: { include: { actions: true } } }
    });
}

export async function findInstanceByDomain(domainType, domainId) {
    return prisma.approval_instances.findUnique({
        where: {
            domain_type_domain_id: {
                domain_type: String(domainType),
                domain_id: String(domainId)
            }
        }
    });
}

/**
 * @param {import('@prisma/client').Prisma.approval_tasksCreateInput} data
 */
export async function createTask(data) {
    return prisma.approval_tasks.create({ data });
}

export async function findTaskById(id) {
    return prisma.approval_tasks.findUnique({
        where: { id: String(id) },
        include: { instance: true, actions: true }
    });
}

export async function listTasksByInstanceId(instanceId) {
    return prisma.approval_tasks.findMany({
        where: { instance_id: String(instanceId) },
        orderBy: { step_no: 'asc' }
    });
}

/**
 * @param {import('@prisma/client').Prisma.approval_task_actionsCreateInput} data
 */
export async function createTaskAction(data) {
    return prisma.approval_task_actions.create({ data });
}

export async function listTaskActionsByTaskId(taskId, { order = 'asc' } = {}) {
    return prisma.approval_task_actions.findMany({
        where: { task_id: String(taskId) },
        orderBy: { created_at: order === 'desc' ? 'desc' : 'asc' }
    });
}

/**
 * @param {import('@prisma/client').Prisma.approval_domain_bindingsCreateInput} data
 */
export async function upsertDomainBinding(data) {
    return prisma.approval_domain_bindings.upsert({
        where: { domain_type: data.domain_type },
        create: data,
        update: {
            domain_status_pending: data.domain_status_pending,
            domain_status_approved: data.domain_status_approved,
            domain_status_rejected: data.domain_status_rejected,
            finalize_hook: data.finalize_hook,
            updated_at: new Date()
        }
    });
}

export async function findDomainBindingByType(domainType) {
    return prisma.approval_domain_bindings.findUnique({
        where: { domain_type: String(domainType) }
    });
}
