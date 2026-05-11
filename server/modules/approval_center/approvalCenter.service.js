import prisma from '../../utils/prisma.js';
import { requireTenantId } from '../../utils/tenantScope.js';
import { Prisma } from '@prisma/client';
import { canAuthorizePendingStep, getUserRoleNames } from '../leave/leave.approval.js';
import {
    AGGREGATED_LIST_ID_PREFIX,
    buildAggregatedListRowId,
    FLOW_KEYS,
    normalizeInboundWorkflowType
} from './approvalFlowRegistry.js';
import { applyTaskAction } from './kernel/approvalKernel.service.js';
import {
    countApprovalKernelTasksForActor,
    getApprovalKernelInstanceTimeline,
    listApprovalKernelHistoryFromDb,
    listApprovalKernelParticipatedForUser,
    listApprovalKernelTasksForActor,
    listMyPendingApplicationsForApplicant
} from './kernel/approvalKernel.queries.js';
import { getActiveVersionByFlowKey } from './bpm/bpmDefinitionService.js';

const normalizeRole = (role) => String(role || '').trim().toUpperCase().replace(/\s+/g, '_');

const parseRolesHeader = (raw) => {
    if (!raw) return [];
    const serialized = String(raw || '').trim();
    if (!serialized) return [];
    let decoded = serialized;
    try {
        decoded = decodeURIComponent(serialized);
    } catch {
        decoded = serialized;
    }
    try {
        const parsed = JSON.parse(decoded);
        if (Array.isArray(parsed)) return parsed.map(normalizeRole).filter(Boolean);
    } catch {
        // fallback to comma split
    }
    return decoded.split(',').map(normalizeRole).filter(Boolean);
};

const STATUS_PENDING_SET = new Set(['SUBMITTED', 'PENDING', 'PENDING_MANAGER', 'PENDING_HR']);
const STATUS_APPROVED_SET = new Set(['APPROVED', 'PAID', 'PURCHASED', 'CLOSED']);
const STATUS_REJECTED_SET = new Set(['REJECTED']);
const STATUS_WITHDRAW_SET = new Set(['CANCELLED', 'WITHDRAWN', 'DRAFT']);

const mapStatusToApprovalCenterStatus = (rawStatus) => {
    const status = String(rawStatus || '').trim().toUpperCase();
    if (STATUS_PENDING_SET.has(status)) return 'pending';
    if (STATUS_APPROVED_SET.has(status)) return 'approved';
    if (STATUS_REJECTED_SET.has(status)) return 'rejected';
    if (STATUS_WITHDRAW_SET.has(status)) return 'withdraw';
    return 'pending';
};

const formatDateTime = (value) => (value ? new Date(value).toISOString() : null);

/**
 * Whether the current user may APPROVE/REJECT on the kernel instance’s current step (min pending step_no).
 * Aligns with applyTaskAction + canAuthorizePendingStep; used so the approval-center drawer does not show
 * actions when the viewer is not an approver (e.g. applicant opened a shared link with read access).
 * @param {{ status?: string, tasks?: Array<{ status?: string, step_no: number, assignee_user_id?: number|null, assignee_role?: string|null }> }|null} inst
 */
function computeCanPostActionsFromKernelInstance(inst, uid, userRoleNames) {
    if (!inst || inst.status !== 'RUNNING' || !inst.tasks?.length) return false;
    const pending = inst.tasks.filter((t) => String(t.status).toUpperCase() === 'PENDING');
    if (!pending.length) return false;
    const current = pending.reduce((min, t) => (t.step_no < min.step_no ? t : min));
    return canAuthorizePendingStep(
        { approver_id: current.assignee_user_id, approver_role: current.assignee_role },
        uid,
        userRoleNames
    );
}

/**
 * Linear approval chain: pending at first index, or rejected at first rejection, else all approved.
 * @param {Array<'pending'|'approved'|'rejected'>} triStates
 * @returns {Array<'done'|'current'|'upcoming'|'rejected'>}
 */
const computeLinearApprovalStepStates = (triStates) => {
    const list = Array.isArray(triStates) ? triStates : [];
    const pendingIdx = list.findIndex((x) => x === 'pending');
    if (pendingIdx >= 0) {
        return list.map((_, i) => {
            if (i < pendingIdx) return 'done';
            if (i === pendingIdx) return 'current';
            return 'upcoming';
        });
    }
    const rejIdx = list.findIndex((x) => x === 'rejected');
    if (rejIdx >= 0) {
        return list.map((_, i) => {
            if (i < rejIdx) return 'done';
            if (i === rejIdx) return 'rejected';
            return 'upcoming';
        });
    }
    return list.map(() => 'done');
};

const toTriState = (raw) => {
    const u = String(raw || '').trim().toUpperCase();
    if (u === 'PENDING') return 'pending';
    if (u === 'REJECTED') return 'rejected';
    if (u === 'APPROVED' || u === 'SKIPPED') return 'approved';
    return 'pending';
};

const normalizeGraphJson = (graphJson) => {
    if (!graphJson) return null;
    if (typeof graphJson === 'string') {
        try {
            const parsed = JSON.parse(graphJson);
            return parsed && typeof parsed === 'object' ? parsed : null;
        } catch {
            return null;
        }
    }
    return typeof graphJson === 'object' ? graphJson : null;
};

const parseBpmNodesFromGraphJson = (graphJson) => {
    const normalized = normalizeGraphJson(graphJson);
    const nodes = Array.isArray(normalized?.nodes) ? normalized.nodes : [];
    return new Map(
        nodes
            .filter((n) => n && typeof n.id === 'string')
            .map((n) => [String(n.id), n])
    );
};

const normalizeNodeToken = (value) =>
    String(value || '')
        .trim()
        .toLowerCase()
        .replace(/[\s_.-]+/g, '');

const resolveTaskNodeId = (stepKey, nodeMap) => {
    const key = String(stepKey || '');
    if (!key) return key;
    if (nodeMap.has(key)) return key;
    const stripped = key.replace(/-\d+$/, '');
    if (stripped !== key && nodeMap.has(stripped)) return stripped;
    const target = normalizeNodeToken(key);
    const targetStripped = normalizeNodeToken(stripped);
    for (const [id, node] of nodeMap.entries()) {
        const candidates = [
            id,
            node?.id,
            node?.label,
            node?.nodeLabel,
            node?.title,
            node?.name,
            node?.key,
            node?.stepKey,
            node?.config?.label,
            node?.config?.nodeLabel,
            node?.config?.title,
            node?.config?.name,
            node?.config?.displayName,
            node?.data?.label,
            node?.data?.nodeLabel,
            node?.data?.title,
            node?.data?.name,
            node?.data?.stepKey,
            node?.data?.config?.label,
            node?.data?.config?.nodeLabel,
            node?.data?.config?.title,
            node?.data?.config?.name,
            node?.data?.config?.displayName
        ];
        const matched = candidates.some((candidate) => {
            const token = normalizeNodeToken(candidate);
            return token && (token === target || token === targetStripped);
        });
        if (matched) return id;
    }
    return key;
};

const resolveTaskNodeLabel = (task, nodeMap, fallbackLabel) => {
    const roleKey = task?.assignee_role ? String(task.assignee_role).trim() : '';
    const nodeId = resolveTaskNodeId(task?.step_key, nodeMap);
    const nodeMeta = nodeMap.get(nodeId);
    const bpmNodeLabel =
        [
            nodeMeta?.label,
            nodeMeta?.nodeLabel,
            nodeMeta?.title,
            nodeMeta?.name,
            nodeMeta?.config?.label,
            nodeMeta?.config?.nodeLabel,
            nodeMeta?.config?.title,
            nodeMeta?.config?.name,
            nodeMeta?.config?.displayName,
            nodeMeta?.data?.label,
            nodeMeta?.data?.nodeLabel,
            nodeMeta?.data?.title,
            nodeMeta?.data?.name,
            nodeMeta?.data?.config?.label,
            nodeMeta?.data?.config?.nodeLabel,
            nodeMeta?.data?.config?.title,
            nodeMeta?.data?.config?.name,
            nodeMeta?.data?.config?.displayName
        ]
            .map((value) => String(value || '').trim())
            .find((value) => value.length > 0) || '';
    if (bpmNodeLabel) return bpmNodeLabel;
    if (roleKey) return roleKey;
    return fallbackLabel;
};

