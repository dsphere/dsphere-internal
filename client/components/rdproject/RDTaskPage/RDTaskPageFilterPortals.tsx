import React from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, ChevronLeft, ChevronRight, EyeOff, Layers, Search } from 'lucide-react';
import type { SalesMember } from '../../../types';
import type { RDTaskGroupBy, RDTaskTableColumnId } from './types';
import {
    RD_TASK_STATUS_FILTER_ROWS,
    RDTASK_COLUMN_GROUPBY_MAP,
    BLOCKED_STATUS_FILTER_KEY,
    getRDTaskColumnConfig,
    INCOMPLETE_STATUS_FILTER_KEY,
    sortedStatusFilterKey
} from './TaskTableConstants';
import UserNameAvatar from '../../uicontrols/UserNameAvatar';

export type RDTaskDropdownPortal = { type: string; left: number; top: number; colId?: RDTaskTableColumnId } | null;

export interface RDTaskPageFilterPortalsProps {
    t: (key: string) => string;
    user: { id?: string | number } | null | undefined;
    showCategoryFilter: boolean;
    showProductLineFilter: boolean;
    showCustomersFilter: boolean;
    showAssigneeFilter: boolean;
    showCreatedByFilter: boolean;
    showPriorityFilter: boolean;
    showStatusFilter: boolean;
    dropdownPortal: RDTaskDropdownPortal;
    columnMenuId: RDTaskTableColumnId | null;
    categoryFilter: string;
    productLineFilter: string[];
    customerIdsFilter: string[];
    assigneeFilter: string[];
    createdByFilter: string[];
    priorityFilter: string[];
    statusFilter: string[];
    quickFilter: string;
    productLineFilterSearch: string;
    customersFilterSearch: string;
    assigneeFilterSearch: string;
    createdByFilterSearch: string;
    setProductLineFilterSearch: (v: string) => void;
    setCustomersFilterSearch: (v: string) => void;
    setAssigneeFilterSearch: (v: string) => void;
    setCreatedByFilterSearch: (v: string) => void;
    setShowCategoryFilter: (v: boolean) => void;
    setShowProductLineFilter: (v: boolean) => void;
    setShowCustomersFilter: (v: boolean) => void;
    setShowAssigneeFilter: (v: boolean) => void;
    setShowCreatedByFilter: (v: boolean) => void;
    setShowPriorityFilter: (v: boolean) => void;
    setShowStatusFilter: (v: boolean) => void;
    setDropdownPortal: (v: RDTaskDropdownPortal) => void;
    setColumnMenuId: (v: RDTaskTableColumnId | null) => void;
    updateParams: (updates: Record<string, string | null | undefined>) => void;
    filteredProductLineOptions: { id: string; name: string }[];
    filteredTaskCustomerOptions: { id: string; label: string }[];
    filteredAssigneeOptions: SalesMember[];
    filteredCreatorOptions: SalesMember[];
    orderedVisibleColumns: RDTaskTableColumnId[];
    visibleColumns: Record<RDTaskTableColumnId, boolean>;
    taskGroupBy: RDTaskGroupBy;
    setTaskGroupBy: (v: RDTaskGroupBy) => void;
    moveColumn: (colId: RDTaskTableColumnId, direction: 'left' | 'right') => void;
    setColumnVisible: (id: RDTaskTableColumnId, visible: boolean) => void;
    handleSortByColumn: (colKey: string) => void;
    sortBy: string;
}

