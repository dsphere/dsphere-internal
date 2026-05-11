import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { ProductRoadmap, SalesMember, CustomerDirectoryMember, ProductIteration, Customer, CustomerStatus } from '../../../types';
import { api } from '../../../services/api';
import { reportUsage } from '../../../utils/reportUsage';
import { useLanguage } from '../../../contexts/useLanguage';
import { useNotification } from '../../../contexts/useNotification';
import { useAuth } from '../../../contexts/useAuth';
import { canViewPageTab } from '../../../utils/accessControl';
import { LOGGED_IN_USER_ROLE_NAME, PRODUCT_ROADMAP_TAB_KEY, type ProductRoadmapTabId } from '../../../constants/permissions';
import { Search, Plus, Map, Calendar, Info, ArrowRight, Layout, X, ClipboardList, Target, ArrowUp, ArrowDown, ArrowUpDown, Mail, Check, Rocket, Loader2, Columns2, RotateCcw, GripVertical, Settings } from 'lucide-react';
import ProductRoadmapDrawer from '../Roadmap/ProductRoadmapDrawer';
import ProductLineSettingsModal from '../ProductLine/ProductLineSettingsModal';
import ProductRoadmapCalendar from '../Roadmap/ProductRoadmapCalendar';
import ProductRequirementsList from '../ProductRequirementsList/ProductRequirementsList';
import ProductDashboard from '../ProductDashboard/ProductDashboard';
import ReleaseDetail from '../Release/ReleaseDetail';
import IterationDetail from '../Iteration/IterationDetail';
import StandardCardList, { STANDARD_CARD_LIST_STYLES } from '../../uicontrols/StandardCardList';
import TabSelector, { type TabOption } from '../../uicontrols/TabSelector';
import FilterChipBar, { type FilterChipItem } from '../../uicontrols/FilterChipBar';
import IterationDrawer from '../../rdproject/IterationDrawer';
import StatusBadge from '../../uicontrols/StatusBadge';
import ListColumnFilter from '../../uicontrols/ListColumnFilter';
import UserNameAvatar from '../../uicontrols/UserNameAvatar';
import { normalizeIterationStatus, getAvailableActions, type IterationAction } from '../../../utils/iterationStatus';
import { getMergedIterationCustomersLabel } from '../../../utils/iterationCustomerLabel';
import PublishDrawer from '../Release/PublishDrawer';
import DeployDialog from '../Deployment/DeployDialog';
import DeployProgressModal, { type DeploymentItem } from '../Deployment/DeployProgressModal';
import ConfirmDialog from '../../uicontrols/ConfirmDialog';
import {
    INCOMPLETE_ITERATION_STATUSES,
    ALL_ITERATION_STATUSES,
    ALL_ROADMAP_PRIORITIES,
    ALL_ROADMAP_STATUSES,
    compareRoadmapTimeline,
    DEFAULT_ITERATION_COL_WIDTHS,
    DEFAULT_ITERATION_COLUMN_ORDER,
    DEFAULT_ITERATION_COLUMN_VISIBILITY,
    DEFAULT_ROADMAP_COLUMN_ORDER,
    DEFAULT_ROADMAP_COLUMN_VISIBILITY,
    getRoadmapProductLineFilterKey,
    insertCustomersAfterProductLine,
    ITERATION_COLUMN_LAYOUT,
    ITERATION_LIST_COLUMN_ORDER_KEY,
    ITERATION_LIST_COLUMN_ROWS,
    ITERATION_LIST_COLUMN_WIDTHS_KEY,
    ITERATION_LIST_VISIBLE_COLS_KEY,
    type IterationListColumnId,
    roadmapPriorityLabel,
    roadmapStatusLabel,
    ROADMAP_LIST_COLUMN_ORDER_KEY,
    ROADMAP_LIST_COLUMN_ROWS,
    ROADMAP_LIST_VISIBLE_COLS_KEY,
    type RoadmapListColumnId,
} from './ProductRoadmapList.constants';
import CardListFooterPager from '../../uicontrols/CardListFooterPager';