const extractLinearTaskNodeLabels = (graphJson) => {
    const normalized = normalizeGraphJson(graphJson);
    if (!normalized) return [];
    const nodes = Array.isArray(normalized.nodes) ? normalized.nodes : [];
    const edges = Array.isArray(normalized.edges) ? normalized.edges : [];
    if (!nodes.length || !edges.length) return [];
    const nodeMap = new Map(nodes.map((n) => [String(n.id), n]));
    const outgoing = new Map();
    for (const edge of edges) {
        const sourceNodeId = String(edge?.sourceNodeId || '');
        if (!sourceNodeId) continue;
        if (!outgoing.has(sourceNodeId)) outgoing.set(sourceNodeId, []);
        outgoing.get(sourceNodeId).push(edge);
    }
    const startNode = nodes.find((n) => String(n?.type || '').toLowerCase() === 'start');
    if (!startNode?.id) return [];
    const labels = [];
    const visited = new Set();
    let currentId = String(startNode.id);
    let guard = 0;
    while (currentId && guard < 200) {
        guard += 1;
        if (visited.has(currentId)) break;
        visited.add(currentId);
        const node = nodeMap.get(currentId);
        if (!node) break;
        const type = String(node.type || '').toLowerCase();
        if (type === 'user_task' || type === 'role_task' || type === 'supervisor_task') {
            const label =
                [
                    node.label,
                    node.nodeLabel,
                    node.title,
                    node.name,
                    node.config?.label,
                    node.config?.nodeLabel,
                    node.config?.title,
                    node.config?.name,
                    node.config?.displayName,
                    node.data?.label,
                    node.data?.nodeLabel,
                    node.data?.title,
                    node.data?.name,
                    node.data?.config?.label,
                    node.data?.config?.nodeLabel,
                    node.data?.config?.title,
                    node.data?.config?.name,
                    node.data?.config?.displayName
                ]
                    .map((value) => String(value || '').trim())
                    .find((value) => value.length > 0) || '';
            labels.push(label || null);
        }
        if (type === 'end') break;
        const nextEdges = outgoing.get(currentId) || [];
        const nextId = nextEdges[0]?.targetNodeId ? String(nextEdges[0].targetNodeId) : '';
        if (!nextId) break;
        currentId = nextId;
    }
    return labels;
};

const extractLinearTaskNodeDescriptors = (graphJson) => {
    const normalized = normalizeGraphJson(graphJson);
    if (!normalized) return [];
    const nodes = Array.isArray(normalized.nodes) ? normalized.nodes : [];
    const edges = Array.isArray(normalized.edges) ? normalized.edges : [];
    if (!nodes.length || !edges.length) return [];
    const nodeMap = new Map(nodes.map((n) => [String(n.id), n]));
    const outgoing = new Map();
    for (const edge of edges) {
        const sourceNodeId = String(edge?.sourceNodeId || '');
        if (!sourceNodeId) continue;
        if (!outgoing.has(sourceNodeId)) outgoing.set(sourceNodeId, []);
        outgoing.get(sourceNodeId).push(edge);
    }
    const startNode = nodes.find((n) => String(n?.type || '').toLowerCase() === 'start');
    if (!startNode?.id) return [];
    const descriptors = [];
    const visited = new Set();
    let currentId = String(startNode.id);
    let guard = 0;
    while (currentId && guard < 200) {
        guard += 1;
        if (visited.has(currentId)) break;
        visited.add(currentId);
        const node = nodeMap.get(currentId);
        if (!node) break;
        const type = String(node.type || '').toLowerCase();
        if (type === 'user_task' || type === 'role_task' || type === 'supervisor_task') {
            const label =
                [
                    node.label,
                    node.nodeLabel,
                    node.title,
                    node.name,
                    node.data?.label,
                    node.data?.nodeLabel,
                    node.data?.title,
                    node.data?.name
                ]
                    .map((value) => String(value || '').trim())
                    .find((value) => value.length > 0) || '';
            descriptors.push({ type, label: label || null });
        }
        if (type === 'end') break;
        const nextEdges = outgoing.get(currentId) || [];
        const nextId = nextEdges[0]?.targetNodeId ? String(nextEdges[0].targetNodeId) : '';
        if (!nextId) break;
        currentId = nextId;
    }
    return descriptors;
};

const toGroupedTriState = (tasks) => {
    const tri = (Array.isArray(tasks) ? tasks : []).map((t) => toTriState(t?.status));
    if (tri.some((s) => s === 'rejected')) return 'rejected';
    if (tri.some((s) => s === 'pending')) return 'pending';
    return 'approved';
};

const parsePositiveInt = (value) => {
    const num = Number.parseInt(String(value || ''), 10);
    return Number.isFinite(num) && num > 0 ? num : null;
};

const parseJsonObject = (value) => {
    if (!value) return {};
    if (typeof value === 'object' && !Array.isArray(value)) return value;
    try {
        const parsed = JSON.parse(value);
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
        return {};
    }
};

const parseRoleIds = (rawRoleIds) => {
    if (rawRoleIds == null) return [];
    let parsed = rawRoleIds;
    if (typeof parsed === 'string') {
        const trimmed = parsed.trim();
        if (!trimmed) return [];
        try {
            parsed = JSON.parse(trimmed);
        } catch {
            return [];
        }
    }
    if (typeof parsed === 'number') return [parsed];
    if (!Array.isArray(parsed)) return [];
    return parsed
        .map((v) => Number(v))
        .filter((v) => Number.isFinite(v) && v > 0);
};

const buildRoleMemberInfoMap = async (roleKeys, tenantId = null) => {
    const keys = Array.from(new Set((roleKeys || []).map((x) => String(x || '').trim()).filter(Boolean)));
    const out = new Map();
    if (!keys.length) return out;
    const tid = requireTenantId(tenantId, 'buildRoleMemberInfoMap');

    const roles = await prisma.roles.findMany({
        where: { name: { in: keys }, tenant_id: tid },
        select: { id: true, name: true }
    });
    if (!roles.length) return out;

    const roleIdToName = new Map(
        roles
            .map((r) => [Number(r.id), String(r.name)])
            .filter(([id]) => Number.isFinite(id))
    );
    const users = await prisma.users.findMany({
        where: { tenant_id: tid },
        select: { name: true, avatar_url: true, role_ids: true }
    });
    const buckets = new Map();
    for (const user of users) {
        const userName = String(user?.name || '').trim();
        if (!userName) continue;
        const ids = parseRoleIds(user?.role_ids);
        for (const rid of ids) {
            const roleName = roleIdToName.get(rid);
            if (!roleName) continue;
            if (!buckets.has(roleName)) buckets.set(roleName, []);
            buckets.get(roleName).push({
                name: userName,
                avatarUrl: user?.avatar_url || null
            });
        }
    }
    for (const roleName of keys) {
        const members = Array.isArray(buckets.get(roleName)) ? buckets.get(roleName) : [];
        const uniqueMembers = [];
        const seen = new Set();
        for (const member of members) {
            const k = String(member?.name || '').trim();
            if (!k || seen.has(k)) continue;
            seen.add(k);
            uniqueMembers.push(member);
        }
        out.set(roleName, {
            names: uniqueMembers.map((m) => m.name).join(', '),
            avatarUrl: uniqueMembers.find((m) => m.avatarUrl)?.avatarUrl || null
        });
    }
    return out;
};

const expandRoleLookupKeys = (roleName) => {
    const raw = String(roleName || '').trim();
    if (!raw) return [];
    const key = raw.toLowerCase();
    const keys = new Set([raw]);
    if (key === 'accountant' || key === 'finance' || raw === '财务') {
        keys.add('Accountant');
        keys.add('accountant');
        keys.add('Finance');
        keys.add('finance');
        keys.add('财务');
    }
    if (key === 'admin' || raw === '管理员') {
        keys.add('Admin');
        keys.add('admin');
        keys.add('管理员');
    }
    return [...keys];
};

const resolveRoleMemberNames = (roleMemberInfoMap, roleName) => {
    const candidates = expandRoleLookupKeys(roleName);
    for (const candidate of candidates) {
        const names = roleMemberInfoMap.get(candidate)?.names;
        if (names) return names;
    }
    return null;
};