export const RDTaskPageFilterPortals: React.FC<RDTaskPageFilterPortalsProps> = (p) => (
    <>
        {p.showCategoryFilter && p.dropdownPortal?.type === 'category' && p.dropdownPortal && createPortal(
            <div className="filter-dropdown bg-white border border-gray-200 rounded-lg shadow-lg min-w-[160px] py-1 z-[9999]" style={{ position: 'fixed', left: p.dropdownPortal.left, top: p.dropdownPortal.top }}>
                <button type="button" onClick={() => { p.updateParams({ category: 'all', page: '1' }); p.setShowCategoryFilter(false); p.setDropdownPortal(null); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 ${p.categoryFilter === 'all' ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>{p.t('rdtask.page.filter.allCategories')}</button>
                <button type="button" onClick={() => { p.updateParams({ category: 'Product Demand', page: '1' }); p.setShowCategoryFilter(false); p.setDropdownPortal(null); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 ${p.categoryFilter === 'Product Demand' ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>{p.t('rdtask.page.listCategory.requirement')}</button>
                <button type="button" onClick={() => { p.updateParams({ category: 'Issue', page: '1' }); p.setShowCategoryFilter(false); p.setDropdownPortal(null); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 ${p.categoryFilter === 'Issue' ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>{p.t('rdtask.page.listCategory.defect')}</button>
                <button type="button" onClick={() => { p.updateParams({ category: 'Task', page: '1' }); p.setShowCategoryFilter(false); p.setDropdownPortal(null); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 ${p.categoryFilter === 'Task' ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>{p.t('rdtask.page.listCategory.task')}</button>
            </div>,
            document.body
        )}
        {p.showProductLineFilter && p.dropdownPortal?.type === 'productLine' && p.dropdownPortal && createPortal(
            <div className="filter-dropdown bg-white border border-gray-200 rounded-lg shadow-lg min-w-[220px] max-h-[300px] overflow-y-auto z-[9999]" style={{ position: 'fixed', left: p.dropdownPortal.left, top: p.dropdownPortal.top }}>
                <div className="px-3 py-2 border-b border-gray-100">
                    <div className="relative">
                        <Search className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400" size={14} />
                        <input type="text" value={p.productLineFilterSearch} onChange={(e) => p.setProductLineFilterSearch(e.target.value)} placeholder={p.t('common.search') || 'Search'} className="w-full pl-8 pr-2 py-1.5 text-sm border border-gray-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500" onClick={(e) => e.stopPropagation()} />
                    </div>
                </div>
                <button type="button" onClick={() => { p.updateParams({ productLine: null, page: '1' }); p.setShowProductLineFilter(false); p.setDropdownPortal(null); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 ${p.productLineFilter.length === 0 ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>{p.t('common.all')}</button>
                {p.filteredProductLineOptions.map((pl) => {
                    const selected = p.productLineFilter.includes(pl.id);
                    return (
                        <button key={pl.id} type="button" onClick={() => { const next = selected ? p.productLineFilter.filter((id) => id !== pl.id) : [...p.productLineFilter, pl.id]; p.updateParams({ productLine: next.length > 0 ? next.join(',') : null, page: '1' }); p.setShowProductLineFilter(false); p.setDropdownPortal(null); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 flex items-center justify-between ${selected ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>
                            <span className="truncate">{pl.name}</span>
                            {selected && <CheckCircle2 size={12} />}
                        </button>
                    );
                })}
                {p.filteredProductLineOptions.length === 0 && <div className="px-4 py-2 text-sm text-gray-400">{p.t('common.noResults') || 'No results'}</div>}
            </div>,
            document.body
        )}
        {p.showCustomersFilter && p.dropdownPortal?.type === 'customers' && p.dropdownPortal && createPortal(
            <div className="filter-dropdown bg-white border border-gray-200 rounded-lg shadow-lg min-w-[220px] max-h-[300px] overflow-y-auto z-[9999]" style={{ position: 'fixed', left: p.dropdownPortal.left, top: p.dropdownPortal.top }}>
                <div className="px-3 py-2 border-b border-gray-100">
                    <div className="relative">
                        <Search className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400" size={14} />
                        <input type="text" value={p.customersFilterSearch} onChange={(e) => p.setCustomersFilterSearch(e.target.value)} placeholder={p.t('common.search') || 'Search'} className="w-full pl-8 pr-2 py-1.5 text-sm border border-gray-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500" onClick={(e) => e.stopPropagation()} />
                    </div>
                </div>
                <button type="button" onClick={() => { p.updateParams({ customerIds: null, page: '1' }); p.setShowCustomersFilter(false); p.setDropdownPortal(null); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 ${p.customerIdsFilter.length === 0 ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>{p.t('common.all')}</button>
                {p.filteredTaskCustomerOptions.map((row) => {
                    const selected = p.customerIdsFilter.includes(row.id);
                    return (
                        <button key={row.id} type="button" onClick={() => { const next = selected ? p.customerIdsFilter.filter((id) => id !== row.id) : [...p.customerIdsFilter, row.id]; p.updateParams({ customerIds: next.length > 0 ? next.join(',') : null, page: '1' }); p.setShowCustomersFilter(false); p.setDropdownPortal(null); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 flex items-center justify-between ${selected ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>
                            <span className="truncate">{row.label}</span>
                            {selected && <CheckCircle2 size={12} />}
                        </button>
                    );
                })}
                {p.filteredTaskCustomerOptions.length === 0 && <div className="px-4 py-2 text-sm text-gray-400">{p.t('common.noResults') || 'No results'}</div>}
            </div>,
            document.body
        )}
        {p.showAssigneeFilter && p.dropdownPortal?.type === 'assignee' && p.dropdownPortal && createPortal(
            <div className="filter-dropdown bg-white border border-gray-200 rounded-lg shadow-lg min-w-[220px] max-h-[300px] overflow-y-auto z-[9999]" style={{ position: 'fixed', left: p.dropdownPortal.left, top: p.dropdownPortal.top }}>
                <div className="px-3 py-2 border-b border-gray-100">
                    <div className="relative">
                        <Search className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400" size={14} />
                        <input type="text" value={p.assigneeFilterSearch} onChange={(e) => p.setAssigneeFilterSearch(e.target.value)} placeholder={p.t('common.search.members')} className="w-full pl-8 pr-2 py-1.5 text-sm border border-gray-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500" onClick={(e) => e.stopPropagation()} />
                    </div>
                </div>
                <button type="button" onClick={() => {
                    p.updateParams({
                        assignee: null,
                        page: '1',
                        ...(p.quickFilter === 'my' ? { quick: 'all' } : {})
                    });
                    p.setShowAssigneeFilter(false);
                    p.setDropdownPortal(null);
                }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 ${p.assigneeFilter.length === 0 ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>{p.t('common.all')} (负责人)</button>
                {p.filteredAssigneeOptions.map((member) => {
                    const memberId = String(member.id);
                    const selected = p.assigneeFilter.includes(memberId);
                    return (
                        <button key={memberId} type="button" onClick={() => {
                            const next = selected ? p.assigneeFilter.filter((id) => id !== memberId) : [...p.assigneeFilter, memberId];
                            const uid = p.user?.id != null ? String(p.user.id) : '';
                            const nextQuick = p.quickFilter === 'my'
                                ? (next.length === 1 && next[0] === uid ? 'my' : 'all')
                                : undefined;
                            p.updateParams({
                                assignee: next.length > 0 ? next.join(',') : null,
                                page: '1',
                                ...(nextQuick !== undefined ? { quick: nextQuick } : {})
                            });
                            p.setShowAssigneeFilter(false);
                            p.setDropdownPortal(null);
                        }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 flex items-center justify-between gap-2 ${selected ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>
                            <span className="min-w-0 flex-1">
                                <UserNameAvatar
                                    name={member.name}
                                    avatarUrl={member.avatarUrl}
                                    avatarSize={18}
                                    className="min-w-0"
                                    textClassName="truncate text-sm text-gray-700"
                                />
                            </span>
                            {selected && <CheckCircle2 size={12} />}
                        </button>
                    );
                })}
                {p.filteredAssigneeOptions.length === 0 && <div className="px-4 py-2 text-sm text-gray-400">{p.t('member.noMembersFound')}</div>}
            </div>,
            document.body
        )}
        {p.showCreatedByFilter && p.dropdownPortal?.type === 'createdBy' && p.dropdownPortal && createPortal(
            <div className="filter-dropdown bg-white border border-gray-200 rounded-lg shadow-lg min-w-[220px] max-h-[300px] overflow-y-auto z-[9999]" style={{ position: 'fixed', left: p.dropdownPortal.left, top: p.dropdownPortal.top }}>
                <div className="px-3 py-2 border-b border-gray-100">
                    <div className="relative">
                        <Search className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400" size={14} />
                        <input type="text" value={p.createdByFilterSearch} onChange={(e) => p.setCreatedByFilterSearch(e.target.value)} placeholder={p.t('common.search.members')} className="w-full pl-8 pr-2 py-1.5 text-sm border border-gray-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500" onClick={(e) => e.stopPropagation()} />
                    </div>
                </div>
                <button type="button" onClick={() => { p.updateParams({ createdBy: null, page: '1' }); p.setShowCreatedByFilter(false); p.setDropdownPortal(null); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 ${p.createdByFilter.length === 0 ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>{p.t('common.all')} (创建人)</button>
                {p.filteredCreatorOptions.map((member) => {
                    const memberId = String(member.id);
                    const selected = p.createdByFilter.includes(memberId);
                    return (
                        <button key={memberId} type="button" onClick={() => { const next = selected ? p.createdByFilter.filter((id) => id !== memberId) : [...p.createdByFilter, memberId]; p.updateParams({ createdBy: next.length > 0 ? next.join(',') : null, page: '1' }); p.setShowCreatedByFilter(false); p.setDropdownPortal(null); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 flex items-center justify-between gap-2 ${selected ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>
                            <span className="min-w-0 flex-1">
                                <UserNameAvatar
                                    name={member.name}
                                    avatarUrl={member.avatarUrl}
                                    avatarSize={18}
                                    className="min-w-0"
                                    textClassName="truncate text-sm text-gray-700"
                                />
                            </span>
                            {selected && <CheckCircle2 size={12} />}
                        </button>
                    );
                })}
                {p.filteredCreatorOptions.length === 0 && <div className="px-4 py-2 text-sm text-gray-400">{p.t('member.noMembersFound')}</div>}
            </div>,
            document.body
        )}
        {p.showPriorityFilter && p.dropdownPortal?.type === 'priority' && p.dropdownPortal && createPortal(
            <div className="filter-dropdown bg-white border border-gray-200 rounded-lg shadow-lg min-w-[160px] py-1 z-[9999]" style={{ position: 'fixed', left: p.dropdownPortal.left, top: p.dropdownPortal.top }}>
                <button type="button" onClick={() => { p.updateParams({ priority: null, page: '1' }); p.setShowPriorityFilter(false); p.setDropdownPortal(null); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 ${p.priorityFilter.length === 0 ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>{p.t('rdtask.page.filter.allPriorities') || 'All Priorities'}</button>
                {(['Low', 'Medium', 'High', 'Critical'] as const).map((pr) => (
                    <button key={pr} type="button" onClick={() => { const newPriorities = p.priorityFilter.includes(pr) ? p.priorityFilter.filter((x) => x !== pr) : [...p.priorityFilter, pr]; p.updateParams({ priority: newPriorities.length > 0 ? newPriorities.join(',') : null, page: '1' }); p.setShowPriorityFilter(false); p.setDropdownPortal(null); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 flex items-center justify-between ${p.priorityFilter.includes(pr) ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>{p.t(`rdtask.page.filter.priority.${pr.toLowerCase()}`)}{p.priorityFilter.includes(pr) && <CheckCircle2 size={12} />}</button>
                ))}
            </div>,
            document.body
        )}
        {p.showStatusFilter && p.dropdownPortal?.type === 'status' && p.dropdownPortal && createPortal(
            <div className="filter-dropdown bg-white border border-gray-200 rounded-lg shadow-lg min-w-[200px] max-h-[300px] overflow-y-auto py-1 z-[9999]" style={{ position: 'fixed', left: p.dropdownPortal.left, top: p.dropdownPortal.top }}>
                <button type="button" onClick={() => { p.updateParams({ status: null, quick: 'all', page: '1' }); p.setShowStatusFilter(false); p.setDropdownPortal(null); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 ${p.quickFilter === 'all' && p.statusFilter.length === 0 ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>{p.t('rdtask.page.filter.allStatuses')}</button>
                {RD_TASK_STATUS_FILTER_ROWS.map((s) => (
                    <button key={s.val} type="button" onClick={() => {
                        const newStatuses = p.statusFilter.includes(s.val) ? p.statusFilter.filter((x) => x !== s.val) : [...p.statusFilter, s.val];
                        const keyNew = sortedStatusFilterKey(newStatuses);
                        let nextQuick: string | undefined;
                        if (p.quickFilter === 'incomplete') {
                            nextQuick = keyNew === INCOMPLETE_STATUS_FILTER_KEY ? 'incomplete' : 'all';
                        } else if (p.quickFilter === 'blocked') {
                            nextQuick = keyNew === BLOCKED_STATUS_FILTER_KEY ? 'blocked' : 'all';
                        }
                        p.updateParams({
                            status: newStatuses.length > 0 ? newStatuses.join(',') : null,
                            page: '1',
                            ...(nextQuick !== undefined ? { quick: nextQuick } : {})
                        });
                        p.setShowStatusFilter(false);
                        p.setDropdownPortal(null);
                    }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 flex items-center justify-between ${p.statusFilter.includes(s.val) ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>{p.t(`rdtask.drawer.status.${s.key}`)}{p.statusFilter.includes(s.val) && <CheckCircle2 size={12} />}</button>
                ))}
            </div>,
            document.body
        )}
        {p.columnMenuId && p.dropdownPortal?.type === 'columnMenu' && p.dropdownPortal?.colId && createPortal(
            (() => {
                const menuColId = p.dropdownPortal.colId;
                const menuColIdx = p.orderedVisibleColumns.indexOf(menuColId);
                const groupByKey = RDTASK_COLUMN_GROUPBY_MAP[menuColId];
                const isGroupedByThis = groupByKey && p.taskGroupBy === groupByKey;
                const close = () => { p.setColumnMenuId(null); p.setDropdownPortal(null); };

                if (menuColId === 'title') {
                    const hiddenGroupable: { key: string; groupBy: string; label: string }[] = [];
                    if (p.visibleColumns.category === false) hiddenGroupable.push({ key: 'category', groupBy: 'category', label: p.t(getRDTaskColumnConfig('category').labelKey) });
                    if (p.visibleColumns.productLine === false) hiddenGroupable.push({ key: 'productLine', groupBy: 'productLine', label: p.t(getRDTaskColumnConfig('productLine').labelKey) });
                    if (p.visibleColumns.iteration === false) hiddenGroupable.push({ key: 'iteration', groupBy: 'iteration', label: p.t(getRDTaskColumnConfig('iteration').labelKey) });
                    if (p.visibleColumns.customers === false) hiddenGroupable.push({ key: 'customers', groupBy: 'customer', label: p.t(getRDTaskColumnConfig('customers').labelKey) });
                    if (hiddenGroupable.length === 0) return null;
                    return (
                        <div className="col-action-menu bg-white rounded-lg shadow-lg border border-gray-200 py-1 min-w-[180px] z-[9999]" style={{ position: 'fixed', left: p.dropdownPortal.left, top: p.dropdownPortal.top }}>
                            {hiddenGroupable.map((item) => {
                                const active = p.taskGroupBy === item.groupBy;
                                return (
                                    <button key={item.key} type="button" onClick={(e) => { e.stopPropagation(); p.setTaskGroupBy(active ? 'none' : (item.groupBy as RDTaskGroupBy)); close(); }} className={`w-full text-left px-3 py-1.5 text-sm hover:bg-gray-100 flex items-center gap-2 ${active ? 'text-indigo-600 font-medium' : 'text-gray-700'}`}>
                                        <Layers size={14} className={active ? 'text-indigo-500' : 'text-gray-400'} />
                                        {active ? p.t('requirement.table.ungroupThis') : p.t('requirement.table.groupByThis')}（{item.label}）
                                    </button>
                                );
                            })}
                        </div>
                    );
                }

                return (
                    <div className="col-action-menu bg-white rounded-lg shadow-lg border border-gray-200 py-1 min-w-[140px] z-[9999]" style={{ position: 'fixed', left: p.dropdownPortal.left, top: p.dropdownPortal.top }}>
                        {menuColIdx > 0 && <button type="button" onClick={(e) => { e.stopPropagation(); p.moveColumn(menuColId, 'left'); close(); }} className="w-full text-left px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-100 flex items-center gap-2"><ChevronLeft size={14} className="text-gray-400" />{p.t('requirement.table.moveLeft')}</button>}
                        {menuColIdx < p.orderedVisibleColumns.length - 1 && <button type="button" onClick={(e) => { e.stopPropagation(); p.moveColumn(menuColId, 'right'); close(); }} className="w-full text-left px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-100 flex items-center gap-2"><ChevronRight size={14} className="text-gray-400" />{p.t('requirement.table.moveRight')}</button>}
                        <button type="button" onClick={(e) => { e.stopPropagation(); p.setColumnVisible(menuColId, false); close(); }} className="w-full text-left px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-100 flex items-center gap-2"><EyeOff size={14} className="text-gray-400" />{p.t('requirement.table.hideColumn')}</button>
                        {menuColId === 'createdAndAssignee' && (
                            <>
                                <div className="border-t border-gray-100 my-1" />
                                <button type="button" onClick={(e) => { e.stopPropagation(); p.handleSortByColumn('createdByName'); close(); }} className={`w-full text-left px-3 py-1.5 text-sm hover:bg-gray-100 flex items-center gap-2 ${p.sortBy === 'createdByName' ? 'text-indigo-600 font-medium' : 'text-gray-700'}`}>按创建人排序</button>
                                <button type="button" onClick={(e) => { e.stopPropagation(); p.setTaskGroupBy(p.taskGroupBy === 'createdBy' ? 'none' : 'createdBy'); close(); }} className={`w-full text-left px-3 py-1.5 text-sm hover:bg-gray-100 flex items-center gap-2 ${p.taskGroupBy === 'createdBy' ? 'text-indigo-600 font-medium' : 'text-gray-700'}`}><Layers size={14} className={p.taskGroupBy === 'createdBy' ? 'text-indigo-500' : 'text-gray-400'} />{p.t('requirement.table.groupByThis')} (创建人)</button>
                                <button type="button" onClick={(e) => { e.stopPropagation(); p.setTaskGroupBy(p.taskGroupBy === 'assignee' ? 'none' : 'assignee'); close(); }} className={`w-full text-left px-3 py-1.5 text-sm hover:bg-gray-100 flex items-center gap-2 ${p.taskGroupBy === 'assignee' ? 'text-indigo-600 font-medium' : 'text-gray-700'}`}><Layers size={14} className={p.taskGroupBy === 'assignee' ? 'text-indigo-500' : 'text-gray-400'} />{p.t('requirement.table.groupByThis')} (负责人)</button>
                            </>
                        )}
                        {groupByKey && menuColId !== 'createdAndAssignee' && (
                            <>
                                <div className="border-t border-gray-100 my-1" />
                                <button type="button" onClick={(e) => { e.stopPropagation(); p.setTaskGroupBy(isGroupedByThis ? 'none' : groupByKey); close(); }} className={`w-full text-left px-3 py-1.5 text-sm hover:bg-gray-100 flex items-center gap-2 ${isGroupedByThis ? 'text-indigo-600 font-medium' : 'text-gray-700'}`}><Layers size={14} className={isGroupedByThis ? 'text-indigo-500' : 'text-gray-400'} />{isGroupedByThis ? p.t('requirement.table.ungroupThis') : p.t('requirement.table.groupByThis')}</button>
                            </>
                        )}
                    </div>
                );
            })(),
            document.body
        )}
    </>
);
