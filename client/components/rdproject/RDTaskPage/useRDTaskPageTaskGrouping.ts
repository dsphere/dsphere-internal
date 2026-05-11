import { useMemo } from 'react';
import type { RDTask } from '../../../types';
import type { RDTaskGroupBy } from './types';
import { RDTASK_COLUMN_GROUPBY_MAP, getRDTaskColumnConfig } from './TaskTableConstants';
import type { RdTaskTranslate } from './rdTaskPageListDisplay.ts';
import { getListCategorySimpleLabel, getStatusLabel } from './rdTaskPageListDisplay.ts';
import { normalizeRdTaskStatus } from '../../../utils/rdTaskStatus';
import type { RDTaskTableColumnId } from './types';

export type TaskGroupEntry = {
    groupKey: string;
    groupLabel: string;
    count: number;
    items: (RDTask & { itemType?: string })[];
};

export type FlatRowType =
    | { type: 'groupHeader'; groupKey: string; groupLabel: string; count: number }
    | { type: 'task'; task: RDTask & { itemType?: string }; groupKey: string };

export function useRDTaskPageTaskGrouping(params: {
    filteredTasks: RDTask[];
    filteredRequirements: RDTask[];
    taskGroupBy: RDTaskGroupBy;
    collapsedGroups: Set<string>;
    page: number;
    limit: number;
    meta: { total: number; totalPages: number };
    t: RdTaskTranslate;
}): {
    isGroupedMode: boolean;
    topLevelTasks: (RDTask & { itemType?: string })[];
    groupedView: TaskGroupEntry[];
    flatRows: FlatRowType[] | null;
    pagedGroupedView: TaskGroupEntry[];
    effectiveMeta: { total: number; totalPages: number };
} {
    const {
        filteredTasks,
        filteredRequirements,
        taskGroupBy,
        collapsedGroups,
        page,
        limit,
        meta,
        t
    } = params;

    const isGroupedMode = taskGroupBy !== 'none';

    const topLevelTasks = useMemo(
        () => [
            ...filteredRequirements,
            ...filteredTasks.filter((task) => task.parentId === null || task.parentId === undefined || task.parentId === '')
        ],
        [filteredTasks, filteredRequirements]
    );

    const groupedView = useMemo((): TaskGroupEntry[] => {
        if (taskGroupBy === 'none' || !topLevelTasks.length) {
            return [
                {
                    groupKey: '_',
                    groupLabel: '',
                    count: topLevelTasks.length,
                    items: topLevelTasks as (RDTask & { itemType?: string })[]
                }
            ];
        }
        const customerGroupKey = (item: RDTask & { itemType?: string }): string => {
            const names = item.customerShortNames || item.customerNames || [];
            return names.length > 0 ? names.join(', ') : '—';
        };
        const getKey = (item: RDTask & { itemType?: string }): string => {
            if ((item as { itemType?: string }).itemType === 'Requirement') {
                if (taskGroupBy === 'category') return 'Product Demand';
                if (taskGroupBy === 'status') return item.status || 'New';
                if (taskGroupBy === 'priority') return item.priority || 'Medium';
                if (taskGroupBy === 'assignee') return item.assignedToName || item.assignedTo || '—';
                if (taskGroupBy === 'createdBy') return item.createdByName || item.createdBy || '—';
                if (taskGroupBy === 'productLine') return item.productLineName || '—';
                if (taskGroupBy === 'iteration') return item.iterationName || '—';
                if (taskGroupBy === 'customer') return customerGroupKey(item);
                return '_';
            }
            switch (taskGroupBy) {
                case 'category':
                    return item.category || '—';
                case 'status':
                    return normalizeRdTaskStatus(item.status);
                case 'priority':
                    return item.priority || '—';
                case 'assignee':
                    return item.assignedToName || item.assignedTo || '—';
                case 'createdBy':
                    return item.createdByName || item.createdBy || '—';
                case 'productLine':
                    return item.productLineName || '—';
                case 'iteration':
                    return item.iterationName || '—';
                case 'customer':
                    return customerGroupKey(item);
                default:
                    return '_';
            }
        };
        const getLabel = (key: string): string => {
            if (taskGroupBy === 'priority' && key !== '—') return t(`rdtask.page.filter.priority.${key.toLowerCase()}`) || key;
            if (taskGroupBy === 'category' && key !== '—') return getListCategorySimpleLabel(key, t);
            if (taskGroupBy === 'status' && key !== '—') return getStatusLabel(key, false, t);
            return key;
        };
        const map = new Map<string, (RDTask & { itemType?: string })[]>();
        topLevelTasks.forEach((item) => {
            const key = getKey(item as RDTask & { itemType?: string });
            const list = map.get(key) || [];
            list.push(item as RDTask & { itemType?: string });
            map.set(key, list);
        });
        const entries: TaskGroupEntry[] = Array.from(map.entries()).map(([groupKey, items]) => ({
            groupKey,
            groupLabel: getLabel(groupKey),
            count: items.length,
            items
        }));
        if (taskGroupBy === 'priority') {
            const order = ['Critical', 'High', 'Medium', 'Low'];
            entries.sort((a, b) => order.indexOf(a.groupKey) - order.indexOf(b.groupKey));
        } else if (taskGroupBy === 'status') {
            const order = ['New', 'InProgress', 'ReadyForTest', 'Testing', 'TestFailed', 'Closed', 'Rejected', 'Suspended'];
            entries.sort((a, b) => {
                const ai = order.indexOf(a.groupKey);
                const bi = order.indexOf(b.groupKey);
                return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi);
            });
        } else {
            entries.sort((a, b) => a.groupLabel.localeCompare(b.groupLabel, undefined, { sensitivity: 'base' }));
        }
        return entries;
    }, [topLevelTasks, taskGroupBy, t]);

    const flatRows = useMemo((): FlatRowType[] | null => {
        if (!isGroupedMode) return null;
        const rows: FlatRowType[] = [];
        for (const group of groupedView) {
            rows.push({ type: 'groupHeader', groupKey: group.groupKey, groupLabel: group.groupLabel, count: group.count });
            if (!collapsedGroups.has(group.groupKey)) {
                for (const task of group.items) {
                    rows.push({ type: 'task', task, groupKey: group.groupKey });
                }
            }
        }
        return rows;
    }, [isGroupedMode, groupedView, collapsedGroups]);

    const pagedGroupedView = useMemo((): TaskGroupEntry[] => {
        if (!isGroupedMode || !flatRows) return groupedView;
        const start = (page - 1) * limit;
        const end = Math.min(start + limit, flatRows.length);
        const pageRows = flatRows.slice(start, end);
        if (pageRows.length === 0) return [];
        const pageGroups: TaskGroupEntry[] = [];
        let currentGroup: TaskGroupEntry | null = null;
        if (pageRows[0].type === 'task') {
            const fullGroup = groupedView.find((g) => g.groupKey === pageRows[0].groupKey);
            if (fullGroup) {
                currentGroup = { groupKey: fullGroup.groupKey, groupLabel: fullGroup.groupLabel, count: fullGroup.count, items: [] };
                pageGroups.push(currentGroup);
            }
        }
        for (const row of pageRows) {
            if (row.type === 'groupHeader') {
                currentGroup = { groupKey: row.groupKey, groupLabel: row.groupLabel, count: row.count, items: [] };
                pageGroups.push(currentGroup);
            } else {
                if (!currentGroup || currentGroup.groupKey !== row.groupKey) {
                    const fullGroup = groupedView.find((g) => g.groupKey === row.groupKey);
                    currentGroup = {
                        groupKey: row.groupKey,
                        groupLabel: fullGroup?.groupLabel || '',
                        count: fullGroup?.count || 0,
                        items: []
                    };
                    pageGroups.push(currentGroup);
                }
                currentGroup.items.push(row.task);
            }
        }
        return pageGroups;
    }, [isGroupedMode, flatRows, page, limit, groupedView]);

    const effectiveMeta = useMemo(() => {
        if (!isGroupedMode || !flatRows) return meta;
        const totalRows = flatRows.length;
        return { total: totalRows, totalPages: Math.max(1, Math.ceil(totalRows / limit)) };
    }, [isGroupedMode, flatRows, limit, meta]);

    return {
        isGroupedMode,
        topLevelTasks: topLevelTasks as (RDTask & { itemType?: string })[],
        groupedView,
        flatRows,
        pagedGroupedView,
        effectiveMeta
    };
}

/** Used by grouped-by label in banner (same logic as column header). */
export function getGroupByBannerLabel(taskGroupBy: RDTaskGroupBy, t: RdTaskTranslate): string {
    if (taskGroupBy === 'createdBy') return t('rdtask.page.table.createdBy') || 'Created By';
    if (taskGroupBy === 'assignee') return t('rdtask.page.table.assignee') || 'Assignee';
    if (taskGroupBy === 'customer') return t('rdtask.page.table.customers') || 'Customers';
    const colEntry = Object.entries(RDTASK_COLUMN_GROUPBY_MAP).find(([, v]) => v === taskGroupBy);
    return colEntry ? t(getRDTaskColumnConfig(colEntry[0] as RDTaskTableColumnId).labelKey) : taskGroupBy;
}