const resolveRoleMemberAvatarUrl = (roleMemberInfoMap, roleName) => {
    const candidates = expandRoleLookupKeys(roleName);
    for (const candidate of candidates) {
        const avatarUrl = roleMemberInfoMap.get(candidate)?.avatarUrl;
        if (avatarUrl) return avatarUrl;
    }
    return null;
};

const resolveAclScope = (primaryRole, roles) => {
    void primaryRole;
    void roles;
    return 'self_only';
};

const getManagedUserIds = async (userId, tenantId = null) => {
    const uid = Number(userId);
    if (!Number.isFinite(uid) || uid <= 0) return [];
    const t = requireTenantId(tenantId, 'getManagedUserIds');
    const teamWhere = {
        AND: [
            { manager_id: uid },
            { OR: [{ tenant_id: t }, { tenant_id: null }] }
        ]
    };
    const managedTeams = await prisma.teams.findMany({
        where: teamWhere,
        select: { id: true }
    });
    const teamIds = managedTeams.map((t) => Number(t.id)).filter((id) => Number.isFinite(id));
    const members = await prisma.users.findMany({
        where: {
            OR: [
                { manager_id: uid },
                { line_manager_user_id: uid },
                ...(teamIds.length > 0 ? [{ team_id: { in: teamIds } }] : [])
            ]
        },
        select: { id: true }
    });
    return members
        .map((m) => Number(m.id))
        .filter((id) => Number.isFinite(id) && id > 0 && id !== uid);
};

/**
 * 病假详情：申请人、主管链、审批链参与者、或当前步可审批人可见。
 */
const canAccessSickLeaveRecord = async ({ uid, aclScope, row, tenantId = null }) => {
    if (!row) return false;
    if (aclScope === 'admin') return true;
    const sickLeaveId = String(row.id);
    const empId = Number(row.employee_id);
    if (empId === uid) return true;
    if (aclScope === 'manager_members') {
        const managedUserIds = await getManagedUserIds(uid, tenantId);
        if (managedUserIds.includes(empId)) return true;
    }
    const participated = await prisma.approval_tasks.findFirst({
        where: {
            instance: { is: { domain_type: 'sick_leave', domain_id: sickLeaveId } },
            OR: [{ assignee_user_id: uid }, { actions: { some: { actor_user_id: uid } } }]
        },
        select: { id: true }
    });
    if (participated) return true;

    const pendingTasks = await prisma.approval_tasks.findMany({
        where: {
            status: 'PENDING',
            instance: { is: { domain_type: 'sick_leave', domain_id: sickLeaveId, status: 'RUNNING' } }
        },
        orderBy: { step_no: 'asc' },
        take: 1
    });
    const task = pendingTasks[0];
    if (!task) return false;
    const userRoleNames = await getUserRoleNames(uid);
    return canAuthorizePendingStep(
        { approver_id: task.assignee_user_id, approver_role: task.assignee_role },
        uid,
        userRoleNames
    );
};

const getProcessedExpenseReportIds = async (userId, tenantId = null) => {
    const uid = Number(userId);
    if (!Number.isFinite(uid) || uid <= 0) return [];
    const tid = requireTenantId(tenantId, 'getProcessedExpenseReportIds');
    const rows = await prisma.audit_logs.findMany({
        where: {
            user_id: String(uid),
            entity_type: 'ExpenseReport',
            action: { in: ['APPROVE', 'REJECT'] },
            tenant_id: tid
        },
        select: { entity_id: true }
    });
    return Array.from(new Set(
        rows
            .map((row) => Number.parseInt(String(row.entity_id || ''), 10))
            .filter((id) => Number.isFinite(id) && id > 0)
    ));
};

export const listApprovalCenterRecords = async ({ userId, role, roles, tenantId = null }) => {
    const safeTenantId = requireTenantId(tenantId, 'approvalCenter.service.listApprovalCenterRecords');
    const uid = Number(userId);
    if (!Number.isFinite(uid) || uid <= 0) {
        const error = new Error('Unauthorized');
        error.statusCode = 401;
        throw error;
    }

    const parsedRoles = parseRolesHeader(roles);
    const aclScope = resolveAclScope(role, parsedRoles);
    const tenantFilter = { tenant_id: safeTenantId };

    let expenseWhere = {};
    let leaveRows = [];
    let paymentRows = [];

    if (aclScope === 'self_only') {
        expenseWhere = { user_id: uid, ...tenantFilter };
        leaveRows = await prisma.leave_requests.findMany({
            where: { user_id: uid, ...tenantFilter },
            orderBy: { created_at: 'desc' },
            include: { user: { select: { name: true, avatar_url: true } } }
        });
        paymentRows = await prisma.$queryRaw`
            SELECT a.id, a.user_id AS requested_by, a.created_at, a.updated_at, a.status,
                   requester.name AS creator_name, requester.avatar_url
            FROM employee_loan_advances a
            LEFT JOIN users requester ON requester.id = a.user_id
            WHERE a.user_id = ${uid}
              AND a.tenant_id = ${safeTenantId}
            ORDER BY a.created_at DESC
        `;
    } else if (aclScope === 'manager_members') {
        const managedUserIds = await getManagedUserIds(uid, tenantId);
        if (managedUserIds.length === 0) return [];
        expenseWhere = { user_id: { in: managedUserIds }, ...tenantFilter };
        leaveRows = await prisma.leave_requests.findMany({
            where: { user_id: { in: managedUserIds }, ...tenantFilter },
            orderBy: { created_at: 'desc' },
            include: { user: { select: { name: true, avatar_url: true } } }
        });
        paymentRows = await prisma.$queryRaw`
            SELECT a.id, a.user_id AS requested_by, a.created_at, a.updated_at, a.status,
                   requester.name AS creator_name, requester.avatar_url
            FROM employee_loan_advances a
            LEFT JOIN users requester ON requester.id = a.user_id
            WHERE a.user_id IN (${Prisma.join(managedUserIds)})
              AND a.tenant_id = ${safeTenantId}
            ORDER BY a.created_at DESC
        `;
    } else if (aclScope === 'processed_only') {
        const processedExpenseIds = await getProcessedExpenseReportIds(uid, tenantId);
        expenseWhere = processedExpenseIds.length > 0 ? { id: { in: processedExpenseIds }, tenant_id: safeTenantId } : { id: { in: [] }, tenant_id: safeTenantId };
        leaveRows = await prisma.leave_requests.findMany({
            where: {
                approvals: {
                    some: {
                        approver_id: uid
                    }
                },
                tenant_id: safeTenantId
            },
            orderBy: { created_at: 'desc' },
            include: { user: { select: { name: true, avatar_url: true } } }
        });
        paymentRows = await prisma.$queryRaw`
            SELECT DISTINCT a.id, a.user_id AS requested_by, a.created_at, a.updated_at, a.status,
                   requester.name AS creator_name, requester.avatar_url
            FROM employee_loan_advances a
            LEFT JOIN users requester ON requester.id = a.user_id
            INNER JOIN employee_loan_advance_approvals aa
              ON aa.advance_id = a.id AND aa.approver_id = ${uid} AND aa.status = 'Approved'
            WHERE a.tenant_id = ${safeTenantId}
            ORDER BY a.created_at DESC
        `;
    } else {
        expenseWhere = { tenant_id: safeTenantId };
        leaveRows = await prisma.leave_requests.findMany({
            where: { tenant_id: safeTenantId },
            orderBy: { created_at: 'desc' },
            include: { user: { select: { name: true, avatar_url: true } } }
        });
        paymentRows = await prisma.$queryRaw`
            SELECT a.id, a.user_id AS requested_by, a.created_at, a.updated_at, a.status,
                   requester.name AS creator_name, requester.avatar_url
            FROM employee_loan_advances a
            LEFT JOIN users requester ON requester.id = a.user_id
            WHERE a.tenant_id = ${safeTenantId}
            ORDER BY a.created_at DESC
        `;
    }

    const expenseReports = await prisma.expense_reports.findMany({
        where: expenseWhere,
        include: {
            users_expense_reports_user_idTousers: { select: { name: true, avatar_url: true } }
        },
        orderBy: { created_at: 'desc' }
    });

    const kernelExpenseRunning = await prisma.approval_instances.findMany({
        where: { domain_type: FLOW_KEYS.EXPENSE, status: 'RUNNING', tenant_id: safeTenantId },
        select: { domain_id: true }
    });
    const kernelExpenseIdSet = new Set(
        kernelExpenseRunning
            .map((r) => Number.parseInt(String(r.domain_id || ''), 10))
            .filter((n) => Number.isFinite(n) && n > 0)
    );
    const expenseReportsDeduped = expenseReports.filter((r) => !kernelExpenseIdSet.has(Number(r.id)));

    const expenseRows = expenseReportsDeduped.map((report) => {
        const status = mapStatusToApprovalCenterStatus(report.status);
        return {
            id: buildAggregatedListRowId(AGGREGATED_LIST_ID_PREFIX.EXPENSE, report.id),
            workflowId: String(report.id),
            workflowType: 'expense',
            createdDate: formatDateTime(report.created_at),
            pendingDate: status === 'pending' ? formatDateTime(report.updated_at || report.created_at) : null,
            creator: report.users_expense_reports_user_idTousers?.name || `User ${report.user_id}`,
            creatorAvatarUrl: report.users_expense_reports_user_idTousers?.avatar_url || null,
            status
        };
    });

    const leaveMappedRows = (Array.isArray(leaveRows) ? leaveRows : []).map((row) => {
        const status = mapStatusToApprovalCenterStatus(row.status);
        return {
            id: buildAggregatedListRowId(AGGREGATED_LIST_ID_PREFIX.LEAVE, row.id),
            workflowId: String(row.id),
            workflowType: 'leave',
            createdDate: formatDateTime(row.created_at),
            pendingDate: status === 'pending' ? formatDateTime(row.updated_at || row.created_at) : null,
            creator: row.user?.name || `User ${row.user_id}`,
            creatorAvatarUrl: row.user?.avatar_url || null,
            status
        };
    });

    const kernelLoanRunning = await prisma.approval_instances.findMany({
        where: { domain_type: FLOW_KEYS.LOAN_ADVANCE, status: 'RUNNING', tenant_id: safeTenantId },
        select: { domain_id: true }
    });
    const kernelLoanIdSet = new Set(
        kernelLoanRunning
            .map((r) => Number.parseInt(String(r.domain_id || ''), 10))
            .filter((n) => Number.isFinite(n) && n > 0)
    );
    const paymentRowsDeduped = (Array.isArray(paymentRows) ? paymentRows : []).filter(
        (row) => !kernelLoanIdSet.has(Number(row.id))
    );

    const paymentMappedRows = paymentRowsDeduped.map((row) => {
        const status = mapStatusToApprovalCenterStatus(row.status);
        return {
            id: buildAggregatedListRowId(AGGREGATED_LIST_ID_PREFIX.PAYMENT, row.id),
            workflowId: String(row.id),
            workflowType: 'payment',
            createdDate: formatDateTime(row.created_at),
            pendingDate: status === 'pending' ? formatDateTime(row.updated_at || row.created_at) : null,
            creator: row.creator_name || `User ${row.requested_by}`,
            creatorAvatarUrl: row.avatar_url || null,
            status
        };
    });

    return [...expenseRows, ...leaveMappedRows, ...paymentMappedRows].sort((a, b) => {
        const aTime = a.createdDate ? new Date(a.createdDate).getTime() : 0;
        const bTime = b.createdDate ? new Date(b.createdDate).getTime() : 0;
        return bTime - aTime;
    });
};

