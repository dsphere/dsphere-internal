export type ProjectRDTaskColumnId =
    | 'title'
    | 'category'
    | 'assignee'
    | 'priority'
    | 'iteration'
    | 'createdAt'
    | 'status'
    | 'updatedAt';

export type ProjectRDTaskGroupBy = 'none' | 'assignee' | 'priority' | 'status' | 'category' | 'iteration';

/** 进入销售项目「研发任务」Tab 且 URL 未带 `rdTaskGroupBy` 时的默认分组方式 */
export const DEFAULT_PROJECT_RDTASK_TAB_GROUP_BY: ProjectRDTaskGroupBy = 'iteration';

const PROJECT_RDTASK_GROUP_BY_LIST: readonly ProjectRDTaskGroupBy[] = [
    'none', 'assignee', 'priority', 'status', 'category', 'iteration',
];

export function parseProjectRdTaskGroupByUrlParam(raw: string | null): ProjectRDTaskGroupBy {
    if (!raw) return DEFAULT_PROJECT_RDTASK_TAB_GROUP_BY;
    const v = raw as ProjectRDTaskGroupBy;
    return PROJECT_RDTASK_GROUP_BY_LIST.includes(v) ? v : DEFAULT_PROJECT_RDTASK_TAB_GROUP_BY;
}

export interface ProjectRDTaskColumnDef {
    readonly id: ProjectRDTaskColumnId;
    readonly labelKey: string;
}

export const PROJECT_RDTASK_COLUMNS: readonly ProjectRDTaskColumnDef[] = [
    { id: 'title', labelKey: 'rdtask.page.table.title' },
    { id: 'category', labelKey: 'rdtask.page.table.category' },
    { id: 'assignee', labelKey: 'rdtask.page.table.assignee' },
    { id: 'priority', labelKey: 'rdtask.page.table.priority' },
    { id: 'iteration', labelKey: 'rdtask.page.table.iteration' },
    { id: 'createdAt', labelKey: 'rdtask.page.table.date' },
    { id: 'status', labelKey: 'rdtask.page.table.status' },
    { id: 'updatedAt', labelKey: 'rdtask.page.table.recentUpdate' },
];

export const DEFAULT_PROJECT_RDTASK_COLUMN_ORDER: ProjectRDTaskColumnId[] = PROJECT_RDTASK_COLUMNS.map(c => c.id);

/** 首次进入 / 未写入 localStorage 时的列可见性（类型、迭代默认隐藏，信息叠在标题下展示）。 */
const HIDDEN_BY_DEFAULT: ReadonlySet<ProjectRDTaskColumnId> = new Set(['category', 'iteration']);

export const DEFAULT_PROJECT_RDTASK_VISIBLE_COLUMNS: Record<ProjectRDTaskColumnId, boolean> =
    DEFAULT_PROJECT_RDTASK_COLUMN_ORDER.reduce(
        (acc, id) => {
            acc[id] = !HIDDEN_BY_DEFAULT.has(id);
            return acc;
        },
        {} as Record<ProjectRDTaskColumnId, boolean>
    );

/** Insert new columns (e.g. after a schema change) at their default index instead of appending to the end. */
export function mergeProjectRdTaskColumnOrder(saved: ProjectRDTaskColumnId[]): ProjectRDTaskColumnId[] {
    const known = new Set(DEFAULT_PROJECT_RDTASK_COLUMN_ORDER);
    const valid = saved.filter((id): id is ProjectRDTaskColumnId => known.has(id));
    const missing = DEFAULT_PROJECT_RDTASK_COLUMN_ORDER.filter(id => !valid.includes(id));
    if (missing.length === 0) return valid;
    let out = [...valid];
    for (const m of missing) {
        const defaultIdx = DEFAULT_PROJECT_RDTASK_COLUMN_ORDER.indexOf(m);
        const afterM = DEFAULT_PROJECT_RDTASK_COLUMN_ORDER.slice(defaultIdx + 1);
        const insertBefore = out.findIndex(c => afterM.includes(c));
        if (insertBefore === -1) out.push(m);
        else out.splice(insertBefore, 0, m);
    }
    return out;
}

export const PROJECT_RDTASK_COLUMN_GROUPBY_MAP: Partial<Record<ProjectRDTaskColumnId, ProjectRDTaskGroupBy>> = {
    assignee: 'assignee',
    priority: 'priority',
    status: 'status',
    category: 'category',
    iteration: 'iteration',
};

/** Filter value for tasks without an iteration (matches API / list conventions). */
export const PROJECT_RDTASK_ITERATION_NONE = '__none__';

export const PROJECT_RDTASK_VISIBLE_COLS_KEY = 'project_rdtask_visibleColumns';
export const PROJECT_RDTASK_COL_ORDER_KEY = 'project_rdtask_columnOrder';
export const PROJECT_RDTASK_COLLAPSED_KEY = 'project_rdtask_collapsed_groups';

export const PRIORITY_ORDER: Record<string, number> = { Critical: 4, High: 3, Medium: 2, Low: 1 };

import {
    ALL_RD_TASK_STATUSES,
    RD_TASK_TERMINAL_STATUSES,
} from '../../../utils/rdTaskStatus';

export const ALL_STATUSES = ALL_RD_TASK_STATUSES.map(s => ({ val: s.val, key: s.key }));

export const DEFAULT_EXCLUDED_STATUSES = ['Closed', 'Rejected'];

export const TERMINAL_STATUSES = RD_TASK_TERMINAL_STATUSES;
