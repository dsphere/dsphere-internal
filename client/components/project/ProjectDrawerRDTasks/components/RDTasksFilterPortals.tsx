import React from 'react';
import { createPortal } from 'react-dom';
import { Search, CheckCircle2, ChevronLeft, ChevronRight, EyeOff, Layers } from 'lucide-react';
import {
    ALL_STATUSES,
    PROJECT_RDTASK_COLUMNS,
    PROJECT_RDTASK_COLUMN_GROUPBY_MAP,
    type ProjectRDTaskColumnId,
    type ProjectRDTaskGroupBy,
} from '../constants';
import type { DropdownPortal } from '../index';

interface RDTasksFilterPortalsProps {
    t: (key: string) => string;
    dropdownPortal: DropdownPortal | null;
    showAssigneeFilter: boolean;
    showPriorityFilter: boolean;
    showStatusFilter: boolean;
    showCategoryFilter: boolean;
    showIterationFilter: boolean;
    assigneeFilter: string[];
    priorityFilter: string[];
    statusFilter: string[];
    categoryFilter: string[];
    iterationFilter: string[];
    categoryFilterOptions: { id: string; name: string }[];
    iterationFilterOptions: { id: string; name: string }[];
    assigneeFilterSearch: string;
    setAssigneeFilterSearch: (v: string) => void;
    setAssigneeFilter: (v: string[]) => void;
    setPriorityFilter: (v: string[]) => void;
    setStatusFilter: (v: string[]) => void;
    setCategoryFilter: (v: string[]) => void;
    setIterationFilter: (v: string[]) => void;
    closeAllFilterDropdowns: () => void;
    filteredAssigneeOptions: { id: string; name: string }[];
    isStatusAllSelected: boolean;
    columnMenuId: ProjectRDTaskColumnId | null;
    setColumnMenuId: (v: ProjectRDTaskColumnId | null) => void;
    setDropdownPortal: (v: DropdownPortal | null) => void;
    orderedVisibleColumns: ProjectRDTaskColumnId[];
    visibleColumns: Record<ProjectRDTaskColumnId, boolean>;
    groupBy: ProjectRDTaskGroupBy;
    moveColumn: (colId: ProjectRDTaskColumnId, direction: 'left' | 'right') => void;
    setColumnVisible: (id: ProjectRDTaskColumnId, visible: boolean) => void;
    setGroupBy: (gb: ProjectRDTaskGroupBy) => void;
}