const canAccessExpenseRecord = async ({ uid, aclScope, report, tenantId = null }) => {
    if (!report) return false;
    if (aclScope === 'admin') return true;
    if (aclScope === 'self_only') return Number(report.user_id) === uid;
    if (aclScope === 'manager_members') {
        const managedUserIds = await getManagedUserIds(uid, tenantId);
        return managedUserIds.includes(Number(report.user_id));
    }
    const tid = requireTenantId(tenantId, 'canAccessExpenseRecord');
    const hit = await prisma.audit_logs.findFirst({
        where: {
            user_id: String(uid),
            entity_type: 'ExpenseReport',
            entity_id: String(report.id),
            action: { in: ['APPROVE', 'REJECT'] },
            tenant_id: tid
        },
        select: { id: true }
    });
    return Boolean(hit);
};

const canAccessLeaveRecord = async ({ uid, aclScope, row, tenantId = null }) => {
    if (!row) return false;
    if (aclScope === 'admin') return true;
    if (aclScope === 'self_only') return Number(row.user_id) === uid;
    if (aclScope === 'manager_members') {
        const managedUserIds = await getManagedUserIds(uid, tenantId);
        return managedUserIds.includes(Number(row.user_id));
    }
    if (aclScope === 'processed_only') {
        const requestId = row?.id != null ? String(row.id) : null;
        if (!requestId) return false;
        const tid = requireTenantId(tenantId, 'canAccessLeaveRecord');
        const hit = await prisma.approval_tasks.findFirst({
            where: {
                tenant_id: tid,
                instance: { is: { domain_type: 'leave', domain_id: requestId, tenant_id: tid } },
                OR: [
                    { assignee_user_id: uid },
                    { actions: { some: { actor_user_id: uid } } }
                ]
            },
            select: { id: true }
        });
        return Boolean(hit);
    }
    return false;
};

const canAccessPaymentRecord = async ({ uid, aclScope, row, tenantId = null }) => {
    if (!row) return false;
    if (aclScope === 'admin') return true;
    const applicantId = Number(row.requested_by ?? row.user_id);
    if (aclScope === 'self_only') return applicantId === uid;
    if (aclScope === 'manager_members') {
        const managedUserIds = await getManagedUserIds(uid, tenantId);
        return managedUserIds.includes(applicantId);
    }
    const advanceId = parsePositiveInt(row.id);
    if (!advanceId) return false;
    const tid = requireTenantId(tenantId, 'canAccessPaymentRecord');

    /** Mirror row: pending step uses status Pending; previously we only allowed Approved, which blocked current approvers. */
    const mirrorHit = await prisma.employee_loan_advance_approvals.findFirst({
        where: {
            advance_id: advanceId,
            approver_id: uid,
            status: { in: ['Pending', 'Approved'] },
            tenant_id: tid
        },
        select: { id: true }
    });
    if (mirrorHit) return true;

    const userRoleNames = await getUserRoleNames(uid);
    const pendingOrdered = await prisma.approval_tasks.findMany({
        where: {
            tenant_id: tid,
            instance: {
                is: {
                    domain_type: FLOW_KEYS.LOAN_ADVANCE,
                    domain_id: String(advanceId),
                    status: 'RUNNING',
                    tenant_id: tid
                }
            },
            status: 'PENDING'
        },
        orderBy: { step_no: 'asc' },
        take: 1
    });
    const current = pendingOrdered[0];
    if (
        current &&
        canAuthorizePendingStep(
            { approver_id: current.assignee_user_id, approver_role: current.assignee_role },
            uid,
            userRoleNames
        )
    ) {
        return true;
    }

    const participated = await prisma.approval_tasks.findFirst({
        where: {
            tenant_id: tid,
            instance: { is: { domain_type: FLOW_KEYS.LOAN_ADVANCE, domain_id: String(advanceId), tenant_id: tid } },
            OR: [{ assignee_user_id: uid }, { actions: { some: { actor_user_id: uid } } }]
        },
        select: { id: true }
    });
    return Boolean(participated);
};

