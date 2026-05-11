import type { RDTaskGroupBy, RDTaskTableColumnDef, RDTaskTableColumnId } from './types';

// minWidth formula: thPadding(48) + text(≥40) + sortBtn(22 if has) + filterBtn(24 each) + outerGap(4) + ⋮Btn(18)
export const RDTASK_TABLE_COLUMNS: readonly RDTaskTableColumnDef[] = [
    { id: 'taskNo', labelKey: 'rdtask.page.table.taskNo', minWidth: 90, maxWidth: 110 },
    { id: 'title', labelKey: 'rdtask.page.table.title', minWidth: 200, maxWidth: 400 },
    { id: 'customers', labelKey: 'rdtask.page.table.customers', minWidth: 120, maxWidth: 160 },
    { id: 'category', labelKey: 'rdtask.page.table.category', minWidth: 160, maxWidth: 180 },
    { id: 'productLine', labelKey: 'rdtask.page.table.productLine', minWidth: 160, maxWidth: 190 },
    { id: 'iteration', labelKey: 'rdtask.page.table.iteration', minWidth: 136, maxWidth: 170 },
    { id: 'createdAndAssignee', labelKey: 'rdtask.page.table.createdAndAssignee', minWidth: 200, maxWidth: 240 },
    { id: 'priority', labelKey: 'rdtask.page.table.priority', minWidth: 160, maxWidth: 180 },
    { id: 'createdAt', labelKey: 'rdtask.page.table.date', minWidth: 140, maxWidth: 170 },
    { id: 'status', labelKey: 'rdtask.page.table.status', minWidth: 160, maxWidth: 180 },
    { id: 'cursorBranch', labelKey: 'rdtask.page.table.cursorBranch', minWidth: 140, maxWidth: 200 },
    { id: 'workflowProgress', labelKey: 'rdtask.page.table.workflowProgress', minWidth: 160, maxWidth: 280 },
    { id: 'updatedAt', labelKey: 'rdtask.page.table.recentUpdate', minWidth: 140, maxWidth: 170 }
];

export const RDTASK_VISIBLE_COLUMNS_STORAGE_KEY = 'rdtask_visibleColumns';
export const RDTASK_COLUMN_ORDER_STORAGE_KEY = 'rdtask_columnOrder';
export const RDTASK_COLLAPSED_GROUPS_STORAGE_KEY = 'rdtask_collapsed_groups';

export const DEFAULT_RDTASK_COLUMN_ORDER: RDTaskTableColumnId[] = RDTASK_TABLE_COLUMNS.map((c) => c.id as RDTaskTableColumnId);

export const getRDTaskColumnConfig = (id: RDTaskTableColumnId): RDTaskTableColumnDef =>
    RDTASK_TABLE_COLUMNS.find((c) => c.id === id)!;

export const RDTASK_COLUMN_GROUPBY_MAP: Partial<Record<RDTaskTableColumnId, RDTaskGroupBy>> = {
    customers: 'customer',
    category: 'category',
    productLine: 'productLine',
    iteration: 'iteration',
    createdAndAssignee: 'assignee',
    priority: 'priority',
    status: 'status'
};

import {
    ALL_RD_TASK_STATUSES,
    RD_TASK_TERMINAL_STATUSES as _RD_TASK_TERMINAL_SET,
    RD_TASK_BLOCKED_STATUSES as _RD_TASK_BLOCKED,
} from '../../../utils/rdTaskStatus';

export { _RD_TASK_TERMINAL_SET as RD_TASK_TERMINAL_STATUSES };

/** When group-by is on, cap rows fetched to limit payload and main-thread work (incomplete groups if total exceeds this). */
export const RD_TASK_GROUPED_FETCH_LIMIT = 3000;

export const RD_TASK_STATUS_FILTER_ROWS: { val: string; key: string }[] = ALL_RD_TASK_STATUSES.map(s => ({ val: s.val, key: s.key }));

export const RD_TASK_NON_TERMINAL_STATUSES = RD_TASK_STATUS_FILTER_ROWS.map((r) => r.val).filter((v) => !_RD_TASK_TERMINAL_SET.has(v));
export const RD_TASK_BLOCKED_STATUSES: string[] = [..._RD_TASK_BLOCKED];

export const sortedStatusFilterKey = (vals: string[]) => [...vals].map(String).sort().join('\x1f');
export const INCOMPLETE_STATUS_FILTER_KEY = sortedStatusFilterKey(RD_TASK_NON_TERMINAL_STATUSES);
export const BLOCKED_STATUS_FILTER_KEY = sortedStatusFilterKey(RD_TASK_BLOCKED_STATUSES);
