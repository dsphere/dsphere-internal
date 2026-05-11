import type { RDTask, VibeCodingIdeType } from '../types';

const STORAGE_KEY = 'rdtask_agent_assignee_map_v1';

export type RdtaskAgentAssigneeRecord = {
    taskId: string;
    agentType: VibeCodingIdeType;
    agentName: string;
    updatedAt: string;
};

type RdtaskAgentAssigneeMap = Record<string, RdtaskAgentAssigneeRecord>;

const safeReadMap = (): RdtaskAgentAssigneeMap => {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return {};
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') return {};
        return parsed as RdtaskAgentAssigneeMap;
    } catch {
        return {};
    }
};

const safeWriteMap = (map: RdtaskAgentAssigneeMap) => {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
    } catch {
        // Ignore storage write failures.
    }
};

export const getRdtaskAgentAssigneeRecord = (taskId: string | null | undefined): RdtaskAgentAssigneeRecord | null => {
    const id = String(taskId || '').trim();
    if (!id) return null;
    const map = safeReadMap();
    const row = map[id];
    if (!row) return null;
    const agentType = String(row.agentType || '').trim();
    const agentName = String(row.agentName || '').trim();
    if (!agentType || !agentName) return null;
    return {
        taskId: id,
        agentType: agentType as VibeCodingIdeType,
        agentName,
        updatedAt: String(row.updatedAt || '')
    };
};

export const setRdtaskAgentAssigneeRecord = (
    taskId: string | null | undefined,
    record: { agentType: VibeCodingIdeType; agentName: string } | null
) => {
    const id = String(taskId || '').trim();
    if (!id) return;
    const map = safeReadMap();
    if (!record) {
        if (Object.prototype.hasOwnProperty.call(map, id)) {
            delete map[id];
            safeWriteMap(map);
        }
        return;
    }
    const agentType = String(record.agentType || '').trim();
    const agentName = String(record.agentName || '').trim();
    if (!agentType || !agentName) return;
    map[id] = {
        taskId: id,
        agentType: agentType as VibeCodingIdeType,
        agentName,
        updatedAt: new Date().toISOString()
    };
    safeWriteMap(map);
};

export const applyRdtaskAgentAssignee = (task: RDTask): RDTask => {
    if (!task?.id) return task;
    const serverAgentType = String(task.assigneeAgentType || '').trim();
    const serverAgentName = String(task.assigneeAgentName || '').trim();
    const serverAssigneeType = String(task.assigneeType || '').trim().toLowerCase();
    const serverAssignedMemberId = String(task.assignedTo || '').trim();
    if (serverAssigneeType === 'agent' || (serverAgentType && serverAgentName) || serverAssignedMemberId) {
        return task;
    }
    const row = getRdtaskAgentAssigneeRecord(task.id);
    if (!row) return task;
    return {
        ...task,
        assigneeType: 'agent',
        assigneeAgentType: row.agentType,
        assigneeAgentName: row.agentName,
        assignedTo: '',
        assignedToName: row.agentName
    };
};
