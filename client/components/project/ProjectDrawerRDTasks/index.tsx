import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { RDTask, SalesMember, Customer, Ticket, RDProject } from '../../../types';
import { api } from '../../../services/api';
import { useLanguage } from '../../../contexts/useLanguage';
import RDTaskDrawer from '../../rdproject/RDTaskDrawer';
import AiRDTaskModal from '../../rdproject/AiRDTaskModal';
import { useDialog } from '../../../hooks/useDialog';
import ConfirmDialog from '../../uicontrols/ConfirmDialog';
import RDTasksTableView from './components/RDTasksTableView';
import RDTasksFilterPortals from './components/RDTasksFilterPortals';
import CardListFooterPager from '../../uicontrols/CardListFooterPager';
import {
    PRIORITY_ORDER, ALL_STATUSES, DEFAULT_EXCLUDED_STATUSES, TERMINAL_STATUSES,
    PROJECT_RDTASK_VISIBLE_COLS_KEY, PROJECT_RDTASK_COL_ORDER_KEY, PROJECT_RDTASK_COLLAPSED_KEY,
    DEFAULT_PROJECT_RDTASK_COLUMN_ORDER,
    DEFAULT_PROJECT_RDTASK_VISIBLE_COLUMNS,
    DEFAULT_PROJECT_RDTASK_TAB_GROUP_BY,
    mergeProjectRdTaskColumnOrder,
    PROJECT_RDTASK_ITERATION_NONE,
    type ProjectRDTaskColumnId, type ProjectRDTaskGroupBy,
} from './constants';

type SortKey = 'assigneeName' | 'priority' | 'createdAt' | 'status' | 'updatedAt' | 'category' | 'iterationName';
export interface DropdownPortal { type: string; left: number; top: number; colId?: ProjectRDTaskColumnId }

export interface ProjectDrawerRDTasksProps {
    /** Current sales project id (for new RD tasks: links task to this project). */
    projectId?: string;
    projectName?: string;
    customerId?: string;
    members: SalesMember[];
    projectProductLineIds?: string[];
    searchQuery?: string;
    groupBy?: ProjectRDTaskGroupBy;
    visibleColumns?: Record<ProjectRDTaskColumnId, boolean>;
    columnOrder?: ProjectRDTaskColumnId[];
    onUrgentCountUpdate?: (count: number) => void;
    onColumnVisibleChange?: (id: ProjectRDTaskColumnId, visible: boolean) => void;
    onColumnOrderChange?: (order: ProjectRDTaskColumnId[]) => void;
    onGroupByChange?: (groupBy: ProjectRDTaskGroupBy) => void;
}

