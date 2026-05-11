import type { ProductRoadmap } from '../../../types';

export type IterationListColumnId = 'name' | 'version' | 'productLine' | 'customers' | 'status' | 'owner' | 'timeline' | 'actions';

export const ITERATION_LIST_VISIBLE_COLS_KEY = 'productRoadmap_iterationList_visibleColumns';
export const ITERATION_LIST_COLUMN_ORDER_KEY = 'productRoadmap_iterationList_columnOrder';

export const ALL_ITERATION_STATUSES: string[] = ['NotStarted', 'InProgress', 'Paused', 'PendingRelease', 'Deploying', 'Published', 'Released', 'Closed'];

/** 「未完成」快捷筛选：不含已发布、已部署（Released）、已关闭 */
export const INCOMPLETE_ITERATION_STATUSES: string[] = ALL_ITERATION_STATUSES.filter(
    (s) => s !== 'Published' && s !== 'Released' && s !== 'Closed'
);

export const DEFAULT_ITERATION_COLUMN_VISIBILITY: Record<IterationListColumnId, boolean> = {
    name: true,
    version: true,
    productLine: true,
    customers: true,
    status: true,
    owner: false,
    timeline: true,
    actions: false
};

export const ITERATION_LIST_COLUMN_ROWS: { id: IterationListColumnId; labelKey: string; required?: boolean }[] = [
    { id: 'name', labelKey: 'iteration.table.name', required: true },
    { id: 'version', labelKey: 'iteration.table.version' },
    { id: 'productLine', labelKey: 'iteration.table.productLine' },
    { id: 'customers', labelKey: 'iteration.table.customers' },
    { id: 'status', labelKey: 'iteration.table.status' },
    { id: 'owner', labelKey: 'iteration.table.owner' },
    { id: 'timeline', labelKey: 'iteration.table.timeline' },
    { id: 'actions', labelKey: 'common.action' }
];

/** Min/default widths for iteration list (align with RD task list resize behavior). */
export const ITERATION_COLUMN_LAYOUT: Record<IterationListColumnId, { minWidth: number; defaultWidth: number }> = {
    name: { minWidth: 160, defaultWidth: 260 },
    version: { minWidth: 72, defaultWidth: 120 },
    productLine: { minWidth: 120, defaultWidth: 160 },
    customers: { minWidth: 120, defaultWidth: 200 },
    status: { minWidth: 100, defaultWidth: 128 },
    owner: { minWidth: 88, defaultWidth: 120 },
    timeline: { minWidth: 160, defaultWidth: 220 },
    actions: { minWidth: 160, defaultWidth: 200 },
};

export const ITERATION_LIST_COLUMN_WIDTHS_KEY = 'productRoadmap_iterationList_columnWidths';

export const DEFAULT_ITERATION_COL_WIDTHS: Record<IterationListColumnId, number> = (Object.keys(ITERATION_COLUMN_LAYOUT) as IterationListColumnId[]).reduce(
    (acc, id) => {
        acc[id] = ITERATION_COLUMN_LAYOUT[id].defaultWidth;
        return acc;
    },
    {} as Record<IterationListColumnId, number>
);

export const DEFAULT_ITERATION_COLUMN_ORDER: IterationListColumnId[] = ITERATION_LIST_COLUMN_ROWS.map((r) => r.id);
/** @deprecated 使用 INCOMPLETE_ITERATION_STATUSES（不含已发布/已部署/已关闭） */
export const ACTIVE_ITERATION_STATUSES_EXCEPT_CLOSED = ALL_ITERATION_STATUSES.filter((s) => s !== 'Closed');

/** 将 `customers` 紧挨在 `productLine` 之后（用于本地列顺序升级合并） */
export function insertCustomersAfterProductLine(order: IterationListColumnId[]): IterationListColumnId[] {
    if (!order.includes('productLine') || !order.includes('customers')) return order;
    const without = order.filter((id) => id !== 'customers');
    const plIdx = without.indexOf('productLine');
    if (plIdx < 0) return order;
    const next: IterationListColumnId[] = [...without];
    next.splice(plIdx + 1, 0, 'customers');
    return next;
}

export const ALL_ROADMAP_STATUSES: ProductRoadmap['status'][] = ['Planning', 'In Progress', 'Completed', 'On Hold', 'Cancelled'];
export const ALL_ROADMAP_PRIORITIES: ProductRoadmap['priority'][] = ['Low', 'Medium', 'High', 'Critical'];

export function roadmapStatusLabel(status: ProductRoadmap['status'], t: (k: string) => string): string {
    switch (status) {
        case 'Planning': return t('roadmap.status.planning');
        case 'In Progress': return t('roadmap.status.inProgress');
        case 'Completed': return t('roadmap.status.completed');
        case 'On Hold': return t('roadmap.status.onHold');
        case 'Cancelled': return t('roadmap.status.cancelled');
        default: return status;
    }
}

export function roadmapPriorityLabel(priority: ProductRoadmap['priority'], t: (k: string) => string): string {
    switch (priority) {
        case 'Low': return t('roadmap.priority.low');
        case 'Medium': return t('roadmap.priority.medium');
        case 'High': return t('roadmap.priority.high');
        case 'Critical': return t('roadmap.priority.critical');
        default: return priority;
    }
}

/** Stable key for roadmap product-line list filter (id preferred, else name token, else empty). */
export function getRoadmapProductLineFilterKey(r: ProductRoadmap): string {
    const id = String(r.productLineId ?? '').trim();
    if (id) return id;
    const name = String(r.productLineName ?? '').trim();
    if (name) return `__n__${name}`;
    return '__empty__';
}

export type RoadmapListColumnId = 'name' | 'version' | 'productLine' | 'description' | 'status' | 'priority' | 'timeline';

export const ROADMAP_LIST_VISIBLE_COLS_KEY = 'productRoadmap_roadmapList_visibleColumns';
export const ROADMAP_LIST_COLUMN_ORDER_KEY = 'productRoadmap_roadmapList_columnOrder';

export const DEFAULT_ROADMAP_COLUMN_VISIBILITY: Record<RoadmapListColumnId, boolean> = {
    name: true,
    version: true,
    productLine: true,
    description: true,
    status: true,
    priority: true,
    timeline: true,
};

export const ROADMAP_LIST_COLUMN_ROWS: { id: RoadmapListColumnId; labelKey: string; required?: boolean }[] = [
    { id: 'name', labelKey: 'roadmap.table.name', required: true },
    { id: 'version', labelKey: 'roadmap.table.version' },
    { id: 'productLine', labelKey: 'roadmap.table.productLine' },
    { id: 'description', labelKey: 'roadmap.table.description' },
    { id: 'status', labelKey: 'roadmap.table.status' },
    { id: 'priority', labelKey: 'roadmap.table.priority' },
    { id: 'timeline', labelKey: 'roadmap.table.timeline' },
];

export const DEFAULT_ROADMAP_COLUMN_ORDER: RoadmapListColumnId[] = ROADMAP_LIST_COLUMN_ROWS.map((r) => r.id);

/** Same ordering rule as iteration list `timeline` column in this file. */
export function compareRoadmapTimeline(a: ProductRoadmap, b: ProductRoadmap): number {
    const aHasDate = !!(a.endDate || a.startDate);
    const bHasDate = !!(b.endDate || b.startDate);
    if (aHasDate !== bHasDate) {
        return aHasDate ? -1 : 1;
    }
    return (
        (a.endDate || '').localeCompare(b.endDate || '') ||
        (a.startDate || '').localeCompare(b.startDate || '')
    );
}
