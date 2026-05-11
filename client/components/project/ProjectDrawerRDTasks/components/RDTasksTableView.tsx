import React from 'react';
import { Plus, Clock, Target, Calendar, MessageSquare, Loader2, Filter, ArrowUpDown, ArrowUp, ArrowDown, ChevronDown, ChevronRight, MoreVertical } from 'lucide-react';
import { RDTask } from '../../../../types';
import { formatDateTimeShort } from '../../../../utils/dateDisplay';
import { parseActivityContent, translateValue } from '../../../rdproject/RDTaskActivityRenderer';
import { PROJECT_RDTASK_ITERATION_NONE, type ProjectRDTaskColumnId, type ProjectRDTaskGroupBy } from '../constants';

type SortKey = 'assigneeName' | 'priority' | 'createdAt' | 'status' | 'updatedAt' | 'category' | 'iterationName';

interface RDTasksTableViewProps {
    t: (key: string) => string;
    tasks: RDTask[];
    loading: boolean;
    visibleColumns: Record<ProjectRDTaskColumnId, boolean>;
    orderedVisibleColumns: ProjectRDTaskColumnId[];
    sortBy: SortKey;
    sortOrder: 'asc' | 'desc';
    onSortByColumn: (key: SortKey) => void;
    groupBy: ProjectRDTaskGroupBy;
    collapsedGroups: Set<string>;
    onToggleGroupCollapse: (key: string) => void;
    onEditTask: (task: RDTask) => void;
    onOpenFollowUp: (task: RDTask) => void;
    onAddNew: () => void;
    assigneeFilter: string[];
    priorityFilter: string[];
    categoryFilter: string[];
    iterationFilter: string[];
    isStatusAllSelected: boolean;
    showAssigneeFilter: boolean;
    showPriorityFilter: boolean;
    showStatusFilter: boolean;
    showCategoryFilter: boolean;
    showIterationFilter: boolean;
    onToggleAssigneeFilter: (e: React.MouseEvent) => void;
    onTogglePriorityFilter: (e: React.MouseEvent) => void;
    onToggleStatusFilter: (e: React.MouseEvent) => void;
    onToggleCategoryFilter: (e: React.MouseEvent) => void;
    onToggleIterationFilter: (e: React.MouseEvent) => void;
    getIterationGroupLabel: (groupKey: string) => string;
    getCategoryLabel: (category?: string) => string;
    getCategoryBadgeClass: (category?: string) => string;
    hoveredColumnId: ProjectRDTaskColumnId | null;
    setHoveredColumnId: (v: ProjectRDTaskColumnId | null) => void;
    columnMenuId: ProjectRDTaskColumnId | null;
    setColumnMenuId: (v: ProjectRDTaskColumnId | null) => void;
    openDropdownAt: (type: string, e: React.MouseEvent, colId?: ProjectRDTaskColumnId) => void;
    closeAllFilterDropdowns: () => void;
}

const SortIcon = ({ colKey, sortBy, sortOrder }: { colKey: SortKey; sortBy: SortKey; sortOrder: 'asc' | 'desc' }) => {
    if (sortBy !== colKey) return <ArrowUpDown size={12} />;
    return sortOrder === 'desc' ? <ArrowDown size={12} /> : <ArrowUp size={12} />;
};

import { normalizeRdTaskStatus, isRdTaskTerminal } from '../../../../utils/rdTaskStatus';

const getStatusBadgeClass = (status: string) => {
    const n = normalizeRdTaskStatus(status);
    if (n === 'Closed') return 'bg-green-100 text-green-700';
    if (['InProgress', 'Testing'].includes(n)) return 'bg-blue-100 text-blue-700';
    if (['TestFailed', 'Rejected'].includes(n)) return 'bg-red-100 text-red-700';
    if (n === 'Suspended') return 'bg-orange-100 text-orange-700';
    if (n === 'ReadyForTest') return 'bg-purple-100 text-purple-700';
    return 'bg-gray-100 text-gray-700';
};

import { ALL_RD_TASK_STATUSES } from '../../../../utils/rdTaskStatus';

const STATUS_VAL_TO_KEY = new Map(ALL_RD_TASK_STATUSES.map(s => [s.val, s.key]));
const formatStatusKey = (status: string) => {
    const mapped = STATUS_VAL_TO_KEY.get(normalizeRdTaskStatus(status));
    if (mapped) return mapped;
    return status.split(' ').map((word, i) => i === 0 ? word.toLowerCase() : word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()).join('');
};