export const getApprovalCenterRecordDetail = async ({
    userId,
    role,
    roles,
    workflowType,
    workflowId,
    hasApprovalCenterReadAccess = false,
    tenantId = null
}) => {
    const safeTenantId = requireTenantId(tenantId, 'approvalCenter.service.getApprovalCenterRecordDetail');
    const uid = Number(userId);
    if (!Number.isFinite(uid) || uid <= 0) {
        const error = new Error('Unauthorized');
        error.statusCode = 401;
        throw error;
    }
    const parsedRoles = parseRolesHeader(roles);
    const aclScope = resolveAclScope(role, parsedRoles);
    const wfKey = normalizeInboundWorkflowType(workflowType);

    if (wfKey === 'expense') {
        const reportId = parsePositiveInt(workflowId);
        if (!reportId) {
            const error = new Error('Invalid workflow id');
            error.statusCode = 400;
            throw error;
        }
        const report = await prisma.expense_reports.findFirst({
            where: { id: reportId, tenant_id: safeTenantId },
            include: {
                users_expense_reports_user_idTousers: { select: { name: true, avatar_url: true } }
            }
        });
        if (!report) {
            const error = new Error('Record not found');
            error.statusCode = 404;
            throw error;
        }
        const allowed = await canAccessExpenseRecord({ uid, aclScope, report, tenantId });
        if (!hasApprovalCenterReadAccess && !allowed) {
            const error = new Error('Forbidden');
            error.statusCode = 403;
            throw error;
        }
        const status = mapStatusToApprovalCenterStatus(report.status);
        let currentApproverName = '';
        if (report.current_approver_id) {
            const approver = await prisma.users.findUnique({
                where: { id: Number(report.current_approver_id), tenant_id: safeTenantId },
                select: { name: true }
            });
            currentApproverName = approver?.name || '';
        }
        let decisionMakerName = '';
        const latestDecision = await prisma.audit_logs.findFirst({
            where: {
                entity_type: 'ExpenseReport',
                entity_id: String(report.id),
                action: { in: ['APPROVE', 'REJECT'] },
                tenant_id: safeTenantId
            },
            orderBy: { created_at: 'desc' },
            select: { user_id: true }
        });
        if (latestDecision?.user_id) {
            const decisionMaker = await prisma.users.findUnique({
                where: { id: Number(latestDecision.user_id), tenant_id: safeTenantId },
                select: { name: true }
            });
            decisionMakerName = decisionMaker?.name || '';
        }
        const expenseKernelInst = await prisma.approval_instances.findUnique({
            where: {
                domain_type_domain_id: { domain_type: FLOW_KEYS.EXPENSE, domain_id: String(reportId) },
                tenant_id: safeTenantId
            },
            include: {
                definition_version: { select: { graph_json: true } },
                tasks: {
                    orderBy: { step_no: 'asc' },
                    include: { assignee: { select: { name: true, avatar_url: true } } }
                }
            }
        });
        const submittedMemberName = report.users_expense_reports_user_idTousers?.name || `User ${report.user_id}`;
        const roleMemberInfoMap = await buildRoleMemberInfoMap(
            (expenseKernelInst?.tasks || []).map((t) => t.assignee_role),
            tenantId
        );
        const taskAssigneeNames = (expenseKernelInst?.tasks || [])
            .map((t) => {
                const roleKey = t.assignee_role ? String(t.assignee_role).trim() : '';
                return t.assignee?.name || (roleKey ? resolveRoleMemberNames(roleMemberInfoMap, roleKey) : null) || null;
            })
            .filter(Boolean);
        const reviewMemberName = currentApproverName || taskAssigneeNames[0] || decisionMakerName || '-';
        const finalMemberName = decisionMakerName || taskAssigneeNames[taskAssigneeNames.length - 1] || currentApproverName || '-';
        let approvalSteps = [];
        if (expenseKernelInst && expenseKernelInst.tasks.length > 0) {
            const activeExpenseVersion =
                expenseKernelInst.definition_version?.graph_json
                    ? null
                    : await getActiveVersionByFlowKey(FLOW_KEYS.EXPENSE, safeTenantId);
            const expenseGraphJson =
                expenseKernelInst.definition_version?.graph_json || activeExpenseVersion?.graph_json || null;
            const bpmNodeMap = parseBpmNodesFromGraphJson(expenseGraphJson);
            const fallbackExpenseLabels = extractLinearTaskNodeLabels(expenseGraphJson);
            const groupedTasks = [];
            for (const task of expenseKernelInst.tasks) {
                const nodeId = resolveTaskNodeId(task.step_key, bpmNodeMap);
                const last = groupedTasks[groupedTasks.length - 1];
                if (last && last.nodeId === nodeId) {
                    last.tasks.push(task);
                } else {
                    groupedTasks.push({ nodeId, tasks: [task] });
                }
            }
            const tri = ['approved', ...groupedTasks.map((g) => toGroupedTriState(g.tasks))];
            const states = computeLinearApprovalStepStates(tri);
            approvalSteps = [
                {
                    key: 'submit',
                    label: 'Submitted',
                    assigneeName: submittedMemberName,
                    assigneeAvatarUrl: report.users_expense_reports_user_idTousers?.avatar_url || null,
                    state: states[0]
                },
                ...groupedTasks.map((group, i) => {
                    const firstTask = group.tasks[0];
                    const nodeMeta = bpmNodeMap.get(group.nodeId);
                    const roleKey = firstTask?.assignee_role ? String(firstTask.assignee_role).trim() : '';
                    const nodeLabelFromMeta =
                        [
                            nodeMeta?.label,
                            nodeMeta?.nodeLabel,
                            nodeMeta?.title,
                            nodeMeta?.name,
                            nodeMeta?.data?.label,
                            nodeMeta?.data?.nodeLabel,
                            nodeMeta?.data?.title,
                            nodeMeta?.data?.name
                        ]
                            .map((value) => String(value || '').trim())
                            .find((value) => value.length > 0) || '';
                    const supervisorAssignees = group.tasks
                        .map((t) => t.assignee?.name)
                        .filter((name) => Boolean(name && String(name).trim()));
                    const uniqueSupervisorAssignees = Array.from(new Set(supervisorAssignees));
                    return {
                        key: group.nodeId || firstTask?.step_key || `step-${firstTask?.step_no ?? i + 1}`,
                        label:
                            nodeLabelFromMeta ||
                            fallbackExpenseLabels[i] ||
                            roleKey ||
                            (nodeMeta?.type === 'supervisor_task'
                                ? 'Supervisor Chain'
                                : `Approval ${firstTask?.step_no ?? i + 1}`),
                        assigneeName:
                            (nodeMeta?.type === 'supervisor_task'
                                ? uniqueSupervisorAssignees.join(', ')
                                : firstTask?.assignee?.name) ||
                            (roleKey ? resolveRoleMemberNames(roleMemberInfoMap, roleKey) : null) ||
                            null,
                        assigneeAvatarUrl:
                            firstTask?.assignee?.avatar_url ||
                            (roleKey ? resolveRoleMemberAvatarUrl(roleMemberInfoMap, roleKey) : null) ||
                            null,
                        state: states[i + 1]
                    };
                })
            ];
        }
        const userRoleNamesExpense = await getUserRoleNames(uid);
        const canPostApprovalActions = computeCanPostActionsFromKernelInstance(
            expenseKernelInst,
            uid,
            userRoleNamesExpense
        );
        return {
            workflowType: 'expense',
            workflowId: String(report.id),
            title: report.title || '',
            description: report.description || '',
            totalAmount: Number(report.total_amount || 0),
            currency: report.currency || 'CNY',
            approvalStage: report.approval_stage || '',
            rejectionReason: report.rejection_reason || '',
            createdDate: formatDateTime(report.created_at),
            pendingDate: status === 'pending' ? formatDateTime(report.updated_at || report.created_at) : null,
            creator: submittedMemberName,
            creatorAvatarUrl: report.users_expense_reports_user_idTousers?.avatar_url || null,
            status,
            submittedMemberName,
            reviewMemberName,
            finalMemberName,
            approvalSteps,
            canPostApprovalActions
        };
    }

    if (wfKey === 'leave') {
        const lr = await prisma.leave_requests.findUnique({
            where: { id: String(workflowId), tenant_id: safeTenantId },
            include: {
                user: { select: { name: true, avatar_url: true } },
                leave_type: { select: { name: true } }
            }
        });
        if (!lr) {
            const error = new Error('Record not found');
            error.statusCode = 404;
            throw error;
        }
        const row = {
            id: lr.id,
            user_id: lr.user_id,
            status: lr.status,
            created_at: lr.created_at,
            updated_at: lr.updated_at
        };
        const allowed = await canAccessLeaveRecord({ uid, aclScope, row, tenantId });
        if (!hasApprovalCenterReadAccess && !allowed) {
            const error = new Error('Forbidden');
            error.statusCode = 403;
            throw error;
        }
        const status = mapStatusToApprovalCenterStatus(lr.status);
        const submittedMemberName = lr.user?.name || `User ${lr.user_id}`;
        const approvalInst = await prisma.approval_instances.findUnique({
            where: {
                domain_type_domain_id: { domain_type: 'leave', domain_id: String(lr.id) },
                tenant_id: safeTenantId
            },
            include: {
                definition_version: { select: { graph_json: true } },
                tasks: {
                    orderBy: { step_no: 'asc' },
                    include: { assignee: { select: { name: true } } }
                }
            }
        });
        let approvalSteps;
        if (approvalInst && approvalInst.tasks.length > 0) {
            const activeLeaveVersion =
                approvalInst.definition_version?.graph_json
                    ? null
                    : await getActiveVersionByFlowKey(FLOW_KEYS.LEAVE, safeTenantId);
            const leaveGraphJson =
                approvalInst.definition_version?.graph_json || activeLeaveVersion?.graph_json || null;
            const bpmNodeMap = parseBpmNodesFromGraphJson(leaveGraphJson);
            const fallbackLeaveLabels = extractLinearTaskNodeLabels(leaveGraphJson);
            const fallbackLeaveNodes = extractLinearTaskNodeDescriptors(leaveGraphJson);
            const leaveSupervisorTaskLabel =
                fallbackLeaveNodes.find((node) => node.type === 'supervisor_task' && node.label)?.label || null;
            const tri = ['approved', ...approvalInst.tasks.map((t) => toTriState(t.status))];
            const states = computeLinearApprovalStepStates(tri);
            approvalSteps = [
                { key: 'submit', label: 'Submitted', assigneeName: submittedMemberName, state: states[0] },
                ...approvalInst.tasks.map((t, i) => {
                    const roleKey = t.assignee_role ? String(t.assignee_role).trim() : '';
                    const resolvedNodeLabel = resolveTaskNodeLabel(t, bpmNodeMap, '');
                    const normalizedResolvedNodeLabel = String(resolvedNodeLabel || '').trim();
                    const looksGenericFallback = /^Approval\s+\d+$/i.test(normalizedResolvedNodeLabel);
                    const label =
                        normalizedResolvedNodeLabel && !looksGenericFallback
                            ? normalizedResolvedNodeLabel
                            : !roleKey && leaveSupervisorTaskLabel
                              ? leaveSupervisorTaskLabel
                              : roleKey ||
                                fallbackLeaveLabels[i] ||
                                fallbackLeaveLabels[0] ||
                                `Approval ${t.step_no}`;
                    return {
                        key: t.step_key || `step-${t.step_no}`,
                        label,
                        assigneeName: t.assignee?.name || null,
                        state: states[i + 1]
                    };
                })
            ];
        } else {
            const overall = status;
            approvalSteps = [
                { key: 'submit', label: 'Submitted', assigneeName: submittedMemberName, state: 'done' },
                {
                    key: 'approval',
                    label: 'Approval',
                    assigneeName: null,
                    state: overall === 'pending' ? 'current' : overall === 'rejected' ? 'rejected' : 'done'
                }
            ];
        }
        const reviewMemberName = '-';
        const finalMemberName = '-';
        const daysApprox = Number(lr.duration_hours || 0) / 8;
        const userRoleNamesLeave = await getUserRoleNames(uid);
        const canPostApprovalActions = computeCanPostActionsFromKernelInstance(
            approvalInst,
            uid,
            userRoleNamesLeave
        );
        return {
            workflowType: 'leave',
            workflowId: String(lr.id),
            leaveType: lr.leave_type?.name || '',
            startDate: lr.start_time ? lr.start_time.toISOString() : null,
            endDate: lr.end_time ? lr.end_time.toISOString() : null,
            days: Number.isFinite(daysApprox) ? Math.max(1, Math.round(daysApprox * 10) / 10) : 0,
            reason: lr.reason || '',
            reviewComment: '',
            reviewedByName: '',
            reviewedAt: null,
            createdDate: formatDateTime(lr.created_at),
            pendingDate: status === 'pending' ? formatDateTime(lr.updated_at || lr.created_at) : null,
            creator: submittedMemberName,
            creatorAvatarUrl: lr.user?.avatar_url || null,
            status,
            submittedMemberName,
            reviewMemberName,
            finalMemberName,
            approvalSteps,
            canPostApprovalActions
        };
    }

    if (wfKey === 'sick') {
        const { findSickLeaveById } = await import('../hr/hr.repository.js');
        const row = await findSickLeaveById(String(workflowId));
        if (!row) {
            const error = new Error('Record not found');
            error.statusCode = 404;
            throw error;
        }
        const allowed = await canAccessSickLeaveRecord({ uid, aclScope, row, tenantId });
        if (!hasApprovalCenterReadAccess && !allowed) {
            const error = new Error('Forbidden');
            error.statusCode = 403;
            throw error;
        }
        const status = mapStatusToApprovalCenterStatus(row.status);
        const submittedMemberName = row.employee_name || `User ${row.employee_id}`;
        const approvalInst = await prisma.approval_instances.findUnique({
            where: {
                domain_type_domain_id: { domain_type: 'sick_leave', domain_id: String(row.id) },
                tenant_id: safeTenantId
            },
            include: {
                definition_version: { select: { graph_json: true } },
                tasks: {
                    orderBy: { step_no: 'asc' },
                    include: { assignee: { select: { name: true } } }
                }
            }
        });
        let approvalSteps;
        if (approvalInst && approvalInst.tasks.length > 0) {
            const activeSickVersion =
                approvalInst.definition_version?.graph_json
                    ? null
                    : await getActiveVersionByFlowKey(FLOW_KEYS.SICK_LEAVE, safeTenantId);
            const sickGraphJson =
                approvalInst.definition_version?.graph_json || activeSickVersion?.graph_json || null;
            const bpmNodeMap = parseBpmNodesFromGraphJson(sickGraphJson);
            const fallbackSickLabels = extractLinearTaskNodeLabels(sickGraphJson);
            const fallbackSickNodes = extractLinearTaskNodeDescriptors(sickGraphJson);
            const sickSupervisorTaskLabel =
                fallbackSickNodes.find((node) => node.type === 'supervisor_task' && node.label)?.label || null;
            const tri = ['approved', ...approvalInst.tasks.map((t) => toTriState(t.status))];
            const states = computeLinearApprovalStepStates(tri);
            approvalSteps = [
                { key: 'submit', label: 'Submitted', assigneeName: submittedMemberName, state: states[0] },
                ...approvalInst.tasks.map((t, i) => {
                    const roleKey = t.assignee_role ? String(t.assignee_role).trim() : '';
                    const resolvedNodeLabel = resolveTaskNodeLabel(t, bpmNodeMap, '');
                    const normalizedResolvedNodeLabel = String(resolvedNodeLabel || '').trim();
                    const looksGenericFallback = /^Approval\s+\d+$/i.test(normalizedResolvedNodeLabel);
                    const label =
                        normalizedResolvedNodeLabel && !looksGenericFallback
                            ? normalizedResolvedNodeLabel
                            : !roleKey && sickSupervisorTaskLabel
                              ? sickSupervisorTaskLabel
                              : roleKey ||
                                fallbackSickLabels[i] ||
                                fallbackSickLabels[0] ||
                                `Approval ${t.step_no}`;
                    return {
                        key: t.step_key || `step-${t.step_no}`,
                        label,
                        assigneeName: t.assignee?.name || null,
                        state: states[i + 1]
                    };
                })
            ];
        } else {
            const overall = status;
            approvalSteps = [
                { key: 'submit', label: 'Submitted', assigneeName: submittedMemberName, state: 'done' },
                {
                    key: 'approval',
                    label: 'Approval',
                    assigneeName: row.reviewed_by_name || null,
                    state: overall === 'pending' ? 'current' : overall === 'rejected' ? 'rejected' : 'done'
                }
            ];
        }
        const userRoleNamesSick = await getUserRoleNames(uid);
        const canPostApprovalActions = computeCanPostActionsFromKernelInstance(
            approvalInst,
            uid,
            userRoleNamesSick
        );
        return {
            workflowType: 'sick',
            workflowId: String(row.id),
            leaveType: row.leave_type || '',
            startDate: row.start_date ? formatDateTime(row.start_date) : null,
            endDate: row.end_date ? formatDateTime(row.end_date) : null,
            days: Number(row.days || 0),
            reason: row.reason || '',
            reviewComment: row.review_comment || '',
            reviewedByName: row.reviewed_by_name || '',
            reviewedAt: formatDateTime(row.reviewed_at),
            createdDate: formatDateTime(row.created_at),
            pendingDate: status === 'pending' ? formatDateTime(row.updated_at || row.created_at) : null,
            creator: submittedMemberName,
            creatorAvatarUrl: null,
            status,
            submittedMemberName,
            reviewMemberName: row.reviewed_by_name || '-',
            finalMemberName: row.reviewed_by_name || '-',
            approvalSteps,
            canPostApprovalActions
        };
    }

    if (wfKey === 'payment') {
        const rowId = parsePositiveInt(workflowId);
        if (!rowId) {
            const error = new Error('Invalid workflow id');
            error.statusCode = 400;
            throw error;
        }
        const rows = await prisma.$queryRaw`
            SELECT a.id, a.purpose AS product_name, CAST('' AS CHAR) AS description, 1 AS quantity, a.amount AS estimated_price,
                   a.currency, a.status, a.user_id AS requested_by, a.created_at, a.updated_at,
                   a.repayment_note AS repayment_note, a.payee_snapshot AS attachments, CAST(NULL AS CHAR) AS approved_by_name,
                   requester.name AS creator_name, requester.avatar_url AS creator_avatar_url
            FROM employee_loan_advances a
            LEFT JOIN users requester ON requester.id = a.user_id
            WHERE a.id = ${rowId}
              AND a.tenant_id = ${safeTenantId}
            LIMIT 1
        `;
        const row = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
        if (!row) {
            const error = new Error('Record not found');
            error.statusCode = 404;
            throw error;
        }
        const allowed = await canAccessPaymentRecord({ uid, aclScope, row, tenantId });
        if (!hasApprovalCenterReadAccess && !allowed) {
            const error = new Error('Forbidden');
            error.statusCode = 403;
            throw error;
        }
        const approvals = await prisma.$queryRaw`
            SELECT pra.id, pra.advance_id AS request_id, pra.approver_id, pra.approver_role, pra.step_order, pra.status,
                   u.name AS approver_name, u.avatar_url AS approver_avatar_url
            FROM employee_loan_advance_approvals pra
            LEFT JOIN users u ON u.id = pra.approver_id
            WHERE pra.advance_id = ${rowId}
            ORDER BY pra.step_order ASC
        `;
        const status = mapStatusToApprovalCenterStatus(row.status);
        const pendingStep = (Array.isArray(approvals) ? approvals : []).find((s) => String(s.status || '') === 'Pending');
        const filePayload = parseJsonObject(row.attachments);
        const payeeSnap = filePayload && typeof filePayload === 'object' ? filePayload : {};
        const payeeDisplay =
            payeeSnap.displayPayee != null && String(payeeSnap.displayPayee).trim()
                ? String(payeeSnap.displayPayee).trim()
                : payeeSnap.entityName != null && String(payeeSnap.entityName).trim()
                  ? String(payeeSnap.entityName).trim()
                  : '';
        const paymentType = String(payeeSnap.paymentType || 'AdvancedPayment');
        const submittedMemberName = row.creator_name || `User ${row.requested_by}`;
        const approvalList = Array.isArray(approvals) ? approvals : [];
        const activeLoanAdvanceVersionForLegacy =
            await getActiveVersionByFlowKey(FLOW_KEYS.LOAN_ADVANCE, safeTenantId);
        const fallbackLoanAdvanceLabels = extractLinearTaskNodeLabels(activeLoanAdvanceVersionForLegacy?.graph_json || null);
        const tri = ['approved', ...approvalList.map((a) => toTriState(a.status))];
        const loanStates = computeLinearApprovalStepStates(tri);
        let approvalSteps = [
            {
                key: 'submit',
                label: 'Submitted',
                assigneeName: submittedMemberName,
                assigneeAvatarUrl: row.creator_avatar_url || null,
                state: loanStates[0]
            },
            ...approvalList.map((apRow, i) => ({
                key: `approval-${apRow.step_order}`,
                label:
                    fallbackLoanAdvanceLabels[Math.max(0, Number(apRow.step_order || i + 1) - 1)] ||
                    (apRow.approver_role ? String(apRow.approver_role) : `Step ${apRow.step_order}`),
                assigneeName: apRow.approver_name || null,
                assigneeAvatarUrl: apRow.approver_avatar_url || null,
                state: loanStates[i + 1]
            }))
        ];
        const repaymentNote = row.repayment_note != null ? String(row.repayment_note) : '';

        const advanceWithCp = await prisma.employee_loan_advances.findUnique({
            where: { id: rowId, tenant_id: safeTenantId },
            include: {
                counterparty_entities: {
                    select: {
                        id: true,
                        entity_type: true,
                        name: true,
                        remark: true
                    }
                },
                counterparty_accounts: {
                    select: {
                        id: true,
                        account_type: true,
                        bank_name: true,
                        branch_name: true,
                        account_number: true,
                        alipay_logon_id: true,
                        account_holder: true,
                        cnaps_code: true,
                        bank_region: true
                    }
                }
            }
        });
        if (!advanceWithCp?.tenant_id || String(advanceWithCp.tenant_id) !== String(safeTenantId)) {
            const error = new Error('Record not found');
            error.statusCode = 404;
            throw error;
        }
        const ent = advanceWithCp?.counterparty_entities;
        const acc = advanceWithCp?.counterparty_accounts;
        const counterpartyDetail = {
            entityId: ent?.id != null ? String(ent.id) : payeeSnap.counterpartyEntityId ?? null,
            entityName: ent?.name ?? payeeSnap.entityName ?? null,
            entityType: ent?.entity_type ?? null,
            entityRemark: ent?.remark != null && String(ent.remark).trim() !== '' ? String(ent.remark) : null,
            accountId: acc?.id != null ? String(acc.id) : payeeSnap.counterpartyAccountId ?? null,
            accountType: acc?.account_type ?? payeeSnap.accountType ?? null,
            bankName: acc?.bank_name ?? null,
            branchName: acc?.branch_name ?? null,
            accountNumber:
                acc?.account_type === 'BANK' && acc.account_number != null && String(acc.account_number).trim() !== ''
                    ? String(acc.account_number)
                    : null,
            alipayLogonId:
                acc?.account_type === 'ALIPAY' &&
                acc.alipay_logon_id != null &&
                String(acc.alipay_logon_id).trim() !== ''
                    ? String(acc.alipay_logon_id)
                    : null,
            accountHolder: acc?.account_holder ?? null,
            cnapsCode: acc?.cnaps_code ?? null,
            bankRegion: acc?.bank_region ?? null,
            displayPayeeLine:
                payeeSnap.displayPayee != null && String(payeeSnap.displayPayee).trim()
                    ? String(payeeSnap.displayPayee).trim()
                    : payeeDisplay || null,
            snapshotFields: Object.entries(payeeSnap || {})
                .filter(([, v]) => v != null && typeof v !== 'object' && String(v).trim() !== '')
                .filter(([k]) => !['entityName', 'counterpartyEntityId', 'counterpartyAccountId', 'accountType', 'displayPayee'].includes(k))
                .map(([k, v]) => ({ key: k, value: String(v) }))
        };

        const paymentKernelInst = await prisma.approval_instances.findUnique({
            where: {
                domain_type_domain_id: { domain_type: FLOW_KEYS.LOAN_ADVANCE, domain_id: String(rowId) },
                tenant_id: safeTenantId
            },
            include: {
                definition_version: { select: { graph_json: true } },
                tasks: {
                    orderBy: { step_no: 'asc' },
                    include: {
                        assignee: { select: { name: true, avatar_url: true } },
                        actions: {
                            orderBy: { created_at: 'asc' },
                            include: { actor: { select: { name: true } } }
                        }
                    }
                }
            }
        });
        const paymentRoleMemberInfoMap = await buildRoleMemberInfoMap(
            (paymentKernelInst?.tasks || []).flatMap((t) => expandRoleLookupKeys(t.assignee_role)),
            tenantId
        );
        if (paymentKernelInst && paymentKernelInst.tasks.length > 0) {
            const activeLoanAdvanceVersion =
                paymentKernelInst.definition_version?.graph_json
                    ? null
                    : await getActiveVersionByFlowKey(FLOW_KEYS.LOAN_ADVANCE, safeTenantId);
            const paymentGraphJson =
                paymentKernelInst.definition_version?.graph_json || activeLoanAdvanceVersion?.graph_json || null;
            const paymentBpmNodeMap = parseBpmNodesFromGraphJson(paymentGraphJson);
            const fallbackPaymentLabels = extractLinearTaskNodeLabels(paymentGraphJson);
            const fallbackPaymentNodes = extractLinearTaskNodeDescriptors(paymentGraphJson);
            const supervisorTaskLabel =
                fallbackPaymentNodes.find((node) => node.type === 'supervisor_task' && node.label)?.label || null;
            const kernelTri = ['approved', ...paymentKernelInst.tasks.map((t) => toTriState(t.status))];
            const kernelStates = computeLinearApprovalStepStates(kernelTri);
            approvalSteps = [
                {
                    key: 'submit',
                    label: 'Submitted',
                    assigneeName: submittedMemberName,
                    assigneeAvatarUrl: row.creator_avatar_url || null,
                    state: kernelStates[0]
                },
                ...paymentKernelInst.tasks.map((t, i) => {
                    const roleKey = t.assignee_role ? String(t.assignee_role).trim() : '';
                    const latestAction = Array.isArray(t.actions) && t.actions.length > 0 ? t.actions[t.actions.length - 1] : null;
                    const actionActorName =
                        latestAction?.actor?.name != null && String(latestAction.actor.name).trim() !== ''
                            ? String(latestAction.actor.name).trim()
                            : null;
                    const roleMemberNames = roleKey ? resolveRoleMemberNames(paymentRoleMemberInfoMap, roleKey) : null;
                    const roleMemberAvatarUrl = roleKey
                        ? resolveRoleMemberAvatarUrl(paymentRoleMemberInfoMap, roleKey)
                        : null;
                    const resolvedNodeLabel = resolveTaskNodeLabel(t, paymentBpmNodeMap, '');
                    const normalizedResolvedNodeLabel = String(resolvedNodeLabel || '').trim();
                    const looksGenericFallback = /^Approval\s+\d+$/i.test(normalizedResolvedNodeLabel);
                    const label =
                        normalizedResolvedNodeLabel &&
                        !looksGenericFallback
                            ? normalizedResolvedNodeLabel
                            : !roleKey && supervisorTaskLabel
                              ? supervisorTaskLabel
                              : roleKey ||
                                fallbackPaymentLabels[i] ||
                                fallbackPaymentLabels[0] ||
                                `Approval ${t.step_no}`;
                    return {
                        key: `approval-${t.step_no}`,
                        label,
                        assigneeName: actionActorName || t.assignee?.name || roleMemberNames || null,
                        assigneeAvatarUrl: t.assignee?.avatar_url || roleMemberAvatarUrl || null,
                        state: kernelStates[i + 1]
                    };
                })
            ];
        }
        const reviewMemberName = pendingStep?.approver_name || pendingStep?.approver_role || row.approved_by_name || '-';
        const finalMemberName = row.approved_by_name || reviewMemberName || '-';
        const userRoleNamesPayment = await getUserRoleNames(uid);
        const canPostApprovalActions = computeCanPostActionsFromKernelInstance(
            paymentKernelInst,
            uid,
            userRoleNamesPayment
        );
        return {
            workflowType: 'payment',
            workflowId: String(row.id),
            paymentItem: row.product_name || '',
            description: payeeDisplay,
            counterpartyDisplay: payeeDisplay,
            repaymentNote,
            payeePreviewLine: null,
            quantity: Number(row.quantity || 0),
            amount: Number(row.estimated_price || 0),
            currency: row.currency || 'CNY',
            paymentType: paymentType === 'PayLater' ? 'PayLater' : 'AdvancedPayment',
            notes: repaymentNote,
            createdDate: formatDateTime(row.created_at),
            pendingDate: status === 'pending' ? formatDateTime(row.updated_at || row.created_at) : null,
            creator: submittedMemberName,
            creatorAvatarUrl: row.creator_avatar_url || null,
            status,
            submittedMemberName,
            reviewMemberName,
            finalMemberName,
            approvalSteps,
            canPostApprovalActions,
            counterpartyDetail
        };
    }

    const error = new Error('Unsupported workflow type');
    error.statusCode = 400;
    throw error;
};

