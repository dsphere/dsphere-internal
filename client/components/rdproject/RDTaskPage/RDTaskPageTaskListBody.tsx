import React, { useMemo } from 'react';
import {
    AlignJustify,
    ArrowDown,
    ArrowRight,
    ArrowUp,
    ArrowUpDown,
    CheckSquare,
    ChevronDown,
    ChevronLeft,
    ChevronRight,
    ClipboardList,
    Clock,
    Filter,
    GitBranch,
    Layers,
    Link,
    MessageSquare,
    MoreVertical,
    Paperclip,
    Rows3,
    Square,
    Star,
    Target,
    Trash2,
    User,
    X
} from 'lucide-react';
import type { Customer, ProductIteration, RDProject, RDTask, RDTaskSavedView, SalesMember } from '../../../types';
import { formatDateTimeShort } from '../../../utils/dateDisplay';
import { normalizeRdTaskStatus } from '../../../utils/rdTaskStatus';
import DatePicker from '../../uicontrols/DatePicker';
import MemberSingleSelect from '../../uicontrols/MemberSingleSelect';
import CustomerSelect from '../../uicontrols/CustomerSelect';
import { STANDARD_CARD_LIST_STYLES } from '../../uicontrols/StandardCardList';
import CardListFooterPager from '../../uicontrols/CardListFooterPager';
import UserNameAvatar from '../../uicontrols/UserNameAvatar';
import { getVibeAgentDisplayName, getVibeAgentLogoUrl } from '../../uicontrols/VibeAgentBrand';
import { ALL_TASK_STATUSES } from '../RDTaskDrawer.constants';
import { parseActivityContent, translateValue } from '../RDTaskActivityRenderer';
import type { RDTaskGroupBy, RDTaskTableColumnId } from './types';
import { getRDTaskColumnConfig, RDTASK_COLUMN_GROUPBY_MAP } from './TaskTableConstants';
import {
    getAutoIncrementTaskDisplayId,
    getListCategorySimpleBadgeClass,
    getListCategorySimpleLabel,
    getStatusBadgeClass,
    getStatusLabel,
    LIST_META_FIELD_TRIGGER_CLASS as listMetaFieldTriggerClass,
    listCategorySelectValue,
    type RdTaskTranslate
} from './rdTaskPageListDisplay.ts';
import { getGroupByBannerLabel, type TaskGroupEntry } from './useRDTaskPageTaskGrouping.ts';
import QuickPlanPopover from './QuickPlanPopover';

const resolveTaskAssigneeDisplay = (task: RDTask, members: SalesMember[]) => {
    const agentType = String(task.assigneeAgentType || '').trim().toLowerCase();
    const isAgent = String(task.assigneeType || '').trim() === 'agent' || Boolean(agentType);
    if (isAgent) {
        const displayName = String(task.assigneeAgentName || '').trim()
            || getVibeAgentDisplayName(agentType)
            || String(task.assignedToName || '').trim();
        return {
            name: displayName,
            avatarUrl: getVibeAgentLogoUrl(agentType),
        };
    }
    const member = members.find((m) => String(m.id) === String(task.assignedTo));
    return {
        name: member?.name || String(task.assignedToName || '').trim(),
        avatarUrl: member?.avatarUrl || '',
    };
};

export interface RDTaskPageTaskListBodyProps {
    t: RdTaskTranslate;
    activeSavedViewId: string;
    savedViews: RDTaskSavedView[];
    applySavedView: (viewId: string) => void;
    openSaveViewDialog: () => void;
    deleteActiveSavedView: () => void | Promise<void>;
    toggleRowDensity: () => void;
    isCompact: boolean;
    quickFilter: string;
    applyQuickFilterChip: (chipId: string) => void;
    listViewMode: 'table' | 'card';
    selectedTaskIds: string[];
    setSelectedTaskIds: React.Dispatch<React.SetStateAction<string[]>>;
    batchAssignee: string;
    setBatchAssignee: (v: string) => void;
    batchStatus: string;
    setBatchStatus: (v: string) => void;
    batchIteration: string;
    setBatchIteration: (v: string) => void;
    batchDueDate: string;
    setBatchDueDate: (v: string) => void;
    isBatchApplying: boolean;
    handleApplyBatchChanges: () => void | Promise<void>;
    assigneeOptions: SalesMember[];
    iterations: ProductIteration[];
    isGroupedMode: boolean;
    taskGroupBy: RDTaskGroupBy;
    setTaskGroupBy: (v: RDTaskGroupBy) => void;
    tableWidth: number;
    orderedVisibleColumns: RDTaskTableColumnId[];
    visibleColumns: Record<RDTaskTableColumnId, boolean>;
    getColWidth: (colId: RDTaskTableColumnId) => number;
    hoveredColumnId: RDTaskTableColumnId | null;
    setHoveredColumnId: (v: RDTaskTableColumnId | null) => void;
    columnMenuId: RDTaskTableColumnId | null;
    setColumnMenuId: (v: RDTaskTableColumnId | null) => void;
    sortBy: string;
    sortOrder: string;
    handleSortByColumn: (colKey: string) => void;
    showCategoryFilter: boolean;
    setShowCategoryFilter: (v: boolean) => void;
    showProductLineFilter: boolean;
    setShowProductLineFilter: (v: boolean) => void;
    showCustomersFilter: boolean;
    setShowCustomersFilter: (v: boolean) => void;
    showAssigneeFilter: boolean;
    setShowAssigneeFilter: (v: boolean) => void;
    showCreatedByFilter: boolean;
    setShowCreatedByFilter: (v: boolean) => void;
    showPriorityFilter: boolean;
    setShowPriorityFilter: (v: boolean) => void;
    showStatusFilter: boolean;
    setShowStatusFilter: (v: boolean) => void;
    setDropdownPortal: (v: { type: string; left: number; top: number; colId?: RDTaskTableColumnId } | null) => void;
    closeAllFilterDropdowns: () => void;
    openDropdownAt: (type: string, e: React.MouseEvent, colId?: RDTaskTableColumnId) => void;
    categoryFilter: string;
    customerIdsFilter: string[];
    productLineFilter: string[];
    priorityFilter: string[];
    statusFilter: string[];
    assigneeFilter: string[];
    createdByFilter: string[];
    loadingTasks: boolean;
    filteredTasks: RDTask[];
    filteredRequirements: RDTask[];
    toggleSelectAllVisible: () => void;
    toggleSelectTask: (taskId: string) => void;
    pagedGroupedView: TaskGroupEntry[];
    groupedView: TaskGroupEntry[];
    collapsedGroups: Set<string>;
    toggleGroupCollapse: (groupKey: string) => void;
    expandedTaskIds: Set<string>;
    toggleExpandTask: (taskId: string) => void;
    childrenMap: Record<string, RDTask[]>;
    members: SalesMember[];
    customers: Customer[];
    project: RDProject | undefined;
    handleEditTask: (task: RDTask) => void;
    handleOpenFollowUp: (task: RDTask) => void;
    handleCopyLink: (task: RDTask) => void;
    toggleTaskStar: (taskId: string) => void;
    starredTaskIds: Set<string>;
    rdTaskListInlineMetaEditEnabled: boolean;
    enterListMetaInlineRow: (id: string) => void;
    listMetaInlineEditRowId: string | null;
    setListMetaInlineEditRowId: (v: string | null) => void;
    listMetaEditSavingId: string | null;
    handleListTaskPatchSave: (taskId: string, patch: Partial<RDTask>) => void | Promise<void>;
    productLineOptionsForEdit: { id: string; name: string }[];
    setSelectedRequirementId: (id: string | null) => void;
    onResizeStart: (colId: RDTaskTableColumnId, e: React.MouseEvent) => void;
    page: number;
    limit: number;
    effectiveMeta: { total: number; totalPages: number };
    meta: { total: number; totalPages: number };
    updateParams: (updates: Record<string, string | null | undefined>) => void;
    setShowColumnsDropdown: React.Dispatch<React.SetStateAction<boolean>>;
    /** URL `:taskId` when task drawer route is active (highlights matching row). */
    routeTaskId: string | undefined;
    onQuickPlanSelect: (taskId: string, iterationId: string) => void | Promise<void>;
    onQuickPlanCreate: (taskId: string) => void;
}

