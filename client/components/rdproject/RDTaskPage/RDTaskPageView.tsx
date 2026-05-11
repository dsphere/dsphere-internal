import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useNavigate, useLocation, useSearchParams, useMatch } from 'react-router-dom';
import { useLanguage } from '../../../contexts/useLanguage';
import { useAuth } from '../../../contexts/useAuth';
import { canSeeNavUi } from '../../../utils/accessControl';
import { UI_NAV } from '../../../constants/permissions';
import { RDTask, Customer, Ticket, ProductIteration, CustomerStatus, RDTaskSavedView, ProductLine } from '../../../types';
import { api } from '../../../services/api';
import { reportUsage } from '../../../utils/reportUsage';
import { X, Columns2, GripVertical, RotateCcw, LayoutGrid, Rows3 } from 'lucide-react';
import RDTaskDrawer from '../RDTaskDrawer';
import IterationDrawer from '../IterationDrawer';
import RDTaskFollowUpDrawer from '../RDTaskFollowUpDrawer';
import AiRDTaskModal from '../AiRDTaskModal';
import RDProjectDashboard from '../RDProjectDashboard';
import { useDialog } from '../../../hooks/useDialog';
import ConfirmDialog from '../../uicontrols/ConfirmDialog';
import DatePicker from '../../uicontrols/DatePicker';
import MemberSingleSelect from '../../uicontrols/MemberSingleSelect';
import CustomerSelect from '../../uicontrols/CustomerSelect';
import { memberMatchesQuery } from '../../../utils/memberSearch';
import { applyRdtaskAgentAssignee } from '../../../utils/rdtaskAgentAssignee';
import RDProjectRequirementsTab from '../RDProjectRequirementsTab';
import RDCodeReviewTab, { type RDCodeReviewToolbarApi } from '../RDCodeReviewTab';
import RequirementDetailPanel from '../../productroadmap/Requirement/RequirementDetailPanel';
import { ALL_TASK_STATUSES } from '../RDTaskDrawer.constants';
import { isRdTaskTerminal, normalizeRdTaskStatus } from '../../../utils/rdTaskStatus';
import type { RDTaskPageProps, RDTaskTableColumnId, RDTaskGroupBy } from './types';
import {
    RDTASK_TABLE_COLUMNS,
    RDTASK_VISIBLE_COLUMNS_STORAGE_KEY,
    RDTASK_COLUMN_ORDER_STORAGE_KEY,
    RDTASK_COLLAPSED_GROUPS_STORAGE_KEY,
    DEFAULT_RDTASK_COLUMN_ORDER,
    getRDTaskColumnConfig,
    RDTASK_COLUMN_GROUPBY_MAP,
    RD_TASK_GROUPED_FETCH_LIMIT,
    RD_TASK_BLOCKED_STATUSES
} from './TaskTableConstants';
import { RDTaskPageImportModal } from './RDTaskPageImportModal.tsx';
import { RDTaskPageWeeklyReportTab } from './RDTaskPageWeeklyReportTab.tsx';
import { RDTaskPageFilterPortals } from './RDTaskPageFilterPortals.tsx';
import { RDTaskPageTaskListBody } from './RDTaskPageTaskListBody.tsx';
import { RDTaskPageCardShell } from './RDTaskPageCardShell.tsx';
import { useRDTaskPageTaskGrouping } from './useRDTaskPageTaskGrouping.ts';
import { useRDTaskPageWeeklyReport } from './useRDTaskPageWeeklyReport.ts';
import { useRDTaskPageImport } from './useRDTaskPageImport.ts';
import { useRDTaskPageMembers } from './useRDTaskPageMembers.ts';
import { sanitizeListTaskPatch } from './rdTaskPageListDisplay.ts';