export const listWorkflowTasks = async ({ userId, role, roles, query, tenantId = null }) => {
    const uid = Number(userId);
    if (!Number.isFinite(uid) || uid <= 0) {
        const error = new Error('Unauthorized');
        error.statusCode = 401;
        throw error;
    }
    const parsedRoles = parseRolesHeader(roles);
    const roleKeys = Array.from(new Set([role, ...parsedRoles].filter(Boolean).map((r) => String(r))));
    return listApprovalKernelTasksForActor({ userId: String(uid), roles: roleKeys, query, tenantId });
};

export const listMyPendingApplications = async ({ userId, tenantId = null }) => {
    const uid = Number(userId);
    if (!Number.isFinite(uid) || uid <= 0) {
        const error = new Error('Unauthorized');
        error.statusCode = 401;
        throw error;
    }
    return listMyPendingApplicationsForApplicant({ userId: String(uid), tenantId });
};

/** 仅返回当前用户待办条数（与 listWorkflowTasks 授权一致） */
export const countWorkflowTasks = async ({ userId, tenantId = null }) => {
    const uid = Number(userId);
    if (!Number.isFinite(uid) || uid <= 0) {
        const error = new Error('Unauthorized');
        error.statusCode = 401;
        throw error;
    }
    return countApprovalKernelTasksForActor({ userId: String(uid), tenantId });
};