const getPriorityBadgeClass = (p: string) => {
    if (p === 'Critical') return 'bg-red-50 text-red-700 border-red-100';
    if (p === 'High') return 'bg-orange-50 text-orange-700 border-orange-100';
    if (p === 'Medium') return 'bg-blue-50 text-blue-700 border-blue-100';
    return 'bg-gray-50 text-gray-700 border-gray-100';
};

const isTerminal = (status: string) => isRdTaskTerminal(status);

const RDTasksTableView: React.FC<RDTasksTableViewProps> = ({
    t, tasks, loading, visibleColumns, orderedVisibleColumns,
    sortBy, sortOrder, onSortByColumn,
    groupBy, collapsedGroups, onToggleGroupCollapse,
    onEditTask, onOpenFollowUp, onAddNew,
    assigneeFilter, priorityFilter, categoryFilter, iterationFilter, isStatusAllSelected,
    onToggleAssigneeFilter, onTogglePriorityFilter, onToggleStatusFilter,
    onToggleCategoryFilter, onToggleIterationFilter,
    getIterationGroupLabel,
    getCategoryLabel, getCategoryBadgeClass,
    hoveredColumnId, setHoveredColumnId,
    columnMenuId, setColumnMenuId,
    openDropdownAt, closeAllFilterDropdowns,
}) => {
    const colCount = orderedVisibleColumns.length;

    const COL_LABEL_MAP: Record<ProjectRDTaskColumnId, string> = {
        title: 'rdtask.page.table.title',
        category: 'rdtask.page.table.category',
        assignee: 'rdtask.page.table.assignee',
        priority: 'rdtask.page.table.priority',
        iteration: 'rdtask.page.table.iteration',
        createdAt: 'rdtask.page.table.date',
        status: 'rdtask.page.table.status',
        updatedAt: 'rdtask.page.table.recentUpdate',
    };

    const COL_SORT_KEY: Partial<Record<ProjectRDTaskColumnId, SortKey>> = {
        category: 'category',
        assignee: 'assigneeName',
        priority: 'priority',
        iteration: 'iterationName',
        createdAt: 'createdAt',
        status: 'status',
        updatedAt: 'updatedAt',
    };

    /** 标题列优先保留可读宽度；其它列用 w-0 + min/max 先被压缩，再动标题（仍受 title 的 min-w 约束） */
    const COL_WIDTH: Record<ProjectRDTaskColumnId, string> = {
        title: 'min-w-[220px] w-[40%]',
        category: 'w-0 min-w-[5rem] max-w-[9rem]',
        assignee: 'w-0 min-w-[5.5rem] max-w-[11rem]',
        priority: 'w-0 min-w-[4.5rem] max-w-[7rem]',
        iteration: 'w-0 min-w-[5rem] max-w-[11rem]',
        createdAt: 'w-0 min-w-[7rem] max-w-[10rem]',
        status: 'w-0 min-w-[7rem] max-w-[10rem]',
        updatedAt: 'w-0 min-w-[7rem] max-w-[14rem]',
    };

    const colWidthClass = (colId: ProjectRDTaskColumnId) => COL_WIDTH[colId];

    const renderHeaderCell = (colId: ProjectRDTaskColumnId) => {
        const showTrigger = hoveredColumnId === colId || columnMenuId === colId;
        const sortKey = COL_SORT_KEY[colId];
        const widthCls = colWidthClass(colId);
        const hasFilterButton = colId === 'assignee' || colId === 'priority' || colId === 'status' || colId === 'category' || colId === 'iteration';
        const filterActive =
            colId === 'assignee' ? assigneeFilter.length > 0
                : colId === 'priority' ? priorityFilter.length > 0
                    : colId === 'status' ? !isStatusAllSelected
                        : colId === 'category' ? categoryFilter.length > 0
                            : colId === 'iteration' ? iterationFilter.length > 0
                                : false;
        const onFilterClick =
            colId === 'assignee' ? onToggleAssigneeFilter
                : colId === 'priority' ? onTogglePriorityFilter
                    : colId === 'status' ? onToggleStatusFilter
                        : colId === 'category' ? onToggleCategoryFilter
                            : colId === 'iteration' ? onToggleIterationFilter
                                : undefined;

        if (colId === 'title') {
            const showHiddenColTools = visibleColumns.category === false || visibleColumns.iteration === false;
            return (
                <th
                    key={colId}
                    className={`px-6 py-4 ${widthCls} text-xs relative whitespace-nowrap overflow-visible`}
                    onMouseEnter={() => setHoveredColumnId(colId)}
                    onMouseLeave={() => { if (columnMenuId !== colId) setHoveredColumnId(null); }}
                >
                    <div className="flex items-center gap-1">
                        <span>{t(COL_LABEL_MAP.title)}</span>
                        {showHiddenColTools && (
                            <div className={`items-center gap-0.5 ml-1 ${hoveredColumnId === 'title' || columnMenuId === 'title' ? 'flex' : 'hidden'}`}>
                                {visibleColumns.category === false && (
                                    <>
                                        <span className="text-gray-300 mx-0.5">|</span>
                                        <span className="text-gray-400 text-[10px]">{t('rdtask.page.table.category')}</span>
                                        <button
                                            type="button"
                                            onClick={(e) => { e.stopPropagation(); onSortByColumn('category'); }}
                                            className={`p-0.5 rounded hover:bg-gray-200 ${sortBy === 'category' ? 'text-blue-600' : 'text-gray-400'}`}
                                            title={t('common.sort')}
                                        >
                                            <SortIcon colKey="category" sortBy={sortBy} sortOrder={sortOrder} />
                                        </button>
                                        <button
                                            type="button"
                                            className={`filter-button p-0.5 rounded hover:bg-gray-200 ${categoryFilter.length > 0 ? 'text-blue-600' : 'text-gray-400'}`}
                                            title={t('common.filter')}
                                            onClick={(e) => { e.stopPropagation(); onToggleCategoryFilter(e); }}
                                        >
                                            <Filter size={12} />
                                        </button>
                                    </>
                                )}
                                {visibleColumns.iteration === false && (
                                    <>
                                        <span className="text-gray-300 mx-0.5">|</span>
                                        <span className="text-gray-400 text-[10px]">{t('rdtask.page.table.iteration')}</span>
                                        <button
                                            type="button"
                                            onClick={(e) => { e.stopPropagation(); onSortByColumn('iterationName'); }}
                                            className={`p-0.5 rounded hover:bg-gray-200 ${sortBy === 'iterationName' ? 'text-blue-600' : 'text-gray-400'}`}
                                            title={t('common.sort')}
                                        >
                                            <SortIcon colKey="iterationName" sortBy={sortBy} sortOrder={sortOrder} />
                                        </button>
                                        <button
                                            type="button"
                                            className={`filter-button p-0.5 rounded hover:bg-gray-200 ${iterationFilter.length > 0 ? 'text-blue-600' : 'text-gray-400'}`}
                                            title={t('common.filter')}
                                            onClick={(e) => { e.stopPropagation(); onToggleIterationFilter(e); }}
                                        >
                                            <Filter size={12} />
                                        </button>
                                    </>
                                )}
                            </div>
                        )}
                        <button
                            type="button"
                            className={`col-action-menu shrink-0 p-0.5 rounded hover:bg-gray-200 text-gray-400 hover:text-gray-600 transition-opacity ${
                                showTrigger
                                    ? 'opacity-100'
                                    : 'opacity-100 [@media(hover:hover)_and_(pointer:fine)]:opacity-0 [@media(hover:hover)_and_(pointer:fine)]:pointer-events-none'
                            }`}
                            onClick={(e) => {
                                e.stopPropagation();
                                if (columnMenuId === colId) {
                                    setColumnMenuId(null);
                                } else {
                                    closeAllFilterDropdowns();
                                    openDropdownAt('columnMenu', e, colId);
                                    setColumnMenuId(colId);
                                }
                            }}
                            title={t('requirement.table.columnActions') || 'Column actions'}
                        >
                            <MoreVertical size={14} />
                        </button>
                    </div>
                </th>
            );
        }

        return (
            <th
                key={colId}
                className={`px-6 py-4 ${widthCls} text-xs relative whitespace-nowrap overflow-visible`}
                onMouseEnter={() => setHoveredColumnId(colId)}
                onMouseLeave={() => { if (columnMenuId !== colId) setHoveredColumnId(null); }}
            >
                <div className="flex items-center gap-1">
                    <span>{t(COL_LABEL_MAP[colId])}</span>
                    {sortKey && (
                        <button type="button" onClick={() => onSortByColumn(sortKey)} className={`p-0.5 rounded hover:bg-gray-200 ${sortBy === sortKey ? 'text-blue-600' : 'text-gray-400'}`} title={t('common.sort')}>
                            <SortIcon colKey={sortKey} sortBy={sortBy} sortOrder={sortOrder} />
                        </button>
                    )}
                    {hasFilterButton && onFilterClick && (
                        <button type="button" className={`filter-button p-0.5 rounded hover:bg-gray-200 ${filterActive ? 'text-blue-600' : 'text-gray-400'}`} title={t('common.filter')} onClick={onFilterClick}>
                            <Filter size={12} />
                        </button>
                    )}
                    <button
                        type="button"
                        className={`col-action-menu shrink-0 p-0.5 rounded hover:bg-gray-200 text-gray-400 hover:text-gray-600 transition-opacity ${
                            showTrigger
                                ? 'opacity-100'
                                : 'opacity-100 [@media(hover:hover)_and_(pointer:fine)]:opacity-0 [@media(hover:hover)_and_(pointer:fine)]:pointer-events-none'
                        }`}
                        onClick={(e) => {
                            e.stopPropagation();
                            if (columnMenuId === colId) {
                                setColumnMenuId(null);
                            } else {
                                closeAllFilterDropdowns();
                                openDropdownAt('columnMenu', e, colId);
                                setColumnMenuId(colId);
                            }
                        }}
                        title={t('requirement.table.columnActions') || 'Column actions'}
                    >
                        <MoreVertical size={14} />
                    </button>
                </div>
            </th>
        );
    };

    const renderBodyCell = (task: RDTask, colId: ProjectRDTaskColumnId) => {
        switch (colId) {
            case 'title':
                return (
                    <td key={colId} className={`px-6 py-4 align-top ${colWidthClass('title')}`}>
                        <div className="flex flex-col min-w-0">
                            <span className={`font-medium break-words ${isTerminal(task.status) ? 'text-gray-400 line-through' : 'text-gray-900'}`}>
                                {task.title}
                            </span>
                            <div className="flex items-center gap-2 mt-1">
                                {task.projectName && (
                                    <span className="px-1.5 py-0.5 rounded text-[10px] bg-gray-100 text-gray-600 border border-gray-200 font-medium">
                                        {task.projectName}
                                    </span>
                                )}
                                {visibleColumns.category === false && task.category && (
                                    <span className={`px-1.5 py-0.5 rounded text-[10px] border ${getCategoryBadgeClass(task.category)}`}>
                                        {getCategoryLabel(task.category)}
                                    </span>
                                )}
                                {visibleColumns.iteration === false && (
                                    <span className="px-1.5 py-0.5 rounded text-[10px] border border-sky-100 bg-sky-50 text-sky-800 font-medium">
                                        {task.iterationName || t('rdtask.drawer.noIteration')}
                                    </span>
                                )}
                            </div>
                        </div>
                    </td>
                );
            case 'category':
                return (
                    <td key={colId} className={`px-6 py-4 align-top ${colWidthClass('category')}`}>
                        {task.category && (
                            <span className={`px-1.5 py-0.5 rounded text-[10px] border ${getCategoryBadgeClass(task.category)}`}>
                                {getCategoryLabel(task.category)}
                            </span>
                        )}
                    </td>
                );
            case 'assignee':
                return (
                    <td key={colId} className={`px-6 py-4 align-top ${colWidthClass('assignee')}`}>
                        {task.assignedToName ? (
                            <div className="flex items-center gap-2 text-sm text-gray-700 min-w-0">
                                <div className="w-6 h-6 shrink-0 rounded-full bg-blue-100 flex items-center justify-center text-blue-600 text-xs font-bold">
                                    {task.assignedToName.charAt(0)}
                                </div>
                                <span className="truncate" title={task.assignedToName}>{task.assignedToName}</span>
                            </div>
                        ) : (
                            <span className="text-sm text-gray-400 italic">{t('rdtask.assignedTo.unassigned')}</span>
                        )}
                    </td>
                );
            case 'priority':
                return (
                    <td key={colId} className={`px-6 py-4 align-top ${colWidthClass('priority')}`}>
                        <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border ${getPriorityBadgeClass(task.priority)}`}>
                            {t(`rdproject.priority.${task.priority.toLowerCase()}`)}
                        </span>
                    </td>
                );
            case 'iteration':
                return (
                    <td key={colId} className={`px-6 py-4 align-top ${colWidthClass('iteration')}`}>
                        <span className="text-sm text-gray-700 truncate block min-w-0" title={task.iterationName || ''}>
                            {task.iterationName || t('rdtask.drawer.noIteration')}
                        </span>
                    </td>
                );
            case 'createdAt':
                return (
                    <td key={colId} className={`px-6 py-4 align-top ${colWidthClass('createdAt')}`}>
                        <div className="flex flex-col gap-1 text-xs">
                            {task.createdAt && (
                                <div className="flex items-center gap-1.5 text-gray-500 whitespace-nowrap">
                                    <Calendar size={12} className="shrink-0" />
                                    <span className="whitespace-nowrap">{formatDateTimeShort(task.createdAt)}</span>
                                </div>
                            )}
                            {task.dueDate ? (
                                <div className={`flex items-center gap-1.5 whitespace-nowrap ${new Date(task.dueDate) < new Date() && !isTerminal(task.status) ? 'text-red-600 font-medium' : 'text-gray-600'}`}>
                                    <Clock size={12} className="shrink-0" />
                                    <span className="whitespace-nowrap">{formatDateTimeShort(task.dueDate)}</span>
                                </div>
                            ) : null}
                        </div>
                    </td>
                );
            case 'status':
                return (
                    <td key={colId} className={`px-6 py-4 align-top ${colWidthClass('status')}`}>
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${getStatusBadgeClass(task.status)}`}>
                            {t(`rdtask.drawer.status.${formatStatusKey(task.status)}`) || task.status}
                        </span>
                    </td>
                );
            case 'updatedAt': {
                const followUp = task.latestFollowUp;
                const activityData = followUp?.content ? parseActivityContent(followUp.content) : null;
                const plainText = activityData
                    ? activityData.changes.map(c => {
                        const label = t(`rdtask.activity.field.${c.field}`) || c.field;
                        const before = Array.isArray(c.before) ? c.before.join(', ') : translateValue(t, c.field, c.before);
                        const after = Array.isArray(c.after) ? c.after.join(', ') : translateValue(t, c.field, c.after);
                        return `${label}：${before || '-'} → ${after || '-'}`;
                    }).join('；')
                    : followUp?.content?.replace(/<[^>]+>/g, '').trim() || '';
                return (
                    <td key={colId} className={`px-6 py-4 relative align-top ${colWidthClass('updatedAt')}`}>
                        {followUp ? (
                            <div className="min-w-0 w-full pr-14 space-y-1">
                                <div className="flex w-full min-w-0 flex-nowrap items-center justify-start gap-0.5 text-xs">
                                    <span
                                        className="min-w-[3em] shrink truncate font-medium text-gray-900"
                                        title={followUp.userName}
                                    >
                                        {followUp.userName}
                                    </span>
                                    <span className="shrink-0 whitespace-nowrap text-gray-400 tabular-nums">
                                        {formatDateTimeShort(followUp.createdAt)}
                                    </span>
                                </div>
                                <p
                                    className="block w-full max-w-full min-w-0 text-xs leading-snug text-gray-500 truncate"
                                    title={plainText}
                                >
                                    {plainText}
                                </p>
                            </div>
                        ) : (
                            <span className="text-xs text-gray-400">{formatDateTimeShort(task.updatedAt)}</span>
                        )}
                        <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); onOpenFollowUp(task); }}
                            className="absolute right-6 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-blue-50 text-blue-600 border border-blue-100 hover:bg-blue-100 hover:border-blue-200 shadow-sm"
                            title={t('rdtask.page.addFollowUp')}
                        >
                            <MessageSquare size={12} />
                            <span>{t('rdtask.page.followUp')}</span>
                        </button>
                    </td>
                );
            }
            default:
                return null;
        }
    };

    const getGroupKey = (task: RDTask): string => {
        switch (groupBy) {
            case 'assignee': return task.assignedToName || t('rdtask.assignedTo.unassigned');
            case 'priority': return task.priority || 'Medium';
            case 'status': return task.status || 'New';
            case 'category': return task.category || 'Product Demand';
            case 'iteration': return (task.iterationId && task.iterationName) ? task.iterationId : PROJECT_RDTASK_ITERATION_NONE;
            default: return '';
        }
    };

    const getGroupLabel = (key: string): string => {
        if (groupBy === 'status') return t(`rdtask.drawer.status.${formatStatusKey(key)}`) || key;
        if (groupBy === 'priority') return t(`rdproject.priority.${key.toLowerCase()}`) || key;
        if (groupBy === 'category') return getCategoryLabel(key);
        if (groupBy === 'iteration') return getIterationGroupLabel(key);
        return key;
    };

    const groupedTasks = React.useMemo(() => {
        if (groupBy === 'none') return null;
        const groups = new Map<string, RDTask[]>();
        for (const task of tasks) {
            const key = getGroupKey(task);
            const arr = groups.get(key);
            if (arr) arr.push(task);
            else groups.set(key, [task]);
        }
        const entries = Array.from(groups.entries());
        if (groupBy === 'iteration') {
            entries.sort((a, b) => {
                const aIsNone = a[0] === PROJECT_RDTASK_ITERATION_NONE;
                const bIsNone = b[0] === PROJECT_RDTASK_ITERATION_NONE;
                if (aIsNone && !bIsNone) return 1;
                if (!aIsNone && bIsNone) return -1;
                return getGroupLabel(a[0]).localeCompare(getGroupLabel(b[0]), undefined, { sensitivity: 'base' });
            });
        }
        return entries;
    }, [tasks, groupBy]);

    return (
        <div className="flex-1 overflow-auto bg-gray-50/50">
            <div className="min-w-[800px]">
                <table className="w-full table-fixed text-left border-collapse">
                    <thead>
                        <tr className="bg-gray-50 border-b border-gray-200 text-xs uppercase text-gray-500 font-semibold">
                            {orderedVisibleColumns.map(renderHeaderCell)}
                        </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-gray-100">
                        {loading ? (
                            <tr>
                                <td colSpan={colCount} className="px-6 py-12 text-center text-gray-500">
                                    <Loader2 className="animate-spin inline-block mr-2" size={18} />
                                    {t('rdtask.page.loading')}
                                </td>
                            </tr>
                        ) : tasks.length === 0 ? (
                            <tr>
                                <td colSpan={colCount} className="px-6 py-16 text-center text-gray-500">
                                    <div className="flex flex-col items-center gap-2">
                                        <Target size={32} className="opacity-20" />
                                        <p className="font-medium">{t('rdtask.page.noTasks')}</p>
                                        <button onClick={onAddNew} className="mt-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors flex items-center gap-2 text-sm">
                                            <Plus size={16} />
                                            {t('rdtask.page.addTask') || 'Add Task'}
                                        </button>
                                    </div>
                                </td>
                            </tr>
                        ) : groupedTasks ? (
                            groupedTasks.map(([groupKey, groupTasks]) => {
                                const isCollapsed = collapsedGroups.has(groupKey);
                                return (
                                    <React.Fragment key={groupKey}>
                                        <tr
                                            className="bg-gray-50/80 cursor-pointer hover:bg-gray-100/80 transition-colors"
                                            onClick={() => onToggleGroupCollapse(groupKey)}
                                        >
                                            <td colSpan={colCount} className="px-6 py-2.5">
                                                <div className="flex items-center gap-2 text-sm font-semibold text-gray-700">
                                                    {isCollapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                                                    <span>{getGroupLabel(groupKey)}</span>
                                                    <span className="text-xs font-normal text-gray-400">({groupTasks.length})</span>
                                                </div>
                                            </td>
                                        </tr>
                                        {!isCollapsed && groupTasks.map(task => (
                                            <tr key={task.id} onClick={() => onEditTask(task)} className="hover:bg-blue-50/30 cursor-pointer transition-colors group">
                                                {orderedVisibleColumns.map(colId => renderBodyCell(task, colId))}
                                            </tr>
                                        ))}
                                    </React.Fragment>
                                );
                            })
                        ) : (
                            tasks.map(task => (
                                <tr key={task.id} onClick={() => onEditTask(task)} className="hover:bg-blue-50/30 cursor-pointer transition-colors group">
                                    {orderedVisibleColumns.map(colId => renderBodyCell(task, colId))}
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
};

export default RDTasksTableView;