const RDTaskPage: React.FC<RDTaskPageProps> = ({ project, members: membersProp, onBack, projects }) => {
    const isGlobalMode = !project;
    const basePath = project ? `/rdprojects/${project.id}` : '/rdprojects';
    const { t } = useLanguage();
    const { user } = useAuth();
    const userPageAccessKey = Array.isArray(user?.pageAccess) ? user.pageAccess.join(',') : '';
    const navigate = useNavigate();
    const location = useLocation();
    const [searchParams, setSearchParams] = useSearchParams();
    const { dialogConfig, showError, showApiError, showSuccess, closeDialog } = useDialog();

    // Data State
    const [tasks, setTasks] = useState<RDTask[]>([]);
    const [requirements, setRequirements] = useState<RDTask[]>([]);
    const [customers, setCustomers] = useState<Customer[]>([]);
    const [tickets, setTickets] = useState<Ticket[]>([]);
    const [iterations, setIterations] = useState<ProductIteration[]>([]);
    const [loadingTasks, setLoadingTasks] = useState(false);
    const [meta, setMeta] = useState({ total: 0, totalPages: 1 });
    const [starredTaskIds, setStarredTaskIds] = useState<Set<string>>(new Set());
    const [codeReviewSearch, setCodeReviewSearch] = useState('');
    const [codeReviewToolbarApi, setCodeReviewToolbarApi] = useState<RDCodeReviewToolbarApi | null>(null);
    const [quickPlanIterDrawerOpen, setQuickPlanIterDrawerOpen] = useState(false);
    const quickPlanPendingTaskIdRef = useRef<string | null>(null);

    // URL Derived State
    const page = parseInt(searchParams.get('page') || '1');
    const limit = parseInt(searchParams.get('limit') || '25');
    const urlSearchQuery = searchParams.get('search') || '';
    const priorityFilter = searchParams.get('priority') ? searchParams.get('priority')!.split(',') : [];
    const statusFilter = searchParams.get('status') ? searchParams.get('status')!.split(',') : [];
    const assigneeFilter = searchParams.get('assignee') ? searchParams.get('assignee')!.split(',') : [];
    const rawQuick = searchParams.get('quick');
    const quickFilter = rawQuick === null || rawQuick === '' ? 'incomplete' : rawQuick;
    const iterationFilter = searchParams.get('iteration') || 'all';
    const categoryFilter = searchParams.get('category') || 'all';
    const productLineFilter = searchParams.get('productLine') ? searchParams.get('productLine')!.split(',').map(s => s.trim()).filter(Boolean) : [];
    const customerIdsFilter = searchParams.get('customerIds') ? searchParams.get('customerIds')!.split(',').map(s => s.trim()).filter(Boolean) : [];
    const createdByFilter = searchParams.get('createdBy') ? searchParams.get('createdBy')!.split(',').map(s => s.trim()).filter(Boolean) : [];
    const prioritySort = searchParams.get('sort') as 'asc' | 'desc' | null;
    const sortBy = searchParams.get('sortBy') || 'createdAt';
    const sortOrder = (searchParams.get('sortOrder') === 'asc' || searchParams.get('sortOrder') === 'desc') ? searchParams.get('sortOrder')! : 'desc';
    const taskGroupBy = (searchParams.get('groupBy') as RDTaskGroupBy) || 'none';
    const rawListTab = (searchParams.get('listTab') || 'TASKS').toUpperCase();
    const listTab: 'TASKS' | 'DASHBOARD' | 'WEEKLY_REPORT' | 'CODE_REVIEW' = (
        rawListTab === 'DASHBOARD' || rawListTab === 'WEEKLY_REPORT' || rawListTab === 'CODE_REVIEW'
            ? rawListTab
            : 'TASKS'
    );
    const listViewMode: 'table' | 'card' = searchParams.get('view') === 'card' ? 'card' : 'table';

    /** 顶栏选中具体迭代时，新建任务带入该迭代的产品线与客户（与 URL `iteration` 一致）。 */
    const workbenchNewTaskPrefill = useMemo(() => {
        if (!project || iterationFilter === 'all' || iterationFilter === 'none') return undefined;
        const it = iterations.find((i) => String(i.id) === iterationFilter);
        if (!it) return undefined;
        return {
            iterationId: iterationFilter,
            productLineId: it.productLineIds?.[0] || '',
            customerIds: (it.customerIds || []).map((id) => String(id)).filter(Boolean),
        };
    }, [project?.id, iterationFilter, iterations]);

    // Deep Linking State — accept legacy /rdprojects/:projectId/tasks/:taskId (global list; projectId ignored)
    const projectTaskMatch = useMatch('/rdprojects/:projectId/tasks/:taskId');
    const globalTaskMatch = useMatch('/rdprojects/tasks/:taskId');
    const taskId = projectTaskMatch?.params.taskId ?? globalTaskMatch?.params.taskId;
    const followUpTaskId = searchParams.get('followUpTaskId');

    useEffect(() => {
        if (!projectTaskMatch?.params.taskId) return;
        if (globalTaskMatch?.params.taskId) return;
        const tid = projectTaskMatch.params.taskId;
        navigate({ pathname: `/rdprojects/tasks/${tid}`, search: location.search }, { replace: true });
    }, [projectTaskMatch, globalTaskMatch, navigate, location.search]);

    // Row density: 'comfortable' (default, h-[76px]) or 'compact' (h-[44px])
    const [rowDensity, setRowDensity] = useState<'comfortable' | 'compact'>(() => {
        try { return (localStorage.getItem('rdtask_row_density') as 'comfortable' | 'compact') || 'comfortable'; } catch { return 'comfortable'; }
    });
    const toggleRowDensity = useCallback(() => {
        setRowDensity(prev => {
            const next = prev === 'comfortable' ? 'compact' : 'comfortable';
            try { localStorage.setItem('rdtask_row_density', next); } catch { /* ignore */ }
            return next;
        });
    }, []);
    const isCompact = rowDensity === 'compact';

    const rdTaskListInlineMetaEditEnabled =
        (user as { preferences?: { rdTaskListInlineMetaEditEnabled?: boolean } })?.preferences?.rdTaskListInlineMetaEditEnabled === true;

    // Local State
    const [localSearch, setLocalSearch] = useState(urlSearchQuery);
    // const [isDrawerOpen, setIsDrawerOpen] = useState(false); // Refactored to derived state
    const [isAiModalOpen, setIsAiModalOpen] = useState(false);
    const [editingTask, setEditingTask] = useState<RDTask | null>(null);
    const isDrawerOpen = !!taskId && (taskId === 'new' || !!editingTask);
    /** Avoid duplicate GET /rd-tasks/:id while the same task route stays open; reset when taskId clears. */
    const lastFetchedDrawerTaskIdRef = useRef<string | null>(null);
    /** Only apply list row → editingTask when route task changes; never overwrite on every `tasks` refresh (would drop unsaved iteration etc.). */
    const prevDrawerTaskIdForListSyncRef = useRef<string | null>(null);
    const [followUpTask, setFollowUpTask] = useState<RDTask | null>(null);
    const [initialTab, setInitialTab] = useState<'details' | 'followup'>('details');
    // const [isFollowUpDrawerOpen, setIsFollowUpDrawerOpen] = useState(false); // Refactored to derived state

    // UI State
    const [showPriorityFilter, setShowPriorityFilter] = useState(false);
    const [showStatusFilter, setShowStatusFilter] = useState(false);
    const [showCategoryFilter, setShowCategoryFilter] = useState(false);
    const [showAssigneeFilter, setShowAssigneeFilter] = useState(false);
    const [showCreatedByFilter, setShowCreatedByFilter] = useState(false);
    const [showProductLineFilter, setShowProductLineFilter] = useState(false);
    const [showCustomersFilter, setShowCustomersFilter] = useState(false);
    const [assigneeFilterSearch, setAssigneeFilterSearch] = useState('');
    const [dropdownPortal, setDropdownPortal] = useState<{ type: string; left: number; top: number; colId?: RDTaskTableColumnId } | null>(null);
    const openDropdownAt = useCallback((type: string, e: React.MouseEvent, colId?: RDTaskTableColumnId) => {
        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
        setDropdownPortal({ type, left: rect.left, top: rect.bottom + 4, colId });
    }, []);
    const [createdByFilterSearch, setCreatedByFilterSearch] = useState('');
    const [productLineFilterSearch, setProductLineFilterSearch] = useState('');
    const [customersFilterSearch, setCustomersFilterSearch] = useState('');
    const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([]);
    const [batchAssignee, setBatchAssignee] = useState<string>('');
    const [batchStatus, setBatchStatus] = useState<string>('');
    const [batchIteration, setBatchIteration] = useState<string>('');
    const [batchDueDate, setBatchDueDate] = useState<string>('');
    const [isBatchApplying, setIsBatchApplying] = useState(false);
    /** List inline status/priority save — disables selects for that row id */
    const [listMetaEditSavingId, setListMetaEditSavingId] = useState<string | null>(null);
    /** Row id in “meta edit” mode: cells look normal until user activates (click / Enter / Space on title or priority/status), then whole row shows editors */
    const [listMetaInlineEditRowId, setListMetaInlineEditRowId] = useState<string | null>(null);

    const enterListMetaInlineRow = useCallback(
        (id: string) => {
            if (!rdTaskListInlineMetaEditEnabled) return;
            setListMetaInlineEditRowId(id);
        },
        [rdTaskListInlineMetaEditEnabled]
    );

    useEffect(() => {
        if (!rdTaskListInlineMetaEditEnabled) setListMetaInlineEditRowId(null);
    }, [rdTaskListInlineMetaEditEnabled]);

    const [productLinesCatalog, setProductLinesCatalog] = useState<{ id: string; name: string }[]>([]);
    const [selectedRequirementId, setSelectedRequirementId] = useState<string | null>(null);
    const [savedViews, setSavedViews] = useState<RDTaskSavedView[]>([]);
    const [isSaveViewDialogOpen, setIsSaveViewDialogOpen] = useState(false);
    const [saveViewName, setSaveViewName] = useState('');
    const [expandedTaskIds, setExpandedTaskIds] = useState<Set<string>>(new Set());
    const [childrenMap, setChildrenMap] = useState<Record<string, RDTask[]>>({});
    const [showColumnsDropdown, setShowColumnsDropdown] = useState(false);
    const [columnMenuId, setColumnMenuId] = useState<RDTaskTableColumnId | null>(null);
    const [hoveredColumnId, setHoveredColumnId] = useState<RDTaskTableColumnId | null>(null);
    const [draggedColumnId, setDraggedColumnId] = useState<RDTaskTableColumnId | null>(null);

    // Column resize state
    const defaultColWidths = useMemo(() => {
        const w: Record<string, number> = {};
        RDTASK_TABLE_COLUMNS.forEach(c => { w[c.id] = c.maxWidth || c.minWidth; });
        return w;
    }, []);
    const [columnWidths, setColumnWidths] = useState<Record<string, number>>(() => {
        try {
            const raw = localStorage.getItem('rdtask_column_widths');
            if (raw) { const parsed = JSON.parse(raw); if (typeof parsed === 'object') return { ...defaultColWidths, ...parsed }; }
        } catch { /* ignore */ }
        return { ...defaultColWidths };
    });
    const resizeRef = useRef<{ colId: string; startX: number; startWidth: number } | null>(null);
    const getColWidth = useCallback((colId: RDTaskTableColumnId) => {
        const stored = columnWidths[colId] || defaultColWidths[colId] || 120;
        return Math.max(stored, getRDTaskColumnConfig(colId).minWidth);
    }, [columnWidths, defaultColWidths]);

    useEffect(() => {
        const onMouseMove = (e: MouseEvent) => {
            if (!resizeRef.current) return;
            const { colId, startX, startWidth } = resizeRef.current;
            const col = getRDTaskColumnConfig(colId as RDTaskTableColumnId);
            const delta = e.clientX - startX;
            const newWidth = Math.max(col.minWidth, startWidth + delta);
            setColumnWidths(prev => ({ ...prev, [colId]: newWidth }));
        };
        const onMouseUp = () => {
            if (resizeRef.current) {
                resizeRef.current = null;
                document.body.style.cursor = '';
                document.body.style.userSelect = '';
                setColumnWidths(prev => {
                    try { localStorage.setItem('rdtask_column_widths', JSON.stringify(prev)); } catch { /* ignore */ }
                    return prev;
                });
            }
        };
        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);
        return () => { window.removeEventListener('mousemove', onMouseMove); window.removeEventListener('mouseup', onMouseUp); };
    }, []);

    const onResizeStart = useCallback((colId: RDTaskTableColumnId, e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        resizeRef.current = { colId, startX: e.clientX, startWidth: getColWidth(colId) };
        document.body.style.cursor = 'col-resize';
        document.body.style.userSelect = 'none';
    }, [getColWidth]);
    const [visibleColumns, setVisibleColumns] = useState<Record<RDTaskTableColumnId, boolean>>(() => {
        try {
            const raw = localStorage.getItem(RDTASK_VISIBLE_COLUMNS_STORAGE_KEY);
            if (raw) {
                const parsed = JSON.parse(raw) as Record<string, boolean>;
                const out = {} as Record<RDTaskTableColumnId, boolean>;
                DEFAULT_RDTASK_COLUMN_ORDER.forEach((id) => { out[id] = parsed[id] !== false; });
                if (Object.keys(out).length === DEFAULT_RDTASK_COLUMN_ORDER.length) return out;
            }
        } catch { /* ignore */ }
        return DEFAULT_RDTASK_COLUMN_ORDER.reduce((acc, id) => ({ ...acc, [id]: true }), {} as Record<RDTaskTableColumnId, boolean>);
    });
    const [columnOrder, setColumnOrder] = useState<RDTaskTableColumnId[]>(() => {
        try {
            const raw = localStorage.getItem(RDTASK_COLUMN_ORDER_STORAGE_KEY);
            if (raw) {
                const parsed = JSON.parse(raw) as string[];
                const valid = parsed.filter((id): id is RDTaskTableColumnId => DEFAULT_RDTASK_COLUMN_ORDER.includes(id as RDTaskTableColumnId));
                const missing = DEFAULT_RDTASK_COLUMN_ORDER.filter(id => !valid.includes(id));
                if (valid.length > 0) return [...valid, ...missing];
            }
        } catch { /* ignore */ }
        return [...DEFAULT_RDTASK_COLUMN_ORDER];
    });
    const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() => {
        try {
            const raw = localStorage.getItem(RDTASK_COLLAPSED_GROUPS_STORAGE_KEY);
            if (raw) {
                const arr = JSON.parse(raw) as string[];
                return new Set(Array.isArray(arr) ? arr : []);
            }
        } catch { /* ignore */ }
        return new Set();
    });
    const orderedVisibleColumns = useMemo(
        () => columnOrder.filter(id => visibleColumns[id]),
        [columnOrder, visibleColumns]
    );
    const visibleColumnCount = orderedVisibleColumns.length;
    const CHECKBOX_COL_WIDTH = 48;
    const tableWidth = useMemo(
        () => CHECKBOX_COL_WIDTH + orderedVisibleColumns.reduce((sum, colId) => sum + getColWidth(colId), 0),
        [orderedVisibleColumns, getColWidth]
    );
    const setColumnVisible = useCallback((id: RDTaskTableColumnId, visible: boolean) => {
        setVisibleColumns(prev => {
            const next = { ...prev, [id]: visible };
            try { localStorage.setItem(RDTASK_VISIBLE_COLUMNS_STORAGE_KEY, JSON.stringify(next)); } catch { /* ignore */ }
            return next;
        });
        if (!visible) setColumnMenuId(null);
    }, []);
    const updateColumnOrder = useCallback((newOrder: RDTaskTableColumnId[]) => {
        setColumnOrder(newOrder);
        try { localStorage.setItem(RDTASK_COLUMN_ORDER_STORAGE_KEY, JSON.stringify(newOrder)); } catch { /* ignore */ }
    }, []);
    const resetColumnSettings = useCallback(() => {
        const defaultVisible = DEFAULT_RDTASK_COLUMN_ORDER.reduce((acc, id) => ({ ...acc, [id]: true }), {} as Record<RDTaskTableColumnId, boolean>);
        setVisibleColumns(defaultVisible);
        setColumnOrder([...DEFAULT_RDTASK_COLUMN_ORDER]);
        try {
            localStorage.setItem(RDTASK_VISIBLE_COLUMNS_STORAGE_KEY, JSON.stringify(defaultVisible));
            localStorage.setItem(RDTASK_COLUMN_ORDER_STORAGE_KEY, JSON.stringify(DEFAULT_RDTASK_COLUMN_ORDER));
        } catch { /* ignore */ }
        setShowColumnsDropdown(false);
    }, []);
    const moveColumn = useCallback((colId: RDTaskTableColumnId, direction: 'left' | 'right') => {
        const idx = columnOrder.indexOf(colId);
        if (idx < 0) return;
        const next = [...columnOrder];
        const swapIdx = direction === 'left' ? idx - 1 : idx + 1;
        if (swapIdx < 0 || swapIdx >= next.length) return;
        [next[idx], next[swapIdx]] = [next[swapIdx], next[idx]];
        updateColumnOrder(next);
        setColumnMenuId(null);
    }, [columnOrder, updateColumnOrder]);
    const toggleGroupCollapse = useCallback((groupKey: string) => {
        setCollapsedGroups(prev => {
            const next = new Set(prev);
            if (next.has(groupKey)) next.delete(groupKey);
            else next.add(groupKey);
            try { localStorage.setItem(RDTASK_COLLAPSED_GROUPS_STORAGE_KEY, JSON.stringify([...next])); } catch { /* ignore */ }
            return next;
        });
    }, []);
    const allColumnsVisible = RDTASK_TABLE_COLUMNS.every(c => visibleColumns[c.id as RDTaskTableColumnId]);
    const toggleAllColumns = (checked: boolean) => {
        const next = RDTASK_TABLE_COLUMNS.reduce((acc, c) => ({ ...acc, [c.id]: checked }), {} as Record<RDTaskTableColumnId, boolean>);
        setVisibleColumns(next);
        try { localStorage.setItem(RDTASK_VISIBLE_COLUMNS_STORAGE_KEY, JSON.stringify(next)); } catch { /* ignore */ }
    };
    const handleColumnDragStart = (id: RDTaskTableColumnId) => { setDraggedColumnId(id); };
    const handleColumnDragOver = (e: React.DragEvent) => { e.preventDefault(); };
    const handleColumnDrop = (targetId: RDTaskTableColumnId) => {
        if (!draggedColumnId || draggedColumnId === targetId) { setDraggedColumnId(null); return; }
        const fromIdx = columnOrder.indexOf(draggedColumnId);
        const toIdx = columnOrder.indexOf(targetId);
        if (fromIdx < 0 || toIdx < 0) { setDraggedColumnId(null); return; }
        const next = [...columnOrder];
        next.splice(fromIdx, 1);
        next.splice(toIdx, 0, draggedColumnId);
        updateColumnOrder(next);
        setDraggedColumnId(null);
    };
    const setTaskGroupBy = (key: RDTaskGroupBy) => updateParams({ groupBy: key === 'none' ? null : key, page: '1' });

    const closeAllFilterDropdowns = useCallback(() => {
        setShowCategoryFilter(false);
        setShowPriorityFilter(false);
        setShowStatusFilter(false);
        setShowAssigneeFilter(false);
        setShowCreatedByFilter(false);
        setShowProductLineFilter(false);
        setShowCustomersFilter(false);
        setShowColumnsDropdown(false);
        setColumnMenuId(null);
        setDropdownPortal(null);
    }, []);

    useEffect(() => {
        if (!showCategoryFilter && !showPriorityFilter && !showStatusFilter && !showAssigneeFilter && !showCustomersFilter && !showColumnsDropdown && !columnMenuId) return;
        const handleDocumentClick = (event: MouseEvent) => {
            const target = event.target as HTMLElement;
            if (!target.closest('.filter-dropdown') && !target.closest('.filter-button') && !target.closest('.columns-dropdown') && !target.closest('.col-action-menu')) {
                closeAllFilterDropdowns();
            }
        };
        document.addEventListener('mousedown', handleDocumentClick);
        return () => document.removeEventListener('mousedown', handleDocumentClick);
    }, [showCategoryFilter, showPriorityFilter, showStatusFilter, showAssigneeFilter, showCreatedByFilter, showProductLineFilter, showCustomersFilter, showColumnsDropdown, columnMenuId, closeAllFilterDropdowns]);

    // Helper to update URL params
    const updateParams = (updates: Record<string, string | null | undefined>) => {
        setSearchParams(prev => {
            const newParams = new URLSearchParams(prev);
            Object.entries(updates).forEach(([key, value]) => {
                if (value === null || value === undefined || value === '') {
                    newParams.delete(key);
                } else {
                    newParams.set(key, value);
                }
            });
            return newParams;
        }, { replace: true });
    };

    const applyQuickFilterChip = (chipId: string) => {
        if (chipId === 'all') {
            updateParams({ quick: 'all', status: null, assignee: null, page: '1' });
            return;
        }
        if (chipId === 'incomplete') {
            updateParams({
                quick: 'incomplete',
                status: null,
                assignee: null,
                page: '1'
            });
            return;
        }
        if (chipId === 'my' && user?.id != null && String(user.id) !== '') {
            updateParams({
                quick: 'my',
                assignee: String(user.id),
                status: null,
                page: '1'
            });
            return;
        }
        if (chipId === 'blocked') {
            updateParams({
                quick: 'blocked',
                status: null,
                assignee: null,
                page: '1'
            });
            return;
        }
        if (chipId === 'due_this_week' || chipId === 'updated_in_week') {
            updateParams({
                quick: chipId,
                status: null,
                assignee: null,
                page: '1'
            });
            return;
        }
        updateParams({ quick: chipId, page: '1' });
    };

    // Debounce search input
    useEffect(() => {
        const timer = setTimeout(() => {
            if (localSearch !== urlSearchQuery) {
                updateParams({ search: localSearch, page: '1' });
            }
        }, 500);
        return () => clearTimeout(timer);
    }, [localSearch]);

    // Sync local search when URL changes
    useEffect(() => {
        setLocalSearch(urlSearchQuery);
    }, [urlSearchQuery]);

    const rdTaskViewFilterKeys = useMemo(
        () => ['search', 'priority', 'status', 'assignee', 'quick', 'iteration', 'category', 'sort', 'productLine', 'customerIds', 'createdBy'] as const,
        []
    );
    const getCurrentViewSnapshot = useCallback((): Record<string, string> => ({
        search: urlSearchQuery || '',
        priority: priorityFilter.join(','),
        status: statusFilter.join(','),
        assignee: assigneeFilter.join(','),
        quick: quickFilter,
        iteration: iterationFilter === 'all' ? '' : iterationFilter,
        category: categoryFilter === 'all' ? '' : categoryFilter,
        sort: prioritySort || '',
        productLine: productLineFilter.join(','),
        customerIds: customerIdsFilter.join(','),
        createdBy: createdByFilter.join(',')
    }), [urlSearchQuery, priorityFilter.join(','), statusFilter.join(','), assigneeFilter.join(','), quickFilter, iterationFilter, categoryFilter, prioritySort, productLineFilter.join(','), customerIdsFilter.join(','), createdByFilter.join(',')]);
    const areViewSnapshotsEqual = useCallback((a: Record<string, string>, b: Record<string, string>) =>
        rdTaskViewFilterKeys.every((key) => (a[key] || '') === (b[key] || ''))
    , [rdTaskViewFilterKeys]);
    const currentViewSnapshot = getCurrentViewSnapshot();
    const activeSavedViewId = savedViews.find((view) => areViewSnapshotsEqual(view.filters, currentViewSnapshot))?.id || '';

    const viewsProjectId = project?.id || '__all__';

    useEffect(() => {
        let mounted = true;
        (async () => {
            try {
                const views = await api.getRDTaskSavedViews(viewsProjectId);
                if (!mounted) return;
                setSavedViews(Array.isArray(views) ? views : []);
            } catch (error) {
                console.error('Failed to load RD task saved views:', error);
                if (mounted) setSavedViews([]);
            }
        })();
        return () => { mounted = false; };
    }, [viewsProjectId, user?.id]);

    useEffect(() => {
        if (listTab !== 'TASKS') return;
        const rq = searchParams.get('quick');
        if (rq !== null && rq !== '') return;
        const st = searchParams.get('status');
        setSearchParams((prev) => {
            const n = new URLSearchParams(prev);
            if (!st) {
                n.set('quick', 'incomplete');
            } else {
                n.set('quick', 'all');
            }
            return n;
        }, { replace: true });
    }, [listTab, searchParams, setSearchParams]);

    const myTasksCanonicalUid = user?.id != null && String(user.id) !== '' ? String(user.id) : null;
    useEffect(() => {
        if (listTab !== 'TASKS') return;
        if (quickFilter !== 'my') return;
        if (!myTasksCanonicalUid) return;
        const assigneeOk = assigneeFilter.length === 1 && assigneeFilter[0] === myTasksCanonicalUid;
        if (assigneeOk) return;
        setSearchParams((prev) => {
            const n = new URLSearchParams(prev);
            n.set('assignee', myTasksCanonicalUid);
            n.set('page', '1');
            return n;
        }, { replace: true });
    }, [listTab, quickFilter, myTasksCanonicalUid, assigneeFilter.join(','), setSearchParams]);

    const applySavedView = (viewId: string) => {
        if (!viewId) return;
        const selectedView = savedViews.find((view) => view.id === viewId);
        if (!selectedView) return;
        setSearchParams((prev) => {
            const next = new URLSearchParams(prev);
            rdTaskViewFilterKeys.forEach((key) => next.delete(key));
            Object.entries(selectedView.filters).forEach(([key, value]) => {
                if (value) next.set(key, value);
            });
            const qv = selectedView.filters.quick;
            if (qv === undefined || qv === null || qv === '') {
                next.set('quick', 'all');
            }
            if (next.get('quick') === 'my' && !next.get('assignee') && user?.id != null && String(user.id) !== '') {
                next.set('assignee', String(user.id));
            }
            next.set('page', '1');
            return next;
        }, { replace: true });
    };

    const openSaveViewDialog = () => {
        setSaveViewName('');
        setIsSaveViewDialogOpen(true);
    };

    const confirmSaveCurrentView = async () => {
        const normalizedName = saveViewName.trim();
        if (!normalizedName) return;
        const duplicate = savedViews.find((view) => view.name.toLowerCase() === normalizedName.toLowerCase());
        const nextView: RDTaskSavedView = {
            id: duplicate?.id || `${Date.now()}`,
            name: normalizedName,
            filters: getCurrentViewSnapshot()
        };
        const nextViews = duplicate
            ? savedViews.map((view) => (view.id === duplicate.id ? nextView : view))
            : [nextView, ...savedViews].slice(0, 20);
        try {
            const saved = await api.putRDTaskSavedViews(viewsProjectId, nextViews);
            setSavedViews(Array.isArray(saved) ? saved : nextViews);
            setIsSaveViewDialogOpen(false);
            setSaveViewName('');
        } catch (error) {
            console.error('Failed to save RD task view:', error);
            showError(t('common.saveError') || 'Failed to save');
        }
    };

    const deleteActiveSavedView = async () => {
        if (!activeSavedViewId) return;
        const nextViews = savedViews.filter((view) => view.id !== activeSavedViewId);
        try {
            const saved = await api.putRDTaskSavedViews(viewsProjectId, nextViews);
            setSavedViews(Array.isArray(saved) ? saved : nextViews);
        } catch (error) {
            console.error('Failed to delete RD task view:', error);
            showError(t('common.deleteFailed') || 'Failed to delete');
        }
    };

    useEffect(() => {
        void loadTasks();
    }, [project?.id, page, limit, taskGroupBy, quickFilter, priorityFilter.join(','), statusFilter.join(','), assigneeFilter.join(','), iterationFilter, categoryFilter, productLineFilter.join(','), customerIdsFilter.join(','), createdByFilter.join(','), urlSearchQuery, prioritySort, sortBy, sortOrder, user?.id, userPageAccessKey]);

    useEffect(() => {
        void loadCustomers();
    }, []);

    useEffect(() => {
        void loadIterations();
    }, [project?.id]);

    useEffect(() => {
        void loadRequirements();
    }, [project?.id, project?.productLineId, isGlobalMode]);

    useEffect(() => {
        if (!isDrawerOpen) setTickets([]);
    }, [isDrawerOpen]);

    useEffect(() => {
        let mounted = true;
        (async () => {
            try {
                const ids = await api.getStarredRDTaskIds();
                if (mounted) setStarredTaskIds(new Set(ids));
            } catch (error) {
                console.error('Failed to load starred RD tasks', error);
                if (mounted) setStarredTaskIds(new Set());
            }
        })();
        return () => { mounted = false; };
    }, []);

    useEffect(() => {
        setSelectedTaskIds(prev => prev.filter(id => tasks.some(t => t.id === id)));
    }, [tasks]);

    // Handle automatic task drawer opening from URL — merge list row for fast paint, then GET full task once per taskId.
    useEffect(() => {
        if (taskId) {
            if (taskId === 'new') {
                lastFetchedDrawerTaskIdRef.current = null;
                prevDrawerTaskIdForListSyncRef.current = null;
                setEditingTask(null);
                setInitialTab('details');
            } else {
                const taskIdChangedForList = prevDrawerTaskIdForListSyncRef.current !== taskId;
                if (taskIdChangedForList) {
                    prevDrawerTaskIdForListSyncRef.current = taskId;
                    const taskInList = tasks.find(t => t.id === taskId);
                    if (taskInList) {
                        setEditingTask(taskInList);
                    } else {
                        setEditingTask(null);
                    }
                }
                if (lastFetchedDrawerTaskIdRef.current === taskId) {
                    return;
                }
                lastFetchedDrawerTaskIdRef.current = taskId;
                let cancelled = false;
                void api.getRDTaskById(taskId)
                    .then((task) => {
                        if (!cancelled && task) {
                            setEditingTask(task);
                        }
                    })
                    .catch((e) => {
                        if (cancelled) return;
                        lastFetchedDrawerTaskIdRef.current = null;
                        console.error('Failed to load deep linked task', e);
                        showApiError(e, t('error.load.generic') || 'Failed to load');
                        navigate({
                            pathname: basePath,
                            search: searchParams.toString()
                        });
                    });
                return () => {
                    cancelled = true;
                };
            }
        } else {
            lastFetchedDrawerTaskIdRef.current = null;
            prevDrawerTaskIdForListSyncRef.current = null;
            setEditingTask(null);
            setInitialTab('details');
        }
    }, [taskId, tasks, basePath, navigate, searchParams, showApiError, t]);

    // Handle automatic follow-up drawer opening from URL
    useEffect(() => {
        if (followUpTaskId) {
            const taskInList = tasks.find(t => t.id === followUpTaskId);
            if (taskInList) {
                setFollowUpTask(taskInList);
            } else {
                api.getRDTaskById(followUpTaskId)
                    .then(task => {
                        if (task) {
                            setFollowUpTask(task);
                        }
                    })
                    .catch(e => {
                        console.error('Failed to load deep linked follow-up task', e);
                        updateParams({ followUpTaskId: null });
                    });
            }
        } else {
            setFollowUpTask(null);
        }
    }, [followUpTaskId, tasks]);

    // Handle legacy sessionStorage deep linking (backward compatibility)
    useEffect(() => {
        const openTaskId = sessionStorage.getItem('openTaskId');
        if (openTaskId) {
            sessionStorage.removeItem('openTaskId');
            navigate({
                pathname: `${basePath}/tasks/${openTaskId}`,
                search: searchParams.toString()
            });
        }
    }, [basePath, navigate, searchParams]);

    // Close filter dropdowns when clicking outside
    useEffect(() => {
        if (!showPriorityFilter && !showStatusFilter && !showCategoryFilter && !showAssigneeFilter) return;

        const handleClickOutside = (event: MouseEvent) => {
            const target = event.target as HTMLElement;
            if (!target.closest('.filter-dropdown') && !target.closest('.filter-button')) {
                setShowPriorityFilter(false);
                setShowStatusFilter(false);
                setShowCategoryFilter(false);
                setShowAssigneeFilter(false);
            }
        };

        const timeoutId = setTimeout(() => {
            document.addEventListener('mousedown', handleClickOutside);
        }, 10);

        return () => {
            clearTimeout(timeoutId);
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, [showPriorityFilter, showStatusFilter, showCategoryFilter, showAssigneeFilter]);

    const loadCustomers = async () => {
        try {
            const fetchedCustomers = await api.getCustomerDirectory();
            setCustomers(
                Array.isArray(fetchedCustomers)
                    ? fetchedCustomers.map((c) => ({
                        id: String(c.id || ''),
                        companyName: String(c.companyName || ''),
                        shortName: c.shortName || '',
                        logo: c.logo || '',
                        industry: '',
                        status: CustomerStatus.New,
                        addresses: [],
                        website: '',
                        contacts: [],
                        interactions: [],
                        tags: []
                    }))
                    : []
            );
        } catch (e) {
            console.error('Failed to load customers', e);
        }
    };

    const loadTicketsForTaskPicker = useCallback(async (scope: { customerIds: string[]; ticketIds: string[] }) => {
        if (!canSeeNavUi(user, UI_NAV.TICKETS)) {
            setTickets([]);
            return;
        }
        const cids = [...new Set(scope.customerIds.map((id) => String(id || '').trim()).filter(Boolean))].slice(0, 20);
        const wantTids = [...new Set(scope.ticketIds.map((id) => String(id || '').trim()).filter(Boolean))];
        try {
            const merged = new Map<string, Ticket>();
            if (cids.length === 0 && wantTids.length === 0) {
                // Fallback for new task picker: show project-scoped tickets when no customer/ticket is selected yet.
                const projectCustomerId = String((project?.customerIds || [])[0] || '').trim();
                const projectId = String(project?.id || '').trim();
                const res = await api.getTicketsV2(
                    projectCustomerId
                        ? {
                            customerId: projectCustomerId,
                            ...(projectId ? { projectId } : {}),
                            pageSize: 200,
                            page: 1,
                            sortBy: 'updatedAt',
                            sortDir: 'desc'
                        }
                        : {
                            // Final fallback: recent accessible tickets for manual linking when no scope is selected yet.
                            pageSize: 200,
                            page: 1,
                            sortBy: 'updatedAt',
                            sortDir: 'desc'
                        }
                ).catch(() => ({ data: [] as Ticket[] }));
                setTickets(Array.isArray(res?.data) ? res.data : []);
                return;
            }
            await Promise.all(
                cids.map(async (cid) => {
                    const res = await api.getTicketsV2({ customerId: cid, pageSize: 200, page: 1 }).catch(() => ({ data: [] as Ticket[] }));
                    (res.data || []).forEach((t) => merged.set(t.id, t));
                })
            );
            const missing = wantTids.filter((id) => !merged.has(id));
            for (let i = 0; i < missing.length; i += 120) {
                const chunk = missing.slice(i, i + 120);
                const res = await api.getTicketsV2({ ids: chunk, pageSize: 150, page: 1 }).catch(() => ({ data: [] as Ticket[] }));
                (res.data || []).forEach((t) => merged.set(t.id, t));
            }
            setTickets([...merged.values()]);
        } catch (e) {
            console.error('Failed to load tickets for RD task picker', e);
            setTickets([]);
        }
    }, [project?.customerIds, project?.id, user]);

    const loadRequirements = async () => {
        if (isGlobalMode || !project?.productLineId) { setRequirements([]); return; }
        try {
            const data = await api.getRDProjectRequirements(project.id);
            setRequirements((Array.isArray(data) ? data : []).map((r: any) => ({
                id: r.id,
                title: r.title,
                description: r.description || '',
                priority: r.priority || 'Medium',
                status: r.status || 'Pending',
                category: 'Product Demand' as const,
                itemType: 'Requirement' as const,
                createdAt: r.createdAt,
                updatedAt: r.updatedAt,
                dueDate: r.expectedDeliveryDate || null,
                assignedTo: r.productManagerId ? String(r.productManagerId) : null,
                assignedToName: r.productManagerName || null,
                createdBy: r.createdBy,
                projectId: project.id,
                iterationIds: Array.isArray(r.iterationIds) ? r.iterationIds.map(String) : [],
            } as any)));
        } catch (e) {
            console.error('Failed to load requirements', e);
        }
    };

    /** iterationIdForApi: when set, overrides URL `iteration` for this fetch only (e.g. after list inline edit moves task out of current iteration filter). */
    const loadTasks = async (opts?: { iterationIdForApi?: string | null }) => {
        try {
            setLoadingTasks(true);
            const sortOrderApi: 'asc' | 'desc' = sortOrder === 'asc' || sortOrder === 'desc' ? sortOrder : 'desc';
            const iterationId =
                opts?.iterationIdForApi !== undefined
                    ? (opts.iterationIdForApi === null || opts.iterationIdForApi === '' || opts.iterationIdForApi === 'all'
                        ? undefined
                        : opts.iterationIdForApi)
                    : (iterationFilter === 'all' ? undefined : iterationFilter);
            const filterOpts = {
                status: statusFilter,
                priority: priorityFilter,
                category: categoryFilter,
                assignee: assigneeFilter,
                sort: prioritySort || undefined,
                sortBy: sortBy || 'createdAt',
                sortOrder: sortOrderApi,
                iterationId,
                productLineIds: productLineFilter.length > 0 ? productLineFilter : undefined,
                customerIds: customerIdsFilter.length > 0 ? customerIdsFilter : undefined,
                createdBy: createdByFilter.length > 0 ? createdByFilter : undefined,
                excludeIncompleteTerminal: ['incomplete', 'my'].includes(quickFilter) && statusFilter.length === 0
            };
            const groupedFetch = taskGroupBy !== 'none';
            const fetchPage = groupedFetch ? 1 : page;
            const fetchLimit = groupedFetch ? RD_TASK_GROUPED_FETCH_LIMIT : limit;
            const response = project
                ? await api.getRDProjectTasks(project.id, urlSearchQuery, fetchPage, fetchLimit, filterOpts)
                : await api.getRDTasksList(urlSearchQuery, fetchPage, fetchLimit, filterOpts);
            setTasks((Array.isArray(response.data) ? response.data : []).map((task) => applyRdtaskAgentAssignee(task)));
            setMeta({
                total: response.pagination.total,
                totalPages: response.pagination.totalPages
            });
        } catch (e) {
            console.error('Failed to load tasks', e);
        } finally {
            setLoadingTasks(false);
        }
    };

    const loadIterations = async () => {
        try {
            const iterationData = project
                ? await api.getProductIterationsDirectory({ projectId: project.id })
                : await api.getProductIterationsDirectory();
            setIterations(iterationData);
        } catch (e) {
            console.error('Failed to load iterations', e);
        }
    };

    const handleQuickPlanSelect = async (taskId: string, iterationId: string) => {
        try {
            await api.updateRDTask({ id: taskId, iterationId });
            reportUsage('RD_PROJECTS', 'task_edit');
            setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, iterationId, iterationName: iterations.find((it) => it.id === iterationId)?.name } : t)));
            setChildrenMap((prev) => {
                const next = { ...prev };
                for (const k of Object.keys(next)) {
                    next[k] = next[k].map((c) => (c.id === taskId ? { ...c, iterationId, iterationName: iterations.find((it) => it.id === iterationId)?.name } : c));
                }
                return next;
            });
            showSuccess(t('rdtask.page.quickPlan.linked'));
        } catch (e) {
            console.error('Failed to quick-plan task', e);
            showError(t('rdtask.page.quickPlan.linkFailed'));
        }
    };

    const handleQuickPlanCreate = (taskId: string) => {
        quickPlanPendingTaskIdRef.current = taskId;
        setQuickPlanIterDrawerOpen(true);
    };

    const handleQuickPlanIterSave = async (data: Partial<ProductIteration>) => {
        const created = await api.createIteration(data);
        await loadIterations();
        if (quickPlanPendingTaskIdRef.current) {
            await handleQuickPlanSelect(quickPlanPendingTaskIdRef.current, created.id);
            quickPlanPendingTaskIdRef.current = null;
        }
    };

    // Apply client-side-only filters (iteration is now filtered server-side via getRDProjectTasks iterationId).
    const filteredTasks = useMemo(() => {
        let result = tasks;

        const now = new Date();
        const weekLater = new Date();
        weekLater.setDate(now.getDate() + 7);
        const weekAgo = new Date();
        weekAgo.setDate(now.getDate() - 7);

        if (quickFilter === 'my') {
            result = result.filter(
                (task) =>
                    String(task.assignedTo || '') === String(user?.id || '') &&
                    !isRdTaskTerminal(task.status)
            );
        } else if (quickFilter === 'incomplete') {
            result = result.filter(task => !isRdTaskTerminal(task.status));
        } else if (quickFilter === 'blocked') {
            result = result.filter(task => RD_TASK_BLOCKED_STATUSES.includes(normalizeRdTaskStatus(task.status)));
        } else if (quickFilter === 'due_this_week') {
            result = result.filter(task => {
                if (!task.dueDate) return false;
                if (isRdTaskTerminal(task.status)) return false;
                const due = new Date(task.dueDate);
                if (Number.isNaN(due.getTime())) return false;
                return due >= now && due <= weekLater;
            });
        } else if (quickFilter === 'updated_in_week') {
            result = result.filter(task => {
                if (!task.updatedAt) return false;
                const updatedAt = new Date(task.updatedAt);
                if (Number.isNaN(updatedAt.getTime())) return false;
                return updatedAt >= weekAgo && updatedAt <= now;
            });
        }

        // Always keep current user's starred tasks at the top.
        result = [...result].sort((a, b) => {
            const aStarred = starredTaskIds.has(String(a.id));
            const bStarred = starredTaskIds.has(String(b.id));
            if (aStarred === bStarred) return 0;
            return aStarred ? -1 : 1;
        });

        return result;
    }, [tasks, quickFilter, user?.id, starredTaskIds]);

    const filteredRequirements = useMemo(() => {
        if (categoryFilter !== 'all' && categoryFilter !== 'Product Demand') return [];
        let result = requirements;

        if (iterationFilter !== 'all') {
            result = result.filter((r: any) => {
                const ids: string[] = Array.isArray(r.iterationIds) ? r.iterationIds : [];
                if (iterationFilter === 'none') return ids.length === 0;
                return ids.includes(iterationFilter);
            });
        }

        if (urlSearchQuery) {
            const q = urlSearchQuery.toLowerCase();
            result = result.filter(r => (r.title || '').toLowerCase().includes(q));
        }

        const closedStatuses = ['Closed', 'Rejected', 'Deployed', 'Online', 'Completed', 'Cancelled'];
        const now = new Date();
        const weekLater = new Date();
        weekLater.setDate(now.getDate() + 7);
        const weekAgo = new Date();
        weekAgo.setDate(now.getDate() - 7);

        if (quickFilter === 'my') {
            result = result.filter(r => String(r.assignedTo || '') === String(user?.id || ''));
        } else if (quickFilter === 'incomplete') {
            result = result.filter(r => !['Completed', 'Cancelled'].includes(r.status));
        } else if (quickFilter === 'blocked') {
            result = result.filter(r => ['On Hold', 'Test Failed'].includes(r.status));
        } else if (quickFilter === 'due_this_week') {
            result = result.filter(r => {
                if (!r.dueDate) return false;
                if (closedStatuses.includes(r.status)) return false;
                const due = new Date(r.dueDate);
                if (Number.isNaN(due.getTime())) return false;
                return due >= now && due <= weekLater;
            });
        } else if (quickFilter === 'updated_in_week') {
            result = result.filter(r => {
                if (!r.updatedAt) return false;
                const updatedAt = new Date(r.updatedAt);
                if (Number.isNaN(updatedAt.getTime())) return false;
                return updatedAt >= weekAgo && updatedAt <= now;
            });
        }

        if (priorityFilter.length > 0) {
            result = result.filter(r => priorityFilter.includes(r.priority));
        }
        if (statusFilter.length > 0) {
            result = result.filter(r => statusFilter.includes(r.status));
        }
        if (assigneeFilter.length > 0) {
            result = result.filter(r => assigneeFilter.includes(String(r.assignedTo || '')));
        }

        return result;
    }, [requirements, categoryFilter, iterationFilter, urlSearchQuery, quickFilter, user?.id, priorityFilter, statusFilter, assigneeFilter]);

    const {
        isGroupedMode,
        groupedView,
        pagedGroupedView,
        effectiveMeta
    } = useRDTaskPageTaskGrouping({
        filteredTasks,
        filteredRequirements,
        taskGroupBy,
        collapsedGroups,
        page,
        limit,
        meta,
        t
    });

    const {
        isGeneratingWeeklyReport,
        isWeeklyReportModalOpen,
        setIsWeeklyReportModalOpen,
        handleGenerateWeeklyReport,
        weeklyPriorityChartOption,
        weeklyAssigneeChartOption,
        weeklyCustomerChartOption,
        weeklyReportRows
    } = useRDTaskPageWeeklyReport({ filteredTasks, project, t });

    const usePreloadedMembersOnly = Array.isArray(membersProp) && membersProp.length > 0;
    const loadedMembers = useRDTaskPageMembers({
        isGlobalMode,
        project: project ?? null,
        tasks,
        childrenMap,
        assigneeFilter,
        createdByFilter,
        batchAssignee,
        userId: user?.id != null && String(user.id) !== '' ? String(user.id) : undefined,
        editingTask,
        followUpTask,
        skip: usePreloadedMembersOnly
    });
    const members = usePreloadedMembersOnly ? membersProp! : loadedMembers;

    const {
        isImporting,
        isImportModalOpen,
        isParsingImport,
        importFileName,
        importSkippedRows,
        importPreviewRows,
        blockUnresolvedRows,
        setBlockUnresolvedRows,
        importInputRef,
        unresolvedPreviewRows,
        importBlockedByStrictMode,
        handleCloseImportModal,
        handleImportFile,
        handleConfirmImport
    } = useRDTaskPageImport({
        project,
        members,
        customers,
        showError,
        showSuccess,
        loadTasks
    });

    const toggleExpandTask = useCallback((taskId: string) => {
        setExpandedTaskIds((prev) => {
            const next = new Set(prev);
            if (next.has(taskId)) {
                next.delete(taskId);
            } else {
                next.add(taskId);
            }
            return next;
        });
    }, []);

    const fetchedChildrenRef = useRef<Set<string>>(new Set());
    useEffect(() => {
        expandedTaskIds.forEach((id) => {
            if (fetchedChildrenRef.current.has(id)) return;
            fetchedChildrenRef.current.add(id);
            api.getRDTaskChildren(id)
                .then((children) => {
                    setChildrenMap((m) => ({ ...m, [id]: Array.isArray(children) ? children : [] }));
                })
                .catch(() => {
                    setChildrenMap((m) => ({ ...m, [id]: [] }));
                });
        });
        const currentlyExpanded = new Set(expandedTaskIds);
        fetchedChildrenRef.current = new Set([...fetchedChildrenRef.current].filter((id) => currentlyExpanded.has(id)));
    }, [expandedTaskIds]);

    const toggleTaskStar = async (taskId: string) => {
        const id = String(taskId || '').trim();
        if (!id) return;
        const isCurrentlyStarred = starredTaskIds.has(id);
        const nextStarred = !isCurrentlyStarred;

        setStarredTaskIds((prev) => {
            const next = new Set(prev);
            if (nextStarred) next.add(id);
            else next.delete(id);
            return next;
        });

        try {
            await api.setRDTaskStarred(id, nextStarred);
        } catch (error) {
            console.error('Failed to update RD task star', error);
            setStarredTaskIds((prev) => {
                const next = new Set(prev);
                if (isCurrentlyStarred) next.add(id);
                else next.delete(id);
                return next;
            });
        }
    };

    const handleAddTask = (parentId?: string) => {
        setInitialTab('details');
        const params = new URLSearchParams(searchParams);
        if (parentId) {
            params.set('parentId', parentId);
        } else {
            params.delete('parentId');
        }
        navigate({
            pathname: `${basePath}/tasks/new`,
            search: params.toString()
        });
    };

    const handlePrioritySort = () => {
        if (prioritySort === null) {
            updateParams({ sort: 'desc' });
        } else if (prioritySort === 'desc') {
            updateParams({ sort: 'asc' });
        } else {
            updateParams({ sort: null });
        }
    };

    const handleSortByColumn = (colKey: string) => {
        const nextOrder = sortBy === colKey && sortOrder === 'desc' ? 'asc' : 'desc';
        updateParams({ sortBy: colKey, sortOrder: nextOrder, page: '1' });
    };

    const handleEditTask = (task: RDTask) => {
        setListMetaInlineEditRowId(null);
        setInitialTab('details');
        navigate({
            pathname: `${basePath}/tasks/${task.id}`,
            search: searchParams.toString()
        });
    };

    const handleOpenFollowUp = (task: RDTask) => {
        setFollowUpTask(task);
        updateParams({ followUpTaskId: task.id });
    };

    const assigneeOptions = useMemo(() => {
        if (isGlobalMode) {
            return [...members].sort((a, b) => a.name.localeCompare(b.name));
        }
        const allowedMemberIds = new Set<string>([
            ...(project!.members || []).map((id: any) => String(id)),
            String(project!.teamLeadId || '')
        ]);
        return members
            .filter(m => allowedMemberIds.has(String(m.id)))
            .sort((a, b) => a.name.localeCompare(b.name));
    }, [members, project?.members, project?.teamLeadId, isGlobalMode]);

    const filteredAssigneeOptions = useMemo(() => {
        if (!assigneeFilterSearch.trim()) return assigneeOptions;
        return assigneeOptions.filter((member) => memberMatchesQuery(member, assigneeFilterSearch));
    }, [assigneeOptions, assigneeFilterSearch]);

    const productLineOptions = useMemo(() => {
        const map = new Map<string, string>();
        [...tasks].forEach((t) => {
            const row = t as RDTask & { product_line_id?: string; product_line_name?: string };
            const id = row.productLineId ?? row.product_line_id;
            const name = row.productLineName ?? row.product_line_name;
            if (id && name) map.set(String(id), String(name));
        });
        return Array.from(map.entries()).map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
    }, [tasks]);

    const creatorOptions = useMemo(() => assigneeOptions, [assigneeOptions]);

    const filteredProductLineOptions = useMemo(() => {
        if (!productLineFilterSearch.trim()) return productLineOptions;
        const q = productLineFilterSearch.toLowerCase();
        return productLineOptions.filter((o) => o.name.toLowerCase().includes(q));
    }, [productLineOptions, productLineFilterSearch]);

    const productLineOptionsForEdit = useMemo(() => {
        const map = new Map<string, string>();
        productLinesCatalog.forEach((p) => map.set(p.id, p.name));
        if (listMetaInlineEditRowId) {
            const top = tasks.find((x) => x.id === listMetaInlineEditRowId);
            if (top?.productLineId && !map.has(String(top.productLineId))) {
                map.set(String(top.productLineId), String(top.productLineName || top.productLineId));
            }
            for (const list of Object.values(childrenMap)) {
                const ch = list.find((c) => c.id === listMetaInlineEditRowId);
                if (ch?.productLineId && !map.has(String(ch.productLineId))) {
                    map.set(String(ch.productLineId), String(ch.productLineName || ch.productLineId));
                }
            }
        }
        return Array.from(map.entries())
            .map(([id, name]) => ({ id, name }))
            .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    }, [productLinesCatalog, listMetaInlineEditRowId, tasks, childrenMap]);

    const taskCustomerFilterOptions = useMemo(() => {
        return [...customers]
            .map((c) => ({
                id: String(c.id || ''),
                label: (c.shortName || c.companyName || '').trim() || String(c.id)
            }))
            .filter((o) => o.id)
            .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }));
    }, [customers]);

    const filteredTaskCustomerOptions = useMemo(() => {
        if (!customersFilterSearch.trim()) return taskCustomerFilterOptions;
        const q = customersFilterSearch.toLowerCase();
        return taskCustomerFilterOptions.filter((o) => o.label.toLowerCase().includes(q));
    }, [taskCustomerFilterOptions, customersFilterSearch]);

    const filteredCreatorOptions = useMemo(() => {
        if (!createdByFilterSearch.trim()) return creatorOptions;
        return creatorOptions.filter((member) => memberMatchesQuery(member, createdByFilterSearch));
    }, [creatorOptions, createdByFilterSearch]);

    useEffect(() => {
        if (!showAssigneeFilter) setAssigneeFilterSearch('');
    }, [showAssigneeFilter]);
    useEffect(() => {
        if (!showCreatedByFilter) setCreatedByFilterSearch('');
    }, [showCreatedByFilter]);
    useEffect(() => {
        if (!showProductLineFilter) setProductLineFilterSearch('');
    }, [showProductLineFilter]);
    useEffect(() => {
        if (!showCustomersFilter) setCustomersFilterSearch('');
    }, [showCustomersFilter]);

    const toggleSelectAllVisible = () => {
        if (filteredTasks.length === 0) return;
        const visibleIds = filteredTasks.map(t => t.id);
        const allSelected = visibleIds.every(id => selectedTaskIds.includes(id));
        if (allSelected) {
            setSelectedTaskIds(prev => prev.filter(id => !visibleIds.includes(id)));
        } else {
            setSelectedTaskIds(prev => Array.from(new Set([...prev, ...visibleIds])));
        }
    };

    const toggleSelectTask = (taskId: string) => {
        setSelectedTaskIds(prev => prev.includes(taskId) ? prev.filter(id => id !== taskId) : [...prev, taskId]);
    };

    const handleApplyBatchChanges = async () => {
        const hasOperation = !!batchAssignee || !!batchStatus || !!batchIteration || !!batchDueDate;
        if (!hasOperation || selectedTaskIds.length === 0) return;
        try {
            setIsBatchApplying(true);
            const targetTasks = tasks.filter(task => selectedTaskIds.includes(task.id));
            if (batchAssignee) {
                await api.batchAssignRDTasks(project?.id, selectedTaskIds, batchAssignee === 'unassigned' ? '' : batchAssignee);
                reportUsage('RD_PROJECTS', 'task_edit');
            }
            const hasOther = !!batchStatus || !!batchIteration || !!batchDueDate;
            if (hasOther) {
                await Promise.all(targetTasks.map(async (task) => {
                    const payload: Partial<RDTask> & { id: string } = { id: task.id };
                    if (batchStatus) payload.status = batchStatus as RDTask['status'];
                    if (batchIteration) payload.iterationId = batchIteration === 'none' ? '' : batchIteration;
                    if (batchDueDate) payload.dueDate = batchDueDate;
                    await api.updateRDTask(payload);
                }));
                reportUsage('RD_PROJECTS', 'task_edit');
            }
            await loadTasks();
            setSelectedTaskIds([]);
            setBatchAssignee('');
            setBatchStatus('');
            setBatchIteration('');
            setBatchDueDate('');
            showSuccess(t('common.saved') || 'Saved');
        } catch (e) {
            console.error('Failed to batch update tasks', e);
            showError(t('common.error') || 'Failed to update tasks');
        } finally {
            setIsBatchApplying(false);
        }
    };

    const handleSaveFollowUpFromPage = async (content: string, followUpId?: string) => {
        if (!followUpTask) return;
        try {
            if (followUpId) {
                await api.updateRDTaskFollowUp(followUpId, content);
            } else {
                await api.createRDTaskFollowUp(followUpTask.id, content);
            }
            loadTasks();
        } catch (e) {
            console.error(e);
            throw e;
        }
    };

    const handleSaveTask = async (savedTask: RDTask) => {
        const decoratedSavedTask = applyRdtaskAgentAssignee(savedTask);
        setTasks(prev => {
            const exists = prev.find(t => t.id === decoratedSavedTask.id);
            return exists
                ? prev.map(t => t.id === decoratedSavedTask.id ? decoratedSavedTask : t)
                : [decoratedSavedTask, ...prev];
        });
        // Re-sync from backend so active filters/status counts stay correct.
        await loadTasks();
    };

    const handleListTaskPatchSave = async (taskId: string, patch: Partial<RDTask>) => {
        if (!taskId) return;
        const sanitized = sanitizeListTaskPatch(patch);
        const keys = Object.keys(sanitized);
        if (keys.length === 0) return;
        setListMetaEditSavingId(taskId);
        try {
            const updated = await api.updateRDTask({ id: taskId, ...sanitized } as Partial<RDTask> & { id: string });
            reportUsage('RD_PROJECTS', 'task_edit');
            setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, ...updated } : t)));
            setChildrenMap((prev) => {
                const next = { ...prev };
                for (const k of Object.keys(next)) {
                    next[k] = next[k].map((c) => (c.id === taskId ? { ...c, ...updated } : c));
                }
                return next;
            });
            const hasIterationPatch = Object.prototype.hasOwnProperty.call(patch, 'iterationId');
            const patchIter = hasIterationPatch ? String(patch.iterationId || '') : null;
            const needsBroadenIterationFilter =
                hasIterationPatch
                && iterationFilter !== 'all'
                && patchIter !== String(iterationFilter);
            if (needsBroadenIterationFilter) {
                setSearchParams((prev) => {
                    const next = new URLSearchParams(prev);
                    next.set('iteration', 'all');
                    return next;
                });
                showSuccess(t('rdtask.page.listMeta.iterationSavedBroadenFilter'));
                await loadTasks({ iterationIdForApi: 'all' });
            } else {
                await loadTasks();
            }
        } catch (error) {
            console.error('Failed to update task from list', error);
            showError(t('common.error') || 'Failed to update');
            await loadTasks();
        } finally {
            setListMetaEditSavingId(null);
        }
    };

    useEffect(() => {
        if (!listMetaInlineEditRowId) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setListMetaInlineEditRowId(null);
        };
        document.addEventListener('keydown', onKey, true);
        return () => document.removeEventListener('keydown', onKey, true);
    }, [listMetaInlineEditRowId]);

    useEffect(() => {
        const id = listMetaInlineEditRowId;
        if (!id) return;
        const safe = String(id).replace(/"/g, '');
        const onDocMouseDown = (e: MouseEvent) => {
            const row = document.querySelector(`[data-rd-list-meta-edit-row="${safe}"]`);
            if (row && e.target instanceof Node && row.contains(e.target)) return;
            setListMetaInlineEditRowId(null);
        };
        document.addEventListener('mousedown', onDocMouseDown, true);
        return () => document.removeEventListener('mousedown', onDocMouseDown, true);
    }, [listMetaInlineEditRowId]);

    useEffect(() => {
        if (!listMetaInlineEditRowId) return;
        const safe = String(listMetaInlineEditRowId).replace(/"/g, '');
        let cancelled = false;
        const raf = requestAnimationFrame(() => {
            if (cancelled) return;
            const row = document.querySelector(`[data-rd-list-meta-edit-row="${safe}"]`);
            const focusable = row?.querySelector('input, select, textarea, [tabindex]:not([tabindex="-1"])');
            if (focusable instanceof HTMLElement) focusable.focus();
        });
        return () => {
            cancelled = true;
            cancelAnimationFrame(raf);
        };
    }, [listMetaInlineEditRowId]);

    useEffect(() => {
        if (!listMetaInlineEditRowId) return;
        let cancelled = false;
        void api.getProductLines().then((lines: ProductLine[]) => {
            if (cancelled) return;
            const rows = (Array.isArray(lines) ? lines : [])
                .map((l) => ({ id: String(l.id ?? ''), name: String(l.name ?? '').trim() || String(l.id ?? '') }))
                .filter((l) => l.id);
            setProductLinesCatalog(rows);
        }).catch(() => {
            if (!cancelled) setProductLinesCatalog([]);
        });
        return () => { cancelled = true; };
    }, [listMetaInlineEditRowId]);

    const handleDeleteTask = async (taskId: string) => {
        try {
            await api.deleteRDTask(taskId);
            setTasks(prev => prev.filter(t => t.id !== taskId));
        } catch (e: any) {
            console.error('Failed to delete task', e);
            showError('Failed to delete task');
        }
    };

    const handleCopyLink = (task: RDTask) => {
        const link = `${window.location.origin}${basePath}/tasks/${task.id}`;
        navigator.clipboard.writeText(link);
        showSuccess(t('rdtask.page.linkCopied'));
    };

    const taskListTabsActions = listTab === 'TASKS' ? (
        <div className="flex items-center gap-2">
            <div className="inline-flex items-center rounded-lg border border-gray-200 bg-white p-0.5">
                <button
                    type="button"
                    onClick={() => updateParams({ view: null, page: '1' })}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-sm transition-colors ${
                        listViewMode === 'table' ? 'bg-blue-50 text-blue-700' : 'text-gray-600 hover:bg-gray-50'
                    }`}
                    title={t('rdtask.page.view.table') || 'Table View'}
                >
                    <Rows3 size={15} />
                    <span className="hidden md:inline">{t('rdtask.page.view.table') || 'Table'}</span>
                </button>
                <button
                    type="button"
                    onClick={() => updateParams({ view: 'card', groupBy: null, page: '1' })}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-sm transition-colors ${
                        listViewMode === 'card' ? 'bg-blue-50 text-blue-700' : 'text-gray-600 hover:bg-gray-50'
                    }`}
                    title={t('rdtask.page.view.card') || 'Card View'}
                >
                    <LayoutGrid size={15} />
                    <span className="hidden md:inline">{t('rdtask.page.view.card') || 'Card'}</span>
                </button>
            </div>
            {listViewMode === 'table' && (
            <div className="relative columns-dropdown">
                <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setShowColumnsDropdown(v => !v); setShowCategoryFilter(false); setShowPriorityFilter(false); setShowStatusFilter(false); setShowAssigneeFilter(false); setShowCreatedByFilter(false); setShowProductLineFilter(false); setColumnMenuId(null); }}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-sm font-medium transition-colors ${showColumnsDropdown ? 'bg-indigo-50 border-indigo-200 text-indigo-700' : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50'}`}
                    title={t('requirement.table.chooseColumns') || 'Choose Columns'}
                >
                    <Columns2 size={16} />
                    {t('requirement.table.columns') || '显示列'}
                </button>
                {showColumnsDropdown && (
                    <div className="columns-dropdown absolute right-0 top-full mt-1 min-w-[240px] z-[100] bg-white border border-gray-200 rounded-lg shadow-lg">
                        <div className="px-4 py-2 border-b border-gray-100">
                            <label className="flex items-center gap-2 cursor-pointer text-sm font-medium text-gray-700">
                                <input
                                    type="checkbox"
                                    checked={allColumnsVisible}
                                    onChange={(e) => toggleAllColumns(e.target.checked)}
                                    className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                                />
                                <span>{t('requirement.table.selectAll') || 'Select All'}</span>
                            </label>
                        </div>
                        <div className="py-1 flex flex-col max-h-72 overflow-y-auto">
                            {columnOrder.map((colId) => {
                                const col = getRDTaskColumnConfig(colId);
                                const isTitle = colId === 'title';
                                return (
                                    <div
                                        key={colId}
                                        className={`flex items-center gap-2 px-4 py-2 hover:bg-gray-100 text-sm text-gray-700 ${draggedColumnId === colId ? 'opacity-50 bg-indigo-50' : ''}`}
                                        draggable
                                        onDragStart={() => handleColumnDragStart(colId)}
                                        onDragOver={handleColumnDragOver}
                                        onDrop={() => handleColumnDrop(colId)}
                                        onDragEnd={() => setDraggedColumnId(null)}
                                    >
                                        <label className="flex items-center gap-2 cursor-pointer flex-1 min-w-0">
                                            <input
                                                type="checkbox"
                                                checked={visibleColumns[colId] !== false}
                                                onChange={() => setColumnVisible(colId, !visibleColumns[colId])}
                                                disabled={isTitle}
                                                className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 disabled:opacity-50"
                                            />
                                            <span className="truncate">{t(col.labelKey) || colId}</span>
                                        </label>
                                        <GripVertical size={14} className="text-gray-400 cursor-grab shrink-0" />
                                    </div>
                                );
                            })}
                        </div>
                        <div className="border-t border-gray-100 px-3 py-2">
                            <button
                                type="button"
                                onClick={resetColumnSettings}
                                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs text-gray-500 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors"
                            >
                                <RotateCcw size={12} />
                                {t('requirement.table.resetColumnsToDefault') || 'Reset to Default'}
                            </button>
                        </div>
                    </div>
                )}
            </div>
            )}
        </div>
    ) : null;

    return (
        <>
        <RDTaskPageCardShell
            project={project}
            onBack={onBack}
            listTab={listTab}
            iterationFilter={iterationFilter}
            iterations={iterations}
            updateParams={updateParams}
            t={t}
            localSearch={localSearch}
            setLocalSearch={setLocalSearch}
            codeReviewSearch={codeReviewSearch}
            setCodeReviewSearch={setCodeReviewSearch}
            isGeneratingWeeklyReport={isGeneratingWeeklyReport}
            onGenerateWeeklyReport={handleGenerateWeeklyReport}
            onOpenAiModal={() => setIsAiModalOpen(true)}
            onAddTask={handleAddTask}
            codeReviewToolbarApi={codeReviewToolbarApi}
            tabsActions={taskListTabsActions}
        >
            <div className="flex-1 overflow-auto bg-gray-50/50">
                {listTab === 'TASKS' && (
                    <>
                    <RDTaskPageTaskListBody
                        t={t}
                        activeSavedViewId={activeSavedViewId}
                        savedViews={savedViews}
                        applySavedView={applySavedView}
                        openSaveViewDialog={openSaveViewDialog}
                        deleteActiveSavedView={deleteActiveSavedView}
                        toggleRowDensity={toggleRowDensity}
                        isCompact={isCompact}
                        quickFilter={quickFilter}
                        applyQuickFilterChip={applyQuickFilterChip}
                        listViewMode={listViewMode}
                        selectedTaskIds={selectedTaskIds}
                        setSelectedTaskIds={setSelectedTaskIds}
                        batchAssignee={batchAssignee}
                        setBatchAssignee={setBatchAssignee}
                        batchStatus={batchStatus}
                        setBatchStatus={setBatchStatus}
                        batchIteration={batchIteration}
                        setBatchIteration={setBatchIteration}
                        batchDueDate={batchDueDate}
                        setBatchDueDate={setBatchDueDate}
                        isBatchApplying={isBatchApplying}
                        handleApplyBatchChanges={handleApplyBatchChanges}
                        assigneeOptions={assigneeOptions}
                        iterations={iterations}
                        isGroupedMode={isGroupedMode}
                        taskGroupBy={taskGroupBy}
                        setTaskGroupBy={setTaskGroupBy}
                        tableWidth={tableWidth}
                        orderedVisibleColumns={orderedVisibleColumns}
                        visibleColumns={visibleColumns}
                        getColWidth={getColWidth}
                        hoveredColumnId={hoveredColumnId}
                        setHoveredColumnId={setHoveredColumnId}
                        columnMenuId={columnMenuId}
                        setColumnMenuId={setColumnMenuId}
                        sortBy={sortBy}
                        sortOrder={sortOrder}
                        handleSortByColumn={handleSortByColumn}
                        showCategoryFilter={showCategoryFilter}
                        setShowCategoryFilter={setShowCategoryFilter}
                        showProductLineFilter={showProductLineFilter}
                        setShowProductLineFilter={setShowProductLineFilter}
                        showCustomersFilter={showCustomersFilter}
                        setShowCustomersFilter={setShowCustomersFilter}
                        showAssigneeFilter={showAssigneeFilter}
                        setShowAssigneeFilter={setShowAssigneeFilter}
                        showCreatedByFilter={showCreatedByFilter}
                        setShowCreatedByFilter={setShowCreatedByFilter}
                        showPriorityFilter={showPriorityFilter}
                        setShowPriorityFilter={setShowPriorityFilter}
                        showStatusFilter={showStatusFilter}
                        setShowStatusFilter={setShowStatusFilter}
                        setDropdownPortal={setDropdownPortal}
                        closeAllFilterDropdowns={closeAllFilterDropdowns}
                        openDropdownAt={openDropdownAt}
                        categoryFilter={categoryFilter}
                        customerIdsFilter={customerIdsFilter}
                        productLineFilter={productLineFilter}
                        priorityFilter={priorityFilter}
                        statusFilter={statusFilter}
                        assigneeFilter={assigneeFilter}
                        createdByFilter={createdByFilter}
                        loadingTasks={loadingTasks}
                        filteredTasks={filteredTasks}
                        filteredRequirements={filteredRequirements}
                        toggleSelectAllVisible={toggleSelectAllVisible}
                        toggleSelectTask={toggleSelectTask}
                        pagedGroupedView={pagedGroupedView}
                        groupedView={groupedView}
                        collapsedGroups={collapsedGroups}
                        toggleGroupCollapse={toggleGroupCollapse}
                        expandedTaskIds={expandedTaskIds}
                        toggleExpandTask={toggleExpandTask}
                        childrenMap={childrenMap}
                        members={members}
                        customers={customers}
                        project={project}
                        handleEditTask={handleEditTask}
                        handleOpenFollowUp={handleOpenFollowUp}
                        handleCopyLink={handleCopyLink}
                        toggleTaskStar={toggleTaskStar}
                        starredTaskIds={starredTaskIds}
                        rdTaskListInlineMetaEditEnabled={rdTaskListInlineMetaEditEnabled}
                        enterListMetaInlineRow={enterListMetaInlineRow}
                        listMetaInlineEditRowId={listMetaInlineEditRowId}
                        setListMetaInlineEditRowId={setListMetaInlineEditRowId}
                        listMetaEditSavingId={listMetaEditSavingId}
                        handleListTaskPatchSave={handleListTaskPatchSave}
                        productLineOptionsForEdit={productLineOptionsForEdit}
                        setSelectedRequirementId={setSelectedRequirementId}
                        onResizeStart={onResizeStart}
                        page={page}
                        limit={limit}
                        effectiveMeta={effectiveMeta}
                        meta={meta}
                        updateParams={updateParams}
                        setShowColumnsDropdown={setShowColumnsDropdown}
                        routeTaskId={taskId}
                        onQuickPlanSelect={handleQuickPlanSelect}
                        onQuickPlanCreate={handleQuickPlanCreate}
                    />

            {/* Task Drawer */}
            <RDTaskDrawer
                isOpen={isDrawerOpen}
                onClose={() => {
                    // Navigate back to task list (same project, no taskId in path)
                    const newParams = new URLSearchParams(searchParams);
                    newParams.delete('parentId');
                    navigate(`${basePath}/tasks?${newParams.toString()}`, { replace: true });
                }}
                initialTask={editingTask}
                project={project}
                projects={projects}
                members={members}
                customers={customers}
                tickets={tickets}
                loadTicketsForTaskPicker={loadTicketsForTaskPicker}
                allTasks={tasks}
                onSave={handleSaveTask}
                onDelete={handleDeleteTask}
                initialTab={initialTab}
                defaultIterationId={iterationFilter}
                workbenchNewTaskPrefill={workbenchNewTaskPrefill}
                defaultParentId={taskId === 'new' ? (searchParams.get('parentId') || undefined) : undefined}
                onCreateSubtask={(parentTaskId) => handleAddTask(parentTaskId)}
            />

            <RDTaskFollowUpDrawer
                isOpen={!!followUpTaskId && !!followUpTask}
                onClose={() => {
                    setFollowUpTask(null);
                    updateParams({ followUpTaskId: null });
                }}
                task={followUpTask}
                onSave={handleSaveFollowUpFromPage}
            />

            <RequirementDetailPanel
                requirementId={selectedRequirementId}
                isOpen={!!selectedRequirementId}
                onClose={() => setSelectedRequirementId(null)}
                onSaved={() => { loadRequirements(); }}
            />

            <AiRDTaskModal
                isOpen={isAiModalOpen}
                onClose={() => setIsAiModalOpen(false)}
                projectId={project?.id || ''}
                onTaskCreated={() => {
                    loadTasks();
                    setIsAiModalOpen(false);
                    showSuccess(t('rdtask.ai.success'));
                }}
                members={members}
            />

            <IterationDrawer
                isOpen={quickPlanIterDrawerOpen}
                onClose={() => { setQuickPlanIterDrawerOpen(false); quickPlanPendingTaskIdRef.current = null; }}
                iteration={null}
                customers={customers}
                onSave={handleQuickPlanIterSave}
            />

            {isWeeklyReportModalOpen && (
                <div className="fixed inset-0 bg-black/35 backdrop-blur-[1px] z-50 flex items-center justify-center p-4">
                    <div className="w-full max-w-4xl max-h-[88vh] bg-white rounded-xl shadow-2xl border border-gray-200 flex flex-col overflow-hidden">
                        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between bg-gray-50">
                            <h3 className="text-lg font-semibold text-gray-800">{t('rdtask.page.weeklyReport.title')}</h3>
                            <button
                                type="button"
                                onClick={() => setIsWeeklyReportModalOpen(false)}
                                className="text-gray-400 hover:text-gray-600"
                            >
                                <X size={18} />
                            </button>
                        </div>
                        <div className="p-6 overflow-auto">
                            <RDTaskPageWeeklyReportTab
                                rootClassName="space-y-5"
                                isGeneratingWeeklyReport={isGeneratingWeeklyReport}
                                generatingLabel={t('rdtask.page.weeklyReport.generating')}
                                summaryTitle={t('rdtask.page.weeklyReport.summaryTitle')}
                                emptyLabel={t('rdtask.page.weeklyReport.empty')}
                                chartPriorityTitle={t('rdtask.page.weeklyReport.chart.priority')}
                                chartUserTitle={t('rdtask.page.weeklyReport.chart.user')}
                                chartCustomerTitle={t('rdtask.page.weeklyReport.chart.customer')}
                                tableSectionLabel={t('rdtask.page.weeklyReport.table.section')}
                                tableInsightLabel={t('rdtask.page.weeklyReport.table.insight')}
                                tableActionLabel={t('rdtask.page.weeklyReport.table.action')}
                                weeklyPriorityChartOption={weeklyPriorityChartOption}
                                weeklyAssigneeChartOption={weeklyAssigneeChartOption}
                                weeklyCustomerChartOption={weeklyCustomerChartOption}
                                weeklyReportRows={weeklyReportRows}
                            />
                        </div>
                    </div>
                </div>
            )}
                    </>
                )}

                {listTab === 'DASHBOARD' && (
                    <div className="p-6 space-y-5">
                        <RDProjectDashboard
                            tasks={tasks}
                            loadingTasks={loadingTasks}
                        />
                    </div>
                )}

                {listTab === 'WEEKLY_REPORT' && (
                    <RDTaskPageWeeklyReportTab
                        isGeneratingWeeklyReport={isGeneratingWeeklyReport}
                        generatingLabel={t('rdtask.page.weeklyReport.generating')}
                        summaryTitle={t('rdtask.page.weeklyReport.summaryTitle')}
                        emptyLabel={t('rdtask.page.weeklyReport.empty')}
                        chartPriorityTitle={t('rdtask.page.weeklyReport.chart.priority')}
                        chartUserTitle={t('rdtask.page.weeklyReport.chart.user')}
                        chartCustomerTitle={t('rdtask.page.weeklyReport.chart.customer')}
                        tableSectionLabel={t('rdtask.page.weeklyReport.table.section')}
                        tableInsightLabel={t('rdtask.page.weeklyReport.table.insight')}
                        tableActionLabel={t('rdtask.page.weeklyReport.table.action')}
                        weeklyPriorityChartOption={weeklyPriorityChartOption}
                        weeklyAssigneeChartOption={weeklyAssigneeChartOption}
                        weeklyCustomerChartOption={weeklyCustomerChartOption}
                        weeklyReportRows={weeklyReportRows}
                    />
                )}

                {listTab === 'CODE_REVIEW' && (
                    <div className="min-h-0 flex-1 flex flex-col">
                        <RDCodeReviewTab
                            embedListInParentToolbar
                            searchValue={codeReviewSearch}
                            onSearchChange={setCodeReviewSearch}
                            onSearchClear={() => setCodeReviewSearch('')}
                            onToolbarApiChange={setCodeReviewToolbarApi}
                        />
                    </div>
                )}
            </div>
        </RDTaskPageCardShell>

            <RDTaskPageImportModal
                isOpen={isImportModalOpen}
                importInputRef={importInputRef}
                importFileName={importFileName}
                isImporting={isImporting}
                isParsingImport={isParsingImport}
                importPreviewRows={importPreviewRows}
                importSkippedRows={importSkippedRows}
                unresolvedPreviewRows={unresolvedPreviewRows}
                blockUnresolvedRows={blockUnresolvedRows}
                onBlockUnresolvedRowsChange={setBlockUnresolvedRows}
                importBlockedByStrictMode={importBlockedByStrictMode}
                onClose={handleCloseImportModal}
                onImportFile={handleImportFile}
                onConfirmImport={handleConfirmImport}
            />

            <ConfirmDialog {...dialogConfig} />
            <ConfirmDialog
                isOpen={isSaveViewDialogOpen}
                title={t('rdtask.page.savedView.dialogTitle') || 'Save Current View'}
                message={t('rdtask.page.savedView.dialogMessage') || 'Enter a name for this view.'}
                variant="info"
                confirmText={t('common.save') || 'Save'}
                cancelText={t('common.cancel') || 'Cancel'}
                onConfirm={() => { void confirmSaveCurrentView(); }}
                onCancel={() => {
                    setIsSaveViewDialogOpen(false);
                    setSaveViewName('');
                }}
            >
                <input
                    type="text"
                    value={saveViewName}
                    onChange={(e) => setSaveViewName(e.target.value)}
                    placeholder={t('rdtask.page.savedView.prompt') || 'Enter a name for this view'}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                    autoFocus
                />
            </ConfirmDialog>
            <RDTaskPageFilterPortals
                t={t}
                user={user}
                showCategoryFilter={showCategoryFilter}
                showProductLineFilter={showProductLineFilter}
                showCustomersFilter={showCustomersFilter}
                showAssigneeFilter={showAssigneeFilter}
                showCreatedByFilter={showCreatedByFilter}
                showPriorityFilter={showPriorityFilter}
                showStatusFilter={showStatusFilter}
                dropdownPortal={dropdownPortal}
                columnMenuId={columnMenuId}
                categoryFilter={categoryFilter}
                productLineFilter={productLineFilter}
                customerIdsFilter={customerIdsFilter}
                assigneeFilter={assigneeFilter}
                createdByFilter={createdByFilter}
                priorityFilter={priorityFilter}
                statusFilter={statusFilter}
                quickFilter={quickFilter}
                productLineFilterSearch={productLineFilterSearch}
                customersFilterSearch={customersFilterSearch}
                assigneeFilterSearch={assigneeFilterSearch}
                createdByFilterSearch={createdByFilterSearch}
                setProductLineFilterSearch={setProductLineFilterSearch}
                setCustomersFilterSearch={setCustomersFilterSearch}
                setAssigneeFilterSearch={setAssigneeFilterSearch}
                setCreatedByFilterSearch={setCreatedByFilterSearch}
                setShowCategoryFilter={setShowCategoryFilter}
                setShowProductLineFilter={setShowProductLineFilter}
                setShowCustomersFilter={setShowCustomersFilter}
                setShowAssigneeFilter={setShowAssigneeFilter}
                setShowCreatedByFilter={setShowCreatedByFilter}
                setShowPriorityFilter={setShowPriorityFilter}
                setShowStatusFilter={setShowStatusFilter}
                setDropdownPortal={setDropdownPortal}
                setColumnMenuId={setColumnMenuId}
                updateParams={updateParams}
                filteredProductLineOptions={filteredProductLineOptions}
                filteredTaskCustomerOptions={filteredTaskCustomerOptions}
                filteredAssigneeOptions={filteredAssigneeOptions}
                filteredCreatorOptions={filteredCreatorOptions}
                orderedVisibleColumns={orderedVisibleColumns}
                visibleColumns={visibleColumns}
                taskGroupBy={taskGroupBy}
                setTaskGroupBy={setTaskGroupBy}
                moveColumn={moveColumn}
                setColumnVisible={setColumnVisible}
                handleSortByColumn={handleSortByColumn}
                sortBy={sortBy}
            />
        </>
    );
};

export default RDTaskPage;