export const RDTaskPageTaskListBody: React.FC<RDTaskPageTaskListBodyProps> = (p) => {
    const getListCategorySimpleLabelBound = (c?: string) => getListCategorySimpleLabel(c, p.t);
    const getStatusLabelBound = (s: string, req: boolean) => getStatusLabel(s, req, p.t);
    const {
        t,
        activeSavedViewId,
        savedViews,
        applySavedView,
        openSaveViewDialog,
        deleteActiveSavedView,
        toggleRowDensity,
        isCompact,
        quickFilter,
        applyQuickFilterChip,
        listViewMode,
        selectedTaskIds,
        setSelectedTaskIds,
        batchAssignee,
        setBatchAssignee,
        batchStatus,
        setBatchStatus,
        batchIteration,
        setBatchIteration,
        batchDueDate,
        setBatchDueDate,
        isBatchApplying,
        handleApplyBatchChanges,
        assigneeOptions,
        iterations,
        isGroupedMode,
        taskGroupBy,
        setTaskGroupBy,
        tableWidth,
        orderedVisibleColumns,
        visibleColumns,
        getColWidth,
        hoveredColumnId,
        setHoveredColumnId,
        columnMenuId,
        setColumnMenuId,
        sortBy,
        sortOrder,
        handleSortByColumn,
        showCategoryFilter,
        setShowCategoryFilter,
        showProductLineFilter,
        setShowProductLineFilter,
        showCustomersFilter,
        setShowCustomersFilter,
        showAssigneeFilter,
        setShowAssigneeFilter,
        showCreatedByFilter,
        setShowCreatedByFilter,
        showPriorityFilter,
        setShowPriorityFilter,
        showStatusFilter,
        setShowStatusFilter,
        setDropdownPortal,
        closeAllFilterDropdowns,
        openDropdownAt,
        categoryFilter,
        customerIdsFilter,
        productLineFilter,
        priorityFilter,
        statusFilter,
        assigneeFilter,
        createdByFilter,
        loadingTasks,
        filteredTasks,
        filteredRequirements,
        toggleSelectAllVisible,
        toggleSelectTask,
        pagedGroupedView,
        groupedView,
        collapsedGroups,
        toggleGroupCollapse,
        expandedTaskIds,
        toggleExpandTask,
        childrenMap,
        members,
        customers,
        project,
        handleEditTask,
        handleOpenFollowUp,
        handleCopyLink,
        toggleTaskStar,
        starredTaskIds,
        rdTaskListInlineMetaEditEnabled,
        enterListMetaInlineRow,
        listMetaInlineEditRowId,
        setListMetaInlineEditRowId,
        listMetaEditSavingId,
        handleListTaskPatchSave,
        productLineOptionsForEdit,
        setSelectedRequirementId,
        onResizeStart,
        page,
        limit,
        effectiveMeta,
        meta,
        updateParams,
        setShowColumnsDropdown,
        routeTaskId,
        onQuickPlanSelect,
        onQuickPlanCreate,
    } = p;

    const topLevelTasks = useMemo(
        () => [
            ...filteredRequirements,
            ...filteredTasks.filter(
                (task) => task.parentId === null || task.parentId === undefined || task.parentId === ''
            )
        ],
        [filteredTasks, filteredRequirements]
    );
    const visibleColumnCount = orderedVisibleColumns.length;
    const CARD_STATUS_COLUMNS = useMemo(
        () => ([
            'New',
            'InProgress',
            'ReadyForTest',
            'Testing',
            'TestFailed',
            'Suspended',
            'Closed',
            'Rejected'
        ] as RDTask['status'][]),
        []
    );
    const cardColumns = useMemo(() => {
        const bucket = new Map<string, RDTask[]>();
        CARD_STATUS_COLUMNS.forEach((status) => bucket.set(status, []));
        topLevelTasks.forEach((task) => {
            const normalized = normalizeRdTaskStatus(task.status);
            if (!bucket.has(normalized)) bucket.set(normalized, []);
            bucket.get(normalized)!.push(task);
        });
        return CARD_STATUS_COLUMNS.map((status) => ({
            status,
            label: getStatusLabelBound(status, false),
            items: bucket.get(status) || []
        }));
    }, [CARD_STATUS_COLUMNS, topLevelTasks, getStatusLabelBound]);

    return (
        <>
                <div className="px-6 py-3 border-b border-gray-100 bg-white flex flex-wrap items-center gap-2">
                    <select
                        value={activeSavedViewId}
                        onChange={(e) => applySavedView(e.target.value)}
                        className="px-3 py-1.5 text-xs font-medium border border-gray-200 rounded-full bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 min-w-[180px]"
                    >
                        <option value="">{t('rdtask.page.savedView.placeholder') || 'Saved Views'}</option>
                        {savedViews.map((view) => (
                            <option key={view.id} value={view.id}>{view.name}</option>
                        ))}
                    </select>
                    <button
                        type="button"
                        onClick={openSaveViewDialog}
                        className="px-3 py-1.5 rounded-full text-xs font-medium border border-gray-200 bg-white text-gray-700 hover:bg-gray-100"
                    >
                        {t('rdtask.page.savedView.saveCurrent') || 'Save Current View'}
                    </button>
                    <button
                        type="button"
                        onClick={deleteActiveSavedView}
                        disabled={!activeSavedViewId}
                        className="px-3 py-1.5 rounded-full text-xs font-medium border border-gray-200 bg-white text-gray-700 hover:bg-gray-100 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        {t('rdtask.page.savedView.delete') || 'Delete View'}
                    </button>
                    {listViewMode === 'table' && (
                        <button
                            type="button"
                            onClick={toggleRowDensity}
                            className={`p-1.5 rounded-lg border transition-colors ${isCompact ? 'bg-blue-50 text-blue-600 border-blue-200' : 'bg-white text-gray-500 border-gray-200 hover:bg-gray-100'}`}
                            title={isCompact ? (t('rdtask.page.density.comfortable') || 'Comfortable') : (t('rdtask.page.density.compact') || 'Compact')}
                        >
                            {isCompact ? <AlignJustify size={16} /> : <Rows3 size={16} />}
                        </button>
                    )}
                    <div className="h-5 w-px bg-gray-200" />
                    {[
                        { id: 'all', label: t('common.all') || 'All' },
                        { id: 'incomplete', label: t('rdtask.page.quick.incomplete') },
                        { id: 'my', label: t('rdtask.page.quick.myTasks') },
                        { id: 'blocked', label: t('rdtask.page.quick.blocked') },
                        { id: 'due_this_week', label: t('rdtask.page.quick.dueThisWeek') },
                        { id: 'updated_in_week', label: t('rdtask.page.quick.updatedInAWeek') }
                    ].map(chip => (
                        <button
                            key={chip.id}
                            onClick={() => applyQuickFilterChip(chip.id)}
                            className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${quickFilter === chip.id || (chip.id === 'all' && quickFilter === 'all')
                                ? 'bg-blue-50 text-blue-700 border-blue-200'
                                : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'
                                }`}
                        >
                            {chip.label}
                        </button>
                    ))}
                </div>

                {selectedTaskIds.length > 0 && (
                    <div className="px-6 py-3 border-b border-gray-100 bg-blue-50/50 flex flex-wrap items-center gap-2">
                        <span className="text-sm text-blue-700 font-medium">{selectedTaskIds.length} {t('rdtask.page.batch.selected')}</span>
                        <select
                            value={batchAssignee}
                            onChange={(e) => setBatchAssignee(e.target.value)}
                            className="px-2.5 py-1.5 text-sm border border-blue-200 rounded bg-white"
                        >
                            <option value="">{t('rdtask.page.batch.assignee')}</option>
                            <option value="unassigned">{t('rdtask.assignedTo.unassigned')}</option>
                            {assigneeOptions.map(member => (
                                <option key={member.id} value={String(member.id)}>{member.name}</option>
                            ))}
                        </select>
                        <select
                            value={batchStatus}
                            onChange={(e) => setBatchStatus(e.target.value)}
                            className="px-2.5 py-1.5 text-sm border border-blue-200 rounded bg-white"
                        >
                            <option value="">{t('rdtask.page.batch.status')}</option>
                            {ALL_TASK_STATUSES.map(({ val: status }) => status).map(status => (
                                <option key={status} value={status}>{status}</option>
                            ))}
                        </select>
                        <select
                            value={batchIteration}
                            onChange={(e) => setBatchIteration(e.target.value)}
                            className="px-2.5 py-1.5 text-sm border border-blue-200 rounded bg-white"
                        >
                            <option value="">{t('rdtask.page.batch.iteration')}</option>
                            <option value="none">{t('rdtask.drawer.noIteration') || 'No Iteration'}</option>
                            {iterations.map(iteration => (
                                <option key={iteration.id} value={iteration.id}>{iteration.name}</option>
                            ))}
                        </select>
                        <DatePicker
                            value={batchDueDate}
                            onChange={(date) => setBatchDueDate(date)}
                            className="w-[180px]"
                            placeholder={t('rdtask.drawer.dueDatePlaceholder')}
                        />
                        <button
                            onClick={() => void handleApplyBatchChanges()}
                            disabled={isBatchApplying}
                            className="px-3 py-1.5 text-xs font-medium rounded border border-blue-300 text-blue-700 bg-white hover:bg-blue-100 disabled:opacity-50"
                        >
                            {isBatchApplying ? (t('common.saving') || 'Saving...') : t('rdtask.page.batch.apply')}
                        </button>
                        <button
                            onClick={() => setSelectedTaskIds([])}
                            className="px-3 py-1.5 text-xs font-medium rounded border border-gray-300 text-gray-600 bg-white hover:bg-gray-100"
                        >
                            {t('rdtask.page.batch.clear')}
                        </button>
                    </div>
                )}

                {isGroupedMode && listViewMode === 'table' && (
                    <div className="px-6 py-2 bg-indigo-50 border-b border-indigo-100 flex items-center gap-2 text-sm">
                        <Layers size={14} className="text-indigo-500 shrink-0" />
                        <span className="text-indigo-700 font-medium">
                            {t('rdtask.page.groupedBy') || 'Grouped by'}:
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-xs font-semibold">
                            {getGroupByBannerLabel(taskGroupBy, t)}
                        </span>
                        <button
                            type="button"
                            onClick={() => setTaskGroupBy('none')}
                            className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs text-indigo-600 hover:bg-indigo-100 transition-colors"
                        >
                            <X size={12} />
                            {t('rdtask.page.clearGrouping') || 'Clear Grouping'}
                        </button>
                    </div>
                )}

                {listViewMode === 'table' ? (
                <div className={`${STANDARD_CARD_LIST_STYLES.listWrapper} overflow-x-auto min-w-0 w-full`}>
                    <table className={`text-left border-collapse table-fixed ${isCompact ? '[&_tbody_td]:py-1 [&_tbody_td]:px-4 [&_thead_th]:py-2 [&_thead_th]:px-4 text-[13px]' : ''}`} style={{ width: tableWidth, minWidth: '100%' }}>
                        <thead className="sticky top-0 z-10">
                            <tr className="bg-gray-50 border-b border-gray-200 text-xs uppercase text-gray-500 font-semibold">
                                <th className="pl-6 pr-2 py-4 w-12 shrink-0">
                                    <div className="flex items-center">
                                        <span className="inline-block w-[18px] mr-1.5 shrink-0" aria-hidden="true" />
                                        <button type="button" onClick={toggleSelectAllVisible} className="text-gray-500 hover:text-gray-700">
                                            {filteredTasks.length > 0 && filteredTasks.every(task => selectedTaskIds.includes(task.id)) ? <CheckSquare size={16} /> : <Square size={16} />}
                                        </button>
                                    </div>
                                </th>
                                {orderedVisibleColumns.map((colId, colIdx) => {
                                    const col = getRDTaskColumnConfig(colId);
                                    const showTrigger = hoveredColumnId === colId || columnMenuId === colId;
                                    const showMenu = columnMenuId === colId;
                                    const groupByKey = RDTASK_COLUMN_GROUPBY_MAP[colId];
                                    const isGroupedByThis = groupByKey && taskGroupBy === groupByKey;
                                    return (
                                        <th
                                            key={colId}
                                            className={`${colId === 'title' ? 'pl-3 pr-4' : 'px-6'} py-4 text-xs relative whitespace-nowrap overflow-visible transition-colors duration-150 text-left ${isGroupedByThis ? 'font-bold text-indigo-700 bg-indigo-50/60' : 'font-medium'}`}
                                            style={{ width: getColWidth(colId), minWidth: col.minWidth }}
                                            onMouseEnter={() => setHoveredColumnId(colId)}
                                            onMouseLeave={() => { if (columnMenuId !== colId) setHoveredColumnId(null); }}
                                        >
                                            <div className="flex items-center gap-1">
                                                <div className="flex-1 min-w-0 flex items-center">
                                                    {colId === 'taskNo' && <span>{t(col.labelKey)}</span>}
                                                    {colId === 'title' && (
                                                        <div className="flex items-center gap-0.5">
                                                            <span>{t(col.labelKey)}</span>
                                                            {(visibleColumns['customers'] === false || visibleColumns['category'] === false || visibleColumns['productLine'] === false || visibleColumns['iteration'] === false) && (
                                                                <div className={`items-center gap-0.5 ml-1 ${hoveredColumnId === 'title' || columnMenuId === 'title' ? 'flex' : 'hidden'}`}>
                                                                    {visibleColumns['customers'] === false && (
                                                                        <>
                                                                            <span className="text-gray-300 mx-0.5">|</span>
                                                                            <span className="text-gray-400 text-[10px]">{t(getRDTaskColumnConfig('customers').labelKey)}</span>
                                                                            <button onClick={(e) => { e.stopPropagation(); handleSortByColumn('customerName'); }} className={`p-0.5 rounded hover:bg-gray-200 ${sortBy === 'customerName' ? 'text-blue-600' : 'text-gray-400'}`} title={t('common.sort')}>{sortBy === 'customerName' && sortOrder === 'desc' ? <ArrowDown size={12} /> : sortBy === 'customerName' && sortOrder === 'asc' ? <ArrowUp size={12} /> : <ArrowUpDown size={12} />}</button>
                                                                            <button onClick={(e) => { e.stopPropagation(); if (showCustomersFilter) { setShowCustomersFilter(false); setDropdownPortal(null); } else { closeAllFilterDropdowns(); openDropdownAt('customers', e); setShowCustomersFilter(true); } }} className={`p-0.5 rounded hover:bg-gray-200 ${customerIdsFilter.length > 0 ? 'text-blue-600' : 'text-gray-400'}`} title={t('common.filter')}><Filter size={12} /></button>
                                                                        </>
                                                                    )}
                                                                    {visibleColumns['category'] === false && (
                                                                        <>
                                                                            <span className="text-gray-300 mx-0.5">|</span>
                                                                            <span className="text-gray-400 text-[10px]">{t(getRDTaskColumnConfig('category').labelKey)}</span>
                                                                            <button onClick={(e) => { e.stopPropagation(); handleSortByColumn('category'); }} className={`p-0.5 rounded hover:bg-gray-200 ${sortBy === 'category' ? 'text-blue-600' : 'text-gray-400'}`} title={t('common.sort')}>{sortBy === 'category' && sortOrder === 'desc' ? <ArrowDown size={12} /> : sortBy === 'category' && sortOrder === 'asc' ? <ArrowUp size={12} /> : <ArrowUpDown size={12} />}</button>
                                                                            <button onClick={(e) => { e.stopPropagation(); if (showCategoryFilter) { setDropdownPortal(null); setShowCategoryFilter(false); } else { closeAllFilterDropdowns(); setDropdownPortal({ type: 'category', left: e.currentTarget.getBoundingClientRect().left, top: e.currentTarget.getBoundingClientRect().bottom + 4 }); setShowCategoryFilter(true); } }} className={`p-0.5 rounded hover:bg-gray-200 ${categoryFilter !== 'all' ? 'text-blue-600' : 'text-gray-400'}`} title={t('common.filter')}><Filter size={12} /></button>
                                                                        </>
                                                                    )}
                                                                    {visibleColumns['productLine'] === false && (
                                                                        <>
                                                                            <span className="text-gray-300 mx-0.5">|</span>
                                                                            <span className="text-gray-400 text-[10px]">{t(getRDTaskColumnConfig('productLine').labelKey)}</span>
                                                                            <button onClick={(e) => { e.stopPropagation(); handleSortByColumn('productLineName'); }} className={`p-0.5 rounded hover:bg-gray-200 ${sortBy === 'productLineName' ? 'text-blue-600' : 'text-gray-400'}`} title={t('common.sort')}>{sortBy === 'productLineName' && sortOrder === 'desc' ? <ArrowDown size={12} /> : sortBy === 'productLineName' && sortOrder === 'asc' ? <ArrowUp size={12} /> : <ArrowUpDown size={12} />}</button>
                                                                            <button onClick={(e) => { e.stopPropagation(); if (showProductLineFilter) { setShowProductLineFilter(false); setDropdownPortal(null); } else { closeAllFilterDropdowns(); openDropdownAt('productLine', e); setShowProductLineFilter(true); } }} className={`p-0.5 rounded hover:bg-gray-200 ${productLineFilter.length > 0 ? 'text-blue-600' : 'text-gray-400'}`} title={t('common.filter')}><Filter size={12} /></button>
                                                                        </>
                                                                    )}
                                                                    {visibleColumns['iteration'] === false && (
                                                                        <>
                                                                            <span className="text-gray-300 mx-0.5">|</span>
                                                                            <span className="text-gray-400 text-[10px]">{t(getRDTaskColumnConfig('iteration').labelKey)}</span>
                                                                            <button onClick={(e) => { e.stopPropagation(); handleSortByColumn('iterationName'); }} className={`p-0.5 rounded hover:bg-gray-200 ${sortBy === 'iterationName' ? 'text-blue-600' : 'text-gray-400'}`} title={t('common.sort')}>{sortBy === 'iterationName' && sortOrder === 'desc' ? <ArrowDown size={12} /> : sortBy === 'iterationName' && sortOrder === 'asc' ? <ArrowUp size={12} /> : <ArrowUpDown size={12} />}</button>
                                                                        </>
                                                                    )}
                                                                </div>
                                                            )}
                                                        </div>
                                                    )}
                                                    {colId === 'customers' && (
                                                        <>
                                                            <span>{t(col.labelKey)}</span>
                                                            <button onClick={(e) => { e.stopPropagation(); handleSortByColumn('customerName'); }} className={`p-1 rounded hover:bg-gray-200 ${sortBy === 'customerName' ? 'text-blue-600' : ''}`} title={t('common.sort')}>{sortBy === 'customerName' && sortOrder === 'desc' ? <ArrowDown size={14} /> : sortBy === 'customerName' && sortOrder === 'asc' ? <ArrowUp size={14} /> : <ArrowUpDown size={14} />}</button>
                                                            <button onClick={(e) => { e.stopPropagation(); if (showCustomersFilter) { setShowCustomersFilter(false); setDropdownPortal(null); } else { closeAllFilterDropdowns(); openDropdownAt('customers', e); setShowCustomersFilter(true); } }} className={`filter-button p-1 rounded hover:bg-gray-200 ml-0.5 ${customerIdsFilter.length > 0 ? 'text-blue-600' : ''}`} title={t('common.filter')}><Filter size={14} /></button>
                                                        </>
                                                    )}
                                                    {colId === 'category' && (
                                                        <>
                                                            <span>{t(col.labelKey)}</span>
                                                            <button onClick={(e) => { e.stopPropagation(); handleSortByColumn('category'); }} className={`p-1 rounded hover:bg-gray-200 ${sortBy === 'category' ? 'text-blue-600' : ''}`} title={t('common.sort')}>{sortBy === 'category' && sortOrder === 'desc' ? <ArrowDown size={14} /> : sortBy === 'category' && sortOrder === 'asc' ? <ArrowUp size={14} /> : <ArrowUpDown size={14} />}</button>
                                                            <button
                                                                onClick={(e) => { e.stopPropagation(); if (showCategoryFilter) { setDropdownPortal(null); setShowCategoryFilter(false); } else { closeAllFilterDropdowns(); setDropdownPortal({ type: 'category', left: e.currentTarget.getBoundingClientRect().left, top: e.currentTarget.getBoundingClientRect().bottom + 4 }); setShowCategoryFilter(true); } }}
                                                                className={`filter-button p-1 rounded hover:bg-gray-200 transition-colors ml-0.5 ${categoryFilter !== 'all' ? 'text-blue-600' : ''}`}
                                                                title={t('common.filter')}
                                                            >
                                                                <Filter size={14} />
                                                            </button>
                                                        </>
                                                    )}
                                                    {colId === 'productLine' && (
                                                        <>
                                                            <span>{t(col.labelKey)}</span>
                                                            <button onClick={(e) => { e.stopPropagation(); handleSortByColumn('productLineName'); }} className={`p-1 rounded hover:bg-gray-200 ${sortBy === 'productLineName' ? 'text-blue-600' : ''}`} title={t('common.sort')}>{sortBy === 'productLineName' && sortOrder === 'desc' ? <ArrowDown size={14} /> : sortBy === 'productLineName' && sortOrder === 'asc' ? <ArrowUp size={14} /> : <ArrowUpDown size={14} />}</button>
                                                            <button onClick={(e) => { e.stopPropagation(); if (showProductLineFilter) { setShowProductLineFilter(false); setDropdownPortal(null); } else { closeAllFilterDropdowns(); openDropdownAt('productLine', e); setShowProductLineFilter(true); } }} className={`filter-button p-1 rounded hover:bg-gray-200 ml-0.5 ${productLineFilter.length > 0 ? 'text-blue-600' : ''}`} title={t('common.filter')}><Filter size={14} /></button>
                                                        </>
                                                    )}
                                                    {colId === 'iteration' && (<><span>{t(col.labelKey)}</span><button onClick={(e) => { e.stopPropagation(); handleSortByColumn('iterationName'); }} className={`p-1 rounded hover:bg-gray-200 ml-0.5 ${sortBy === 'iterationName' ? 'text-blue-600' : ''}`} title={t('common.sort')}>{sortBy === 'iterationName' && sortOrder === 'desc' ? <ArrowDown size={14} /> : sortBy === 'iterationName' && sortOrder === 'asc' ? <ArrowUp size={14} /> : <ArrowUpDown size={14} />}</button></>)}
                                                    {colId === 'createdAndAssignee' && (
                                                        <>
                                                            <span>{t(col.labelKey)}</span>
                                                            <button onClick={(e) => { e.stopPropagation(); handleSortByColumn('assigneeName'); }} className={`p-1 rounded hover:bg-gray-200 ${sortBy === 'assigneeName' ? 'text-blue-600' : ''}`} title={t('common.sort')}>{sortBy === 'assigneeName' && sortOrder === 'desc' ? <ArrowDown size={14} /> : sortBy === 'assigneeName' && sortOrder === 'asc' ? <ArrowUp size={14} /> : <ArrowUpDown size={14} />}</button>
                                                            <button onClick={(e) => { e.stopPropagation(); if (showAssigneeFilter) { setShowAssigneeFilter(false); setDropdownPortal(null); } else { closeAllFilterDropdowns(); openDropdownAt('assignee', e); setShowAssigneeFilter(true); } }} className={`filter-button p-1 rounded hover:bg-gray-200 ml-0.5 ${assigneeFilter.length > 0 ? 'text-blue-600' : ''}`} title={t('common.filter') + ' (负责人)'}><Filter size={14} /></button>
                                                            <button onClick={(e) => { e.stopPropagation(); if (showCreatedByFilter) { setShowCreatedByFilter(false); setDropdownPortal(null); } else { closeAllFilterDropdowns(); openDropdownAt('createdBy', e); setShowCreatedByFilter(true); } }} className={`filter-button p-1 rounded hover:bg-gray-200 ml-0.5 ${createdByFilter.length > 0 ? 'text-blue-600' : ''}`} title={t('common.filter') + ' (创建人)'}><Filter size={14} /></button>
                                                        </>
                                                    )}
                                                    {colId === 'priority' && (
                                                        <>
                                                            <span>{t(col.labelKey)}</span>
                                                            <button onClick={(e) => { e.stopPropagation(); handleSortByColumn('priority'); }} className={`p-1 rounded hover:bg-gray-200 ${sortBy === 'priority' ? 'text-blue-600' : ''}`} title={t('common.sort')}>{sortBy === 'priority' && sortOrder === 'desc' ? <ArrowDown size={14} /> : sortBy === 'priority' && sortOrder === 'asc' ? <ArrowUp size={14} /> : <ArrowUpDown size={14} />}</button>
                                                            <button onClick={(e) => { e.stopPropagation(); if (showPriorityFilter) { setShowPriorityFilter(false); setDropdownPortal(null); } else { closeAllFilterDropdowns(); openDropdownAt('priority', e); setShowPriorityFilter(true); } }} className={`filter-button p-1 rounded hover:bg-gray-200 ml-0.5 ${priorityFilter.length > 0 ? 'text-blue-600' : ''}`} title={t('common.filter')}><Filter size={14} /></button>
                                                        </>
                                                    )}
                                                    {colId === 'createdAt' && (<><span>{t(col.labelKey)}</span><button onClick={(e) => { e.stopPropagation(); handleSortByColumn('createdAt'); }} className={`p-1 rounded hover:bg-gray-200 ml-0.5 ${sortBy === 'createdAt' ? 'text-blue-600' : ''}`} title={t('common.sort')}>{sortBy === 'createdAt' && sortOrder === 'desc' ? <ArrowDown size={14} /> : sortBy === 'createdAt' && sortOrder === 'asc' ? <ArrowUp size={14} /> : <ArrowUpDown size={14} />}</button></>)}
                                                    {colId === 'status' && (
                                                        <>
                                                            <span>{t(col.labelKey)}</span>
                                                            <button onClick={(e) => { e.stopPropagation(); handleSortByColumn('status'); }} className={`p-1 rounded hover:bg-gray-200 ${sortBy === 'status' ? 'text-blue-600' : ''}`} title={t('common.sort')}>{sortBy === 'status' && sortOrder === 'desc' ? <ArrowDown size={14} /> : sortBy === 'status' && sortOrder === 'asc' ? <ArrowUp size={14} /> : <ArrowUpDown size={14} />}</button>
                                                            <button onClick={(e) => { e.stopPropagation(); if (showStatusFilter) { setShowStatusFilter(false); setDropdownPortal(null); } else { closeAllFilterDropdowns(); openDropdownAt('status', e); setShowStatusFilter(true); } }} className={`filter-button p-1 rounded hover:bg-gray-200 ml-0.5 ${statusFilter.length > 0 ? 'text-blue-600' : ''}`} title={t('common.filter')}><Filter size={14} /></button>
                                                        </>
                                                    )}
                                                    {colId === 'cursorBranch' && <span>{t(col.labelKey)}</span>}
                                                    {colId === 'workflowProgress' && <span>{t(col.labelKey)}</span>}
                                                    {colId === 'updatedAt' && (<><span>{t(col.labelKey)}</span><button onClick={(e) => { e.stopPropagation(); handleSortByColumn('updatedAt'); }} className={`p-1 rounded hover:bg-gray-200 ml-0.5 ${sortBy === 'updatedAt' ? 'text-blue-600' : ''}`} title={t('common.sort')}>{sortBy === 'updatedAt' && sortOrder === 'desc' ? <ArrowDown size={14} /> : sortBy === 'updatedAt' && sortOrder === 'asc' ? <ArrowUp size={14} /> : <ArrowUpDown size={14} />}</button></>)}
                                                </div>
                                                <button type="button" className={`col-action-menu shrink-0 p-0.5 rounded hover:bg-gray-200 text-gray-400 hover:text-gray-600 transition-opacity ${showTrigger ? 'opacity-100' : 'opacity-0 pointer-events-none'}`} onClick={(e) => { e.stopPropagation(); if (showMenu) { setColumnMenuId(null); setDropdownPortal(null); } else { closeAllFilterDropdowns(); setShowColumnsDropdown(false); openDropdownAt('columnMenu', e, colId); setColumnMenuId(colId); } }} title={t('requirement.table.columnActions') || 'Column actions'}>
                                                    <MoreVertical size={14} />
                                                </button>
                                            </div>
                                            <div
                                                className={`absolute right-0 top-[30%] h-[40%] w-[5px] cursor-col-resize z-20 transition-opacity duration-200 ${showTrigger ? 'opacity-100' : 'opacity-0'}`}
                                                style={{ transform: 'translateX(50%)' }}
                                                onMouseDown={(e) => onResizeStart(colId, e)}
                                            >
                                                <div className="absolute left-1/2 top-0 h-full w-px" style={{ backgroundColor: '#e8e8e8' }} />
                                            </div>
                                        </th>
                                    );
                                })}
                            </tr>
                        </thead>
                        <tbody className="bg-white divide-y divide-gray-100">
                            {loadingTasks && topLevelTasks.length === 0 ? (
                                <tr>
                                    <td colSpan={visibleColumnCount + 1} className="px-6 py-12 text-center text-gray-500">
                                        {t('rdtask.page.loading')}
                                    </td>
                                </tr>
                            ) : topLevelTasks.length === 0 ? (
                                <tr>
                                    <td colSpan={visibleColumnCount + 1} className="px-6 py-16 text-center text-gray-500">
                                        <div className="flex flex-col items-center gap-2">
                                            <Target size={32} className="opacity-20" />
                                            <p className="font-medium">{t('rdtask.page.noTasks')}</p>
                                            <p className="text-xs">{t('rdtask.page.createFirst')}</p>
                                        </div>
                                    </td>
                                </tr>
                            ) : (
                                pagedGroupedView.map(({ groupKey, groupLabel, count, items }) => (
                                    <React.Fragment key={groupKey}>
                                        {taskGroupBy !== 'none' && groupLabel && (
                                            <tr className="bg-gray-100 border-y border-gray-200 cursor-pointer select-none hover:bg-gray-200/60 transition-colors" onClick={() => toggleGroupCollapse(groupKey)}>
                                                <td colSpan={visibleColumnCount + 1} className="px-6 py-2.5 text-sm font-semibold text-gray-700">
                                                    <span className="inline-flex items-center gap-1.5">
                                                        {collapsedGroups.has(groupKey) ? <ChevronRight size={14} className="text-gray-400 shrink-0" /> : <ChevronDown size={14} className="text-gray-400 shrink-0" />}
                                                        {groupLabel}
                                                        <span className="font-normal text-gray-500">({count})</span>
                                                    </span>
                                                </td>
                                            </tr>
                                        )}
                                        {!(taskGroupBy !== 'none' && collapsedGroups.has(groupKey)) && items.map((task) => {
                                            const isRequirement = (task as any).itemType === 'Requirement';
                                            const children = isRequirement ? [] : (childrenMap[task.id] || []);
                                            const isExpanded = expandedTaskIds.has(task.id);
                                            const isSelected = routeTaskId === task.id;
                                            const isListMetaEditingRow =
                                                rdTaskListInlineMetaEditEnabled && !isRequirement && listMetaInlineEditRowId === task.id;
                                            const listMetaCellClickable = rdTaskListInlineMetaEditEnabled && !isRequirement;
                                            return (
                                                <React.Fragment key={task.id}>
                                                    <tr
                                                        data-rd-list-meta-edit-row={!isRequirement ? task.id : undefined}
                                                        onClick={() => { isRequirement ? setSelectedRequirementId(task.id) : handleEditTask(task); }}
                                                        className={`${isCompact ? 'h-[42px]' : 'h-[60px]'} cursor-pointer transition-colors group ${isSelected ? 'bg-blue-50' : ''} ${isRequirement ? 'bg-teal-50/20 hover:bg-teal-50/50' : (starredTaskIds.has(String(task.id)) ? 'bg-amber-50/35 hover:bg-amber-50/60' : 'bg-white hover:bg-gray-50/90')} ${isListMetaEditingRow ? 'ring-2 ring-inset ring-blue-400/55 bg-blue-50/35 z-[1] relative' : ''}`}
                                                    >
                                                        <td className="pl-6 pr-2 py-4 shrink-0" onClick={(e) => e.stopPropagation()}>
                                                            {!isRequirement ? (
                                                                <div className="relative flex items-center">
                                                                    {task.hasChildren ? (
                                                                        <button
                                                                            type="button"
                                                                            onClick={(e) => { e.stopPropagation(); toggleExpandTask(task.id); }}
                                                                            className="mr-1.5 h-5 w-5 text-gray-400 hover:text-gray-600 inline-flex items-center justify-center shrink-0"
                                                                            aria-label={isExpanded ? 'Collapse subtasks' : 'Expand subtasks'}
                                                                        >
                                                                            {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                                                                        </button>
                                                                    ) : (
                                                                        <span className="inline-block w-5 mr-1.5 shrink-0" aria-hidden="true" />
                                                                    )}
                                                                    <button type="button" onClick={() => toggleSelectTask(task.id)} className="text-gray-500 hover:text-blue-600">
                                                                        {selectedTaskIds.includes(task.id) ? <CheckSquare size={16} /> : <Square size={16} />}
                                                                    </button>
                                                                </div>
                                                            ) : (
                                                                <ClipboardList size={16} className="text-teal-500" />
                                                            )}
                                                        </td>
                                                        {orderedVisibleColumns.map((colId) => {
                                                            const col = getRDTaskColumnConfig(colId);
                                                            const listEditCellOverflowVisible = isListMetaEditingRow && (colId === 'createdAndAssignee' || colId === 'customers');
                                                            return (
                                                                <td key={colId} className={`${colId === 'title' ? 'pl-6 pr-4' : 'px-6'} py-4 transition-colors duration-150 min-w-0 text-left ${listEditCellOverflowVisible ? 'overflow-visible z-[5]' : 'overflow-hidden text-ellipsis'}`} style={{ width: getColWidth(colId), minWidth: col.minWidth }} onMouseEnter={() => setHoveredColumnId(colId)} onMouseLeave={() => { if (columnMenuId !== colId) setHoveredColumnId(null); }}>
                                                                    {colId === 'taskNo' && (
                                                                        <span className="inline-block text-xs font-mono text-gray-500 tabular-nums">
                                                                            {task.taskNo ? String(task.taskNo).padStart(4, '0') : getAutoIncrementTaskDisplayId(task.id)}
                                                                        </span>
                                                                    )}
                                                                    {colId === 'title' && (
                                                                        <div className="flex flex-col min-w-0 text-left">
                                                                            {!isRequirement && isListMetaEditingRow ? (
                                                                                <div className="flex items-center gap-1.5 min-w-0">
                                                                                    <button type="button" onClick={(e) => { e.stopPropagation(); toggleTaskStar(task.id); }} className={`p-0.5 rounded shrink-0 ${starredTaskIds.has(String(task.id)) ? 'text-amber-500 hover:bg-amber-100' : 'text-gray-300 hover:bg-amber-50'}`}><Star size={14} fill={starredTaskIds.has(String(task.id)) ? 'currentColor' : 'none'} /></button>
                                                                                    <input
                                                                                        type="text"
                                                                                        defaultValue={task.title}
                                                                                        key={`rd-title-${task.id}`}
                                                                                        disabled={listMetaEditSavingId === task.id}
                                                                                        onClick={(e) => e.stopPropagation()}
                                                                                        onMouseDown={(e) => e.stopPropagation()}
                                                                                        onBlur={(e) => {
                                                                                            const v = e.currentTarget.value.trim();
                                                                                            if (v && v !== task.title) void handleListTaskPatchSave(task.id, { title: v });
                                                                                        }}
                                                                                        className={`w-full min-w-0 font-medium border border-gray-300 rounded-lg px-2 py-1 text-gray-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 ${isCompact ? 'text-sm' : ''}`}
                                                                                    />
                                                                                </div>
                                                                            ) : (
                                                                                <div className="flex items-center gap-1.5 min-w-0">
                                                                                    {!isRequirement && (
                                                                                        <button type="button" onClick={(e) => { e.stopPropagation(); toggleTaskStar(task.id); }} className={`p-0.5 rounded shrink-0 ${starredTaskIds.has(String(task.id)) ? 'text-amber-500 hover:bg-amber-100' : 'text-gray-300 hover:bg-amber-50'}`}><Star size={14} fill={starredTaskIds.has(String(task.id)) ? 'currentColor' : 'none'} /></button>
                                                                                    )}
                                                                                    <span
                                                                                        role={listMetaCellClickable ? 'button' : undefined}
                                                                                        tabIndex={listMetaCellClickable ? 0 : undefined}
                                                                                        className={`font-medium truncate text-left ${isCompact ? 'text-sm' : ''} ${['Closed', 'Rejected'].includes(task.status) ? 'text-gray-400 line-through' : 'text-gray-900'} ${listMetaCellClickable ? 'outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1 rounded cursor-pointer' : ''}`}
                                                                                        title={task.title}
                                                                                        onClick={listMetaCellClickable ? (e) => { e.stopPropagation(); enterListMetaInlineRow(task.id); } : undefined}
                                                                                        onKeyDown={listMetaCellClickable ? (e) => {
                                                                                            if (e.key === 'Enter' || e.key === ' ') {
                                                                                                e.preventDefault();
                                                                                                e.stopPropagation();
                                                                                                enterListMetaInlineRow(task.id);
                                                                                            }
                                                                                        } : undefined}
                                                                                    >
                                                                                        {task.title}
                                                                                    </span>
                                                                                    {!isRequirement && !task.iterationId && (
                                                                                        <QuickPlanPopover
                                                                                            t={t}
                                                                                            taskId={task.id}
                                                                                            iterations={iterations}
                                                                                            onSelectIteration={onQuickPlanSelect}
                                                                                            onCreateIteration={onQuickPlanCreate}
                                                                                        />
                                                                                    )}
                                                                                </div>
                                                                            )}
                                                                            {!isCompact && !isListMetaEditingRow && (() => {
                                                                                const hiddenTags: React.ReactNode[] = [];
                                                                                if (visibleColumns['customers'] === false) {
                                                                                    const names = task.customerShortNames || task.customerNames || [];
                                                                                    if (names.length > 0) hiddenTags.push(<span key="cust" className="px-1.5 py-0.5 rounded-full text-xs bg-sky-50 text-sky-700 border border-sky-100 truncate max-w-[120px]" title={names.join(', ')}>{names.length > 1 ? `${names[0]} +${names.length - 1}` : names[0]}</span>);
                                                                                }
                                                                                if (visibleColumns['category'] === false && task.category) hiddenTags.push(<span key="cat" className={`px-1.5 py-0.5 rounded text-xs border ${getListCategorySimpleBadgeClass(task.category)}`}>{getListCategorySimpleLabelBound(task.category)}</span>);
                                                                                if (visibleColumns['productLine'] === false && task.productLineName) hiddenTags.push(<span key="pl" className="px-1.5 py-0.5 rounded-full text-xs bg-emerald-50 text-emerald-700 border border-emerald-100">{task.productLineName}</span>);
                                                                                if (visibleColumns['iteration'] === false && task.iterationName) hiddenTags.push(<span key="iter" className="px-1.5 py-0.5 rounded-full text-xs bg-indigo-50 text-indigo-700 border border-indigo-100">{task.iterationName}</span>);
                                                                                if (hiddenTags.length === 0) return null;
                                                                                return <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">{hiddenTags.map((tag, i) => <React.Fragment key={i}>{i > 0 && <span className="text-gray-300 text-xs">·</span>}{tag}</React.Fragment>)}</div>;
                                                                            })()}
                                                                        </div>
                                                                    )}
                                                                    {colId === 'customers' && (() => {
                                                                        const names = task.customerShortNames || task.customerNames || [];
                                                                        if (!isRequirement && isListMetaEditingRow) {
                                                                            return (
                                                                                <div className="min-w-0 w-full" onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}>
                                                                                    <CustomerSelect
                                                                                        multiple
                                                                                        value={(task.customerIds || []).map(String)}
                                                                                        customers={customers}
                                                                                        disabled={listMetaEditSavingId === task.id}
                                                                                        onChange={(v) => {
                                                                                            const arr = Array.isArray(v) ? v.map(String) : (v ? [String(v)] : []);
                                                                                            void handleListTaskPatchSave(task.id, { customerIds: arr });
                                                                                        }}
                                                                                        portalDropdown
                                                                                        compactTrigger
                                                                                        className="text-xs w-full"
                                                                                    />
                                                                                </div>
                                                                            );
                                                                        }
                                                                        if (names.length === 0) return <span className="text-gray-400 text-xs">-</span>;
                                                                        return (
                                                                            <div
                                                                                role={listMetaCellClickable ? 'button' : undefined}
                                                                                tabIndex={listMetaCellClickable ? 0 : undefined}
                                                                                className={`flex flex-wrap gap-1 min-w-0 text-left ${listMetaCellClickable ? listMetaFieldTriggerClass : ''}`}
                                                                                title={names.join(', ')}
                                                                                onClick={listMetaCellClickable ? (e) => { e.stopPropagation(); enterListMetaInlineRow(task.id); } : undefined}
                                                                                onKeyDown={listMetaCellClickable ? (e) => {
                                                                                    if (e.key === 'Enter' || e.key === ' ') {
                                                                                        e.preventDefault();
                                                                                        e.stopPropagation();
                                                                                        enterListMetaInlineRow(task.id);
                                                                                    }
                                                                                } : undefined}
                                                                            >
                                                                                {names.slice(0, 2).map((n, i) => <span key={i} className="inline-flex px-1.5 py-0.5 rounded-full text-xs bg-sky-50 text-sky-700 border border-sky-100 truncate max-w-[100px]">{n}</span>)}
                                                                                {names.length > 2 && <span className="text-xs text-gray-400">+{names.length - 2}</span>}
                                                                            </div>
                                                                        );
                                                                    })()}
                                                                    {colId === 'category' && (
                                                                        !isRequirement && isListMetaEditingRow ? (
                                                                            <div className="min-w-0 max-w-[180px]" onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}>
                                                                                <select
                                                                                    aria-label={t('rdtask.page.table.category')}
                                                                                    value={listCategorySelectValue(task.category)}
                                                                                    disabled={listMetaEditSavingId === task.id}
                                                                                    onChange={(e) => { void handleListTaskPatchSave(task.id, { category: e.target.value as RDTask['category'] }); }}
                                                                                    className="w-full text-xs border border-gray-300 rounded-lg px-2 py-1.5 bg-white text-gray-800 focus:ring-2 focus:ring-blue-500"
                                                                                >
                                                                                    <option value="Product Demand">{t('rdtask.page.listCategory.requirement')}</option>
                                                                                    <option value="Issue">{t('rdtask.page.listCategory.defect')}</option>
                                                                                    <option value="Dev Task">{t('rdtask.page.listCategory.task')}</option>
                                                                                </select>
                                                                            </div>
                                                                        ) : (
                                                                            <span className="truncate block">
                                                                                {task.category ? (
                                                                                    <span
                                                                                        role={listMetaCellClickable ? 'button' : undefined}
                                                                                        tabIndex={listMetaCellClickable ? 0 : undefined}
                                                                                        className={`inline-flex px-1.5 py-0.5 rounded text-xs border ${getListCategorySimpleBadgeClass(task.category)} ${listMetaCellClickable ? listMetaFieldTriggerClass : ''}`}
                                                                                        onClick={listMetaCellClickable ? (e) => { e.stopPropagation(); enterListMetaInlineRow(task.id); } : undefined}
                                                                                        onKeyDown={listMetaCellClickable ? (e) => {
                                                                                            if (e.key === 'Enter' || e.key === ' ') {
                                                                                                e.preventDefault();
                                                                                                e.stopPropagation();
                                                                                                enterListMetaInlineRow(task.id);
                                                                                            }
                                                                                        } : undefined}
                                                                                    >
                                                                                        {getListCategorySimpleLabelBound(task.category)}
                                                                                    </span>
                                                                                ) : null}
                                                                            </span>
                                                                        )
                                                                    )}
                                                                    {colId === 'productLine' && (
                                                                        !isRequirement && isListMetaEditingRow ? (
                                                                            <div className="min-w-0 max-w-[190px]" onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}>
                                                                                <select
                                                                                    aria-label={t('rdtask.page.table.productLine')}
                                                                                    value={task.productLineId || ''}
                                                                                    disabled={listMetaEditSavingId === task.id}
                                                                                    onChange={(e) => { void handleListTaskPatchSave(task.id, { productLineId: e.target.value || '' }); }}
                                                                                    className="w-full text-xs border border-gray-300 rounded-lg px-2 py-1.5 bg-white text-gray-800 focus:ring-2 focus:ring-blue-500"
                                                                                >
                                                                                    <option value="">—</option>
                                                                                    {productLineOptionsForEdit.map((pl) => (
                                                                                        <option key={pl.id} value={pl.id}>{pl.name}</option>
                                                                                    ))}
                                                                                </select>
                                                                            </div>
                                                                        ) : (
                                                                            <span
                                                                                role={listMetaCellClickable ? 'button' : undefined}
                                                                                tabIndex={listMetaCellClickable ? 0 : undefined}
                                                                                className={`truncate block whitespace-nowrap text-left ${listMetaCellClickable ? listMetaFieldTriggerClass : ''}`}
                                                                                onClick={listMetaCellClickable ? (e) => { e.stopPropagation(); enterListMetaInlineRow(task.id); } : undefined}
                                                                                onKeyDown={listMetaCellClickable ? (e) => {
                                                                                    if (e.key === 'Enter' || e.key === ' ') {
                                                                                        e.preventDefault();
                                                                                        e.stopPropagation();
                                                                                        enterListMetaInlineRow(task.id);
                                                                                    }
                                                                                } : undefined}
                                                                            >
                                                                                {task.productLineName ? <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-100 text-xs font-medium">{task.productLineLogoUrl ? <img src={task.productLineLogoUrl} alt="" className="w-3.5 h-3.5 rounded object-contain" /> : <span className="w-3.5 h-3.5 rounded-full bg-emerald-200" />}{task.productLineName}</span> : <span className="text-gray-400 text-xs">-</span>}
                                                                            </span>
                                                                        )
                                                                    )}
                                                                    {colId === 'iteration' && (
                                                                        !isRequirement && isListMetaEditingRow ? (
                                                                            <div className="min-w-0 max-w-[170px]" onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}>
                                                                                <select
                                                                                    aria-label={t('rdtask.page.table.iteration')}
                                                                                    value={String(task.iterationId ?? '')}
                                                                                    disabled={listMetaEditSavingId === task.id}
                                                                                    onChange={(e) => { void handleListTaskPatchSave(task.id, { iterationId: e.target.value || '' }); }}
                                                                                    className="w-full text-xs border border-gray-300 rounded-lg px-2 py-1.5 bg-white text-gray-800 focus:ring-2 focus:ring-blue-500"
                                                                                >
                                                                                    <option value="">{t('rdtask.drawer.noIteration')}</option>
                                                                                    {iterations.map((it) => (
                                                                                        <option key={it.id} value={it.id}>{it.name}</option>
                                                                                    ))}
                                                                                </select>
                                                                            </div>
                                                                        ) : (
                                                                            <span
                                                                                role={listMetaCellClickable ? 'button' : undefined}
                                                                                tabIndex={listMetaCellClickable ? 0 : undefined}
                                                                                className={`truncate block whitespace-nowrap text-left ${listMetaCellClickable ? listMetaFieldTriggerClass : ''}`}
                                                                                onClick={listMetaCellClickable ? (e) => { e.stopPropagation(); enterListMetaInlineRow(task.id); } : undefined}
                                                                                onKeyDown={listMetaCellClickable ? (e) => {
                                                                                    if (e.key === 'Enter' || e.key === ' ') {
                                                                                        e.preventDefault();
                                                                                        e.stopPropagation();
                                                                                        enterListMetaInlineRow(task.id);
                                                                                    }
                                                                                } : undefined}
                                                                            >
                                                                                {task.iterationName ? <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700 border border-indigo-100">{task.iterationName}</span> : <span className="text-gray-400 text-xs">-</span>}
                                                                            </span>
                                                                        )
                                                                    )}
                                                                    {colId === 'createdAndAssignee' && (
                                                                        !isRequirement && isListMetaEditingRow ? (
                                                                            <div className="min-w-0 w-full" onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}>
                                                                                <MemberSingleSelect
                                                                                    members={assigneeOptions}
                                                                                    selectedId={task.assignedTo ?? null}
                                                                                    onChange={(id) => { void handleListTaskPatchSave(task.id, { assignedTo: id != null && String(id).trim() !== '' ? String(id) : '' }); }}
                                                                                    placeholder={t('rdtask.drawer.assignee.select')}
                                                                                    disabled={listMetaEditSavingId === task.id}
                                                                                    allowClear
                                                                                    portalDropdown
                                                                                    compactTrigger
                                                                                    className="min-w-0 w-full"
                                                                                />
                                                                            </div>
                                                                        ) : (
                                                                            <div
                                                                                role={listMetaCellClickable ? 'button' : undefined}
                                                                                tabIndex={listMetaCellClickable ? 0 : undefined}
                                                                                className={`flex items-center gap-2 min-w-0 max-w-full flex-nowrap overflow-hidden rounded outline-none ${listMetaCellClickable ? 'cursor-pointer focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1' : ''}`}
                                                                                onClick={listMetaCellClickable ? (e) => { e.stopPropagation(); enterListMetaInlineRow(task.id); } : undefined}
                                                                                onKeyDown={listMetaCellClickable ? (e) => {
                                                                                    if (e.key === 'Enter' || e.key === ' ') {
                                                                                        e.preventDefault();
                                                                                        e.stopPropagation();
                                                                                        enterListMetaInlineRow(task.id);
                                                                                    }
                                                                                } : undefined}
                                                                            >
                                                                                <span className="min-w-0 shrink">
                                                                                    {(() => {
                                                                                        const cm = members.find(mm => String(mm.id) === String(task.createdBy));
                                                                                        return (
                                                                                            <UserNameAvatar
                                                                                                name={cm?.name || task.createdByName}
                                                                                                avatarUrl={cm?.avatarUrl}
                                                                                                avatarSize={18}
                                                                                                className="min-w-0 max-w-[150px]"
                                                                                                textClassName="text-sm font-medium text-gray-900"
                                                                                            />
                                                                                        );
                                                                                    })()}
                                                                                </span>
                                                                                <ArrowRight size={12} className="text-gray-300 shrink-0" />
                                                                                <span className="min-w-0 shrink">
                                                                                    {(() => {
                                                                                        const assignee = resolveTaskAssigneeDisplay(task, members);
                                                                                        const assigneeName = assignee.name;
                                                                                        if (!assigneeName) return <span className="text-sm text-gray-400 italic whitespace-nowrap">Unassigned</span>;
                                                                                        return (
                                                                                            <UserNameAvatar
                                                                                                name={assigneeName}
                                                                                                avatarUrl={assignee.avatarUrl}
                                                                                                avatarSize={18}
                                                                                                className="min-w-0 max-w-[150px]"
                                                                                                textClassName="text-sm font-medium text-gray-900"
                                                                                            />
                                                                                        );
                                                                                    })()}
                                                                                </span>
                                                                            </div>
                                                                        )
                                                                    )}
                                                                    {colId === 'priority' && (
                                                                        isRequirement ? (
                                                                            <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium border ${task.priority === 'Critical' ? 'bg-red-50 text-red-700 border-red-100' : task.priority === 'High' ? 'bg-orange-50 text-orange-700 border-orange-100' : task.priority === 'Medium' ? 'bg-yellow-50 text-yellow-700 border-yellow-100' : 'bg-green-50 text-green-700 border-green-100'}`}>{t(`rdtask.page.filter.priority.${String(task.priority || 'medium').toLowerCase()}`) || task.priority}</span>
                                                                        ) : isListMetaEditingRow ? (
                                                                            <div className="min-w-0 max-w-[170px]" onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}>
                                                                                <select
                                                                                    aria-label={t('rdtask.page.table.priority')}
                                                                                    value={task.priority || 'Medium'}
                                                                                    disabled={listMetaEditSavingId === task.id}
                                                                                    onChange={(e) => { void handleListTaskPatchSave(task.id, { priority: e.target.value as RDTask['priority'] }); }}
                                                                                    className="w-full max-w-full text-xs border border-gray-200 rounded-lg px-2 py-1.5 bg-white text-gray-800 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 disabled:opacity-60"
                                                                                >
                                                                                    <option value="Low">{t('rdproject.priority.low')}</option>
                                                                                    <option value="Medium">{t('rdproject.priority.medium')}</option>
                                                                                    <option value="High">{t('rdproject.priority.high')}</option>
                                                                                    <option value="Critical">{t('rdproject.priority.critical')}</option>
                                                                                </select>
                                                                            </div>
                                                                        ) : (
                                                                            <span
                                                                                role={listMetaCellClickable ? 'button' : undefined}
                                                                                tabIndex={listMetaCellClickable ? 0 : undefined}
                                                                                className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium border select-none outline-none ${listMetaCellClickable ? 'cursor-pointer focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1' : ''} ${task.priority === 'Critical' ? 'bg-red-50 text-red-700 border-red-100' : task.priority === 'High' ? 'bg-orange-50 text-orange-700 border-orange-100' : task.priority === 'Medium' ? 'bg-yellow-50 text-yellow-700 border-yellow-100' : 'bg-green-50 text-green-700 border-green-100'}`}
                                                                                onClick={listMetaCellClickable ? (e) => { e.stopPropagation(); enterListMetaInlineRow(task.id); } : undefined}
                                                                                onKeyDown={listMetaCellClickable ? (e) => {
                                                                                    if (e.key === 'Enter' || e.key === ' ') {
                                                                                        e.preventDefault();
                                                                                        e.stopPropagation();
                                                                                        enterListMetaInlineRow(task.id);
                                                                                    }
                                                                                } : undefined}
                                                                            >
                                                                                {t(`rdtask.page.filter.priority.${String(task.priority || 'medium').toLowerCase()}`) || task.priority}
                                                                            </span>
                                                                        )
                                                                    )}
                                                                    {colId === 'createdAt' && <span className="text-sm text-gray-500 whitespace-nowrap truncate block">{formatDateTimeShort(task.createdAt)}</span>}
                                                                    {colId === 'status' && (
                                                                        isRequirement ? (
                                                                            <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${getStatusBadgeClass(task.status, true)}`}>{getStatusLabelBound(task.status, true)}</span>
                                                                        ) : isListMetaEditingRow ? (
                                                                            <div className="min-w-0 max-w-[170px]" onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}>
                                                                                <select
                                                                                    aria-label={t('rdtask.page.table.status')}
                                                                                    value={ALL_TASK_STATUSES.some((s) => s.val === task.status) ? (task.status as string) : 'New'}
                                                                                    disabled={listMetaEditSavingId === task.id}
                                                                                    onChange={(e) => { void handleListTaskPatchSave(task.id, { status: e.target.value as RDTask['status'] }); }}
                                                                                    className="w-full max-w-full text-xs border border-gray-200 rounded-lg px-2 py-1.5 bg-white text-gray-800 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 disabled:opacity-60"
                                                                                >
                                                                                    {ALL_TASK_STATUSES.map((status) => (
                                                                                        <option key={status.val} value={status.val}>{t(`rdtask.drawer.status.${status.key}`)}</option>
                                                                                    ))}
                                                                                </select>
                                                                            </div>
                                                                        ) : (
                                                                            <span
                                                                                role={listMetaCellClickable ? 'button' : undefined}
                                                                                tabIndex={listMetaCellClickable ? 0 : undefined}
                                                                                className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap select-none outline-none ${listMetaCellClickable ? 'cursor-pointer focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1' : ''} ${getStatusBadgeClass(task.status, false)}`}
                                                                                onClick={listMetaCellClickable ? (e) => { e.stopPropagation(); enterListMetaInlineRow(task.id); } : undefined}
                                                                                onKeyDown={listMetaCellClickable ? (e) => {
                                                                                    if (e.key === 'Enter' || e.key === ' ') {
                                                                                        e.preventDefault();
                                                                                        e.stopPropagation();
                                                                                        enterListMetaInlineRow(task.id);
                                                                                    }
                                                                                } : undefined}
                                                                            >
                                                                                {getStatusLabelBound(task.status, false)}
                                                                            </span>
                                                                        )
                                                                    )}
                                                                    {colId === 'cursorBranch' && (
                                                                        !isRequirement && isListMetaEditingRow ? (
                                                                            <div className="min-w-0 max-w-[200px] flex items-center gap-1" onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}>
                                                                                <GitBranch size={12} className="text-violet-500 shrink-0" />
                                                                                <input
                                                                                    type="text"
                                                                                    defaultValue={task.cursorBranch || ''}
                                                                                    key={`rd-cb-${task.id}`}
                                                                                    disabled={listMetaEditSavingId === task.id}
                                                                                    onBlur={(e) => {
                                                                                        const v = e.currentTarget.value.trim();
                                                                                        const cur = (task.cursorBranch || '').trim();
                                                                                        if (v !== cur) void handleListTaskPatchSave(task.id, { cursorBranch: v });
                                                                                    }}
                                                                                    className="w-full min-w-0 text-xs font-mono border border-gray-300 rounded-lg px-2 py-1 text-gray-800 focus:ring-2 focus:ring-blue-500"
                                                                                />
                                                                            </div>
                                                                        ) : (task.cursorBranch ? <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-mono bg-violet-50 text-violet-700 border border-violet-100 truncate max-w-[180px]" title={task.cursorBranch}><GitBranch size={12} className="shrink-0" />{task.cursorBranch}</span> : <span className="text-gray-400 text-xs">-</span>)
                                                                    )}
                                                                    {colId === 'workflowProgress' && (
                                                                        <span className="text-xs text-gray-600 truncate block max-w-[260px]" title={task.aiWorkflowProgress || ''}>
                                                                            {task.aiWorkflowProgress ? task.aiWorkflowProgress : <span className="text-gray-400">-</span>}
                                                                        </span>
                                                                    )}
                                                                    {colId === 'updatedAt' && (() => {
                                                                        const fu = task.latestFollowUp;
                                                                        if (!fu) return <span className="text-xs text-gray-400">{task.updatedAt ? formatDateTimeShort(task.updatedAt) : '-'}</span>;
                                                                        const act = parseActivityContent(fu.content);
                                                                        const preview = act
                                                                            ? act.changes.map(c => {
                                                                                const label = t(`rdtask.activity.field.${c.field}`) || c.field;
                                                                                const before = Array.isArray(c.before) ? c.before.join(', ') : translateValue(t, c.field, c.before);
                                                                                const after = Array.isArray(c.after) ? c.after.join(', ') : translateValue(t, c.field, c.after);
                                                                                return `${label}：${before || '-'} → ${after || '-'}`;
                                                                            }).join('；')
                                                                            : fu.content?.replace(/<[^>]+>/g, '').trim() || '';
                                                                        return (
                                                                            <div className="flex flex-col gap-0.5 min-w-0">
                                                                                <div className="flex items-center gap-2 text-xs">
                                                                                    <UserNameAvatar
                                                                                        name={fu.userName}
                                                                                        avatarSize={16}
                                                                                        className="min-w-0 max-w-[140px]"
                                                                                        textClassName="font-medium text-gray-900 text-xs"
                                                                                    />
                                                                                    <span className="text-gray-400 whitespace-nowrap shrink-0">{formatDateTimeShort(fu.createdAt)}</span>
                                                                                </div>
                                                                                <p className="text-xs text-gray-500 truncate max-w-[220px]" title={preview}>
                                                                                    {preview.length > 30 ? preview.substring(0, 30) + '...' : preview}
                                                                                </p>
                                                                            </div>
                                                                        );
                                                                    })()}
                                                                </td>
                                                            );
                                                        })}
                                                    </tr>
                                                    {!isRequirement && isExpanded && children.length > 0 && children.map((child, childIndex) => {
                                                        const isChildListMetaEditingRow =
                                                            rdTaskListInlineMetaEditEnabled && listMetaInlineEditRowId === child.id;
                                                        const childListMetaClickable = rdTaskListInlineMetaEditEnabled;
                                                        const isLastChild = childIndex === children.length - 1;
                                                        return (
                                                        <tr
                                                            key={child.id}
                                                            data-rd-list-meta-edit-row={child.id}
                                                            onClick={() => handleEditTask(child)}
                                                            className={`${isCompact ? 'h-[40px]' : 'h-[56px]'} cursor-pointer transition-colors group bg-white hover:bg-gray-50/90 ${isChildListMetaEditingRow ? 'ring-2 ring-inset ring-blue-400/55 bg-blue-50/40 z-[1] relative' : ''}`}
                                                        >
                                                            <td className="pl-6 pr-2 py-4 shrink-0" onClick={(e) => e.stopPropagation()}>
                                                                <div className="relative flex items-center pl-[26px]">
                                                                    <span
                                                                        className={`absolute -left-[2px] w-px bg-gray-300/80 ${isLastChild ? 'top-[-20px] h-[22px]' : 'top-[-20px] bottom-[-20px]'}`}
                                                                        aria-hidden="true"
                                                                    />
                                                                    <span className="absolute -left-[2px] top-1/2 -translate-y-1/2 w-2 h-px bg-gray-300/80" aria-hidden="true" />
                                                                    <button type="button" onClick={() => toggleSelectTask(child.id)} className="text-gray-500 hover:text-blue-600">
                                                                        {selectedTaskIds.includes(child.id) ? <CheckSquare size={16} /> : <Square size={16} />}
                                                                    </button>
                                                                </div>
                                                            </td>
                                                            {orderedVisibleColumns.map((colId) => {
                                                                const col = getRDTaskColumnConfig(colId);
                                                                const listEditChildCellOverflowVisible = isChildListMetaEditingRow && (colId === 'createdAndAssignee' || colId === 'customers');
                                                                return (
                                                                    <td key={colId} className={`px-6 py-4 pl-10 transition-colors duration-150 min-w-0 text-left ${listEditChildCellOverflowVisible ? 'overflow-visible z-[5]' : 'overflow-hidden text-ellipsis'}`} style={{ width: getColWidth(colId), minWidth: col.minWidth }} onMouseEnter={() => setHoveredColumnId(colId)} onMouseLeave={() => setHoveredColumnId(null)}>
                                                                        {colId === 'taskNo' && (
                                                                            <span className="inline-block text-xs font-mono text-gray-500 tabular-nums">
                                                                                {child.taskNo ? String(child.taskNo).padStart(4, '0') : getAutoIncrementTaskDisplayId(child.id)}
                                                                            </span>
                                                                        )}
                                                                        {colId === 'title' && (
                                                                            isChildListMetaEditingRow ? (
                                                                                <input
                                                                                    type="text"
                                                                                    defaultValue={child.title}
                                                                                    key={`rd-title-${child.id}`}
                                                                                    disabled={listMetaEditSavingId === child.id}
                                                                                    onClick={(e) => e.stopPropagation()}
                                                                                    onMouseDown={(e) => e.stopPropagation()}
                                                                                    onBlur={(e) => {
                                                                                        const v = e.currentTarget.value.trim();
                                                                                        if (v && v !== child.title) void handleListTaskPatchSave(child.id, { title: v });
                                                                                    }}
                                                                                    className="w-full min-w-0 font-medium border border-gray-300 rounded-lg px-2 py-1 text-sm text-gray-900 focus:ring-2 focus:ring-blue-500"
                                                                                />
                                                                            ) : (
                                                                                <span
                                                                                    role={childListMetaClickable ? 'button' : undefined}
                                                                                    tabIndex={childListMetaClickable ? 0 : undefined}
                                                                                    className={`font-medium truncate block text-sm text-left ${childListMetaClickable ? 'outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1 rounded cursor-pointer' : ''} ${['Closed', 'Rejected'].includes(child.status) ? 'text-gray-400 line-through' : 'text-gray-800'}`}
                                                                                    title={child.title}
                                                                                    onClick={childListMetaClickable ? (e) => { e.stopPropagation(); enterListMetaInlineRow(child.id); } : undefined}
                                                                                    onKeyDown={childListMetaClickable ? (e) => {
                                                                                        if (e.key === 'Enter' || e.key === ' ') {
                                                                                            e.preventDefault();
                                                                                            e.stopPropagation();
                                                                                            enterListMetaInlineRow(child.id);
                                                                                        }
                                                                                    } : undefined}
                                                                                >
                                                                                    {child.title}
                                                                                </span>
                                                                            )
                                                                        )}
                                                                        {colId === 'customers' && (() => {
                                                                            const names = child.customerShortNames || child.customerNames || [];
                                                                            if (isChildListMetaEditingRow) {
                                                                                return (
                                                                                    <div className="min-w-0 w-full" onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}>
                                                                                        <CustomerSelect
                                                                                            multiple
                                                                                            value={(child.customerIds || []).map(String)}
                                                                                            customers={customers}
                                                                                            disabled={listMetaEditSavingId === child.id}
                                                                                            onChange={(v) => {
                                                                                                const arr = Array.isArray(v) ? v.map(String) : (v ? [String(v)] : []);
                                                                                                void handleListTaskPatchSave(child.id, { customerIds: arr });
                                                                                            }}
                                                                                            portalDropdown
                                                                                            compactTrigger
                                                                                            className="text-xs w-full"
                                                                                        />
                                                                                    </div>
                                                                                );
                                                                            }
                                                                            if (names.length === 0) return <span className="text-gray-400 text-xs">-</span>;
                                                                            return (
                                                                                <div
                                                                                    role={childListMetaClickable ? 'button' : undefined}
                                                                                    tabIndex={childListMetaClickable ? 0 : undefined}
                                                                                    className={`truncate block text-xs text-gray-700 text-left min-w-0 ${childListMetaClickable ? listMetaFieldTriggerClass : ''}`}
                                                                                    title={names.join(', ')}
                                                                                    onClick={childListMetaClickable ? (e) => { e.stopPropagation(); enterListMetaInlineRow(child.id); } : undefined}
                                                                                    onKeyDown={childListMetaClickable ? (e) => {
                                                                                        if (e.key === 'Enter' || e.key === ' ') {
                                                                                            e.preventDefault();
                                                                                            e.stopPropagation();
                                                                                            enterListMetaInlineRow(child.id);
                                                                                        }
                                                                                    } : undefined}
                                                                                >
                                                                                    {names.join(', ')}
                                                                                </div>
                                                                            );
                                                                        })()}
                                                                        {colId === 'category' && (
                                                                            isChildListMetaEditingRow ? (
                                                                                <div className="min-w-0 max-w-[180px]" onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}>
                                                                                    <select
                                                                                        aria-label={t('rdtask.page.table.category')}
                                                                                        value={listCategorySelectValue(child.category)}
                                                                                        disabled={listMetaEditSavingId === child.id}
                                                                                        onChange={(e) => { void handleListTaskPatchSave(child.id, { category: e.target.value as RDTask['category'] }); }}
                                                                                        className="w-full text-xs border border-gray-300 rounded-lg px-2 py-1.5 bg-white text-gray-800 focus:ring-2 focus:ring-blue-500"
                                                                                    >
                                                                                        <option value="Product Demand">{t('rdtask.page.listCategory.requirement')}</option>
                                                                                        <option value="Issue">{t('rdtask.page.listCategory.defect')}</option>
                                                                                        <option value="Dev Task">{t('rdtask.page.listCategory.task')}</option>
                                                                                    </select>
                                                                                </div>
                                                                            ) : (
                                                                                <span className="truncate block">
                                                                                    {child.category ? (
                                                                                        <span
                                                                                            role={childListMetaClickable ? 'button' : undefined}
                                                                                            tabIndex={childListMetaClickable ? 0 : undefined}
                                                                                            className={`inline-flex px-1.5 py-0.5 rounded text-xs border ${getListCategorySimpleBadgeClass(child.category)} ${childListMetaClickable ? listMetaFieldTriggerClass : ''}`}
                                                                                            onClick={childListMetaClickable ? (e) => { e.stopPropagation(); enterListMetaInlineRow(child.id); } : undefined}
                                                                                            onKeyDown={childListMetaClickable ? (e) => {
                                                                                                if (e.key === 'Enter' || e.key === ' ') {
                                                                                                    e.preventDefault();
                                                                                                    e.stopPropagation();
                                                                                                    enterListMetaInlineRow(child.id);
                                                                                                }
                                                                                            } : undefined}
                                                                                        >
                                                                                            {getListCategorySimpleLabelBound(child.category)}
                                                                                        </span>
                                                                                    ) : null}
                                                                                </span>
                                                                            )
                                                                        )}
                                                                        {colId === 'productLine' && (
                                                                            isChildListMetaEditingRow ? (
                                                                                <div className="min-w-0 max-w-[190px]" onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}>
                                                                                    <select
                                                                                        aria-label={t('rdtask.page.table.productLine')}
                                                                                        value={child.productLineId || ''}
                                                                                        disabled={listMetaEditSavingId === child.id}
                                                                                        onChange={(e) => { void handleListTaskPatchSave(child.id, { productLineId: e.target.value || '' }); }}
                                                                                        className="w-full text-xs border border-gray-300 rounded-lg px-2 py-1.5 bg-white text-gray-800 focus:ring-2 focus:ring-blue-500"
                                                                                    >
                                                                                        <option value="">—</option>
                                                                                        {productLineOptionsForEdit.map((pl) => (
                                                                                            <option key={pl.id} value={pl.id}>{pl.name}</option>
                                                                                        ))}
                                                                                    </select>
                                                                                </div>
                                                                            ) : (
                                                                                <span
                                                                                    role={childListMetaClickable ? 'button' : undefined}
                                                                                    tabIndex={childListMetaClickable ? 0 : undefined}
                                                                                    className={`truncate block text-xs text-gray-700 text-left ${childListMetaClickable ? listMetaFieldTriggerClass : ''}`}
                                                                                    onClick={childListMetaClickable ? (e) => { e.stopPropagation(); enterListMetaInlineRow(child.id); } : undefined}
                                                                                    onKeyDown={childListMetaClickable ? (e) => {
                                                                                        if (e.key === 'Enter' || e.key === ' ') {
                                                                                            e.preventDefault();
                                                                                            e.stopPropagation();
                                                                                            enterListMetaInlineRow(child.id);
                                                                                        }
                                                                                    } : undefined}
                                                                                >
                                                                                    {child.productLineName || '-'}
                                                                                </span>
                                                                            )
                                                                        )}
                                                                        {colId === 'iteration' && (
                                                                            isChildListMetaEditingRow ? (
                                                                                <div className="min-w-0 max-w-[170px]" onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}>
                                                                                    <select
                                                                                        aria-label={t('rdtask.page.table.iteration')}
                                                                                        value={String(child.iterationId ?? '')}
                                                                                        disabled={listMetaEditSavingId === child.id}
                                                                                        onChange={(e) => { void handleListTaskPatchSave(child.id, { iterationId: e.target.value || '' }); }}
                                                                                        className="w-full text-xs border border-gray-300 rounded-lg px-2 py-1.5 bg-white text-gray-800 focus:ring-2 focus:ring-blue-500"
                                                                                    >
                                                                                        <option value="">{t('rdtask.drawer.noIteration')}</option>
                                                                                        {iterations.map((it) => (
                                                                                            <option key={it.id} value={it.id}>{it.name}</option>
                                                                                        ))}
                                                                                    </select>
                                                                                </div>
                                                                            ) : (
                                                                                <span
                                                                                    role={childListMetaClickable ? 'button' : undefined}
                                                                                    tabIndex={childListMetaClickable ? 0 : undefined}
                                                                                    className={`truncate block text-xs text-gray-700 text-left ${childListMetaClickable ? listMetaFieldTriggerClass : ''}`}
                                                                                    onClick={childListMetaClickable ? (e) => { e.stopPropagation(); enterListMetaInlineRow(child.id); } : undefined}
                                                                                    onKeyDown={childListMetaClickable ? (e) => {
                                                                                        if (e.key === 'Enter' || e.key === ' ') {
                                                                                            e.preventDefault();
                                                                                            e.stopPropagation();
                                                                                            enterListMetaInlineRow(child.id);
                                                                                        }
                                                                                    } : undefined}
                                                                                >
                                                                                    {child.iterationName || '-'}
                                                                                </span>
                                                                            )
                                                                        )}
                                                                        {colId === 'createdAndAssignee' && (
                                                                            isChildListMetaEditingRow ? (
                                                                                <div className="min-w-0 w-full" onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}>
                                                                                    <MemberSingleSelect
                                                                                        members={assigneeOptions}
                                                                                        selectedId={child.assignedTo ?? null}
                                                                                        onChange={(id) => { void handleListTaskPatchSave(child.id, { assignedTo: id != null && String(id).trim() !== '' ? String(id) : '' }); }}
                                                                                        placeholder={t('rdtask.drawer.assignee.select')}
                                                                                        disabled={listMetaEditSavingId === child.id}
                                                                                        allowClear
                                                                                        portalDropdown
                                                                                        compactTrigger
                                                                                        className="min-w-0 w-full"
                                                                                    />
                                                                                </div>
                                                                            ) : (
                                                                                <div
                                                                                    role={childListMetaClickable ? 'button' : undefined}
                                                                                    tabIndex={childListMetaClickable ? 0 : undefined}
                                                                                    className={`flex items-center gap-2 min-w-0 max-w-full flex-nowrap overflow-hidden rounded outline-none ${childListMetaClickable ? 'cursor-pointer focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1' : ''}`}
                                                                                    onClick={childListMetaClickable ? (e) => { e.stopPropagation(); enterListMetaInlineRow(child.id); } : undefined}
                                                                                    onKeyDown={childListMetaClickable ? (e) => {
                                                                                        if (e.key === 'Enter' || e.key === ' ') {
                                                                                            e.preventDefault();
                                                                                            e.stopPropagation();
                                                                                            enterListMetaInlineRow(child.id);
                                                                                        }
                                                                                    } : undefined}
                                                                                >
                                                                                    <span className="min-w-0 shrink">
                                                                                        {(() => {
                                                                                            const cm = members.find(mm => String(mm.id) === String(child.createdBy));
                                                                                            return (
                                                                                                <UserNameAvatar
                                                                                                    name={cm?.name || child.createdByName}
                                                                                                    avatarUrl={cm?.avatarUrl}
                                                                                                    avatarSize={18}
                                                                                                    className="min-w-0 max-w-[150px]"
                                                                                                    textClassName="text-sm font-medium text-gray-900"
                                                                                                />
                                                                                            );
                                                                                        })()}
                                                                                    </span>
                                                                                    <ArrowRight size={12} className="text-gray-300 shrink-0" />
                                                                                    <span className="min-w-0 shrink">
                                                                                        {(() => {
                                                                                            const assignee = resolveTaskAssigneeDisplay(child, members);
                                                                                            const assigneeName = assignee.name;
                                                                                            if (!assigneeName) return <span className="text-sm text-gray-400 italic whitespace-nowrap">Unassigned</span>;
                                                                                            return (
                                                                                                <UserNameAvatar
                                                                                                    name={assigneeName}
                                                                                                    avatarUrl={assignee.avatarUrl}
                                                                                                    avatarSize={18}
                                                                                                    className="min-w-0 max-w-[150px]"
                                                                                                    textClassName="text-sm font-medium text-gray-900"
                                                                                                />
                                                                                            );
                                                                                        })()}
                                                                                    </span>
                                                                                </div>
                                                                            )
                                                                        )}
                                                                        {colId === 'priority' && (
                                                                            isChildListMetaEditingRow ? (
                                                                                <div className="min-w-0 max-w-[170px]" onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}>
                                                                                    <select
                                                                                        aria-label={t('rdtask.page.table.priority')}
                                                                                        value={child.priority || 'Medium'}
                                                                                        disabled={listMetaEditSavingId === child.id}
                                                                                        onChange={(e) => { void handleListTaskPatchSave(child.id, { priority: e.target.value as RDTask['priority'] }); }}
                                                                                        className="w-full max-w-full text-xs border border-gray-200 rounded-lg px-2 py-1.5 bg-white text-gray-800 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 disabled:opacity-60"
                                                                                    >
                                                                                        <option value="Low">{t('rdproject.priority.low')}</option>
                                                                                        <option value="Medium">{t('rdproject.priority.medium')}</option>
                                                                                        <option value="High">{t('rdproject.priority.high')}</option>
                                                                                        <option value="Critical">{t('rdproject.priority.critical')}</option>
                                                                                    </select>
                                                                                </div>
                                                                            ) : (
                                                                                <span
                                                                                    role={childListMetaClickable ? 'button' : undefined}
                                                                                    tabIndex={childListMetaClickable ? 0 : undefined}
                                                                                    className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium border select-none outline-none ${childListMetaClickable ? 'cursor-pointer focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1' : ''} ${child.priority === 'Critical' ? 'bg-red-50 text-red-700 border-red-100' : child.priority === 'High' ? 'bg-orange-50 text-orange-700 border-orange-100' : child.priority === 'Medium' ? 'bg-yellow-50 text-yellow-700 border-yellow-100' : 'bg-green-50 text-green-700 border-green-100'}`}
                                                                                    onClick={childListMetaClickable ? (e) => { e.stopPropagation(); enterListMetaInlineRow(child.id); } : undefined}
                                                                                    onKeyDown={childListMetaClickable ? (e) => {
                                                                                        if (e.key === 'Enter' || e.key === ' ') {
                                                                                            e.preventDefault();
                                                                                            e.stopPropagation();
                                                                                            enterListMetaInlineRow(child.id);
                                                                                        }
                                                                                    } : undefined}
                                                                                >
                                                                                    {t(`rdtask.page.filter.priority.${String(child.priority || 'medium').toLowerCase()}`) || child.priority}
                                                                                </span>
                                                                            )
                                                                        )}
                                                                        {colId === 'createdAt' && <span className="text-sm text-gray-500 truncate block">{formatDateTimeShort(child.createdAt)}</span>}
                                                                        {colId === 'status' && (
                                                                            isChildListMetaEditingRow ? (
                                                                                <div className="min-w-0 max-w-[170px]" onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}>
                                                                                    <select
                                                                                        aria-label={t('rdtask.page.table.status')}
                                                                                        value={ALL_TASK_STATUSES.some((s) => s.val === child.status) ? (child.status as string) : 'New'}
                                                                                        disabled={listMetaEditSavingId === child.id}
                                                                                        onChange={(e) => { void handleListTaskPatchSave(child.id, { status: e.target.value as RDTask['status'] }); }}
                                                                                        className="w-full max-w-full text-xs border border-gray-200 rounded-lg px-2 py-1.5 bg-white text-gray-800 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 disabled:opacity-60"
                                                                                    >
                                                                                        {ALL_TASK_STATUSES.map((status) => (
                                                                                            <option key={status.val} value={status.val}>{t(`rdtask.drawer.status.${status.key}`)}</option>
                                                                                        ))}
                                                                                    </select>
                                                                                </div>
                                                                            ) : (
                                                                                <span
                                                                                    role={childListMetaClickable ? 'button' : undefined}
                                                                                    tabIndex={childListMetaClickable ? 0 : undefined}
                                                                                    className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap select-none outline-none ${childListMetaClickable ? 'cursor-pointer focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1' : ''} ${getStatusBadgeClass(child.status, false)}`}
                                                                                    onClick={childListMetaClickable ? (e) => { e.stopPropagation(); enterListMetaInlineRow(child.id); } : undefined}
                                                                                    onKeyDown={childListMetaClickable ? (e) => {
                                                                                        if (e.key === 'Enter' || e.key === ' ') {
                                                                                            e.preventDefault();
                                                                                            e.stopPropagation();
                                                                                            enterListMetaInlineRow(child.id);
                                                                                        }
                                                                                    } : undefined}
                                                                                >
                                                                                    {getStatusLabelBound(child.status, false)}
                                                                                </span>
                                                                            )
                                                                        )}
                                                                        {colId === 'cursorBranch' && (
                                                                            isChildListMetaEditingRow ? (
                                                                                <div className="min-w-0 max-w-[200px] flex items-center gap-1" onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}>
                                                                                    <GitBranch size={12} className="text-violet-500 shrink-0" />
                                                                                    <input
                                                                                        type="text"
                                                                                        defaultValue={child.cursorBranch || ''}
                                                                                        key={`rd-cb-${child.id}`}
                                                                                        disabled={listMetaEditSavingId === child.id}
                                                                                        onBlur={(e) => {
                                                                                            const v = e.currentTarget.value.trim();
                                                                                            const cur = (child.cursorBranch || '').trim();
                                                                                            if (v !== cur) void handleListTaskPatchSave(child.id, { cursorBranch: v });
                                                                                        }}
                                                                                        className="w-full min-w-0 text-xs font-mono border border-gray-300 rounded-lg px-2 py-1 text-gray-800 focus:ring-2 focus:ring-blue-500"
                                                                                    />
                                                                                </div>
                                                                            ) : (child.cursorBranch ? <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-mono bg-violet-50 text-violet-700 border border-violet-100 truncate max-w-[180px]" title={child.cursorBranch}><GitBranch size={12} className="shrink-0" />{child.cursorBranch}</span> : <span className="text-gray-400 text-xs">-</span>)
                                                                        )}
                                                                        {colId === 'workflowProgress' && (
                                                                            <span className="text-xs text-gray-600 truncate block max-w-[260px]" title={child.aiWorkflowProgress || ''}>
                                                                                {child.aiWorkflowProgress ? child.aiWorkflowProgress : <span className="text-gray-400">-</span>}
                                                                            </span>
                                                                        )}
                                                                        {colId === 'updatedAt' && (() => {
                                                                            const cfu = child.latestFollowUp;
                                                                            if (!cfu) return <span className="text-xs text-gray-400">{formatDateTimeShort(child.updatedAt)}</span>;
                                                                            const cAct = parseActivityContent(cfu.content);
                                                                            const cPreview = cAct
                                                                                ? cAct.changes.map(c => {
                                                                                    const label = t(`rdtask.activity.field.${c.field}`) || c.field;
                                                                                    const before = Array.isArray(c.before) ? c.before.join(', ') : translateValue(t, c.field, c.before);
                                                                                    const after = Array.isArray(c.after) ? c.after.join(', ') : translateValue(t, c.field, c.after);
                                                                                    return `${label}：${before || '-'} → ${after || '-'}`;
                                                                                }).join('；')
                                                                                : cfu.content?.replace(/<[^>]+>/g, '').trim() || '';
                                                                            return (
                                                                                <div className="flex flex-col gap-0.5 min-w-0">
                                                                                    <div className="flex items-center gap-2 text-xs">
                                                                                        <UserNameAvatar
                                                                                            name={cfu.userName}
                                                                                            avatarSize={16}
                                                                                            className="min-w-0 max-w-[140px]"
                                                                                            textClassName="font-medium text-gray-900 text-xs"
                                                                                        />
                                                                                        <span className="text-gray-400 whitespace-nowrap shrink-0">{formatDateTimeShort(cfu.createdAt)}</span>
                                                                                    </div>
                                                                                    <p className="text-xs text-gray-500 truncate max-w-[220px]" title={cPreview}>
                                                                                        {cPreview.length > 30 ? cPreview.substring(0, 30) + '...' : cPreview}
                                                                                    </p>
                                                                                </div>
                                                                            );
                                                                        })()}
                                                                    </td>
                                                                );
                                                            })}
                                                        </tr>
                                                        );
                                                    })}
                                                </React.Fragment>
                                            );
                                        })}
                                    </React.Fragment>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
                ) : (
                <div className="px-4 py-4 overflow-x-auto">
                    <div className="flex items-start gap-4 min-w-max pb-1">
                        {cardColumns.map((column) => (
                            <div key={column.status} className="w-[300px] shrink-0 rounded-2xl border border-gray-200 bg-white shadow-sm">
                                <div className="px-4 py-3 border-b border-gray-100 bg-gray-50 rounded-t-2xl">
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-sm font-semibold text-gray-800">{column.label}</span>
                                        <span className="inline-flex min-w-[24px] justify-center rounded-full bg-gray-200 px-2 py-0.5 text-xs font-semibold text-gray-600">
                                            {column.items.length}
                                        </span>
                                    </div>
                                </div>
                                <div className="p-3 space-y-3 min-h-[220px] max-h-[calc(100vh-340px)] overflow-y-auto">
                                    {column.items.length === 0 ? (
                                        <div className="h-full min-h-[120px] rounded-xl border border-dashed border-gray-200 bg-gray-50/70 flex items-center justify-center text-xs text-gray-400">
                                            {t('rdtask.page.noTasks')}
                                        </div>
                                    ) : column.items.map((task) => {
                                        const taskId = String(task.id || '');
                                        const assigneeInfo = resolveTaskAssigneeDisplay(task, members);
                                        const selected = selectedTaskIds.includes(taskId);
                                        const isRequirement = String(task.category || '').trim() === 'Product Demand';
                                        return (
                                            <div
                                                key={taskId}
                                                className={`rounded-xl border p-3 cursor-pointer transition-all bg-white hover:shadow-md ${
                                                    String(routeTaskId || '') === taskId ? 'ring-2 ring-blue-300 border-blue-300' : 'border-gray-200'
                                                }`}
                                                onClick={() => handleEditTask(task)}
                                            >
                                                <div className="flex items-start gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={(e) => { e.stopPropagation(); toggleSelectTask(taskId); }}
                                                        className="mt-0.5 text-gray-500 hover:text-gray-700"
                                                        aria-label={selected ? 'Unselect task' : 'Select task'}
                                                    >
                                                        {selected ? <CheckSquare size={16} /> : <Square size={16} />}
                                                    </button>
                                                    <div className="min-w-0 flex-1">
                                                        <div className="flex items-start justify-between gap-2">
                                                            <p className="text-sm font-semibold text-gray-900 break-words leading-5">{task.title || t('common.untitled')}</p>
                                                            <button
                                                                type="button"
                                                                onClick={(e) => { e.stopPropagation(); toggleTaskStar(taskId); }}
                                                                className={`shrink-0 mt-0.5 ${starredTaskIds.has(taskId) ? 'text-amber-500' : 'text-gray-300 hover:text-amber-500'}`}
                                                                title={t('rdtask.page.starred') || 'Star'}
                                                            >
                                                                <Star size={14} fill={starredTaskIds.has(taskId) ? 'currentColor' : 'none'} />
                                                            </button>
                                                        </div>
                                                        <div className="mt-2 flex flex-wrap gap-1.5">
                                                            <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${getListCategorySimpleBadgeClass(task.category)}`}>
                                                                {getListCategorySimpleLabelBound(task.category)}
                                                            </span>
                                                            <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                                                                task.priority === 'Critical' ? 'bg-red-50 text-red-700 border-red-100' :
                                                                task.priority === 'High' ? 'bg-orange-50 text-orange-700 border-orange-100' :
                                                                task.priority === 'Medium' ? 'bg-yellow-50 text-yellow-700 border-yellow-100' :
                                                                'bg-green-50 text-green-700 border-green-100'
                                                            }`}>
                                                                {t(`rdtask.page.filter.priority.${String(task.priority || 'medium').toLowerCase()}`) || task.priority}
                                                            </span>
                                                        </div>
                                                    </div>
                                                </div>
                                                <div className="mt-3 pt-2 border-t border-gray-100 space-y-2">
                                                    {task.dueDate && (
                                                        <div className="flex items-center gap-1.5 text-xs text-gray-500">
                                                            <Clock size={12} className="shrink-0" />
                                                            <span>{t('rdtask.drawer.dueDate')}: {formatDateTimeShort(task.dueDate)}</span>
                                                        </div>
                                                    )}
                                                    <div className="flex items-center justify-between gap-2">
                                                        <div className="min-w-0">
                                                            {assigneeInfo.name ? (
                                                                <UserNameAvatar
                                                                    name={assigneeInfo.name}
                                                                    avatarUrl={assigneeInfo.avatarUrl}
                                                                    avatarSize={18}
                                                                    className="min-w-0"
                                                                    textClassName="text-xs text-gray-700 truncate max-w-[150px]"
                                                                />
                                                            ) : (
                                                                <span className="text-xs text-gray-400">{t('rdtask.assignedTo.unassigned')}</span>
                                                            )}
                                                        </div>
                                                        <div className="flex items-center gap-2 text-gray-400">
                                                            {Array.isArray(task.attachments) && task.attachments.length > 0 && (
                                                                <span className="inline-flex items-center gap-1 text-xs">
                                                                    <Paperclip size={12} />
                                                                    {task.attachments.length}
                                                                </span>
                                                            )}
                                                            {Number(task.followUpCount || 0) > 0 && (
                                                                <button
                                                                    type="button"
                                                                    onClick={(e) => { e.stopPropagation(); handleOpenFollowUp(task); }}
                                                                    className="inline-flex items-center gap-1 text-xs text-gray-500 hover:text-blue-600"
                                                                    title={t('rdtask.page.followUp')}
                                                                >
                                                                    <MessageSquare size={12} />
                                                                    {task.followUpCount}
                                                                </button>
                                                            )}
                                                        </div>
                                                    </div>
                                                    {isRequirement && (
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                setSelectedRequirementId(String(task.id));
                                                            }}
                                                            className="text-xs text-teal-700 hover:text-teal-800 font-medium"
                                                        >
                                                            {t('common.details')}
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
                )}

            {listViewMode === 'table' && (
                <CardListFooterPager
                    className="p-4 border-t border-gray-100 flex items-center justify-between bg-white text-sm text-gray-500"
                    totalItems={effectiveMeta.total}
                    currentPage={page}
                    pageSize={limit}
                    leftSummary={
                        isGroupedMode
                            ? `Showing ${effectiveMeta.total > 0 ? (page - 1) * limit + 1 : 0} - ${Math.min(page * limit, effectiveMeta.total)} of ${effectiveMeta.total} rows`
                            : <>Showing {filteredTasks.length > 0 ? (page - 1) * limit + 1 : 0} - {filteredTasks.length > 0 ? ((page - 1) * limit + filteredTasks.length) : 0} of {meta.total} tasks{filteredRequirements.length > 0 ? ` + ${filteredRequirements.length} requirements` : ''}</>
                    }
                    onPageChange={(nextPage) => updateParams({ page: String(nextPage) })}
                    onPageSizeChange={(size) => updateParams({ limit: String(size), page: '1' })}
                    pageSizeOptions={[10, 25, 50, 100]}
                    labels={{
                        showing: t('common.showing') || 'Showing',
                        to: t('common.to') || 'to',
                        of: t('common.of') || 'of',
                        results: t('common.results') || 'results',
                        page: t('common.page') || 'Page',
                        go: t('customerList.pagination.go') || 'Go',
                    }}
                />
            )}

        </>
    );
};