const ProjectDrawerRDTasks: React.FC<ProjectDrawerRDTasksProps> = ({
    projectId: salesProjectId,
    projectName: salesProjectName,
    customerId, members, projectProductLineIds = [],
    searchQuery, groupBy = DEFAULT_PROJECT_RDTASK_TAB_GROUP_BY,
    visibleColumns: visibleColumnsProp,
    columnOrder: columnOrderProp,
    onUrgentCountUpdate,
    onColumnVisibleChange,
    onColumnOrderChange,
    onGroupByChange,
}) => {
    const { t } = useLanguage();
    const { dialogConfig, showError, closeDialog } = useDialog();
    const [searchParams, setSearchParams] = useSearchParams();
    const [tasks, setTasks] = useState<RDTask[]>([]);
    const [loadingTasks, setLoadingTasks] = useState(false);

    const [sortBy, setSortBy] = useState<SortKey>('priority');
    const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
    const [assigneeFilter, setAssigneeFilter] = useState<string[]>([]);
    const [priorityFilter, setPriorityFilter] = useState<string[]>([]);
    const [statusFilter, setStatusFilter] = useState<string[]>([]);
    const [categoryFilter, setCategoryFilter] = useState<string[]>([]);
    const [iterationFilter, setIterationFilter] = useState<string[]>([]);
    const [statusFilterInitialized, setStatusFilterInitialized] = useState(false);

    const [showAssigneeFilter, setShowAssigneeFilter] = useState(false);
    const [showPriorityFilter, setShowPriorityFilter] = useState(false);
    const [showStatusFilter, setShowStatusFilter] = useState(false);
    const [showCategoryFilter, setShowCategoryFilter] = useState(false);
    const [showIterationFilter, setShowIterationFilter] = useState(false);
    const [dropdownPortal, setDropdownPortal] = useState<DropdownPortal | null>(null);
    const [assigneeFilterSearch, setAssigneeFilterSearch] = useState('');

    const [hoveredColumnId, setHoveredColumnId] = useState<ProjectRDTaskColumnId | null>(null);
    const [columnMenuId, setColumnMenuId] = useState<ProjectRDTaskColumnId | null>(null);

    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(20);

    const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() => {
        try {
            const raw = localStorage.getItem(PROJECT_RDTASK_COLLAPSED_KEY);
            if (raw) return new Set(JSON.parse(raw) as string[]);
        } catch { /* ignore */ }
        return new Set();
    });

    const visibleColumns = useMemo<Record<ProjectRDTaskColumnId, boolean>>(() => {
        const base = visibleColumnsProp ?? DEFAULT_PROJECT_RDTASK_VISIBLE_COLUMNS;
        const out = {} as Record<ProjectRDTaskColumnId, boolean>;
        DEFAULT_PROJECT_RDTASK_COLUMN_ORDER.forEach(id => {
            out[id] = base[id] === undefined ? DEFAULT_PROJECT_RDTASK_VISIBLE_COLUMNS[id] : base[id] !== false;
        });
        return out;
    }, [visibleColumnsProp]);

    const columnOrder = useMemo(() => {
        const base = columnOrderProp || [...DEFAULT_PROJECT_RDTASK_COLUMN_ORDER];
        return mergeProjectRdTaskColumnOrder(base);
    }, [columnOrderProp]);

    const orderedVisibleColumns = useMemo(
        () => columnOrder.filter(id => visibleColumns[id] !== false),
        [columnOrder, visibleColumns]
    );

    const closeAllFilterDropdowns = useCallback(() => {
        setShowAssigneeFilter(false);
        setShowPriorityFilter(false);
        setShowStatusFilter(false);
        setShowCategoryFilter(false);
        setShowIterationFilter(false);
        setColumnMenuId(null);
        setDropdownPortal(null);
        setAssigneeFilterSearch('');
    }, []);

    useEffect(() => {
        const handleClick = (e: MouseEvent) => {
            const target = e.target as HTMLElement;
            if (!target.closest('.filter-dropdown') && !target.closest('.filter-button') && !target.closest('.col-action-menu')) {
                closeAllFilterDropdowns();
            }
        };
        document.addEventListener('mousedown', handleClick);
        return () => document.removeEventListener('mousedown', handleClick);
    }, [closeAllFilterDropdowns]);

    const openDropdownAt = useCallback((type: string, e: React.MouseEvent, colId?: ProjectRDTaskColumnId) => {
        const rect = e.currentTarget.getBoundingClientRect();
        setDropdownPortal({ type, left: rect.left, top: rect.bottom + 4, colId });
    }, []);

    const updateParams = useCallback((newParams: Record<string, string | null>) => {
        setSearchParams(prev => {
            const next = new URLSearchParams(prev);
            Object.entries(newParams).forEach(([key, value]) => {
                if (value === null) next.delete(key);
                else next.set(key, value);
            });
            return next;
        }, { replace: true });
    }, [setSearchParams]);

    const rdTaskId = searchParams.get('rdTaskId');
    const initialTab = (searchParams.get('rdTaskTab') as 'details' | 'followup') || 'details';
    const editingTask = useMemo(() => {
        if (!rdTaskId || rdTaskId === 'new') return null;
        return tasks.find(t => t.id === rdTaskId) || null;
    }, [tasks, rdTaskId]);

    /** One GET /rd-tasks/:id per opened task (align with RD workspace); dedupe same rdTaskId while effect is in flight. */
    const rdTaskDetailFetchGenRef = useRef(0);
    useEffect(() => {
        if (!rdTaskId || rdTaskId === 'new') return;
        const gen = ++rdTaskDetailFetchGenRef.current;
        let cancelled = false;
        const loadTaskDetail = async () => {
            try {
                const fullTask = await api.getRDTaskById(rdTaskId);
                if (cancelled || gen !== rdTaskDetailFetchGenRef.current || !fullTask) return;
                setTasks(prev => {
                    const exists = prev.some(task => task.id === fullTask.id);
                    if (exists) return prev.map(task => task.id === fullTask.id ? { ...task, ...fullTask } : task);
                    return [fullTask, ...prev];
                });
            } catch (error) {
                console.error('Failed to load RD task detail', error);
            }
        };
        void loadTaskDetail();
        return () => { cancelled = true; };
    }, [rdTaskId]);

    const [isAiModalOpen, setIsAiModalOpen] = useState(false);
    const isDrawerOpen = !!rdTaskId;
    const [customers, setCustomers] = useState<Customer[]>([]);
    const [tickets, setTickets] = useState<Ticket[]>([]);

    useEffect(() => {
        loadTasks();
        loadCustomers();
        loadTickets();
    }, [customerId]);

    const loadCustomers = async () => {
        try { setCustomers(await api.getCustomers()); } catch (e) { console.error('Failed to load customers', e); }
    };
    const loadTickets = async () => {
        try { setTickets(await api.getTickets()); } catch (e) { console.error('Failed to load tickets', e); }
    };

    const loadTasks = async () => {
        if (!customerId) { setTasks([]); return; }
        try {
            setLoadingTasks(true);
            const fetchedTasks = await api.getRDTasks({ view: 'sales_project_detail', customerId });
            const filtered = fetchedTasks.filter(t =>
                (t.customerIds && t.customerIds.includes(customerId)) ||
                (t.relatedCustomerIds && t.relatedCustomerIds.includes(customerId))
            );
            setTasks(filtered);
        } catch (e) {
            console.error('Failed to load tasks', e);
        } finally {
            setLoadingTasks(false);
        }
    };

    useEffect(() => {
        if (!loadingTasks && tasks.length > 0 && !statusFilterInitialized) {
            setStatusFilter(ALL_STATUSES.map(s => s.val).filter(s => !DEFAULT_EXCLUDED_STATUSES.includes(s)));
            setStatusFilterInitialized(true);
        }
    }, [loadingTasks, tasks.length, statusFilterInitialized]);

    useEffect(() => {
        if (loadingTasks || !onUrgentCountUpdate) return;
        const today = new Date(); today.setHours(0, 0, 0, 0);
        const count = tasks.filter(task => {
            if (TERMINAL_STATUSES.has(task.status)) return false;
            if (task.priority === 'Critical') return true;
            if (task.dueDate && new Date(task.dueDate) < today) return true;
            return false;
        }).length;
        onUrgentCountUpdate(count);
    }, [tasks, loadingTasks, onUrgentCountUpdate]);

    const handleEditTask = useCallback((task: RDTask) => {
        updateParams({ rdTaskId: task.id, calendarReadonly: null });
    }, [updateParams]);

    const handleOpenFollowUp = useCallback((task: RDTask) => {
        updateParams({ rdTaskId: task.id, rdTaskTab: 'followup', calendarReadonly: null });
    }, [updateParams]);

    const handleSaveTask = useCallback((savedTask: RDTask) => {
        setTasks(prev => {
            const exists = prev.find(t => t.id === savedTask.id);
            if (exists) {
                return prev.map(t => (t.id === savedTask.id ? { ...t, ...savedTask } : t));
            }
            if (!customerId) return [savedTask, ...prev];
            if (savedTask.customerIds?.includes(customerId) || savedTask.relatedCustomerIds?.includes(customerId)) return [savedTask, ...prev];
            return prev;
        });
    }, [customerId]);

    const handleDeleteTask = useCallback(async (taskId: string) => {
        try {
            await api.deleteRDTask(taskId);
            setTasks(prev => prev.filter(t => t.id !== taskId));
        } catch (e: any) {
            console.error('Failed to delete task', e);
            showError('Failed to delete task');
        }
    }, [showError]);

    const getCategoryLabel = useCallback((category?: string) => {
        const c = String(category || '').trim();
        if (c === '__NONE__') return t('rdtask.drawer.category.unspecified');
        if (c === 'Issue') return t('rdtask.drawer.category.issue');
        if (c === 'Dev Task') return t('rdtask.drawer.category.devTask');
        if (c === 'Test Task') return t('rdtask.drawer.category.testTask');
        if (c === 'Product Task') return t('rdtask.drawer.category.productTask');
        return t('rdtask.drawer.category.productDemand');
    }, [t]);

    const getCategoryBadgeClass = useCallback((category?: string) => {
        const c = String(category || '').trim();
        if (c === 'Issue') return 'bg-red-50 text-red-600 border-red-100';
        if (c === 'Dev Task') return 'bg-blue-50 text-blue-600 border-blue-100';
        return 'bg-indigo-50 text-indigo-600 border-indigo-100';
    }, []);

    const categoryFilterOptions = useMemo(() => {
        const set = new Set<string>();
        tasks.forEach(t => { if (t.category) set.add(t.category); });
        return Array.from(set).sort().map(id => ({ id, name: getCategoryLabel(id) }));
    }, [tasks, getCategoryLabel]);

    const iterationFilterOptions = useMemo(() => {
        const map = new Map<string, string>();
        tasks.forEach(t => {
            if (t.iterationId && t.iterationName) map.set(t.iterationId, t.iterationName);
        });
        const hasNone = tasks.some(t => !t.iterationId || !t.iterationName);
        const rows = Array.from(map.entries()).map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
        if (hasNone) rows.unshift({ id: PROJECT_RDTASK_ITERATION_NONE, name: t('rdtask.drawer.noIteration') });
        return rows;
    }, [tasks, t]);

    const resolveIterationGroupLabel = useCallback((key: string) => {
        if (key === PROJECT_RDTASK_ITERATION_NONE) return t('rdtask.drawer.noIteration');
        const row = iterationFilterOptions.find(o => o.id === key);
        return row?.name || key;
    }, [iterationFilterOptions, t]);

    const handleSortByColumn = useCallback((colKey: SortKey) => {
        if (sortBy === colKey) setSortOrder(prev => prev === 'desc' ? 'asc' : 'desc');
        else { setSortBy(colKey); setSortOrder('desc'); }
    }, [sortBy]);

    const getEffectiveUpdatedAt = (task: RDTask): string =>
        task.latestFollowUp?.createdAt || task.updatedAt || task.createdAt || '';

    const sortedAndFilteredTasks = useMemo(() => {
        let result = [...tasks];

        if (searchQuery?.trim()) {
            const q = searchQuery.toLowerCase();
            result = result.filter(t => t.title.toLowerCase().includes(q));
        }
        if (assigneeFilter.length > 0) result = result.filter(t => t.assignedTo && assigneeFilter.includes(String(t.assignedTo)));
        if (priorityFilter.length > 0) result = result.filter(t => priorityFilter.includes(t.priority));
        if (statusFilter.length > 0) result = result.filter(t => statusFilter.includes(t.status));
        if (categoryFilter.length > 0) result = result.filter(t => t.category && categoryFilter.includes(t.category));
        if (iterationFilter.length > 0) {
            result = result.filter(t => {
                const id = t.iterationId || PROJECT_RDTASK_ITERATION_NONE;
                return iterationFilter.includes(id);
            });
        }

        result.sort((a, b) => {
            const dir = sortOrder === 'desc' ? -1 : 1;
            if (sortBy === 'priority') {
                const pa = PRIORITY_ORDER[a.priority] ?? 0;
                const pb = PRIORITY_ORDER[b.priority] ?? 0;
                if (pa === 0 && pb === 0) return new Date(getEffectiveUpdatedAt(b)).getTime() - new Date(getEffectiveUpdatedAt(a)).getTime();
                if (pa === 0) return 1;
                if (pb === 0) return -1;
                const priDiff = (pa - pb) * dir;
                if (priDiff !== 0) return priDiff;
                const da = a.dueDate ? new Date(a.dueDate).getTime() : Infinity;
                const db = b.dueDate ? new Date(b.dueDate).getTime() : Infinity;
                if (da === db) return 0;
                return da < db ? -1 : 1;
            }
            if (sortBy === 'assigneeName') {
                const na = (a.assignedToName || '').toLowerCase();
                const nb = (b.assignedToName || '').toLowerCase();
                if (!na && !nb) return 0;
                if (!na) return 1;
                if (!nb) return -1;
                return na.localeCompare(nb) * dir;
            }
            if (sortBy === 'createdAt') return ((new Date(a.createdAt || '').getTime() || 0) - (new Date(b.createdAt || '').getTime() || 0)) * dir;
            if (sortBy === 'status') return a.status.localeCompare(b.status) * dir;
            if (sortBy === 'updatedAt') return ((new Date(getEffectiveUpdatedAt(a)).getTime() || 0) - (new Date(getEffectiveUpdatedAt(b)).getTime() || 0)) * dir;
            if (sortBy === 'category') return (a.category || '').localeCompare(b.category || '') * dir;
            if (sortBy === 'iterationName') {
                const na = (a.iterationName || '').toLowerCase();
                const nb = (b.iterationName || '').toLowerCase();
                if (!na && !nb) return 0;
                if (!na) return 1;
                if (!nb) return -1;
                return na.localeCompare(nb) * dir;
            }
            return 0;
        });
        return result;
    }, [tasks, searchQuery, assigneeFilter, priorityFilter, statusFilter, categoryFilter, iterationFilter, sortBy, sortOrder]);

    useEffect(() => { setPage(1); }, [searchQuery, assigneeFilter, priorityFilter, statusFilter, categoryFilter, iterationFilter, groupBy]);

    const isPaginated = groupBy === 'none';
    const totalFiltered = sortedAndFilteredTasks.length;
    const displayedTasks = isPaginated
        ? sortedAndFilteredTasks.slice((page - 1) * pageSize, page * pageSize)
        : sortedAndFilteredTasks;

    const assigneeOptions = useMemo(() => {
        const map = new Map<string, string>();
        tasks.forEach(t => { if (t.assignedTo && t.assignedToName) map.set(String(t.assignedTo), t.assignedToName); });
        return Array.from(map.entries()).map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
    }, [tasks]);

    const filteredAssigneeOptions = useMemo(() => {
        if (!assigneeFilterSearch.trim()) return assigneeOptions;
        const q = assigneeFilterSearch.toLowerCase();
        return assigneeOptions.filter(o => o.name.toLowerCase().includes(q));
    }, [assigneeOptions, assigneeFilterSearch]);

    const isStatusAllSelected = statusFilter.length === 0 || statusFilter.length === ALL_STATUSES.length;

    const toggleGroupCollapse = useCallback((groupKey: string) => {
        setCollapsedGroups(prev => {
            const next = new Set(prev);
            if (next.has(groupKey)) next.delete(groupKey);
            else next.add(groupKey);
            try { localStorage.setItem(PROJECT_RDTASK_COLLAPSED_KEY, JSON.stringify([...next])); } catch { /* ignore */ }
            return next;
        });
    }, []);

    const handleToggleAssigneeFilter = useCallback((e: React.MouseEvent) => {
        e.stopPropagation();
        if (showAssigneeFilter) { closeAllFilterDropdowns(); }
        else { closeAllFilterDropdowns(); openDropdownAt('assignee', e); setShowAssigneeFilter(true); }
    }, [showAssigneeFilter, closeAllFilterDropdowns, openDropdownAt]);

    const handleTogglePriorityFilter = useCallback((e: React.MouseEvent) => {
        e.stopPropagation();
        if (showPriorityFilter) { closeAllFilterDropdowns(); }
        else { closeAllFilterDropdowns(); openDropdownAt('priority', e); setShowPriorityFilter(true); }
    }, [showPriorityFilter, closeAllFilterDropdowns, openDropdownAt]);

    const handleToggleStatusFilter = useCallback((e: React.MouseEvent) => {
        e.stopPropagation();
        if (showStatusFilter) { closeAllFilterDropdowns(); }
        else { closeAllFilterDropdowns(); openDropdownAt('status', e); setShowStatusFilter(true); }
    }, [showStatusFilter, closeAllFilterDropdowns, openDropdownAt]);

    const handleToggleCategoryFilter = useCallback((e: React.MouseEvent) => {
        e.stopPropagation();
        if (showCategoryFilter) { closeAllFilterDropdowns(); }
        else { closeAllFilterDropdowns(); openDropdownAt('category', e); setShowCategoryFilter(true); }
    }, [showCategoryFilter, closeAllFilterDropdowns, openDropdownAt]);

    const handleToggleIterationFilter = useCallback((e: React.MouseEvent) => {
        e.stopPropagation();
        if (showIterationFilter) { closeAllFilterDropdowns(); }
        else { closeAllFilterDropdowns(); openDropdownAt('iteration', e); setShowIterationFilter(true); }
    }, [showIterationFilter, closeAllFilterDropdowns, openDropdownAt]);

    const moveColumn = useCallback((colId: ProjectRDTaskColumnId, direction: 'left' | 'right') => {
        const order = mergeProjectRdTaskColumnOrder(columnOrderProp || [...DEFAULT_PROJECT_RDTASK_COLUMN_ORDER]);
        const idx = order.indexOf(colId);
        if (idx < 0) return;
        const targetIdx = direction === 'left' ? idx - 1 : idx + 1;
        if (targetIdx < 0 || targetIdx >= order.length) return;
        const next = [...order];
        [next[idx], next[targetIdx]] = [next[targetIdx], next[idx]];
        try { localStorage.setItem(PROJECT_RDTASK_COL_ORDER_KEY, JSON.stringify(next)); } catch { /* ignore */ }
        onColumnOrderChange?.(next);
    }, [columnOrderProp, onColumnOrderChange]);

    const handleSetColumnVisible = useCallback((id: ProjectRDTaskColumnId, visible: boolean) => {
        onColumnVisibleChange?.(id, visible);
    }, [onColumnVisibleChange]);

    const handleSetGroupBy = useCallback((gb: ProjectRDTaskGroupBy) => {
        onGroupByChange?.(gb);
    }, [onGroupByChange]);

    return (
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden min-h-[400px] flex flex-col relative">
            <RDTasksTableView
                t={t}
                tasks={displayedTasks}
                loading={loadingTasks}
                visibleColumns={visibleColumns}
                orderedVisibleColumns={orderedVisibleColumns}
                sortBy={sortBy}
                sortOrder={sortOrder}
                onSortByColumn={handleSortByColumn}
                groupBy={groupBy}
                collapsedGroups={collapsedGroups}
                onToggleGroupCollapse={toggleGroupCollapse}
                onEditTask={handleEditTask}
                onOpenFollowUp={handleOpenFollowUp}
                onAddNew={() => updateParams({ rdTaskId: 'new', calendarReadonly: null })}
                assigneeFilter={assigneeFilter}
                priorityFilter={priorityFilter}
                categoryFilter={categoryFilter}
                iterationFilter={iterationFilter}
                isStatusAllSelected={isStatusAllSelected}
                showAssigneeFilter={showAssigneeFilter}
                showPriorityFilter={showPriorityFilter}
                showStatusFilter={showStatusFilter}
                showCategoryFilter={showCategoryFilter}
                showIterationFilter={showIterationFilter}
                onToggleAssigneeFilter={handleToggleAssigneeFilter}
                onTogglePriorityFilter={handleTogglePriorityFilter}
                onToggleStatusFilter={handleToggleStatusFilter}
                onToggleCategoryFilter={handleToggleCategoryFilter}
                onToggleIterationFilter={handleToggleIterationFilter}
                getIterationGroupLabel={resolveIterationGroupLabel}
                getCategoryLabel={getCategoryLabel}
                getCategoryBadgeClass={getCategoryBadgeClass}
                hoveredColumnId={hoveredColumnId}
                setHoveredColumnId={setHoveredColumnId}
                columnMenuId={columnMenuId}
                setColumnMenuId={setColumnMenuId}
                openDropdownAt={openDropdownAt}
                closeAllFilterDropdowns={closeAllFilterDropdowns}
            />

            {isPaginated && totalFiltered > 0 && (
                <CardListFooterPager
                    className="border-t border-gray-100 px-4 py-3 flex items-center justify-between bg-white text-sm text-gray-500"
                    totalItems={totalFiltered}
                    currentPage={page}
                    pageSize={pageSize}
                    pageSizeOptions={[10, 20, 50]}
                    onPageChange={setPage}
                    onPageSizeChange={(size) => {
                        setPageSize(size);
                        setPage(1);
                    }}
                    labels={{
                        showing: t('common.showing'),
                        to: t('common.to'),
                        of: t('common.of'),
                        results: t('common.results'),
                        page: t('common.page') || 'page',
                        go: t('customerList.pagination.go'),
                    }}
                />
            )}

            <RDTasksFilterPortals
                t={t}
                dropdownPortal={dropdownPortal}
                showAssigneeFilter={showAssigneeFilter}
                showPriorityFilter={showPriorityFilter}
                showStatusFilter={showStatusFilter}
                showCategoryFilter={showCategoryFilter}
                showIterationFilter={showIterationFilter}
                assigneeFilter={assigneeFilter}
                priorityFilter={priorityFilter}
                statusFilter={statusFilter}
                categoryFilter={categoryFilter}
                iterationFilter={iterationFilter}
                categoryFilterOptions={categoryFilterOptions}
                iterationFilterOptions={iterationFilterOptions}
                assigneeFilterSearch={assigneeFilterSearch}
                setAssigneeFilterSearch={setAssigneeFilterSearch}
                setAssigneeFilter={setAssigneeFilter}
                setPriorityFilter={setPriorityFilter}
                setStatusFilter={setStatusFilter}
                setCategoryFilter={setCategoryFilter}
                setIterationFilter={setIterationFilter}
                closeAllFilterDropdowns={closeAllFilterDropdowns}
                filteredAssigneeOptions={filteredAssigneeOptions}
                isStatusAllSelected={isStatusAllSelected}
                columnMenuId={columnMenuId}
                setColumnMenuId={setColumnMenuId}
                setDropdownPortal={setDropdownPortal}
                orderedVisibleColumns={orderedVisibleColumns}
                visibleColumns={visibleColumns}
                groupBy={groupBy}
                moveColumn={moveColumn}
                setColumnVisible={handleSetColumnVisible}
                setGroupBy={handleSetGroupBy}
            />

            <RDTaskDrawer
                isOpen={isDrawerOpen}
                onClose={() => updateParams({ rdTaskId: null, rdTaskTab: null, calendarReadonly: null })}
                project={{
                    // RD project id only — never use sales project id (breaks iteration directory when scoped by projectId).
                    id: String(editingTask?.projectId || '').trim(),
                    name: editingTask?.projectName || salesProjectName || '',
                    status: 'Planning',
                    priority: 'Medium',
                    createdBy: '',
                    createdAt: '',
                    updatedAt: '',
                    members: [],
                    customerIds: customerId ? [customerId] : [],
                    productLineId: editingTask?.productLineId || projectProductLineIds[0] || null,
                    productLineName: editingTask?.productLineName ?? null,
                } as RDProject}
                initialTask={editingTask}
                members={members}
                customers={customers}
                tickets={tickets}
                onSave={handleSaveTask}
                onDelete={handleDeleteTask}
                initialTab={initialTab}
                prefilledCustomerIds={customerId ? [customerId] : []}
                prefilledProductLineId={projectProductLineIds[0] || ''}
                prefillFromSalesProject
                tabParamName="rdTaskTab"
                allTasks={tasks}
            />

            <AiRDTaskModal
                isOpen={isAiModalOpen}
                onClose={() => setIsAiModalOpen(false)}
                onTaskCreated={handleSaveTask}
                members={members}
                projectId=""
            />

            <ConfirmDialog {...dialogConfig} onCancel={closeDialog} />
        </div>
    );
};

export default ProjectDrawerRDTasks;