const ProductRoadmapList: React.FC = () => {
    const { t: rawT } = useLanguage();
    /** Must be stable: `loadIterationsData` and other callbacks depend on it in hook deps. */
    const t = useCallback((key: string) => {
        const value = rawT(key);
        if (value && value !== key) return value;
        const tail = key.split('.').pop() || key;
        return tail.replace(/([A-Z])/g, ' $1').replace(/[_-]/g, ' ').trim();
    }, [rawT]);
    const navigate = useNavigate();
    const location = useLocation();
    const [searchParams, setSearchParams] = useSearchParams();
    const { showNotification } = useNotification();
    const { user } = useAuth();

    const allowedRoadmapTabs = useMemo(() => {
        const all: ProductRoadmapTabId[] = ['DASHBOARD', 'ROADMAP', 'ITERATIONS', 'PRODUCT_REQUIREMENTS', 'SETTINGS'];
        return all.filter((id) => canViewPageTab(user, PRODUCT_ROADMAP_TAB_KEY, id));
    }, [user]);
    const [roadmaps, setRoadmaps] = useState<ProductRoadmap[]>([]);
    const [members, setMembers] = useState<SalesMember[]>([]);
    const [membersLoaded, setMembersLoaded] = useState(false);
    const [isMembersLoading, setIsMembersLoading] = useState(false);
    /** Roadmap list/calendar only; not loaded until user opens ROADMAP tab (non-detail). */
    const [loading, setLoading] = useState(false);
    const roadmapsListLoadedRef = useRef(false);

    const mapDirectoryMembersToSalesMembers = (rows: CustomerDirectoryMember[]): SalesMember[] =>
        rows.map((member) => ({
            id: String(member.id),
            name: member.name || '-',
            email: '',
            role: LOGGED_IN_USER_ROLE_NAME,
            roles: [LOGGED_IN_USER_ROLE_NAME],
            activeClients: 0,
            totalRevenue: 0,
            avatarUrl: member.avatarUrl || undefined,
            roleTitle: member.title || undefined,
            teamName: member.teamName || undefined
        }));

    // Derived state from URL
    const activeTabParam = searchParams.get('tab') || 'ITERATIONS';
    const normalizedActiveTabParam = activeTabParam === 'BRAINSTORM' ? 'ROADMAP' : activeTabParam;
    const tabFromUrl = normalizedActiveTabParam as ProductRoadmapTabId;
    const activeTab = useMemo((): ProductRoadmapTabId => {
        if (allowedRoadmapTabs.includes(tabFromUrl)) return tabFromUrl;
        return (allowedRoadmapTabs[0] ?? 'ITERATIONS') as ProductRoadmapTabId;
    }, [allowedRoadmapTabs, tabFromUrl]);

    const roadmapTabAfterClosingSettings = useMemo(
        () => (allowedRoadmapTabs.find((x) => x !== 'SETTINGS') ?? allowedRoadmapTabs[0] ?? 'DASHBOARD') as ProductRoadmapTabId,
        [allowedRoadmapTabs],
    );

    const roadmapMainTabOptions: TabOption[] = useMemo(
        () =>
            allowedRoadmapTabs.map((id) => {
                const icon =
                    id === 'DASHBOARD' ? <Layout size={18} />
                        : id === 'ROADMAP' ? <Map size={18} />
                            : id === 'ITERATIONS' ? <Target size={18} />
                                : id === 'PRODUCT_REQUIREMENTS' ? <ClipboardList size={18} />
                                    : <Settings size={18} />;
                const label =
                    id === 'DASHBOARD' ? t('roadmap.tab.dashboard')
                        : id === 'ROADMAP' ? t('roadmap.tab.roadmap')
                            : id === 'ITERATIONS' ? t('rdproject.tab.iterations')
                                : id === 'PRODUCT_REQUIREMENTS' ? t('roadmap.tab.productRequirements')
                                    : t('roadmap.tab.productLines');
                return { id, label, icon };
            }),
        [allowedRoadmapTabs, t],
    );

    useEffect(() => {
        if (!allowedRoadmapTabs.length) return;
        if (tabFromUrl === activeTab) return;
        setSearchParams(
            (prev) => {
                const newParams = new URLSearchParams(prev);
                newParams.set('tab', activeTab);
                return newParams;
            },
            { replace: true },
        );
    }, [activeTab, allowedRoadmapTabs.length, setSearchParams, tabFromUrl]);
    const listTab = (searchParams.get('view') || 'LIST') as 'LIST' | 'CALENDAR';
    const urlSearchQuery = searchParams.get('roadmapQ') || searchParams.get('q') || '';

    // Local state for input (debouncing)
    const [searchTerm, setSearchTerm] = useState(urlSearchQuery);

    // Sync URL search query to local state when URL changes
    useEffect(() => {
        setSearchTerm(urlSearchQuery);
    }, [urlSearchQuery]);

    // Update URL when search query changes (debounced)
    useEffect(() => {
        const timer = setTimeout(() => {
            if (searchTerm !== urlSearchQuery) {
                setSearchParams(prev => {
                    const newParams = new URLSearchParams(prev);
                    if (searchTerm) newParams.set('roadmapQ', searchTerm);
                    else newParams.delete('roadmapQ');
                    return newParams;
                }, { replace: true });
            }
        }, 500);
        return () => clearTimeout(timer);
    }, [searchTerm, setSearchParams, urlSearchQuery]);

    const setActiveTab = (tab: string) => {
        setSearchParams(prev => {
            const newParams = new URLSearchParams(prev);
            newParams.set('tab', tab);
            return newParams;
        }, { replace: true });
    };

    const setListTab = (view: string) => {
        setSearchParams(prev => {
            const newParams = new URLSearchParams(prev);
            newParams.set('view', view);
            return newParams;
        }, { replace: true });
    };

    const [isSaving, setIsSaving] = useState(false);
    const [iterations, setIterations] = useState<ProductIteration[]>([]);
    const [loadingIterations, setLoadingIterations] = useState(false);
    const [calendarIterations, setCalendarIterations] = useState<ProductIteration[]>([]);
    const [iterationProductLines, setIterationProductLines] = useState<Array<{ id: string; name: string; logo_url?: string }>>([]);
    const [iterationCustomers, setIterationCustomers] = useState<Customer[]>([]);
    /** 各迭代关联任务上的客户 ID（与迭代表单 customerIds 并集用于列表展示/筛选） */
    const [taskCustomerIdsByIterationId, setTaskCustomerIdsByIterationId] = useState<Record<string, string[]>>({});
    const [iterationListTotal, setIterationListTotal] = useState(0);
    const [iterationServerTotalPages, setIterationServerTotalPages] = useState(1);
    const [iterationFilterMeta, setIterationFilterMeta] = useState<{
        versions: string[];
        ownerNames: string[];
        customerIds: string[];
        hasUnassignedOwner: boolean;
        hasEmptyVersion: boolean;
    } | null>(null);
    const productLinesForIterationsLoadedRef = useRef(false);
    const iterationFilterMetaRequestedRef = useRef(false);
    const iterationDrawerCustomersLoadingRef = useRef(false);
    const [filterStatuses, setFilterStatuses] = useState<string[]>(() => [...INCOMPLETE_ITERATION_STATUSES]);
    const [filterProductLineIds, setFilterProductLineIds] = useState<string[]>([]);
    const [filterCustomerIds, setFilterCustomerIds] = useState<string[]>([]);
    const [filterVersions, setFilterVersions] = useState<string[]>([]);
    const [iterationPage, setIterationPage] = useState(1);
    const [iterationPageSize, setIterationPageSize] = useState(10);
    type SortField = 'default' | 'name' | 'version' | 'productLine' | 'customers' | 'status' | 'owner' | 'timeline' | 'createdAt';
    type SortDirection = 'asc' | 'desc';
    /** default：先按状态类型固定顺序（进行中→未开始→…→已完成→已关闭），同状态内再按截止时间、创建时间倒序 */
    const [sortField, setSortField] = useState<SortField>('default');
    const [sortDirection, setSortDirection] = useState<SortDirection>('desc');
    const [publishDrawerOpen, setPublishDrawerOpen] = useState(false);
    const [publishIteration, setPublishIteration] = useState<ProductIteration | null>(null);
    const [deployDialogIteration, setDeployDialogIteration] = useState<ProductIteration | null>(null);
    const [progressModalData, setProgressModalData] = useState<{ deployments: DeploymentItem[]; monitorUrl: string; iterationId: string } | null>(null);
    const [showVersionFilter, setShowVersionFilter] = useState(false);
    const [showProductLineFilter, setShowProductLineFilter] = useState(false);
    const [showStatusFilter, setShowStatusFilter] = useState(false);
    const [showOwnerFilter, setShowOwnerFilter] = useState(false);
    const [showCustomerFilter, setShowCustomerFilter] = useState(false);
    const [showRoadmapVersionFilter, setShowRoadmapVersionFilter] = useState(false);
    const [showRoadmapProductLineFilter, setShowRoadmapProductLineFilter] = useState(false);
    const [showRoadmapStatusFilter, setShowRoadmapStatusFilter] = useState(false);
    const [showRoadmapPriorityFilter, setShowRoadmapPriorityFilter] = useState(false);
    const [filterRoadmapVersions, setFilterRoadmapVersions] = useState<string[]>([]);
    const [filterRoadmapProductLines, setFilterRoadmapProductLines] = useState<string[]>([]);
    const [filterRoadmapStatuses, setFilterRoadmapStatuses] = useState<string[]>([]);
    const [filterRoadmapPriorities, setFilterRoadmapPriorities] = useState<string[]>([]);
    const [roadmapTimelineSortDir, setRoadmapTimelineSortDir] = useState<'asc' | 'desc' | null>(null);
    const [filterOwnerKeys, setFilterOwnerKeys] = useState<string[]>([]);
    const [visibleIterationColumns, setVisibleIterationColumns] = useState<Record<IterationListColumnId, boolean>>(() => {
        try {
            const raw = localStorage.getItem(ITERATION_LIST_VISIBLE_COLS_KEY);
            if (raw) {
                const parsed = JSON.parse(raw) as unknown;
                if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                    const rec = parsed as Record<string, boolean>;
                    const next = { ...DEFAULT_ITERATION_COLUMN_VISIBILITY };
                    (Object.keys(next) as IterationListColumnId[]).forEach((id) => {
                        if (typeof rec[id] === 'boolean') next[id] = rec[id];
                    });
                    return next;
                }
            }
        } catch { /* ignore */ }
        return { ...DEFAULT_ITERATION_COLUMN_VISIBILITY };
    });
    const [showIterationColumnsDropdown, setShowIterationColumnsDropdown] = useState(false);
    const [visibleRoadmapColumns, setVisibleRoadmapColumns] = useState<Record<RoadmapListColumnId, boolean>>(() => {
        try {
            const raw = localStorage.getItem(ROADMAP_LIST_VISIBLE_COLS_KEY);
            if (raw) {
                const parsed = JSON.parse(raw) as unknown;
                if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                    const rec = parsed as Record<string, boolean>;
                    const next = { ...DEFAULT_ROADMAP_COLUMN_VISIBILITY };
                    (Object.keys(next) as RoadmapListColumnId[]).forEach((id) => {
                        if (typeof rec[id] === 'boolean') next[id] = rec[id];
                    });
                    return next;
                }
            }
        } catch { /* ignore */ }
        return { ...DEFAULT_ROADMAP_COLUMN_VISIBILITY };
    });
    const [roadmapColumnOrder, setRoadmapColumnOrder] = useState<RoadmapListColumnId[]>(() => {
        try {
            const raw = localStorage.getItem(ROADMAP_LIST_COLUMN_ORDER_KEY);
            if (raw) {
                const parsed = JSON.parse(raw) as unknown;
                if (!Array.isArray(parsed)) return [...DEFAULT_ROADMAP_COLUMN_ORDER];
                const valid = (parsed as unknown[]).filter((id): id is RoadmapListColumnId =>
                    typeof id === 'string' && ROADMAP_LIST_COLUMN_ROWS.some((r) => r.id === id));
                const missing = DEFAULT_ROADMAP_COLUMN_ORDER.filter((id) => !valid.includes(id));
                if (valid.length > 0) return [...valid, ...missing];
            }
        } catch { /* ignore */ }
        return [...DEFAULT_ROADMAP_COLUMN_ORDER];
    });
    const [showRoadmapColumnsDropdown, setShowRoadmapColumnsDropdown] = useState(false);
    const [draggedRoadmapColumnId, setDraggedRoadmapColumnId] = useState<RoadmapListColumnId | null>(null);
    const [hoveredIterationColumnId, setHoveredIterationColumnId] = useState<IterationListColumnId | null>(null);
    const [iterationColumnWidths, setIterationColumnWidths] = useState<Record<string, number>>(() => {
        try {
            const raw = localStorage.getItem(ITERATION_LIST_COLUMN_WIDTHS_KEY);
            if (raw) {
                const parsed = JSON.parse(raw) as unknown;
                if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                    return { ...DEFAULT_ITERATION_COL_WIDTHS, ...(parsed as Record<string, number>) };
                }
            }
        } catch { /* ignore */ }
        return { ...DEFAULT_ITERATION_COL_WIDTHS };
    });
    const iterationResizeRef = useRef<{ colId: string; startX: number; startWidth: number } | null>(null);

    const getIterationColWidth = useCallback(
        (colId: IterationListColumnId) => {
            const layout = ITERATION_COLUMN_LAYOUT[colId];
            if (!layout) return 160;
            const stored = iterationColumnWidths[colId] ?? layout.defaultWidth;
            return Math.max(stored, layout.minWidth);
        },
        [iterationColumnWidths]
    );

    useEffect(() => {
        const onMouseMove = (e: MouseEvent) => {
            if (!iterationResizeRef.current) return;
            const { colId, startX, startWidth } = iterationResizeRef.current;
            const layout = ITERATION_COLUMN_LAYOUT[colId as IterationListColumnId];
            if (!layout) return;
            const delta = e.clientX - startX;
            const newWidth = Math.max(layout.minWidth, startWidth + delta);
            setIterationColumnWidths((prev) => ({ ...prev, [colId]: newWidth }));
        };
        const onMouseUp = () => {
            if (iterationResizeRef.current) {
                iterationResizeRef.current = null;
                document.body.style.cursor = '';
                document.body.style.userSelect = '';
                setIterationColumnWidths((prev) => {
                    try {
                        localStorage.setItem(ITERATION_LIST_COLUMN_WIDTHS_KEY, JSON.stringify(prev));
                    } catch { /* ignore */ }
                    return prev;
                });
            }
        };
        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);
        return () => {
            window.removeEventListener('mousemove', onMouseMove);
            window.removeEventListener('mouseup', onMouseUp);
        };
    }, []);

    const onIterationResizeStart = useCallback(
        (colId: IterationListColumnId, e: React.MouseEvent) => {
            e.preventDefault();
            e.stopPropagation();
            iterationResizeRef.current = { colId, startX: e.clientX, startWidth: getIterationColWidth(colId) };
            document.body.style.cursor = 'col-resize';
            document.body.style.userSelect = 'none';
        },
        [getIterationColWidth]
    );

    const [iterationColumnOrder, setIterationColumnOrder] = useState<IterationListColumnId[]>(() => {
        try {
            const raw = localStorage.getItem(ITERATION_LIST_COLUMN_ORDER_KEY);
            if (raw) {
                const parsed = JSON.parse(raw) as unknown;
                if (!Array.isArray(parsed)) return [...DEFAULT_ITERATION_COLUMN_ORDER];
                const valid = (parsed as unknown[]).filter((id): id is IterationListColumnId =>
                    typeof id === 'string' && ITERATION_LIST_COLUMN_ROWS.some((r) => r.id === id));
                const missing = DEFAULT_ITERATION_COLUMN_ORDER.filter((id) => !valid.includes(id));
                if (valid.length > 0) {
                    const merged = insertCustomersAfterProductLine([...valid, ...missing]);
                    return merged;
                }
            }
        } catch { /* ignore */ }
        return [...DEFAULT_ITERATION_COLUMN_ORDER];
    });
    const [draggedIterationColumnId, setDraggedIterationColumnId] = useState<IterationListColumnId | null>(null);
    const [isIterationDrawerOpen, setIsIterationDrawerOpen] = useState(false);
    const [editingIteration, setEditingIteration] = useState<ProductIteration | null>(null);
    const [isCreateRoadmapDrawerOpen, setIsCreateRoadmapDrawerOpen] = useState(false);
    const [iterationDetailReloadToken, setIterationDetailReloadToken] = useState(0);
    const [notifyConfirmTarget, setNotifyConfirmTarget] = useState<ProductIteration | null>(null);
    const [sendingNotification, setSendingNotification] = useState(false);
    const iterationId = searchParams.get('iterationId');
    const releaseDetailMatch = useMemo(() => {
        const match = location.pathname.match(/^\/product\/release\/([^/?#]+)/);
        return match ? match[1] : null;
    }, [location.pathname]);
    const isReleaseDetailPage = !!releaseDetailMatch;

    const detailRoadmapId = useMemo(() => {
        const match = location.pathname.match(/^\/product\/([^/?#]+)$/);
        return match ? match[1] : null;
    }, [location.pathname]);
    const isDetailPage = !!detailRoadmapId;
    const isNewRoadmapPage = detailRoadmapId === 'new';

    // Helper function to strip HTML tags
    const stripHtml = (html: string) => {
        const tmp = document.createElement('DIV');
        tmp.innerHTML = html;
        return tmp.textContent || tmp.innerText || '';
    };

    const mapDirectoryCustomersToCustomers = (rows: any[]): Customer[] =>
        rows.map((c) => ({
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
        }));

    useEffect(() => {
        if (activeTab !== 'ROADMAP' || isDetailPage) {
            return;
        }
        if (roadmapsListLoadedRef.current) {
            return;
        }
        let mounted = true;
        const loadData = async () => {
            try {
                setLoading(true);
                const fetchedRoadmaps = await api.getProductRoadmaps();
                if (mounted) {
                    setRoadmaps(fetchedRoadmaps);
                    roadmapsListLoadedRef.current = true;
                }
            } catch (err) {
                console.error('Failed to load roadmap data', err);
                if (mounted) showNotification(t('roadmap.list.loadError'), 'error');
            } finally {
                if (mounted) setLoading(false);
            }
        };
        void loadData();
        return () => { mounted = false; };
    }, [activeTab, isDetailPage, showNotification, t]);

    useEffect(() => {
        if (activeTab !== 'ROADMAP' || listTab !== 'CALENDAR') return;
        let mounted = true;
        api.getAllIterations()
            .then((data) => { if (mounted) setCalendarIterations(Array.isArray(data) ? data : []); })
            .catch((err) => { console.error('Failed to load iterations for calendar', err); });
        return () => { mounted = false; };
    }, [activeTab, listTab]);

    useEffect(() => {
        let cancelled = false;
        const loadMembersIfNeeded = async () => {
            if (!(activeTab === 'ROADMAP' && (isDetailPage || isCreateRoadmapDrawerOpen))) return;
            if (membersLoaded) return;
            try {
                setIsMembersLoading(true);
                const directoryMembers = await api.getCustomerDirectoryMembers();
                if (cancelled) return;
                setMembers(mapDirectoryMembersToSalesMembers(directoryMembers || []));
                setMembersLoaded(true);
            } catch (err) {
                console.error('Failed to load roadmap member directory', err);
                if (!cancelled) showNotification(t('roadmap.list.loadError'), 'error');
            } finally {
                setIsMembersLoading(false);
            }
        };
        void loadMembersIfNeeded();
        return () => { cancelled = true; };
    }, [activeTab, isDetailPage, isCreateRoadmapDrawerOpen, membersLoaded]);

    useEffect(() => {
        if (isDetailPage && activeTab !== 'ROADMAP' && allowedRoadmapTabs.includes('ROADMAP')) {
            setActiveTab('ROADMAP');
        }
    }, [allowedRoadmapTabs, isDetailPage, activeTab]);

    const handleAddNew = () => {
        setIsCreateRoadmapDrawerOpen(true);
    };

    const handleRowClick = (roadmap: ProductRoadmap) => {
        navigate(`/product/${roadmap.id}?tab=ROADMAP`);
    };

    const handleDeleteRoadmap = async (id: string) => {
        try {
            await api.deleteProductRoadmap(id);
            setRoadmaps(prev => prev.filter(p => p.id !== id));
            navigate('/product?tab=ROADMAP');
            showNotification(t('roadmap.message.deleteSuccess'), 'success');
        } catch (e: any) {
            console.error(e);
            showNotification(t('roadmap.message.error'), 'error');
        }
    };

    const handleSave = async (roadmapData: Partial<ProductRoadmap>) => {
        setIsSaving(true);
        try {
            if (roadmapData.id) {
                const updated = await api.updateProductRoadmap(roadmapData as ProductRoadmap);
                reportUsage('PRODUCT_ROADMAP', 'edit');
                setRoadmaps(prev => prev.map(p => p.id === updated.id ? updated : p));
                showNotification(t('roadmap.message.updateSuccess'), 'success');
            } else {
                const created = await api.createProductRoadmap(roadmapData as ProductRoadmap);
                reportUsage('PRODUCT_ROADMAP', 'create');
                setRoadmaps(prev => [created, ...prev]);
                showNotification(t('roadmap.message.createSuccess'), 'success');
            }
            navigate('/product?tab=ROADMAP');
            setIsCreateRoadmapDrawerOpen(false);
        } catch (e) {
            console.error(e);
            showNotification(t('roadmap.message.error'), 'error');
        } finally {
            setIsSaving(false);
        }
    };

    const filteredRoadmaps = useMemo(() => {
        let list = roadmaps;

        if (searchTerm.trim()) {
            const lowerSearch = searchTerm.toLowerCase();
            list = list.filter((r) => {
                if (String(r.name ?? '').toLowerCase().includes(lowerSearch)) return true;
                if (r.description) {
                    const plainDescription = stripHtml(String(r.description)).toLowerCase();
                    if (plainDescription.includes(lowerSearch)) return true;
                }
                if (Array.isArray(r.tags) && r.tags.some((tag) => String(tag).toLowerCase().includes(lowerSearch))) return true;
                if (String(r.productLineName ?? '').toLowerCase().includes(lowerSearch)) return true;
                return false;
            });
        }

        if (filterRoadmapVersions.length > 0) {
            list = list.filter((r) => {
                const key = String(r.version ?? '').trim() || '__empty__';
                return filterRoadmapVersions.includes(key);
            });
        }

        if (filterRoadmapProductLines.length > 0) {
            list = list.filter((r) => filterRoadmapProductLines.includes(getRoadmapProductLineFilterKey(r)));
        }

        if (filterRoadmapStatuses.length > 0) {
            list = list.filter((r) => filterRoadmapStatuses.includes(r.status));
        }

        if (filterRoadmapPriorities.length > 0) {
            list = list.filter((r) => filterRoadmapPriorities.includes(r.priority));
        }

        return list;
    }, [roadmaps, searchTerm, filterRoadmapVersions, filterRoadmapProductLines, filterRoadmapStatuses, filterRoadmapPriorities]);

    const sortedRoadmapsForList = useMemo(() => {
        if (roadmapTimelineSortDir === null) return filteredRoadmaps;
        const arr = [...filteredRoadmaps];
        arr.sort((a, b) => {
            const cmp = compareRoadmapTimeline(a, b);
            return roadmapTimelineSortDir === 'asc' ? cmp : -cmp;
        });
        return arr;
    }, [filteredRoadmaps, roadmapTimelineSortDir]);

    const availableRoadmapVersionFilterOptions = useMemo(() => {
        const vs = new Set<string>();
        roadmaps.forEach((r) => {
            const v = String(r.version ?? '').trim();
            if (v) vs.add(v);
            else vs.add('__empty__');
        });
        const sorted = Array.from(vs)
            .filter((k) => k !== '__empty__')
            .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
        const opts: { key: string; label: string }[] = [];
        if (vs.has('__empty__')) {
            opts.push({ key: '__empty__', label: t('roadmap.common.emptyValue') });
        }
        sorted.forEach((v) => opts.push({ key: v, label: v }));
        return opts;
    }, [roadmaps, t]);

    const roadmapStatusFilterOptions = useMemo(
        () =>
            ALL_ROADMAP_STATUSES.map((s) => ({
                key: s,
                label: roadmapStatusLabel(s, t)
            })),
        [t]
    );

    const roadmapPriorityFilterOptions = useMemo(
        () =>
            ALL_ROADMAP_PRIORITIES.map((p) => ({
                key: p,
                label: roadmapPriorityLabel(p, t)
            })),
        [t]
    );

    const availableRoadmapProductLineFilterOptions = useMemo(() => {
        const labelByKey = new globalThis.Map<string, string>();
        roadmaps.forEach((r) => {
            const k = getRoadmapProductLineFilterKey(r);
            if (!labelByKey.has(k)) {
                if (k === '__empty__') {
                    labelByKey.set(k, t('roadmap.common.emptyValue'));
                } else if (String(r.productLineId ?? '').trim() === k) {
                    labelByKey.set(k, String(r.productLineName ?? '').trim() || k);
                } else {
                    labelByKey.set(k, String(r.productLineName ?? '').trim() || k.replace(/^__n__/, '') || k);
                }
            }
        });
        const keys = Array.from(labelByKey.keys());
        keys.sort((a, b) =>
            (labelByKey.get(a) || '').localeCompare(labelByKey.get(b) || '', undefined, { sensitivity: 'base' })
        );
        return keys.map((key) => ({ key, label: labelByKey.get(key)! }));
    }, [roadmaps, t]);

    const iterationTotalPages = Math.max(1, iterationServerTotalPages);
    const iterationTotalItems = iterationListTotal;

    const availableVersions = useMemo(() => {
        const meta = iterationFilterMeta;
        const sorted = [...(meta?.versions || [])].sort((a, b) =>
            b.localeCompare(a, undefined, { numeric: true })
        );
        const out: string[] = [];
        if (meta?.hasEmptyVersion) {
            out.push('__empty__');
        }
        out.push(...sorted);
        return out;
    }, [iterationFilterMeta]);

    const iterationStatusQuickChips: FilterChipItem[] = useMemo(
        () => [
            { id: 'all', label: t('common.all') },
            { id: 'open', label: t('iteration.quickFilter.open') },
            ...ALL_ITERATION_STATUSES.map((s) => ({
                id: s,
                label: t(`iteration.status.${s.charAt(0).toLowerCase() + s.slice(1)}`)
            }))
        ],
        [t]
    );

    const activeIterationQuickChip = useMemo(() => {
        const fs = filterStatuses;
        if (fs.length === 0) return 'all';
        const sa = [...INCOMPLETE_ITERATION_STATUSES].sort().join('\0');
        const sf = [...fs].sort().join('\0');
        if (sa === sf) return 'open';
        if (fs.length === 1) return fs[0];
        return '__custom__';
    }, [filterStatuses]);

    const handleIterationStatusQuickChange = (chipId: string) => {
        if (chipId === 'all') setFilterStatuses([]);
        else if (chipId === 'open') setFilterStatuses([...INCOMPLETE_ITERATION_STATUSES]);
        else setFilterStatuses([chipId]);
    };

    const handleSort = (field: SortField) => {
        if (sortField === field) {
            setSortDirection(prev => prev === 'asc' ? 'desc' : 'asc');
        } else {
            setSortField(field);
            setSortDirection(field === 'createdAt' ? 'desc' : 'asc');
        }
    };
    const closeAllFilterDropdowns = () => {
        setShowVersionFilter(false);
        setShowProductLineFilter(false);
        setShowCustomerFilter(false);
        setShowStatusFilter(false);
        setShowOwnerFilter(false);
        setShowRoadmapVersionFilter(false);
        setShowRoadmapProductLineFilter(false);
        setShowRoadmapStatusFilter(false);
        setShowRoadmapPriorityFilter(false);
    };

    const closeIterationColumnFiltersOnly = () => {
        setShowVersionFilter(false);
        setShowProductLineFilter(false);
        setShowCustomerFilter(false);
        setShowStatusFilter(false);
        setShowOwnerFilter(false);
    };

    const closeRoadmapColumnFiltersOnly = () => {
        setShowRoadmapVersionFilter(false);
        setShowRoadmapProductLineFilter(false);
        setShowRoadmapStatusFilter(false);
        setShowRoadmapPriorityFilter(false);
    };

    const handleRoadmapTimelineSortClick = () => {
        setRoadmapTimelineSortDir((prev) => {
            if (prev === null) return 'asc';
            return prev === 'asc' ? 'desc' : 'asc';
        });
    };
    useEffect(() => {
        try {
            localStorage.setItem(ITERATION_LIST_VISIBLE_COLS_KEY, JSON.stringify(visibleIterationColumns));
        } catch { /* ignore */ }
    }, [visibleIterationColumns]);

    useEffect(() => {
        try {
            localStorage.setItem(ITERATION_LIST_COLUMN_ORDER_KEY, JSON.stringify(iterationColumnOrder));
        } catch { /* ignore */ }
    }, [iterationColumnOrder]);

    useEffect(() => {
        try {
            localStorage.setItem(ROADMAP_LIST_VISIBLE_COLS_KEY, JSON.stringify(visibleRoadmapColumns));
        } catch { /* ignore */ }
    }, [visibleRoadmapColumns]);

    useEffect(() => {
        try {
            localStorage.setItem(ROADMAP_LIST_COLUMN_ORDER_KEY, JSON.stringify(roadmapColumnOrder));
        } catch { /* ignore */ }
    }, [roadmapColumnOrder]);

    useEffect(() => {
        const handleDocClick = (e: MouseEvent) => {
            const el = e.target as HTMLElement;
            if (!el.closest('.filter-dropdown') && !el.closest('.filter-button')) {
                closeAllFilterDropdowns();
            }
            if (!el.closest('.iteration-columns-dropdown')) {
                setShowIterationColumnsDropdown(false);
            }
            if (!el.closest('.roadmap-columns-dropdown')) {
                setShowRoadmapColumnsDropdown(false);
            }
        };
        document.addEventListener('mousedown', handleDocClick);
        return () => document.removeEventListener('mousedown', handleDocClick);
    }, []);

    const availableIterationOwnerOptions = useMemo(() => {
        const names = [...(iterationFilterMeta?.ownerNames || [])].sort((a, b) => a.localeCompare(b));
        const opts = names.map((n) => ({ key: n, label: n }));
        if (iterationFilterMeta?.hasUnassignedOwner) {
            opts.unshift({ key: '__empty__', label: t('iteration.filter.ownerUnassigned') });
        }
        return opts;
    }, [iterationFilterMeta, t]);

    const availableIterationCustomerFilterOptions = useMemo(() => {
        const ids = [...(iterationFilterMeta?.customerIds || [])].sort((a, b) => a.localeCompare(b));
        return ids.map((id) => {
            const c = iterationCustomers.find((x) => String(x.id) === id);
            const label = String(c?.shortName ?? c?.companyName ?? id ?? '').trim() || String(id);
            return { key: id, label };
        });
    }, [iterationFilterMeta, iterationCustomers]);

    const allIterationColumnsVisible = ITERATION_LIST_COLUMN_ROWS.every((row) => row.required || visibleIterationColumns[row.id] !== false);

    const setIterationColumnVisible = (id: IterationListColumnId, vis: boolean) => {
        setVisibleIterationColumns((prev) => ({ ...prev, [id]: vis }));
    };

    const toggleAllIterationColumns = (checked: boolean) => {
        setVisibleIterationColumns(
            ITERATION_LIST_COLUMN_ROWS.reduce(
                (acc, row) => ({ ...acc, [row.id]: row.required ? true : checked }),
                {} as Record<IterationListColumnId, boolean>
            )
        );
    };

    const resetIterationColumnSettings = () => {
        setVisibleIterationColumns({ ...DEFAULT_ITERATION_COLUMN_VISIBILITY });
        setIterationColumnWidths({ ...DEFAULT_ITERATION_COL_WIDTHS });
        setIterationColumnOrder([...DEFAULT_ITERATION_COLUMN_ORDER]);
        setDraggedIterationColumnId(null);
        setShowIterationColumnsDropdown(false);
        try {
            localStorage.setItem(ITERATION_LIST_COLUMN_WIDTHS_KEY, JSON.stringify(DEFAULT_ITERATION_COL_WIDTHS));
            localStorage.setItem(ITERATION_LIST_COLUMN_ORDER_KEY, JSON.stringify(DEFAULT_ITERATION_COLUMN_ORDER));
        } catch { /* ignore */ }
    };

    const allRoadmapColumnsVisible = ROADMAP_LIST_COLUMN_ROWS.every(
        (row) => row.required || visibleRoadmapColumns[row.id] !== false
    );

    const setRoadmapColumnVisible = (id: RoadmapListColumnId, vis: boolean) => {
        setVisibleRoadmapColumns((prev) => ({ ...prev, [id]: vis }));
    };

    const toggleAllRoadmapColumns = (checked: boolean) => {
        setVisibleRoadmapColumns(
            ROADMAP_LIST_COLUMN_ROWS.reduce(
                (acc, row) => ({ ...acc, [row.id]: row.required ? true : checked }),
                {} as Record<RoadmapListColumnId, boolean>
            )
        );
    };

    const resetRoadmapColumnSettings = () => {
        setVisibleRoadmapColumns({ ...DEFAULT_ROADMAP_COLUMN_VISIBILITY });
        setRoadmapColumnOrder([...DEFAULT_ROADMAP_COLUMN_ORDER]);
        setDraggedRoadmapColumnId(null);
        setShowRoadmapColumnsDropdown(false);
        try {
            localStorage.setItem(ROADMAP_LIST_COLUMN_ORDER_KEY, JSON.stringify(DEFAULT_ROADMAP_COLUMN_ORDER));
            localStorage.setItem(ROADMAP_LIST_VISIBLE_COLS_KEY, JSON.stringify(DEFAULT_ROADMAP_COLUMN_VISIBILITY));
        } catch { /* ignore */ }
    };

    const orderedVisibleRoadmapColumns = useMemo(
        () =>
            roadmapColumnOrder.filter((id) => {
                const row = ROADMAP_LIST_COLUMN_ROWS.find((r) => r.id === id);
                return row?.required || visibleRoadmapColumns[id] !== false;
            }),
        [roadmapColumnOrder, visibleRoadmapColumns]
    );

    const visibleRoadmapColumnCount = orderedVisibleRoadmapColumns.length;

    const handleRoadmapColumnDragStart = (id: RoadmapListColumnId) => {
        setDraggedRoadmapColumnId(id);
    };
    const handleRoadmapColumnDragOver = (e: React.DragEvent) => {
        e.preventDefault();
    };
    const handleRoadmapColumnDrop = (targetId: RoadmapListColumnId) => {
        if (!draggedRoadmapColumnId || draggedRoadmapColumnId === targetId) {
            setDraggedRoadmapColumnId(null);
            return;
        }
        const dragId = draggedRoadmapColumnId;
        setRoadmapColumnOrder((prev) => {
            const fromIdx = prev.indexOf(dragId);
            const toIdx = prev.indexOf(targetId);
            if (fromIdx < 0 || toIdx < 0) return prev;
            const next = [...prev];
            next.splice(fromIdx, 1);
            next.splice(toIdx, 0, dragId);
            return next;
        });
        setDraggedRoadmapColumnId(null);
    };

    const orderedVisibleIterationColumns = useMemo(
        () =>
            iterationColumnOrder.filter((id) => {
                const row = ITERATION_LIST_COLUMN_ROWS.find((r) => r.id === id);
                return row?.required || visibleIterationColumns[id] !== false;
            }),
        [iterationColumnOrder, visibleIterationColumns]
    );

    const iterationTableTotalWidth = useMemo(
        () => orderedVisibleIterationColumns.reduce((sum, id) => sum + getIterationColWidth(id), 0),
        [orderedVisibleIterationColumns, getIterationColWidth]
    );

    const visibleIterationColumnCount = orderedVisibleIterationColumns.length;

    const handleIterationColumnDragStart = (id: IterationListColumnId) => {
        setDraggedIterationColumnId(id);
    };
    const handleIterationColumnDragOver = (e: React.DragEvent) => {
        e.preventDefault();
    };
    const handleIterationColumnDrop = (targetId: IterationListColumnId) => {
        if (!draggedIterationColumnId || draggedIterationColumnId === targetId) {
            setDraggedIterationColumnId(null);
            return;
        }
        const fromIdx = iterationColumnOrder.indexOf(draggedIterationColumnId);
        const toIdx = iterationColumnOrder.indexOf(targetId);
        if (fromIdx < 0 || toIdx < 0) {
            setDraggedIterationColumnId(null);
            return;
        }
        const next = [...iterationColumnOrder];
        next.splice(fromIdx, 1);
        next.splice(toIdx, 0, draggedIterationColumnId);
        setIterationColumnOrder(insertCustomersAfterProductLine(next));
        setDraggedIterationColumnId(null);
    };
    useEffect(() => {
        if (iterationPage > iterationTotalPages) {
            setIterationPage(iterationTotalPages);
            return;
        }
        if (iterationPage < 1) {
            setIterationPage(1);
        }
    }, [iterationPage, iterationTotalPages]);

    useEffect(() => {
        setIterationPage(1);
    }, [iterationPageSize, searchTerm, filterStatuses, filterProductLineIds, filterCustomerIds, filterVersions, filterOwnerKeys, sortField, sortDirection]);

    const iterThPad = 'px-6 py-4';
    const iterTdPad = 'px-6 py-4';

    const renderIterationThResize = (colId: IterationListColumnId) => (
        <div
            className={`absolute right-0 top-[30%] h-[40%] w-[6px] cursor-col-resize z-20 transition-opacity duration-200 ${hoveredIterationColumnId === colId ? 'opacity-100' : 'opacity-0'}`}
            onMouseDown={(e) => onIterationResizeStart(colId, e)}
            role="presentation"
            aria-hidden
        >
            <div className="absolute right-0 top-0 h-full w-px bg-[#e8e8e8]" />
        </div>
    );

    const selectedRoadmap = useMemo(() => {
        if (!detailRoadmapId || detailRoadmapId === 'new') return null;
        return roadmaps.find(r => r.id === detailRoadmapId) || null;
    }, [detailRoadmapId, roadmaps]);

    const refreshIterationFilterMeta = useCallback(async () => {
        try {
            const meta = await api.getProductIterationFilterMeta();
            setIterationFilterMeta(meta);
        } catch (e) {
            console.error('Failed to load iteration filter meta', e);
        }
    }, []);

    const loadIterationsData = useCallback(async () => {
        if (activeTab !== 'ITERATIONS') {
            return;
        }
        try {
            setLoadingIterations(true);
            if (!productLinesForIterationsLoadedRef.current) {
                const productLines = await api.getProductLinesDirectory();
                setIterationProductLines(Array.isArray(productLines) ? productLines : []);
                productLinesForIterationsLoadedRef.current = true;
            }
            const res = await api.getProductIterationsPage({
                page: iterationPage,
                limit: iterationPageSize,
                q: searchTerm.trim() || undefined,
                statuses: filterStatuses.length > 0 ? filterStatuses : undefined,
                productLineIds: filterProductLineIds.length > 0 ? filterProductLineIds : undefined,
                versions: filterVersions.length > 0 ? filterVersions : undefined,
                ownerKeys: filterOwnerKeys.length > 0 ? filterOwnerKeys : undefined,
                customerIds: filterCustomerIds.length > 0 ? filterCustomerIds : undefined,
                sortField,
                sortDir: sortDirection,
            });
            const list = Array.isArray(res?.data) ? res.data : [];
            setIterations(list);
            const pagination = res?.pagination;
            setIterationListTotal(Number(pagination?.total ?? list.length));
            setIterationServerTotalPages(Math.max(1, Number(pagination?.totalPages ?? 1)));

            const iterationIds = list.map((i) => i.id).filter(Boolean);
            const customerIdSet = new Set<string>();
            list.forEach((it) => {
                (it.customerIds || []).forEach((id) => {
                    if (id != null && String(id).trim()) customerIdSet.add(String(id));
                });
            });
            if (iterationIds.length > 0) {
                try {
                    const tasks = await api.getRDTasks({ view: 'sales_project_detail', iterationIds });
                    const map: Record<string, Set<string>> = {};
                    for (const task of tasks || []) {
                        const iid = task.iterationId != null ? String(task.iterationId) : '';
                        if (!iid) continue;
                        if (!map[iid]) map[iid] = new Set();
                        const cids = task.customerIds;
                        if (Array.isArray(cids)) {
                            cids.forEach((cid: string | number) => {
                                if (cid != null && String(cid).trim()) map[iid].add(String(cid));
                            });
                        }
                    }
                    setTaskCustomerIdsByIterationId(
                        Object.fromEntries(Object.entries(map).map(([k, v]) => [k, [...v]]))
                    );
                    iterationIds.forEach((iid) => {
                        (map[iid] ? [...map[iid]] : []).forEach((cid) => customerIdSet.add(cid));
                    });
                } catch (e) {
                    console.error('Failed to load task customers for iterations', e);
                    setTaskCustomerIdsByIterationId({});
                }
            } else {
                setTaskCustomerIdsByIterationId({});
            }

            const customerIdsArr = Array.from(customerIdSet);
            if (customerIdsArr.length > 0) {
                const fetched = await api.getCustomerDirectory(customerIdsArr);
                const mapped = Array.isArray(fetched) ? mapDirectoryCustomersToCustomers(fetched) : [];
                setIterationCustomers((prev) => {
                    const byId = new globalThis.Map<string, Customer>(prev.map((c) => [String(c.id), c]));
                    mapped.forEach((c) => byId.set(String(c.id), c));
                    return Array.from(byId.values());
                });
            }
        } catch (err) {
            console.error('Failed to load iterations data', err);
            showNotification(t('iteration.message.loadFailed'), 'error');
        } finally {
            setLoadingIterations(false);
        }
    }, [
        activeTab,
        iterationPage,
        iterationPageSize,
        searchTerm,
        filterStatuses,
        filterProductLineIds,
        filterCustomerIds,
        filterVersions,
        filterOwnerKeys,
        sortField,
        sortDirection,
        showNotification,
        t,
    ]);

    useEffect(() => {
        if (activeTab !== 'ITERATIONS') {
            return;
        }
        if (iterationFilterMetaRequestedRef.current) {
            return;
        }
        iterationFilterMetaRequestedRef.current = true;
        let cancelled = false;
        void api
            .getProductIterationFilterMeta()
            .then((meta) => {
                if (!cancelled) setIterationFilterMeta(meta);
            })
            .catch((err) => {
                console.error('Failed to load iteration filter meta', err);
            });
        return () => {
            cancelled = true;
        };
    }, [activeTab]);

    useEffect(() => {
        if (activeTab !== 'ITERATIONS') {
            return;
        }
        void loadIterationsData();
    }, [activeTab, loadIterationsData]);

    const handleAddIteration = () => {
        void ensureIterationDrawerCustomersLoaded();
        setEditingIteration(null);
        setIsIterationDrawerOpen(true);
    };

    const handleEditIteration = (iteration: ProductIteration) => {
        void ensureIterationDrawerCustomersLoaded();
        setEditingIteration(iteration);
        setIsIterationDrawerOpen(true);
    };

    const handleOpenIterationDetail = (iteration: ProductIteration) => {
        setSearchParams((prev) => {
            const next = new URLSearchParams(prev);
            next.set('tab', 'ITERATIONS');
            next.set('view', 'LIST');
            next.set('iterationId', iteration.id);
            return next;
        }, { replace: true });
    };

    const handleCloseIterationDetail = () => {
        setSearchParams((prev) => {
            const next = new URLSearchParams(prev);
            next.delete('iterationId');
            return next;
        }, { replace: true });
    };

    const handleCloseIterationDrawer = () => {
        setIsIterationDrawerOpen(false);
        setEditingIteration(null);
    };

    const ensureIterationDrawerCustomersLoaded = useCallback(async () => {
        if (iterationDrawerCustomersLoadingRef.current) return;
        iterationDrawerCustomersLoadingRef.current = true;
        try {
            const fetched = await api.getCustomerDirectory();
            const mapped = Array.isArray(fetched) ? mapDirectoryCustomersToCustomers(fetched) : [];
            if (mapped.length > 0) {
                setIterationCustomers((prev) => {
                    const byId = new globalThis.Map<string, Customer>(prev.map((c) => [String(c.id), c]));
                    mapped.forEach((c) => byId.set(String(c.id), c));
                    return Array.from(byId.values());
                });
            }
        } catch (err) {
            console.error('Failed to load customers for iteration drawer', err);
        } finally {
            iterationDrawerCustomersLoadingRef.current = false;
        }
    }, []);

    const handleSaveIteration = async (data: Partial<ProductIteration>) => {
        try {
            if (editingIteration) {
                await api.updateIteration({ ...data, id: editingIteration.id });
                reportUsage('PRODUCT_ROADMAP', 'edit');
                showNotification(t('iteration.message.updated'), 'success');
            } else {
                await api.createIteration(data);
                reportUsage('PRODUCT_ROADMAP', 'create');
                showNotification(t('iteration.message.created'), 'success');
            }
            handleCloseIterationDrawer();
            setIterationDetailReloadToken(v => v + 1);
            await loadIterationsData();
            await refreshIterationFilterMeta();
        } catch (err) {
            console.error('Failed to save iteration', err);
            showNotification(t('iteration.message.saveFailed'), 'error');
            throw err;
        }
    };

    const handleDeleteIteration = async (id: string) => {
        try {
            await api.deleteIteration(id);
            showNotification(t('iteration.message.deleted'), 'success');
            handleCloseIterationDrawer();
            handleCloseIterationDetail();
            await loadIterationsData();
            await refreshIterationFilterMeta();
        } catch (err) {
            console.error('Failed to delete iteration', err);
            showNotification(t('iteration.message.deleteFailed') || 'Failed to delete iteration', 'error');
            throw err;
        }
    };

    const handleIterationStatusChange = async (iteration: ProductIteration, targetStatus: string) => {
        try {
            await api.updateIteration({ ...iteration, status: targetStatus as ProductIteration['status'] });
            showNotification(t('iteration.status.changeSuccess') || '状态更新成功', 'success');
            await loadIterationsData();
        } catch (e) {
            console.error('Failed to update iteration status:', e);
            showNotification(t('iteration.status.changeFailed') || '状态更新失败', 'error');
        }
    };

    const handleIterationAction = (iteration: ProductIteration, action: IterationAction) => {
        if (action === 'publish') {
            setPublishIteration(iteration);
            setPublishDrawerOpen(true);
        } else if (action === 'deploy') {
            setDeployDialogIteration(iteration);
        } else {
            const actions = getAvailableActions(iteration.status);
            const def = actions.find(a => a.action === action);
            if (def?.targetStatus) {
                handleIterationStatusChange(iteration, def.targetStatus);
            }
        }
    };

    const handlePublishComplete = async () => {
        setPublishDrawerOpen(false);
        setPublishIteration(null);
        await loadIterationsData();
    };

    const handleSendNotification = async () => {
        if (!notifyConfirmTarget || sendingNotification) return;
        const targetId = notifyConfirmTarget.id;
        setNotifyConfirmTarget(null);
        try {
            setSendingNotification(true);
            await api.sendIterationNotification(targetId);
            setIterations(prev => prev.map(it =>
                it.id === targetId ? { ...it, notificationSentAt: new Date().toISOString() } : it
            ));
            showNotification(t('roadmap.release.notificationSuccess') || '通知邮件已发送', 'success');
        } catch (err: any) {
            if (err?.status === 409) {
                setIterations(prev => prev.map(it =>
                    it.id === targetId ? { ...it, notificationSentAt: new Date().toISOString() } : it
                ));
            }
            showNotification(t('roadmap.release.notificationError') || '发送通知邮件失败，请稍后重试', 'error');
        } finally {
            setSendingNotification(false);
        }
    };

    const getStatusBadge = (status: string) => {
        const normalizedStatus = (status || '').replace(/_/g, ' ');
        let colorClass = "bg-gray-100 text-gray-700";
        let label = normalizedStatus;

        switch (normalizedStatus) {
            case 'Completed':
                colorClass = "bg-green-100 text-green-700";
                label = t('roadmap.status.completed');
                break;
            case 'In Progress':
                colorClass = "bg-blue-100 text-blue-700";
                label = t('roadmap.status.inProgress');
                break;
            case 'Planning':
                colorClass = "bg-purple-100 text-purple-700";
                label = t('roadmap.status.planning');
                break;
            case 'On Hold':
                colorClass = "bg-amber-100 text-amber-700";
                label = t('roadmap.status.onHold');
                break;
            case 'Cancelled':
                colorClass = "bg-red-100 text-red-700";
                label = t('roadmap.status.cancelled');
                break;
        }
        return (
            <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${colorClass}`}>
                {label}
            </span>
        );
    };

    const getPriorityBadge = (priority: string) => {
        let colorClass = "bg-gray-100 text-gray-700";
        let label = priority;

        switch (priority) {
            case 'Critical':
                colorClass = "bg-red-100 text-red-700 border border-red-300";
                label = t('roadmap.priority.critical');
                break;
            case 'High':
                colorClass = "bg-orange-100 text-orange-700";
                label = t('roadmap.priority.high');
                break;
            case 'Medium':
                colorClass = "bg-blue-100 text-blue-700";
                label = t('roadmap.priority.medium');
                break;
            case 'Low':
                colorClass = "bg-gray-100 text-gray-700";
                label = t('roadmap.priority.low');
                break;
        }
        return <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold ${colorClass}`}>{label}</span>;
    };

    const renderRoadmapListTh = (colId: RoadmapListColumnId): React.ReactNode => {
        switch (colId) {
            case 'name':
                return (
                    <th key={colId} className="px-6 py-4 font-medium min-w-0 w-[18%]">
                        {t('roadmap.table.name')}
                    </th>
                );
            case 'version':
                return (
                    <th key={colId} className="px-6 py-4 font-medium min-w-0 w-[8%] overflow-visible">
                        <div className="flex items-center gap-1 select-none">
                            <span>{t('roadmap.table.version')}</span>
                            <ListColumnFilter
                                title={t('roadmap.table.version')}
                                enableSearch
                                searchPlaceholder={t('common.search')}
                                onToggle={(e) => {
                                    e.stopPropagation();
                                    setShowIterationColumnsDropdown(false);
                                    setShowRoadmapColumnsDropdown(false);
                                    closeIterationColumnFiltersOnly();
                                    const next = !showRoadmapVersionFilter;
                                    setShowRoadmapProductLineFilter(false);
                                    setShowRoadmapStatusFilter(false);
                                    setShowRoadmapPriorityFilter(false);
                                    setShowRoadmapVersionFilter(next);
                                }}
                                isOpen={showRoadmapVersionFilter}
                                activeCount={filterRoadmapVersions.length}
                                allLabel={t('common.all') || '全部'}
                                isAllSelected={filterRoadmapVersions.length === 0}
                                onClear={() => setFilterRoadmapVersions([])}
                                options={availableRoadmapVersionFilterOptions}
                                selectedKeys={filterRoadmapVersions}
                                onToggleOption={(key) =>
                                    setFilterRoadmapVersions((prev) =>
                                        prev.includes(key) ? prev.filter((v) => v !== key) : [...prev, key]
                                    )
                                }
                            />
                        </div>
                    </th>
                );
            case 'productLine':
                return (
                    <th key={colId} className="px-6 py-4 font-medium min-w-0 w-[14%] overflow-visible">
                        <div className="flex items-center gap-1 select-none">
                            <span>{t('roadmap.table.productLine')}</span>
                            <ListColumnFilter
                                title={t('roadmap.table.productLine')}
                                enableSearch
                                searchPlaceholder={t('common.search')}
                                onToggle={(e) => {
                                    e.stopPropagation();
                                    setShowIterationColumnsDropdown(false);
                                    setShowRoadmapColumnsDropdown(false);
                                    closeIterationColumnFiltersOnly();
                                    const next = !showRoadmapProductLineFilter;
                                    setShowRoadmapVersionFilter(false);
                                    setShowRoadmapStatusFilter(false);
                                    setShowRoadmapPriorityFilter(false);
                                    setShowRoadmapProductLineFilter(next);
                                }}
                                isOpen={showRoadmapProductLineFilter}
                                activeCount={filterRoadmapProductLines.length}
                                allLabel={t('common.all') || '全部'}
                                isAllSelected={filterRoadmapProductLines.length === 0}
                                onClear={() => setFilterRoadmapProductLines([])}
                                options={availableRoadmapProductLineFilterOptions}
                                selectedKeys={filterRoadmapProductLines}
                                onToggleOption={(key) =>
                                    setFilterRoadmapProductLines((prev) =>
                                        prev.includes(key) ? prev.filter((v) => v !== key) : [...prev, key]
                                    )
                                }
                            />
                        </div>
                    </th>
                );
            case 'description':
                return (
                    <th key={colId} className="px-6 py-4 font-medium min-w-0 w-[26%]">
                        {t('roadmap.table.description')}
                    </th>
                );
            case 'status':
                return (
                    <th key={colId} className="px-6 py-4 font-medium min-w-0 w-[11%] overflow-visible">
                        <div className="flex items-center gap-1 select-none">
                            <span>{t('roadmap.table.status')}</span>
                            <ListColumnFilter
                                title={t('roadmap.table.status')}
                                enableSearch
                                searchPlaceholder={t('common.search')}
                                onToggle={(e) => {
                                    e.stopPropagation();
                                    setShowIterationColumnsDropdown(false);
                                    setShowRoadmapColumnsDropdown(false);
                                    closeIterationColumnFiltersOnly();
                                    const next = !showRoadmapStatusFilter;
                                    setShowRoadmapVersionFilter(false);
                                    setShowRoadmapProductLineFilter(false);
                                    setShowRoadmapPriorityFilter(false);
                                    setShowRoadmapStatusFilter(next);
                                }}
                                isOpen={showRoadmapStatusFilter}
                                activeCount={filterRoadmapStatuses.length}
                                allLabel={t('common.all') || '全部'}
                                isAllSelected={filterRoadmapStatuses.length === 0}
                                onClear={() => setFilterRoadmapStatuses([])}
                                options={roadmapStatusFilterOptions}
                                selectedKeys={filterRoadmapStatuses}
                                onToggleOption={(key) =>
                                    setFilterRoadmapStatuses((prev) =>
                                        prev.includes(key) ? prev.filter((v) => v !== key) : [...prev, key]
                                    )
                                }
                            />
                        </div>
                    </th>
                );
            case 'priority':
                return (
                    <th key={colId} className="px-6 py-4 font-medium min-w-0 w-[11%] overflow-visible">
                        <div className="flex items-center gap-1 select-none">
                            <span>{t('roadmap.table.priority')}</span>
                            <ListColumnFilter
                                title={t('roadmap.table.priority')}
                                enableSearch
                                searchPlaceholder={t('common.search')}
                                onToggle={(e) => {
                                    e.stopPropagation();
                                    setShowIterationColumnsDropdown(false);
                                    setShowRoadmapColumnsDropdown(false);
                                    closeIterationColumnFiltersOnly();
                                    const next = !showRoadmapPriorityFilter;
                                    setShowRoadmapVersionFilter(false);
                                    setShowRoadmapProductLineFilter(false);
                                    setShowRoadmapStatusFilter(false);
                                    setShowRoadmapPriorityFilter(next);
                                }}
                                isOpen={showRoadmapPriorityFilter}
                                activeCount={filterRoadmapPriorities.length}
                                allLabel={t('common.all') || '全部'}
                                isAllSelected={filterRoadmapPriorities.length === 0}
                                onClear={() => setFilterRoadmapPriorities([])}
                                options={roadmapPriorityFilterOptions}
                                selectedKeys={filterRoadmapPriorities}
                                onToggleOption={(key) =>
                                    setFilterRoadmapPriorities((prev) =>
                                        prev.includes(key) ? prev.filter((v) => v !== key) : [...prev, key]
                                    )
                                }
                            />
                        </div>
                    </th>
                );
            case 'timeline':
                return (
                    <th key={colId} className="px-6 py-4 font-medium min-w-0 w-[12%]">
                        <div
                            className="flex items-center gap-1 cursor-pointer select-none min-w-0"
                            onClick={handleRoadmapTimelineSortClick}
                            role="presentation"
                        >
                            <span>{t('roadmap.table.timeline')}</span>
                            {roadmapTimelineSortDir === 'asc' ? (
                                <ArrowUp size={12} />
                            ) : roadmapTimelineSortDir === 'desc' ? (
                                <ArrowDown size={12} />
                            ) : (
                                <ArrowUpDown size={12} className="text-gray-300" />
                            )}
                        </div>
                    </th>
                );
            default:
                return null;
        }
    };

    const renderRoadmapListTd = (
        colId: RoadmapListColumnId,
        roadmap: ProductRoadmap,
        descriptionPlain: string,
        hiddenMetaTags: React.ReactNode[]
    ): React.ReactNode => {
        switch (colId) {
            case 'name': {
                const tagList = Array.isArray(roadmap.tags) ? roadmap.tags : [];
                return (
                    <td key={colId} className="px-6 py-4 min-w-0 w-[18%] align-top">
                        <div className="min-w-0">
                            <div className="font-semibold text-gray-800 flex items-center gap-2 min-w-0">
                                <span className="min-w-0 flex-1 truncate" title={String(roadmap.name ?? '') || undefined}>
                                    {String(roadmap.name ?? '')}
                                </span>
                                <span className="inline-flex shrink-0 items-center gap-1 px-2 py-0.5 bg-indigo-50 text-indigo-700 rounded-full text-[11px] font-medium border border-indigo-100">
                                    <ClipboardList size={12} />
                                    {roadmap.featureCount || 0}
                                </span>
                            </div>
                            {(tagList.length > 0 || hiddenMetaTags.length > 0) && (
                                <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                                    {tagList.slice(0, 3).map((tag, idx) => (
                                        <span key={`tag-${idx}`} className="inline-block px-1.5 py-0.5 bg-gray-100 text-gray-600 text-[10px] rounded border border-gray-200">
                                            {String(tag)}
                                        </span>
                                    ))}
                                    {tagList.length > 0 && hiddenMetaTags.length > 0 && <span className="text-gray-300 text-xs">·</span>}
                                    {hiddenMetaTags.map((tag, index) => (
                                        <React.Fragment key={`hidden-${index}`}>
                                            {index > 0 && <span className="text-gray-300 text-xs">·</span>}
                                            {tag}
                                        </React.Fragment>
                                    ))}
                                </div>
                            )}
                        </div>
                    </td>
                );
            }
            case 'version':
                return (
                    <td key={colId} className="px-6 py-4 min-w-0 w-[8%] text-sm font-mono text-gray-600 align-top">
                        {roadmap.version || t('roadmap.common.emptyValue')}
                    </td>
                );
            case 'productLine': {
                const plName = String(roadmap.productLineName ?? '').trim();
                return (
                    <td key={colId} className="px-6 py-4 min-w-0 w-[14%] text-sm text-gray-700 align-top">
                        <span className="line-clamp-2" title={plName || undefined}>
                            {plName || t('roadmap.common.emptyValue')}
                        </span>
                    </td>
                );
            }
            case 'description':
                return (
                    <td key={colId} className="px-6 py-4 min-w-0 w-[26%] text-sm text-gray-600 align-top">
                        <span className="line-clamp-3 break-words" title={descriptionPlain || undefined}>
                            {descriptionPlain || t('roadmap.common.emptyValue')}
                        </span>
                    </td>
                );
            case 'status':
                return <td key={colId} className="px-6 py-4 min-w-0 w-[11%] align-top">{getStatusBadge(roadmap.status)}</td>;
            case 'priority':
                return <td key={colId} className="px-6 py-4 min-w-0 w-[11%] align-top">{getPriorityBadge(roadmap.priority)}</td>;
            case 'timeline':
                return (
                    <td key={colId} className="px-6 py-4 min-w-0 w-[12%] text-xs text-gray-600 align-top">
                        <div className="flex items-start gap-1.5 min-w-0">
                            <Calendar size={14} className="text-gray-400 shrink-0 mt-0.5" />
                            <span className="min-w-0 break-words leading-snug">
                                {roadmap.startDate ? new Date(roadmap.startDate).toISOString().split('T')[0] : t('roadmap.common.tbd')}
                                <span className="mx-0.5 text-gray-300">→</span>
                                {roadmap.endDate ? new Date(roadmap.endDate).toISOString().split('T')[0] : t('roadmap.common.tbd')}
                            </span>
                        </div>
                    </td>
                );
            default:
                return null;
        }
    };

    return (
        <div className="space-y-6 min-w-0 max-w-full animate-fade-in">
            {isReleaseDetailPage && (
                <ReleaseDetail
                    releaseId={releaseDetailMatch || 'new'}
                    onBack={() => navigate('/product?tab=ITERATIONS')}
                />
            )}
            {!isReleaseDetailPage && (
                <>
            {/* Header & Tabs */}
            {!isDetailPage && (
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                        <h1 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
                            <Map className="text-blue-600" size={28} />
                            {t('roadmap.title')}
                        </h1>
                        <p className="text-gray-500 text-sm mt-1">{t('roadmap.subtitle')}</p>
                    </div>

                    {allowedRoadmapTabs.length > 1 ? (
                        <TabSelector
                            tabs={roadmapMainTabOptions}
                            activeTab={activeTab}
                            onTabChange={setActiveTab}
                            className="md:ml-auto w-full md:w-fit justify-end"
                        />
                    ) : null}
                </div>
            )}

            {activeTab === 'ROADMAP' && (isDetailPage ? (
                <ProductRoadmapDrawer
                    mode="page"
                    isOpen={true}
                    onClose={() => navigate('/product?tab=ROADMAP')}
                    initialRoadmap={isNewRoadmapPage ? null : selectedRoadmap}
                    roadmapId={detailRoadmapId}
                    onSave={handleSave}
                    onDelete={handleDeleteRoadmap}
                    isSaving={isSaving}
                    initialTab="OVERVIEW"
                    members={members}
                />
            ) : (
                <>
                <StandardCardList
                    title={t('roadmap.listTitle')}
                    subtitle={t('roadmap.subtitle')}
                    titleIcon={<Map className="text-blue-600" size={24} />}
                    searchPlaceholder={t('roadmap.search')}
                    searchValue={searchTerm}
                    onSearchChange={setSearchTerm}
                    onSearchClear={() => setSearchTerm('')}
                    headerActions={(
                        <button
                            onClick={handleAddNew}
                            className={STANDARD_CARD_LIST_STYLES.headerActionButtonPrimary}
                        >
                            <Plus size={18} />
                            {t('roadmap.addNew')}
                        </button>
                    )}
                    tabs={[
                        { id: 'LIST', label: t('roadmap.tab.roadmap'), icon: <Map size={16} />, count: filteredRoadmaps.length, accent: 'indigo' },
                        { id: 'CALENDAR', label: t('roadmap.tab.calendar'), icon: <Calendar size={16} />, accent: 'indigo' }
                    ]}
                    activeTab={listTab}
                    onTabChange={(tabId) => setListTab(tabId)}
                    tabsActions={listTab === 'LIST' ? (
                        <div className="relative roadmap-columns-dropdown shrink-0">
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    closeAllFilterDropdowns();
                                    setShowRoadmapColumnsDropdown((v) => !v);
                                }}
                                className={`${STANDARD_CARD_LIST_STYLES.toolbarIconLabelButton} ${showRoadmapColumnsDropdown ? 'bg-indigo-50 border-indigo-200 text-indigo-700' : ''}`}
                                title={t('requirement.table.chooseColumns') || ''}
                            >
                                <Columns2 size={16} />
                                {t('requirement.table.columns') || '显示列'}
                            </button>
                            {showRoadmapColumnsDropdown && (
                                <div className="absolute right-0 top-full mt-1 min-w-[240px] z-[100] bg-white border border-gray-200 rounded-lg shadow-lg">
                                    <div className="px-4 py-2 border-b border-gray-100">
                                        <label className="flex items-center gap-2 cursor-pointer text-sm font-medium text-gray-700">
                                            <input
                                                type="checkbox"
                                                checked={allRoadmapColumnsVisible}
                                                onChange={(e) => toggleAllRoadmapColumns(e.target.checked)}
                                                className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                                            />
                                            <span>{t('requirement.table.selectAll') || '全选'}</span>
                                        </label>
                                    </div>
                                    <div className="py-1 flex flex-col max-h-72 overflow-y-auto">
                                        {roadmapColumnOrder.map((colId) => {
                                            const row = ROADMAP_LIST_COLUMN_ROWS.find((r) => r.id === colId);
                                            if (!row) return null;
                                            const isTitle = row.required;
                                            return (
                                                <div
                                                    key={colId}
                                                    className={`flex items-center gap-2 px-4 py-2 hover:bg-gray-100 text-sm text-gray-700 ${draggedRoadmapColumnId === colId ? 'opacity-50 bg-indigo-50' : ''}`}
                                                    draggable
                                                    onDragStart={() => handleRoadmapColumnDragStart(colId)}
                                                    onDragOver={handleRoadmapColumnDragOver}
                                                    onDrop={() => handleRoadmapColumnDrop(colId)}
                                                    onDragEnd={() => setDraggedRoadmapColumnId(null)}
                                                >
                                                    <label className="flex items-center gap-2 cursor-pointer flex-1 min-w-0">
                                                        <input
                                                            type="checkbox"
                                                            checked={visibleRoadmapColumns[colId] !== false}
                                                            onChange={() => setRoadmapColumnVisible(colId, !visibleRoadmapColumns[colId])}
                                                            disabled={isTitle}
                                                            className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 disabled:opacity-50"
                                                        />
                                                        <span className="truncate">{t(row.labelKey) || colId}</span>
                                                    </label>
                                                    <GripVertical size={14} className="text-gray-400 cursor-grab shrink-0" />
                                                </div>
                                            );
                                        })}
                                    </div>
                                    <div className="border-t border-gray-100 px-3 py-2">
                                        <button
                                            type="button"
                                            onClick={resetRoadmapColumnSettings}
                                            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs text-gray-500 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors"
                                        >
                                            <RotateCcw size={12} />
                                            {t('requirement.table.resetColumnsToDefault') || '恢复默认'}
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    ) : undefined}
                >
                    {searchTerm.trim() && (
                        <div className="px-5 py-2 bg-blue-50 border-b border-blue-100">
                            <p className="text-sm text-blue-700">
                                {filteredRoadmaps.length === 0 ? (
                                    <>{t('roadmap.search.noResults')} "<span className="font-semibold">{searchTerm}</span>"</>
                                ) : (
                                    <>{t('roadmap.search.resultsFound').replace('{count}', String(filteredRoadmaps.length))} "<span className="font-semibold">{searchTerm}</span>"</>
                                )}
                            </p>
                        </div>
                    )}

                    {listTab === 'LIST' && (
                        <>
                            <div className={STANDARD_CARD_LIST_STYLES.listWrapper}>
                                <table className={STANDARD_CARD_LIST_STYLES.listTable}>
                                    <thead>
                                        <tr className={STANDARD_CARD_LIST_STYLES.listHeadRow}>
                                            {orderedVisibleRoadmapColumns.map((colId) => renderRoadmapListTh(colId))}
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-100">
                                        {sortedRoadmapsForList.map((roadmap) => {
                                            const descriptionPlain = roadmap.description
                                                ? stripHtml(String(roadmap.description)).trim()
                                                : '';
                                            const hiddenMetaTags: React.ReactNode[] = [];
                                            const productLineName = String(roadmap.productLineName ?? '').trim();
                                            if (visibleRoadmapColumns.productLine === false && productLineName) {
                                                hiddenMetaTags.push(
                                                    <span
                                                        key="hidden-roadmap-productline"
                                                        className="px-1.5 py-0.5 rounded-full text-xs bg-emerald-50 text-emerald-700 border border-emerald-100 truncate max-w-[180px]"
                                                        title={productLineName}
                                                    >
                                                        {productLineName}
                                                    </span>
                                                );
                                            }
                                            if (visibleRoadmapColumns.status === false) {
                                                hiddenMetaTags.push(
                                                    <React.Fragment key="hidden-roadmap-status">
                                                        {getStatusBadge(roadmap.status)}
                                                    </React.Fragment>
                                                );
                                            }
                                            return (
                                            <tr
                                                key={roadmap.id}
                                                onClick={() => handleRowClick(roadmap)}
                                                className={STANDARD_CARD_LIST_STYLES.listRow}
                                            >
                                                {orderedVisibleRoadmapColumns.map((colId) =>
                                                    renderRoadmapListTd(colId, roadmap, descriptionPlain, hiddenMetaTags)
                                                )}
                                            </tr>
                                            );
                                        })}
                                        {!loading && filteredRoadmaps.length === 0 && (
                                            <tr className="animate-fade-in">
                                                <td colSpan={Math.max(1, visibleRoadmapColumnCount)} className="px-6 py-16 text-center text-gray-500">
                                                    <div className="flex flex-col items-center gap-3">
                                                        <div className="w-16 h-16 bg-gray-50 rounded-full flex items-center justify-center mb-1">
                                                            <Map size={32} className="text-gray-300" />
                                                        </div>
                                                        <p className="font-medium text-lg">{t('roadmap.noRoadmaps')}</p>
                                                        <p className="text-sm text-gray-400">{t('roadmap.getStarted')}</p>
                                                        <button
                                                            onClick={handleAddNew}
                                                            className="mt-4 px-4 py-2 bg-blue-50 text-blue-600 rounded-lg hover:bg-blue-100 transition-colors text-sm font-medium"
                                                        >
                                                            {t('roadmap.button.createRoadmap')}
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        )}
                                        {loading && (
                                            <tr>
                                                <td colSpan={Math.max(1, visibleRoadmapColumnCount)} className="px-6 py-20 text-center text-gray-500">
                                                    <div className="flex flex-col items-center justify-center">
                                                        <div className="w-8 h-8 border-4 border-blue-200 border-t-blue-600 rounded-full animate-spin mb-3"></div>
                                                        <p>{t('roadmap.loading')}</p>
                                                    </div>
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                            <div className="px-6 py-4 border-t border-gray-100 bg-gray-50 text-xs text-gray-400 flex justify-between items-center">
                                <span>{t('roadmap.showing').replace('{count}', String(filteredRoadmaps.length))}</span>
                            </div>
                        </>
                    )}

                    {listTab === 'CALENDAR' && (
                        <ProductRoadmapCalendar
                            roadmaps={sortedRoadmapsForList}
                            onRoadmapClick={handleRowClick}
                            iterations={calendarIterations}
                            onIterationClick={handleOpenIterationDetail}
                        />
                    )}
                </StandardCardList>
                <ProductRoadmapDrawer
                    mode="drawer"
                    isOpen={isCreateRoadmapDrawerOpen}
                    onClose={() => setIsCreateRoadmapDrawerOpen(false)}
                    initialRoadmap={null}
                    roadmapId={null}
                    onSave={handleSave}
                    onDelete={handleDeleteRoadmap}
                    isSaving={isSaving}
                    initialTab="OVERVIEW"
                    members={members}
                />
                </>
            ))}

            {activeTab === 'ITERATIONS' && (iterationId ? (
                <IterationDetail
                    iterationId={iterationId}
                    reloadToken={iterationDetailReloadToken}
                    onBack={handleCloseIterationDetail}
                    onIterationSaved={loadIterationsData}
                    onEdit={handleEditIteration}
                />
            ) : (
                <StandardCardList
                    title={t('rdproject.tab.iterations')}
                    subtitle={t('roadmap.iterationSubtitle')}
                    titleIcon={<Target className="text-purple-600" size={24} />}
                    searchPlaceholder={t('roadmap.iteration.search')}
                    searchValue={searchTerm}
                    onSearchChange={setSearchTerm}
                    onSearchClear={() => setSearchTerm('')}
                    headerActions={(
                        <button
                            onClick={handleAddIteration}
                            className={STANDARD_CARD_LIST_STYLES.headerActionButtonPrimary}
                        >
                            <Plus size={18} />
                            {t('iteration.action.new')}
                        </button>
                    )}
                    titleSectionBelowHeader={(
                        <div className="flex flex-wrap items-end justify-between gap-3">
                            <div className="min-w-0 flex-1">
                                <FilterChipBar
                                    chips={iterationStatusQuickChips}
                                    activeChip={activeIterationQuickChip === '__custom__' ? '__custom__' : activeIterationQuickChip}
                                    onChange={handleIterationStatusQuickChange}
                                />
                            </div>
                            <div className="relative iteration-columns-dropdown shrink-0">
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        closeAllFilterDropdowns();
                                        setShowIterationColumnsDropdown((v) => !v);
                                    }}
                                    className={`${STANDARD_CARD_LIST_STYLES.toolbarIconLabelButton} ${showIterationColumnsDropdown ? 'bg-indigo-50 border-indigo-200 text-indigo-700' : ''}`}
                                    title={t('requirement.table.chooseColumns') || ''}
                                >
                                    <Columns2 size={16} />
                                    {t('requirement.table.columns') || '显示列'}
                                </button>
                                {showIterationColumnsDropdown && (
                                    <div className="absolute right-0 top-full mt-1 min-w-[240px] z-[100] bg-white border border-gray-200 rounded-lg shadow-lg">
                                        <div className="px-4 py-2 border-b border-gray-100">
                                            <label className="flex items-center gap-2 cursor-pointer text-sm font-medium text-gray-700">
                                                <input
                                                    type="checkbox"
                                                    checked={allIterationColumnsVisible}
                                                    onChange={(e) => toggleAllIterationColumns(e.target.checked)}
                                                    className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                                                />
                                                <span>{t('requirement.table.selectAll') || '全选'}</span>
                                            </label>
                                        </div>
                                        <div className="py-1 flex flex-col max-h-72 overflow-y-auto">
                                            {iterationColumnOrder.map((colId) => {
                                                const row = ITERATION_LIST_COLUMN_ROWS.find((r) => r.id === colId);
                                                if (!row) return null;
                                                const isTitle = row.required;
                                                return (
                                                    <div
                                                        key={colId}
                                                        className={`flex items-center gap-2 px-4 py-2 hover:bg-gray-100 text-sm text-gray-700 ${draggedIterationColumnId === colId ? 'opacity-50 bg-indigo-50' : ''}`}
                                                        draggable
                                                        onDragStart={() => handleIterationColumnDragStart(colId)}
                                                        onDragOver={handleIterationColumnDragOver}
                                                        onDrop={() => handleIterationColumnDrop(colId)}
                                                        onDragEnd={() => setDraggedIterationColumnId(null)}
                                                    >
                                                        <label className="flex items-center gap-2 cursor-pointer flex-1 min-w-0">
                                                            <input
                                                                type="checkbox"
                                                                checked={visibleIterationColumns[colId] !== false}
                                                                onChange={() => setIterationColumnVisible(colId, !visibleIterationColumns[colId])}
                                                                disabled={isTitle}
                                                                className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 disabled:opacity-50"
                                                            />
                                                            <span className="truncate">{t(row.labelKey) || colId}</span>
                                                        </label>
                                                        <GripVertical size={14} className="text-gray-400 cursor-grab shrink-0" />
                                                    </div>
                                                );
                                            })}
                                        </div>
                                        <div className="border-t border-gray-100 px-3 py-2">
                                            <button
                                                type="button"
                                                onClick={resetIterationColumnSettings}
                                                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs text-gray-500 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors"
                                            >
                                                <RotateCcw size={12} />
                                                {t('requirement.table.resetColumnsToDefault') || '恢复默认'}
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                >
                    {/* overflow-x-auto: table min width = sum of column px (resize); headers use overflow-hidden so label overflow does not inflate scrollWidth. */}
                    <div className={STANDARD_CARD_LIST_STYLES.listWrapper}>
                            <table
                                className="min-w-0 text-left border-collapse table-fixed"
                                style={{ width: iterationTableTotalWidth, minWidth: '100%' }}
                            >
                                <thead>
                                    <tr className={STANDARD_CARD_LIST_STYLES.listHeadRow}>
                                        {orderedVisibleIterationColumns.map((colId) => {
                                            const thBase = `${iterThPad} font-medium relative text-left min-w-0 overflow-hidden`;
                                            const thStyle: React.CSSProperties = {
                                                width: getIterationColWidth(colId),
                                                minWidth: ITERATION_COLUMN_LAYOUT[colId]?.minWidth ?? 88,
                                            };
                                            switch (colId) {
                                                case 'name':
                                                    return (
                                                        <th
                                                            key={colId}
                                                            className={thBase}
                                                            style={thStyle}
                                                            onMouseEnter={() => setHoveredIterationColumnId('name')}
                                                            onMouseLeave={() => setHoveredIterationColumnId(null)}
                                                        >
                                                            <div className="flex items-center gap-1 min-w-0 cursor-pointer select-none" onClick={() => handleSort('name')}>
                                                                <span className="min-w-0 flex-1 truncate">{t('iteration.table.name')}</span>
                                                                <span className="shrink-0 inline-flex items-center">
                                                                    {sortField === 'name' ? (sortDirection === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />) : <ArrowUpDown size={12} className="text-gray-300" />}
                                                                </span>
                                                            </div>
                                                            {renderIterationThResize('name')}
                                                        </th>
                                                    );
                                                case 'version':
                                                    return (
                                                        <th
                                                            key={colId}
                                                            className={thBase}
                                                            style={thStyle}
                                                            onMouseEnter={() => setHoveredIterationColumnId('version')}
                                                            onMouseLeave={() => setHoveredIterationColumnId(null)}
                                                        >
                                                            <div className="flex items-center gap-1 min-w-0 cursor-pointer select-none" onClick={() => handleSort('version')}>
                                                                <span className="min-w-0 flex-1 truncate">{t('iteration.table.version')}</span>
                                                                <div className="flex items-center gap-1 shrink-0">
                                                                    {sortField === 'version' ? (sortDirection === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />) : <ArrowUpDown size={12} className="text-gray-300" />}
                                                                    <ListColumnFilter
                                                                        title={t('iteration.table.version')}
                                                                        onToggle={(e) => {
                                                                            e.stopPropagation();
                                                                            setShowIterationColumnsDropdown(false);
                                                                            closeRoadmapColumnFiltersOnly();
                                                                            const next = !showVersionFilter;
                                                                            setShowVersionFilter(next);
                                                                            setShowProductLineFilter(false);
                                                                            setShowCustomerFilter(false);
                                                                            setShowStatusFilter(false);
                                                                            setShowOwnerFilter(false);
                                                                        }}
                                                                        isOpen={showVersionFilter}
                                                                        activeCount={filterVersions.length}
                                                                        allLabel={t('common.all') || '全部'}
                                                                        isAllSelected={filterVersions.length === 0}
                                                                        onClear={() => setFilterVersions([])}
                                                                        options={availableVersions.map(v => ({ key: v, label: v }))}
                                                                        selectedKeys={filterVersions}
                                                                        onToggleOption={(key) => setFilterVersions(prev => prev.includes(key) ? prev.filter(v => v !== key) : [...prev, key])}
                                                                    />
                                                                </div>
                                                            </div>
                                                            {renderIterationThResize('version')}
                                                        </th>
                                                    );
                                                case 'productLine':
                                                    return (
                                                        <th
                                                            key={colId}
                                                            className={thBase}
                                                            style={thStyle}
                                                            onMouseEnter={() => setHoveredIterationColumnId('productLine')}
                                                            onMouseLeave={() => setHoveredIterationColumnId(null)}
                                                        >
                                                            <div className="flex items-center gap-1 min-w-0 cursor-pointer select-none" onClick={() => handleSort('productLine')}>
                                                                <span className="min-w-0 flex-1 truncate">{t('iteration.table.productLine')}</span>
                                                                <div className="flex items-center gap-1 shrink-0">
                                                                    {sortField === 'productLine' ? (sortDirection === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />) : <ArrowUpDown size={12} className="text-gray-300" />}
                                                                    <ListColumnFilter
                                                                        title={t('iteration.table.productLine')}
                                                                        onToggle={(e) => {
                                                                            e.stopPropagation();
                                                                            setShowIterationColumnsDropdown(false);
                                                                            closeRoadmapColumnFiltersOnly();
                                                                            const next = !showProductLineFilter;
                                                                            setShowProductLineFilter(next);
                                                                            setShowVersionFilter(false);
                                                                            setShowCustomerFilter(false);
                                                                            setShowStatusFilter(false);
                                                                            setShowOwnerFilter(false);
                                                                        }}
                                                                        isOpen={showProductLineFilter}
                                                                        activeCount={filterProductLineIds.length}
                                                                        allLabel={t('common.all') || '全部'}
                                                                        isAllSelected={filterProductLineIds.length === 0}
                                                                        onClear={() => setFilterProductLineIds([])}
                                                                        options={iterationProductLines.map(pl => ({ key: pl.id, label: pl.name }))}
                                                                        selectedKeys={filterProductLineIds}
                                                                        onToggleOption={(key) => setFilterProductLineIds(prev => prev.includes(key) ? prev.filter(v => v !== key) : [...prev, key])}
                                                                    />
                                                                </div>
                                                            </div>
                                                            {renderIterationThResize('productLine')}
                                                        </th>
                                                    );
                                                case 'customers':
                                                    return (
                                                        <th
                                                            key={colId}
                                                            className={thBase}
                                                            style={thStyle}
                                                            onMouseEnter={() => setHoveredIterationColumnId('customers')}
                                                            onMouseLeave={() => setHoveredIterationColumnId(null)}
                                                        >
                                                            <div className="flex items-center gap-1 min-w-0 cursor-pointer select-none" onClick={() => handleSort('customers')}>
                                                                <span className="min-w-0 flex-1 truncate">{t('iteration.table.customers')}</span>
                                                                <div className="flex items-center gap-1 shrink-0">
                                                                    {sortField === 'customers' ? (sortDirection === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />) : <ArrowUpDown size={12} className="text-gray-300" />}
                                                                    <ListColumnFilter
                                                                        title={t('iteration.table.customers')}
                                                                        onToggle={(e) => {
                                                                            e.stopPropagation();
                                                                            setShowIterationColumnsDropdown(false);
                                                                            closeRoadmapColumnFiltersOnly();
                                                                            const next = !showCustomerFilter;
                                                                            setShowCustomerFilter(next);
                                                                            setShowVersionFilter(false);
                                                                            setShowProductLineFilter(false);
                                                                            setShowStatusFilter(false);
                                                                            setShowOwnerFilter(false);
                                                                        }}
                                                                        isOpen={showCustomerFilter}
                                                                        activeCount={filterCustomerIds.length}
                                                                        allLabel={t('common.all') || '全部'}
                                                                        isAllSelected={filterCustomerIds.length === 0}
                                                                        onClear={() => setFilterCustomerIds([])}
                                                                        options={availableIterationCustomerFilterOptions}
                                                                        selectedKeys={filterCustomerIds}
                                                                        onToggleOption={(key) => setFilterCustomerIds((prev) => (prev.includes(key) ? prev.filter((v) => v !== key) : [...prev, key]))}
                                                                    />
                                                                </div>
                                                            </div>
                                                            {renderIterationThResize('customers')}
                                                        </th>
                                                    );
                                                case 'status':
                                                    return (
                                                        <th
                                                            key={colId}
                                                            className={thBase}
                                                            style={thStyle}
                                                            onMouseEnter={() => setHoveredIterationColumnId('status')}
                                                            onMouseLeave={() => setHoveredIterationColumnId(null)}
                                                        >
                                                            <div className="flex items-center gap-1 min-w-0 cursor-pointer select-none" onClick={() => handleSort('status')}>
                                                                <span className="min-w-0 flex-1 truncate">{t('iteration.table.status')}</span>
                                                                <div className="flex items-center gap-1 shrink-0">
                                                                    {sortField === 'status' ? (sortDirection === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />) : <ArrowUpDown size={12} className="text-gray-300" />}
                                                                    <ListColumnFilter
                                                                        title={t('iteration.table.status')}
                                                                        onToggle={(e) => {
                                                                            e.stopPropagation();
                                                                            setShowIterationColumnsDropdown(false);
                                                                            closeRoadmapColumnFiltersOnly();
                                                                            const next = !showStatusFilter;
                                                                            setShowStatusFilter(next);
                                                                            setShowVersionFilter(false);
                                                                            setShowProductLineFilter(false);
                                                                            setShowCustomerFilter(false);
                                                                            setShowOwnerFilter(false);
                                                                        }}
                                                                        isOpen={showStatusFilter}
                                                                        activeCount={filterStatuses.length === ALL_ITERATION_STATUSES.length ? 0 : filterStatuses.length}
                                                                        allLabel={t('common.all') || '全部'}
                                                                        isAllSelected={filterStatuses.length === 0}
                                                                        onClear={() => setFilterStatuses([])}
                                                                        options={ALL_ITERATION_STATUSES.map(s => ({
                                                                            key: s,
                                                                            label: t(`iteration.status.${s.charAt(0).toLowerCase() + s.slice(1)}`)
                                                                        }))}
                                                                        selectedKeys={filterStatuses}
                                                                        onToggleOption={(key) => setFilterStatuses(prev => prev.includes(key) ? prev.filter(v => v !== key) : [...prev, key])}
                                                                        showAllOption={false}
                                                                    />
                                                                </div>
                                                            </div>
                                                            {renderIterationThResize('status')}
                                                        </th>
                                                    );
                                                case 'owner':
                                                    return (
                                                        <th
                                                            key={colId}
                                                            className={thBase}
                                                            style={thStyle}
                                                            onMouseEnter={() => setHoveredIterationColumnId('owner')}
                                                            onMouseLeave={() => setHoveredIterationColumnId(null)}
                                                        >
                                                            <div className="flex items-center gap-1 min-w-0 cursor-pointer select-none" onClick={() => handleSort('owner')}>
                                                                <span className="min-w-0 flex-1 truncate">{t('iteration.table.owner')}</span>
                                                                <div className="flex items-center gap-1 shrink-0">
                                                                    {sortField === 'owner' ? (sortDirection === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />) : <ArrowUpDown size={12} className="text-gray-300" />}
                                                                    <ListColumnFilter
                                                                        title={t('iteration.table.owner')}
                                                                        onToggle={(e) => {
                                                                            e.stopPropagation();
                                                                            setShowIterationColumnsDropdown(false);
                                                                            closeRoadmapColumnFiltersOnly();
                                                                            const next = !showOwnerFilter;
                                                                            setShowOwnerFilter(next);
                                                                            setShowVersionFilter(false);
                                                                            setShowProductLineFilter(false);
                                                                            setShowCustomerFilter(false);
                                                                            setShowStatusFilter(false);
                                                                        }}
                                                                        isOpen={showOwnerFilter}
                                                                        activeCount={filterOwnerKeys.length}
                                                                        allLabel={t('common.all') || '全部'}
                                                                        isAllSelected={filterOwnerKeys.length === 0}
                                                                        onClear={() => setFilterOwnerKeys([])}
                                                                        options={availableIterationOwnerOptions}
                                                                        selectedKeys={filterOwnerKeys}
                                                                        onToggleOption={(key) => setFilterOwnerKeys(prev => prev.includes(key) ? prev.filter(v => v !== key) : [...prev, key])}
                                                                    />
                                                                </div>
                                                            </div>
                                                            {renderIterationThResize('owner')}
                                                        </th>
                                                    );
                                                case 'timeline':
                                                    return (
                                                        <th
                                                            key={colId}
                                                            className={thBase}
                                                            style={thStyle}
                                                            onMouseEnter={() => setHoveredIterationColumnId('timeline')}
                                                            onMouseLeave={() => setHoveredIterationColumnId(null)}
                                                        >
                                                            <div className="flex items-center gap-1 min-w-0 cursor-pointer select-none" onClick={() => handleSort('timeline')}>
                                                                <span className="min-w-0 flex-1 truncate">{t('iteration.table.timeline')}</span>
                                                                <span className="shrink-0 inline-flex items-center">
                                                                    {sortField === 'timeline' ? (sortDirection === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />) : <ArrowUpDown size={12} className="text-gray-300" />}
                                                                </span>
                                                            </div>
                                                            {renderIterationThResize('timeline')}
                                                        </th>
                                                    );
                                                case 'actions':
                                                    return (
                                                        <th
                                                            key={colId}
                                                            className={`${thBase} sticky right-0 bg-gray-50 z-10`}
                                                            style={thStyle}
                                                            onMouseEnter={() => setHoveredIterationColumnId('actions')}
                                                            onMouseLeave={() => setHoveredIterationColumnId(null)}
                                                        >
                                                            <span className="select-none block min-w-0 truncate">{t('common.action') || '操作'}</span>
                                                            {renderIterationThResize('actions')}
                                                        </th>
                                                    );
                                                default:
                                                    return null;
                                            }
                                        })}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100">
                                    {iterations.map((iteration) => {
                                        const plIds = iteration.productLineIds || [];
                                        const plItems = plIds
                                            .map((id) => iterationProductLines.find((pl) => String(pl.id) === String(id)))
                                            .filter(Boolean) as Array<{ id: string; name: string; logo_url?: string }>;
                                        const relatedLabel = getMergedIterationCustomersLabel(
                                            iteration,
                                            iterationCustomers,
                                            taskCustomerIdsByIterationId[iteration.id] || []
                                        );
                                        const hiddenMetaTags: React.ReactNode[] = [];
                                        if (visibleIterationColumns.customers === false && relatedLabel) {
                                            hiddenMetaTags.push(
                                                <span
                                                    key="hidden-customers"
                                                    className="px-1.5 py-0.5 rounded-full text-xs bg-sky-50 text-sky-700 border border-sky-100 truncate max-w-[180px]"
                                                    title={relatedLabel}
                                                >
                                                    {relatedLabel}
                                                </span>
                                            );
                                        }
                                        if (visibleIterationColumns.productLine === false && plItems.length > 0) {
                                            const productLineText = plItems.length > 1 ? `${plItems[0].name} +${plItems.length - 1}` : plItems[0].name;
                                            hiddenMetaTags.push(
                                                <span
                                                    key="hidden-productline"
                                                    className="px-1.5 py-0.5 rounded-full text-xs bg-emerald-50 text-emerald-700 border border-emerald-100 truncate max-w-[160px]"
                                                    title={plItems.map((pl) => pl.name).join(', ')}
                                                >
                                                    {productLineText}
                                                </span>
                                            );
                                        }
                                        if (visibleIterationColumns.status === false) {
                                            hiddenMetaTags.push(
                                                <StatusBadge
                                                    key="hidden-status"
                                                    status={normalizeIterationStatus(iteration.status)}
                                                    size="xs"
                                                />
                                            );
                                        }
                                        const tdText = 'text-sm';
                                        return (
                                            <tr
                                                key={iteration.id}
                                                className={STANDARD_CARD_LIST_STYLES.listRow}
                                                onClick={() => handleOpenIterationDetail(iteration)}
                                            >
                                                {orderedVisibleIterationColumns.map((colId) => {
                                                    const tdStyle: React.CSSProperties = {
                                                        width: getIterationColWidth(colId),
                                                        minWidth: ITERATION_COLUMN_LAYOUT[colId]?.minWidth ?? 88,
                                                    };
                                                    switch (colId) {
                                                        case 'name':
                                                            return (
                                                                <td key={colId} className={`${iterTdPad} min-w-0 overflow-hidden text-ellipsis`} style={tdStyle}>
                                                                    <div className="font-medium text-blue-700 hover:text-blue-800 cursor-pointer truncate">{iteration.name}</div>
                                                                    {iteration.goalDescription && (
                                                                        <div className="text-xs text-gray-500 mt-1 line-clamp-1 truncate" dangerouslySetInnerHTML={{ __html: iteration.goalDescription }} />
                                                                    )}
                                                                    {hiddenMetaTags.length > 0 && (
                                                                        <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                                                                            {hiddenMetaTags.map((tag, index) => (
                                                                                <React.Fragment key={index}>
                                                                                    {index > 0 && <span className="text-gray-300 text-xs">·</span>}
                                                                                    {tag}
                                                                                </React.Fragment>
                                                                            ))}
                                                                        </div>
                                                                    )}
                                                                </td>
                                                            );
                                                        case 'version':
                                                            return (
                                                                <td key={colId} className={`${iterTdPad} ${tdText} min-w-0 overflow-hidden`} style={tdStyle}>
                                                                    <span className="font-mono text-gray-700">{(iteration as any).version || '—'}</span>
                                                                </td>
                                                            );
                                                        case 'productLine':
                                                            return (
                                                                <td key={colId} className={`${iterTdPad} ${tdText} min-w-0 overflow-hidden`} style={tdStyle}>
                                                                    {plItems.length > 0 ? (
                                                                        <div className="flex flex-wrap gap-1">
                                                                            {plItems.slice(0, 2).map((pl) => (
                                                                                <span key={pl.id} className="inline-flex items-center gap-1 px-2 py-0.5 bg-blue-50 text-blue-700 rounded text-xs font-medium border border-blue-100">
                                                                                    {pl.logo_url && <img src={pl.logo_url} alt="" className="w-3 h-3 object-contain rounded" />}
                                                                                    {pl.name}
                                                                                </span>
                                                                            ))}
                                                                            {plItems.length > 2 && <span className="text-xs text-gray-500">+{plItems.length - 2}</span>}
                                                                        </div>
                                                                    ) : (
                                                                        <span className="text-gray-400 text-sm">—</span>
                                                                    )}
                                                                </td>
                                                            );
                                                        case 'customers': {
                                                            return (
                                                                <td key={colId} className={`${iterTdPad} ${tdText} min-w-0 overflow-hidden`} style={tdStyle}>
                                                                    {relatedLabel ? (
                                                                        <span
                                                                            className="text-gray-700 line-clamp-2 break-words"
                                                                            title={relatedLabel}
                                                                        >
                                                                            {relatedLabel}
                                                                        </span>
                                                                    ) : (
                                                                        <span className="text-gray-400 text-sm">—</span>
                                                                    )}
                                                                </td>
                                                            );
                                                        }
                                                        case 'status':
                                                            return (
                                                                <td key={colId} className={`${iterTdPad} ${tdText} text-gray-600 min-w-0 overflow-hidden`} style={tdStyle}>
                                                                    <StatusBadge status={normalizeIterationStatus(iteration.status)} size="xs" />
                                                                </td>
                                                            );
                                                        case 'owner':
                                                            return (
                                                                <td key={colId} className={`${iterTdPad} ${tdText} text-gray-600 min-w-0 overflow-hidden`} style={tdStyle}>
                                                                    <UserNameAvatar
                                                                        name={iteration.ownerName || '—'}
                                                                        avatarUrl={members.find((m) => String(m.id) === String(iteration.ownerId || ''))?.avatarUrl}
                                                                        avatarSize={22}
                                                                    />
                                                                </td>
                                                            );
                                                        case 'timeline':
                                                            return (
                                                                <td key={colId} className={`${iterTdPad} ${tdText} text-gray-600 min-w-0 overflow-hidden`} style={tdStyle}>
                                                                    <div className="flex items-start gap-1.5 min-w-0">
                                                                        <Calendar size={14} className="text-gray-400 shrink-0 mt-0.5" />
                                                                        <span className="min-w-0 text-xs leading-snug break-words">
                                                                            {iteration.startDate ? new Date(iteration.startDate).toISOString().split('T')[0] : t('roadmap.common.tbd')}
                                                                            <span className="mx-0.5 text-gray-400">~</span>
                                                                            {iteration.endDate ? new Date(iteration.endDate).toISOString().split('T')[0] : t('roadmap.common.tbd')}
                                                                        </span>
                                                                    </div>
                                                                </td>
                                                            );
                                                        case 'actions':
                                                            return (
                                                                <td key={colId} className={`${iterTdPad} ${tdText} min-w-0 sticky right-0 bg-white z-10 overflow-hidden`} style={tdStyle} onClick={(e) => e.stopPropagation()}>
                                                                    <div className="flex items-center gap-1 min-w-0">
                                                                        {getAvailableActions(iteration.status).map(({ action, i18nKey, variant }) => {
                                                                            const styles: Record<string, string> = {
                                                                                primary: 'bg-blue-600 text-white hover:bg-blue-700',
                                                                                warning: 'bg-amber-500 text-white hover:bg-amber-600',
                                                                                danger: 'bg-red-500 text-white hover:bg-red-600',
                                                                                success: 'bg-green-600 text-white hover:bg-green-700',
                                                                            };
                                                                            return (
                                                                                <button
                                                                                    key={action}
                                                                                    type="button"
                                                                                    onClick={() => handleIterationAction(iteration, action)}
                                                                                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium ${styles[variant]}`}
                                                                                >
                                                                                    {t(i18nKey)}
                                                                                </button>
                                                                            );
                                                                        })}
                                                                        {normalizeIterationStatus(iteration.status) === 'Deploying' && (
                                                                            <button
                                                                                type="button"
                                                                                onClick={async () => {
                                                                                    try {
                                                                                        const data = await api.getIterationDeployments(iteration.id);
                                                                                        setProgressModalData({
                                                                                            deployments: (data.deployments || []).map((d) => ({
                                                                                                id: d.id,
                                                                                                application: d.application,
                                                                                                status: d.status || 'deploying',
                                                                                                externalJobId: d.externalJobId,
                                                                                            })),
                                                                                            monitorUrl: data.monitorUrl || '',
                                                                                            iterationId: iteration.id,
                                                                                        });
                                                                                    } catch (e) {
                                                                                        console.error('Failed to load deployment progress:', e);
                                                                                    }
                                                                                }}
                                                                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-blue-600 bg-blue-50 border border-blue-200 hover:bg-blue-100 transition-colors"
                                                                            >
                                                                                <Loader2 size={14} className="animate-spin" /> {t('iteration.deploy.viewProgress')}
                                                                            </button>
                                                                        )}
                                                                        {normalizeIterationStatus(iteration.status) === 'Published' && (
                                                                            iteration.notificationSentAt ? (
                                                                                <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-gray-400">
                                                                                    <Check size={14} /> {t('roadmap.release.actions.notificationSent') || '已通知'}
                                                                                </span>
                                                                            ) : (
                                                                                <button
                                                                                    type="button"
                                                                                    disabled={sendingNotification}
                                                                                    onClick={() => setNotifyConfirmTarget(iteration)}
                                                                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-green-600 text-white hover:bg-green-700 disabled:opacity-50"
                                                                                >
                                                                                    <Mail size={14} /> {t('roadmap.release.actions.sendNotification') || '发送通知'}
                                                                                </button>
                                                                            )
                                                                        )}
                                                                    </div>
                                                                </td>
                                                            );
                                                        default:
                                                            return null;
                                                    }
                                                })}
                                            </tr>
                                        );
                                    })}
                                    {!loadingIterations && iterationListTotal === 0 && (
                                        <tr>
                                            <td colSpan={Math.max(1, visibleIterationColumnCount)} className="px-6 py-12 text-center text-gray-500">
                                                {t('iteration.empty.title')}
                                            </td>
                                        </tr>
                                    )}
                                    {loadingIterations && (
                                        <tr>
                                            <td colSpan={Math.max(1, visibleIterationColumnCount)} className="px-6 py-12 text-center text-gray-500">
                                                {t('iteration.loading')}
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                        <CardListFooterPager
                            totalItems={iterationTotalItems}
                            currentPage={iterationPage}
                            pageSize={iterationPageSize}
                            onPageChange={setIterationPage}
                            onPageSizeChange={setIterationPageSize}
                            labels={{
                                showing: t('common.showing'),
                                to: t('common.to'),
                                of: t('common.of'),
                                results: t('common.results'),
                                page: t('common.page'),
                                go: t('customerList.pagination.go'),
                            }}
                        />

                </StandardCardList>
            ))}

            {activeTab === 'DASHBOARD' && <ProductDashboard />}
            {activeTab === 'SETTINGS' && (
                <ProductLineSettingsModal isOpen={true} onClose={() => setActiveTab(roadmapTabAfterClosingSettings)} />
            )}
            {activeTab === 'PRODUCT_REQUIREMENTS' && <ProductRequirementsList />}
            <IterationDrawer
                isOpen={isIterationDrawerOpen}
                onClose={handleCloseIterationDrawer}
                iteration={editingIteration}
                customers={iterationCustomers}
                onSave={handleSaveIteration}
                onDelete={handleDeleteIteration}
            />
            {publishIteration && (
                <PublishDrawer
                    isOpen={publishDrawerOpen}
                    onClose={() => { setPublishDrawerOpen(false); setPublishIteration(null); }}
                    iteration={publishIteration}
                    iterationId={publishIteration.id}
                    onPublishComplete={handlePublishComplete}
                />
            )}
            <DeployDialog
                isOpen={!!deployDialogIteration}
                onClose={() => setDeployDialogIteration(null)}
                iterationId={deployDialogIteration?.id || ''}
                iterationName={deployDialogIteration?.name || ''}
                onDeployTriggered={(result: any) => {
                    const itId = deployDialogIteration?.id || '';
                    setDeployDialogIteration(null);
                    const deployments: DeploymentItem[] = (result.deployments || []).map((d: any) => ({
                        id: d.id,
                        application: d.application,
                        status: d.status || 'deploying',
                        externalJobId: d.externalJobId,
                    }));
                    if (deployments.length === 0) {
                        deployments.push({ id: result.id, application: result.application || '', status: result.status || 'deploying' });
                    }
                    setProgressModalData({
                        deployments,
                        monitorUrl: result.monitorUrl || '',
                        iterationId: itId,
                    });
                }}
            />
            {progressModalData && (
                <DeployProgressModal
                    isOpen={!!progressModalData}
                    onClose={() => setProgressModalData(null)}
                    deployments={progressModalData.deployments}
                    monitorUrl={progressModalData.monitorUrl}
                    iterationId={progressModalData.iterationId}
                    onCompleted={() => {
                        setProgressModalData(null);
                        loadIterationsData();
                    }}
                />
            )}
            <ConfirmDialog
                isOpen={!!notifyConfirmTarget}
                title={t('roadmap.release.sendConfirmTitle') || '发送上线通知'}
                message={
                    notifyConfirmTarget
                        ? (t('roadmap.release.sendConfirmMessage') || '确定要向全员发送「{product} - {version}」的上线通知邮件吗？')
                            .replace('{product}', notifyConfirmTarget.name || '')
                            .replace('{version}', notifyConfirmTarget.version || '')
                        : ''
                }
                variant="info"
                confirmText={t('roadmap.release.sendConfirmBtn') || '确认发送'}
                onConfirm={handleSendNotification}
                onCancel={() => setNotifyConfirmTarget(null)}
            />
                </>
            )}

        </div>
    );
};

export default ProductRoadmapList;