export const listWorkflowHistory = async ({ userId, role: _role, roles: _roles, query, tenantId = null }) => {
    const uid = Number(userId);
    if (!Number.isFinite(uid) || uid <= 0) {
        const error = new Error('Unauthorized');
        error.statusCode = 401;
        throw error;
    }
    return listApprovalKernelHistoryFromDb({ userId: String(uid), query, tenantId });
};

/** 经手：当前用户作为审批人或产生过审批动作的实例（不限状态）。 */
export const listWorkflowParticipated = async ({ userId, tenantId = null }) => {
    const uid = Number(userId);
    if (!Number.isFinite(uid) || uid <= 0) {
        const error = new Error('Unauthorized');
        error.statusCode = 401;
        throw error;
    }
    return listApprovalKernelParticipatedForUser({ userId: String(uid), tenantId });
};

export const getInstanceTimeline = async ({ instanceId, userId, tenantId = null }) => {
    return getApprovalKernelInstanceTimeline(instanceId, userId, tenantId);
};

const _safeParseJson = (input, fallback) => {
    if (input == null) return fallback;
    if (typeof input === 'object') return input;
    try {
        return JSON.parse(String(input));
    } catch {
        return fallback;
    }
};

export const performWorkflowTaskAction = async ({ userId, role: _role, roles: _roles, taskId, actionKey, payload, tenantId = null }) => {
    const uid = Number(userId);
    if (!Number.isFinite(uid) || uid <= 0) {
        const error = new Error('Unauthorized');
        error.statusCode = 401;
        throw error;
    }
    const tId = String(taskId || '').trim();
    const act = String(actionKey || '').trim().toUpperCase();
    const allowed = new Set(['APPROVE', 'REJECT', 'RETURN', 'WITHDRAW', 'COMMENT']);
    if (!allowed.has(act)) {
        const error = new Error('Unsupported action');
        error.statusCode = 400;
        throw error;
    }

    const rawPayload =
        payload && typeof payload === 'object' && !Array.isArray(payload) ? { ...payload } : {};
    delete rawPayload.clientEntry;
    const comment = rawPayload.comment != null ? String(rawPayload.comment) : null;
    const idempotencyKey =
        rawPayload.idempotencyKey != null ? String(rawPayload.idempotencyKey) : null;
    const restKeys = Object.keys(rawPayload).filter((k) => k !== 'comment' && k !== 'idempotencyKey');
    const payloadForAction =
        restKeys.length > 0
            ? restKeys.reduce((acc, k) => {
                  acc[k] = rawPayload[k];
                  return acc;
              }, {})
            : null;
    if (tenantId) {
        const taskRow = await prisma.approval_tasks.findUnique({
            where: { id: tId, tenant_id: tenantId },
            select: { tenant_id: true }
        });
        if (!taskRow) {
            const error = new Error('Task not found');
            error.statusCode = 404;
            throw error;
        }
    }
    return applyTaskAction({
        taskId: tId,
        actionKey: act,
        actorUserId: uid,
        comment,
        payload: payloadForAction,
        idempotencyKey,
        clientEntry: 'approval_center',
        tenantId
    });
};
