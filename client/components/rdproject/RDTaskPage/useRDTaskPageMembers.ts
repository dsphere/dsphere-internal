import { useEffect, useMemo, useState } from 'react';
import type { RDProject, RDTask, SalesMember } from '../../../types';
import { api } from '../../../services/api';
import { directoryMemberToSalesMemberStub } from './rdTaskPageMemberStubs';

function addMemberId(ids: Set<string>, value: unknown) {
    const s = value == null ? '' : String(value).trim();
    if (s) ids.add(s);
}

/**
 * Loads member labels for RD task list without calling full `GET /members`.
 * - Global all-projects view: `GET /members/simple-directory` (lightweight rows).
 * - Single project: `GET /members/customer-directory?ids=...` scoped to roster + visible tasks + filters.
 */
export function useRDTaskPageMembers(params: {
    isGlobalMode: boolean;
    project: RDProject | null | undefined;
    tasks: RDTask[];
    childrenMap: Record<string, RDTask[]>;
    assigneeFilter: string[];
    createdByFilter: string[];
    batchAssignee: string;
    userId: string | undefined;
    editingTask: RDTask | null;
    followUpTask: RDTask | null;
    /** When parent passes a non-empty list (e.g. tests), skip network load. */
    skip: boolean;
}): SalesMember[] {
    const {
        isGlobalMode,
        project,
        tasks,
        childrenMap,
        assigneeFilter,
        createdByFilter,
        batchAssignee,
        userId,
        editingTask,
        followUpTask,
        skip
    } = params;

    const [members, setMembers] = useState<SalesMember[]>([]);

    const scopedMemberIds = useMemo(() => {
        const ids = new Set<string>();
        addMemberId(ids, userId);
        addMemberId(ids, batchAssignee);
        assigneeFilter.forEach((id) => addMemberId(ids, id));
        createdByFilter.forEach((id) => addMemberId(ids, id));
        addMemberId(ids, editingTask?.assignedTo);
        addMemberId(ids, editingTask?.createdBy);
        addMemberId(ids, followUpTask?.assignedTo);
        addMemberId(ids, followUpTask?.createdBy);
        tasks.forEach((t) => {
            addMemberId(ids, t.assignedTo);
            addMemberId(ids, t.createdBy);
        });
        Object.values(childrenMap).forEach((list) => {
            list.forEach((t) => {
                addMemberId(ids, t.assignedTo);
                addMemberId(ids, t.createdBy);
            });
        });
        if (project) {
            (project.members || []).forEach((id: unknown) => addMemberId(ids, id));
            addMemberId(ids, project.teamLeadId);
        }
        return [...ids].sort();
    }, [
        project?.id,
        project?.members,
        project?.teamLeadId,
        tasks,
        childrenMap,
        assigneeFilter.join(','),
        createdByFilter.join(','),
        batchAssignee,
        userId,
        editingTask?.id,
        editingTask?.assignedTo,
        editingTask?.createdBy,
        followUpTask?.id,
        followUpTask?.assignedTo,
        followUpTask?.createdBy
    ]);

    const scopedIdsKey = scopedMemberIds.join(',');

    useEffect(() => {
        if (skip || !isGlobalMode) return;
        let cancelled = false;
        (async () => {
            const rows = await api.getMemberSimpleDirectory().catch(() => []);
            if (cancelled) return;
            setMembers(Array.isArray(rows) ? rows.map(directoryMemberToSalesMemberStub) : []);
        })();
        return () => {
            cancelled = true;
        };
    }, [skip, isGlobalMode]);

    useEffect(() => {
        if (skip || isGlobalMode) return;
        let cancelled = false;
        (async () => {
            if (!project?.id) {
                if (!cancelled) setMembers([]);
                return;
            }
            if (scopedMemberIds.length === 0) {
                if (!cancelled) setMembers([]);
                return;
            }
            const rows = await api.getCustomerDirectoryMembers(scopedMemberIds).catch(() => []);
            if (cancelled) return;
            setMembers(Array.isArray(rows) ? rows.map(directoryMemberToSalesMemberStub) : []);
        })();
        return () => {
            cancelled = true;
        };
    }, [skip, isGlobalMode, project?.id, scopedIdsKey]);

    return members;
}