const RDTasksFilterPortals: React.FC<RDTasksFilterPortalsProps> = ({
    t, dropdownPortal,
    showAssigneeFilter, showPriorityFilter, showStatusFilter, showCategoryFilter, showIterationFilter,
    assigneeFilter, priorityFilter, statusFilter, categoryFilter, iterationFilter,
    categoryFilterOptions, iterationFilterOptions,
    assigneeFilterSearch, setAssigneeFilterSearch,
    setAssigneeFilter, setPriorityFilter, setStatusFilter, setCategoryFilter, setIterationFilter,
    closeAllFilterDropdowns, filteredAssigneeOptions, isStatusAllSelected,
    columnMenuId, setColumnMenuId, setDropdownPortal,
    orderedVisibleColumns, visibleColumns, groupBy,
    moveColumn, setColumnVisible, setGroupBy,
}) => {
    return (
        <>
            {showAssigneeFilter && dropdownPortal?.type === 'assignee' && createPortal(
                <div className="filter-dropdown bg-white border border-gray-200 rounded-lg shadow-lg min-w-[220px] max-h-[300px] overflow-y-auto z-[9999]" style={{ position: 'fixed', left: dropdownPortal.left, top: dropdownPortal.top }}>
                    <div className="px-3 py-2 border-b border-gray-100">
                        <div className="relative">
                            {/* z-10 + pointer-events-none: input paints above siblings; icon must sit on top visually, clicks go to input */}
                            <Search className="pointer-events-none absolute left-2 top-1/2 z-10 -translate-y-1/2 text-gray-400" size={14} aria-hidden />
                            <input type="text" value={assigneeFilterSearch} onChange={(e) => setAssigneeFilterSearch(e.target.value)} placeholder={t('common.search') || 'Search'} className="relative z-0 w-full pl-8 pr-2 py-1.5 text-sm border border-gray-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500" onClick={(e) => e.stopPropagation()} />
                        </div>
                    </div>
                    <button onClick={() => { setAssigneeFilter([]); closeAllFilterDropdowns(); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 ${assigneeFilter.length === 0 ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>{t('common.all')}</button>
                    {filteredAssigneeOptions.map(opt => {
                        const selected = assigneeFilter.includes(opt.id);
                        return (
                            <button key={opt.id} onClick={() => { const next = selected ? assigneeFilter.filter(id => id !== opt.id) : [...assigneeFilter, opt.id]; setAssigneeFilter(next); closeAllFilterDropdowns(); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 flex items-center justify-between ${selected ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>
                                <span className="truncate">{opt.name}</span>
                                {selected && <CheckCircle2 size={12} />}
                            </button>
                        );
                    })}
                    {filteredAssigneeOptions.length === 0 && <div className="px-4 py-2 text-sm text-gray-400">{t('common.noResults') || 'No results'}</div>}
                </div>,
                document.body
            )}
            {showPriorityFilter && dropdownPortal?.type === 'priority' && createPortal(
                <div className="filter-dropdown bg-white border border-gray-200 rounded-lg shadow-lg min-w-[160px] py-1 z-[9999]" style={{ position: 'fixed', left: dropdownPortal.left, top: dropdownPortal.top }}>
                    <button onClick={() => { setPriorityFilter([]); closeAllFilterDropdowns(); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 ${priorityFilter.length === 0 ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>{t('rdtask.page.filter.allPriorities') || 'All Priorities'}</button>
                    {['Low', 'Medium', 'High', 'Critical'].map(p => {
                        const selected = priorityFilter.includes(p);
                        return (
                            <button key={p} onClick={() => { const next = selected ? priorityFilter.filter(x => x !== p) : [...priorityFilter, p]; setPriorityFilter(next); closeAllFilterDropdowns(); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 flex items-center justify-between ${selected ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>
                                {t(`rdtask.page.filter.priority.${p.toLowerCase()}`)}
                                {selected && <CheckCircle2 size={12} />}
                            </button>
                        );
                    })}
                </div>,
                document.body
            )}
            {showStatusFilter && dropdownPortal?.type === 'status' && createPortal(
                <div className="filter-dropdown bg-white border border-gray-200 rounded-lg shadow-lg min-w-[200px] max-h-[300px] overflow-y-auto py-1 z-[9999]" style={{ position: 'fixed', left: dropdownPortal.left, top: dropdownPortal.top }}>
                    <button onClick={() => { setStatusFilter([]); closeAllFilterDropdowns(); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 ${isStatusAllSelected ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>{t('rdtask.page.filter.allStatuses') || 'All Statuses'}</button>
                    {ALL_STATUSES.map(s => {
                        const selected = statusFilter.includes(s.val);
                        return (
                            <button key={s.val} onClick={() => { const next = selected ? statusFilter.filter(x => x !== s.val) : [...statusFilter, s.val]; setStatusFilter(next); closeAllFilterDropdowns(); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 flex items-center justify-between ${selected ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>
                                {t(`rdtask.drawer.status.${s.key}`)}
                                {selected && <CheckCircle2 size={12} />}
                            </button>
                        );
                    })}
                </div>,
                document.body
            )}
            {showCategoryFilter && dropdownPortal?.type === 'category' && createPortal(
                <div className="filter-dropdown bg-white border border-gray-200 rounded-lg shadow-lg min-w-[200px] max-h-[300px] overflow-y-auto py-1 z-[9999]" style={{ position: 'fixed', left: dropdownPortal.left, top: dropdownPortal.top }}>
                    <button onClick={() => { setCategoryFilter([]); closeAllFilterDropdowns(); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 ${categoryFilter.length === 0 ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>{t('common.all')}</button>
                    {categoryFilterOptions.map(opt => {
                        const selected = categoryFilter.includes(opt.id);
                        return (
                            <button key={opt.id} onClick={() => { const next = selected ? categoryFilter.filter(x => x !== opt.id) : [...categoryFilter, opt.id]; setCategoryFilter(next); closeAllFilterDropdowns(); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 flex items-center justify-between ${selected ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>
                                <span className="truncate">{opt.name}</span>
                                {selected && <CheckCircle2 size={12} />}
                            </button>
                        );
                    })}
                    {categoryFilterOptions.length === 0 && <div className="px-4 py-2 text-sm text-gray-400">{t('common.noResults') || 'No results'}</div>}
                </div>,
                document.body
            )}
            {showIterationFilter && dropdownPortal?.type === 'iteration' && createPortal(
                <div className="filter-dropdown bg-white border border-gray-200 rounded-lg shadow-lg min-w-[220px] max-h-[300px] overflow-y-auto py-1 z-[9999]" style={{ position: 'fixed', left: dropdownPortal.left, top: dropdownPortal.top }}>
                    <button onClick={() => { setIterationFilter([]); closeAllFilterDropdowns(); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 ${iterationFilter.length === 0 ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>{t('common.all')}</button>
                    {iterationFilterOptions.map(opt => {
                        const selected = iterationFilter.includes(opt.id);
                        return (
                            <button key={opt.id} onClick={() => { const next = selected ? iterationFilter.filter(x => x !== opt.id) : [...iterationFilter, opt.id]; setIterationFilter(next); closeAllFilterDropdowns(); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 flex items-center justify-between ${selected ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>
                                <span className="truncate">{opt.name}</span>
                                {selected && <CheckCircle2 size={12} />}
                            </button>
                        );
                    })}
                    {iterationFilterOptions.length === 0 && <div className="px-4 py-2 text-sm text-gray-400">{t('common.noResults') || 'No results'}</div>}
                </div>,
                document.body
            )}
            {columnMenuId && dropdownPortal?.type === 'columnMenu' && dropdownPortal.colId && createPortal(
                (() => {
                    const menuColId = dropdownPortal.colId!;
                    const menuColIdx = orderedVisibleColumns.indexOf(menuColId);
                    const groupByKey = PROJECT_RDTASK_COLUMN_GROUPBY_MAP[menuColId];
                    const isGroupedByThis = groupByKey && groupBy === groupByKey;
                    const close = () => { setColumnMenuId(null); setDropdownPortal(null); };
                    const isTitle = menuColId === 'title';

                    return (
                        <div className="col-action-menu bg-white rounded-lg shadow-lg border border-gray-200 py-1 min-w-[140px] z-[9999]" style={{ position: 'fixed', left: dropdownPortal.left, top: dropdownPortal.top }}>
                            {menuColIdx > 0 && (
                                <button type="button" onClick={(e) => { e.stopPropagation(); moveColumn(menuColId, 'left'); close(); }} className="w-full text-left px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-100 flex items-center gap-2">
                                    <ChevronLeft size={14} className="text-gray-400" />{t('requirement.table.moveLeft')}
                                </button>
                            )}
                            {menuColIdx < orderedVisibleColumns.length - 1 && (
                                <button type="button" onClick={(e) => { e.stopPropagation(); moveColumn(menuColId, 'right'); close(); }} className="w-full text-left px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-100 flex items-center gap-2">
                                    <ChevronRight size={14} className="text-gray-400" />{t('requirement.table.moveRight')}
                                </button>
                            )}
                            {!isTitle && (
                                <button type="button" onClick={(e) => { e.stopPropagation(); setColumnVisible(menuColId, false); close(); }} className="w-full text-left px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-100 flex items-center gap-2">
                                    <EyeOff size={14} className="text-gray-400" />{t('requirement.table.hideColumn')}
                                </button>
                            )}
                            {isTitle && (() => {
                                const hiddenGroupable = PROJECT_RDTASK_COLUMNS
                                    .filter((c) => visibleColumns[c.id] === false && PROJECT_RDTASK_COLUMN_GROUPBY_MAP[c.id])
                                    .map((c) => ({
                                        colId: c.id,
                                        groupKey: PROJECT_RDTASK_COLUMN_GROUPBY_MAP[c.id]!,
                                        labelKey: c.labelKey,
                                    }));
                                if (hiddenGroupable.length === 0) return null;
                                return (
                                    <>
                                        <div className="border-t border-gray-100 my-1" />
                                        {hiddenGroupable.map(({ colId, groupKey, labelKey }) => {
                                            const colLabel = t(labelKey);
                                            const isThisGroup = groupBy === groupKey;
                                            return (
                                                <button
                                                    key={colId}
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setGroupBy(isThisGroup ? 'none' : groupKey);
                                                        close();
                                                    }}
                                                    className={`w-full text-left px-3 py-1.5 text-sm hover:bg-gray-100 flex items-center gap-2 ${isThisGroup ? 'text-indigo-600 font-medium' : 'text-gray-700'}`}
                                                >
                                                    <Layers size={14} className={isThisGroup ? 'text-indigo-500' : 'text-gray-400'} />
                                                    {isThisGroup
                                                        ? t('project.rdtask.ungroupColumn').replace('{name}', colLabel)
                                                        : t('project.rdtask.groupByColumn').replace('{name}', colLabel)}
                                                </button>
                                            );
                                        })}
                                    </>
                                );
                            })()}
                            {!isTitle && groupByKey && (
                                <>
                                    <div className="border-t border-gray-100 my-1" />
                                    <button type="button" onClick={(e) => { e.stopPropagation(); setGroupBy(isGroupedByThis ? 'none' : groupByKey); close(); }} className={`w-full text-left px-3 py-1.5 text-sm hover:bg-gray-100 flex items-center gap-2 ${isGroupedByThis ? 'text-indigo-600 font-medium' : 'text-gray-700'}`}>
                                        <Layers size={14} className={isGroupedByThis ? 'text-indigo-500' : 'text-gray-400'} />
                                        {isGroupedByThis ? t('requirement.table.ungroupThis') : t('requirement.table.groupByThis')}
                                    </button>
                                </>
                            )}
                        </div>
                    );
                })(),
                document.body
            )}
        </>
    );
};

export default RDTasksFilterPortals;
