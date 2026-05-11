import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../../../services/api';
import { useLanguage } from '../../../contexts/useLanguage';
import { useNotification } from '../../../contexts/useNotification';
import { Plus, ClipboardList, Calendar, FileText, Sparkles, Filter, CheckCircle2, ArrowUpDown, ArrowDown, ArrowUp, ArrowLeft, Pencil, X, ChevronDown, ChevronLeft, ChevronRight, EyeOff, MoreVertical, Loader2, Link2, Unlink2, FolderKanban, AlignLeft, Rocket, Layers, Columns2, GripVertical, RotateCcw, GitBranch } from 'lucide-react';
import ProductRequirementDrawer from '../Requirement/ProductRequirementDrawer';
import RequirementDetailPanel from '../Requirement/RequirementDetailPanel';
import PRDDocumentDrawer from '../PRD/PRDDocumentDrawer';
import RiskBadge from '../../uicontrols/RiskBadge';
import StandardCardList, { STANDARD_CARD_LIST_STYLES } from '../../uicontrols/StandardCardList';
import UserNameAvatar from '../../uicontrols/UserNameAvatar';
import RichTextEditor from '../../uicontrols/RichTextEditor';
import { getPrivateAvatarProxyUrl } from '../../../utils/avatar';
import { formatDateForDisplay } from '../../../utils/dateDisplay';
import { ProductIteration } from '../../../types';
import { mockRequirements as _mockReqs, mockProductLines as _mockPLs, mockCustomerDirectory as _mockCusts, mockPRDDocuments as _mockPRDs } from '../../../mocks/requirementsMockData';
import {
    ensureHtml,
    type PRDDocument,
    type PRDEvaluationModalState,
    type Requirement,
    SOURCE_FILTER_OPTIONS,
} from './productRequirementsList.types';
import {
    COLUMN_GROUPBY_MAP,
    COLUMN_ORDER_STORAGE_KEY,
    DEFAULT_COLUMN_ORDER,
    getColumnConfig,
    getSourceLocaleKey,
    type ReqGroupBy,
    REQ_TABLE_COLUMNS,
    type ReqTableColumnId,
    VISIBLE_COLUMNS_STORAGE_KEY,
} from './productRequirementsList.columns';
import { parseRiskReport } from './productRequirementsList.prdRisk';
import CardListFooterPager from '../../uicontrols/CardListFooterPager';

const ProductRequirementsList: React.FC = () => {
    const { t: rawT } = useLanguage();
    const t = (key: string) => {
        const value = rawT(key);
        if (value && value !== key) return value;
        const tail = key.split('.').pop() || key;
        return tail.replace(/([A-Z])/g, ' $1').replace(/[_-]/g, ' ').trim();
    };
    const { showNotification } = useNotification();
    const navigate = useNavigate();
    const location = useLocation();
    const [searchParams, setSearchParams] = useSearchParams();
    const [requirements, setRequirements] = useState<Requirement[]>([]);
    const [prdDocuments, setPrdDocuments] = useState<PRDDocument[]>([]);
    const PRD_PAGE_SIZE_OPTIONS = [10, 20, 50, 100] as const;
    const REQ_PAGE_SIZE_OPTIONS = [10, 20, 50, 100] as const;
    const reqPageFromUrl = parseInt(searchParams.get('reqPage') || '1', 10);
    const reqPageSizeFromUrl = parseInt(searchParams.get('reqPageSize') || '20', 10);
    const reqPage = Math.max(1, reqPageFromUrl);
    const reqPageSize = REQ_PAGE_SIZE_OPTIONS.includes(reqPageSizeFromUrl as 10 | 20 | 50 | 100) ? reqPageSizeFromUrl : 20;
    const prdPageFromUrl = parseInt(searchParams.get('prdPage') || '1', 10);
    const prdPageSizeFromUrl = parseInt(searchParams.get('prdPageSize') || '10', 10);
    const prdPage = Math.max(1, prdPageFromUrl);
    const prdPageSize = PRD_PAGE_SIZE_OPTIONS.includes(prdPageSizeFromUrl as 10 | 20 | 50 | 100) ? prdPageSizeFromUrl : 10;
    const [prdTotal, setPrdTotal] = useState(0);
    const [prdLoading, setPrdLoading] = useState(false);
    const [loading, setLoading] = useState(true);
    /** Server total when using paginated product-requirements API (non-mock). */
    const [reqListTotal, setReqListTotal] = useState(0);
    const [reqListTotalPages, setReqListTotalPages] = useState(1);

    // Derived state from URL
    const activeTab = (searchParams.get('reqTab') || 'REQUIREMENTS') as 'REQUIREMENTS' | 'PRD';
    const urlSearchQuery = searchParams.get('reqQ') || searchParams.get('q') || '';
    const REQ_STATUS_DEFAULT: readonly string[] = ['Pending', 'In Progress'];
    const ALL_REQ_STATUSES: readonly string[] = ['Pending', 'In Progress', 'Completed', 'Cancelled'];
    const reqStatusFilter = useMemo(() => {
        const raw = searchParams.get('reqStatus');
        if (raw === null || raw === 'OPEN') return REQ_STATUS_DEFAULT;
        if (raw === '' || raw === 'ALL') return [] as string[];
        return raw.split('|').filter(Boolean);
    }, [searchParams]);
    const reqPriorityFilter = searchParams.get('reqPriority') || 'ALL';
    const reqSourceFilter = searchParams.get('reqSource') || 'ALL';
    const reqManagerFilter = searchParams.get('reqManager') || 'ALL';
    const reqProductLineFilter = searchParams.get('reqProductLine') || 'ALL';
    const reqCustomerFilter = searchParams.get('reqCustomer') || 'ALL';
    const reqFeatureFilter = useMemo(() => {
        const raw = searchParams.get('reqFeature') || '';
        if (!raw.trim()) return [];
        return raw.split('|').map((s) => decodeURIComponent(s.trim())).filter(Boolean);
    }, [searchParams]);
    type ReqSortBy = 'priority' | 'dueDate' | 'manager' | 'status' | 'productLine' | 'customer';
    const reqSortBy = searchParams.get('reqSortBy') as ReqSortBy | null;
    const reqSortOrder = searchParams.get('reqSortOrder') as 'asc' | 'desc' | null;
    const reqGroupBy = (searchParams.get('reqGroupBy') as ReqGroupBy) || 'none';
    const reqOpenRequirementId = searchParams.get('requirementId');
    const routeRequirementId = useMemo(() => {
        const match = location.pathname.match(/^\/product\/requirements\/([^/?#]+)/);
        return match ? match[1] : null;
    }, [location.pathname]);

    const setReqPage = useCallback((page: number) => {
        setSearchParams(prev => {
            const newParams = new URLSearchParams(prev);
            newParams.set('reqPage', String(Math.max(1, page)));
            return newParams;
        });
    }, [setSearchParams]);
    const setReqPageSize = useCallback((size: number) => {
        setSearchParams(prev => {
            const newParams = new URLSearchParams(prev);
            newParams.set('reqPageSize', String(size));
            newParams.set('reqPage', '1');
            return newParams;
        }, { replace: true });
    }, [setSearchParams]);

    const setPrdPage = useCallback((page: number) => {
        setSearchParams(prev => {
            const newParams = new URLSearchParams(prev);
            newParams.set('prdPage', String(Math.max(1, page)));
            return newParams;
        });
    }, [setSearchParams]);
    const setPrdPageSize = useCallback((size: number) => {
        setSearchParams(prev => {
            const newParams = new URLSearchParams(prev);
            newParams.set('prdPageSize', String(size));
            newParams.set('prdPage', '1');
            return newParams;
        }, { replace: true });
    }, [setSearchParams]);

    // Local state for input (debouncing)
    const [searchTerm, setSearchTerm] = useState(urlSearchQuery);

    // Utility function to strip HTML tags from rich text
    const stripHtmlTags = (html: string): string => {
        const tmp = document.createElement('div');
        tmp.innerHTML = html;
        return tmp.textContent || tmp.innerText || '';
    };

    // Sync URL search query to local state when URL changes
    useEffect(() => {
        setSearchTerm(urlSearchQuery);
    }, [urlSearchQuery]);

    // Update URL when search query changes (debounced) and reset requirement page
    useEffect(() => {
        const timer = setTimeout(() => {
            if (searchTerm !== urlSearchQuery) {
                setSearchParams(prev => {
                    const newParams = new URLSearchParams(prev);
                    if (searchTerm) newParams.set('reqQ', searchTerm);
                    else newParams.delete('reqQ');
                    newParams.set('reqPage', '1');
                    return newParams;
                }, { replace: true });
            }
        }, 500);
        return () => clearTimeout(timer);
    }, [searchTerm, setSearchParams, urlSearchQuery]);

    const setActiveTab = (tab: string) => {
        setSearchParams(prev => {
            const newParams = new URLSearchParams(prev);
            newParams.set('reqTab', tab);
            return newParams;
        }, { replace: true });
    };

    const setRequirementsFilter = (key: 'reqStatus' | 'reqPriority' | 'reqSource' | 'reqManager' | 'reqProductLine' | 'reqCustomer', value: string) => {
        setSearchParams(prev => {
            const newParams = new URLSearchParams(prev);
            if (value === 'ALL') newParams.delete(key);
            else newParams.set(key, value);
            return newParams;
        }, { replace: true });
    };

    const setReqFeatureFilter = (names: string[]) => {
        setSearchParams(prev => {
            const newParams = new URLSearchParams(prev);
            if (names.length === 0) newParams.delete('reqFeature');
            else newParams.set('reqFeature', names.map((n) => encodeURIComponent(n)).join('|'));
            return newParams;
        }, { replace: true });
    };

    const toggleReqFeatureInFilter = (name: string, checked: boolean) => {
        if (checked) setReqFeatureFilter([...reqFeatureFilter, name]);
        else setReqFeatureFilter(reqFeatureFilter.filter((n) => n !== name));
    };

    const setReqStatusFilter = (statuses: string[]) => {
        setSearchParams(prev => {
            const newParams = new URLSearchParams(prev);
            if (statuses.length === 0) newParams.set('reqStatus', 'ALL');
            else newParams.set('reqStatus', statuses.join('|'));
            return newParams;
        }, { replace: true });
    };

    const toggleReqStatusInFilter = (status: string, checked: boolean) => {
        if (checked) setReqStatusFilter([...reqStatusFilter, status]);
        else setReqStatusFilter(reqStatusFilter.filter(s => s !== status));
    };

    const handleRequirementSort = (sortBy: ReqSortBy) => {
        setSearchParams(prev => {
            const newParams = new URLSearchParams(prev);
            const currentSortBy = newParams.get('reqSortBy');
            const currentSortOrder = newParams.get('reqSortOrder') as 'asc' | 'desc' | null;
            if (currentSortBy !== sortBy) {
                newParams.set('reqSortBy', sortBy);
                newParams.set('reqSortOrder', 'desc');
            } else if (currentSortOrder === 'desc') {
                newParams.set('reqSortOrder', 'asc');
            } else {
                newParams.delete('reqSortBy');
                newParams.delete('reqSortOrder');
            }
            return newParams;
        }, { replace: true });
    };

    const setRequirementsGroupBy = (value: ReqGroupBy) => {
        setSearchParams(prev => {
            const newParams = new URLSearchParams(prev);
            if (value === 'none') newParams.delete('reqGroupBy');
            else newParams.set('reqGroupBy', value);
            return newParams;
        }, { replace: true });
    };

    const resetRequirementFilters = () => {
        setSearchParams(prev => {
            const newParams = new URLSearchParams(prev);
            newParams.delete('reqStatus');
            newParams.delete('reqPriority');
            newParams.delete('reqSource');
            newParams.delete('reqManager');
            newParams.delete('reqProductLine');
            newParams.delete('reqCustomer');
            newParams.delete('reqFeature');
            return newParams;
        }, { replace: true });
    };

    const featureFilterOptions = useMemo(() => {
        const names = [...new Set(requirements.flatMap((r) => r.featureNames || []))].filter(Boolean) as string[];
        return names.sort((a, b) => String(a).localeCompare(String(b), undefined, { sensitivity: 'base' }));
    }, [requirements]);

    const [isDrawerOpen, setIsDrawerOpen] = useState(false);
    const [editingRequirementId, setEditingRequirementId] = useState<string | undefined>(undefined);
    const [isRequirementDrawerReadOnly, setIsRequirementDrawerReadOnly] = useState(false);
    const [isPRDDrawerOpen, setIsPRDDrawerOpen] = useState(false);
    const [editingPRDId, setEditingPRDId] = useState<string | undefined>(undefined);
    const [selectedRequirementId, setSelectedRequirementId] = useState<string | null>(null);
    const [showSourceFilter, setShowSourceFilter] = useState(false);
    const [showPriorityFilter, setShowPriorityFilter] = useState(false);
    const [showStatusFilter, setShowStatusFilter] = useState(false);
    const [showManagerFilter, setShowManagerFilter] = useState(false);
    const [showProductLineFilter, setShowProductLineFilter] = useState(false);
    const [showCustomerFilter, setShowCustomerFilter] = useState(false);
    const [showFeatureFilter, setShowFeatureFilter] = useState(false);
    const [showColumnsDropdown, setShowColumnsDropdown] = useState(false);
    const [visibleColumns, setVisibleColumns] = useState<Record<ReqTableColumnId, boolean>>(() => {
        try {
            const raw = localStorage.getItem(VISIBLE_COLUMNS_STORAGE_KEY);
            if (raw) {
                const parsed = JSON.parse(raw) as Record<string, boolean>;
                const out = {} as Record<ReqTableColumnId, boolean>;
                REQ_TABLE_COLUMNS.forEach(({ id }) => { out[id] = parsed[id] !== false; });
                if (Object.values(out).some((v) => v)) return out;
            }
        } catch (_) { /* ignore */ }
        return REQ_TABLE_COLUMNS.reduce((acc, { id }) => ({ ...acc, [id]: true }), {} as Record<ReqTableColumnId, boolean>);
    });
    const [columnOrder, setColumnOrder] = useState<ReqTableColumnId[]>(() => {
        try {
            const raw = localStorage.getItem(COLUMN_ORDER_STORAGE_KEY);
            if (raw) {
                const parsed = JSON.parse(raw) as string[];
                const valid = parsed.filter((id): id is ReqTableColumnId =>
                    DEFAULT_COLUMN_ORDER.includes(id as ReqTableColumnId)
                );
                const missing = DEFAULT_COLUMN_ORDER.filter(id => !valid.includes(id));
                if (valid.length > 0) return [...valid, ...missing];
            }
        } catch (_) { /* ignore */ }
        return [...DEFAULT_COLUMN_ORDER];
    });
    const orderedVisibleColumns = useMemo(
        () => columnOrder.filter(id => visibleColumns[id]),
        [columnOrder, visibleColumns]
    );
    const visibleColumnCount = orderedVisibleColumns.length;
    const allColumnsVisible = useMemo(
        () => REQ_TABLE_COLUMNS.every(c => visibleColumns[c.id]),
        [visibleColumns]
    );
    const setColumnVisible = (id: ReqTableColumnId, visible: boolean) => {
        if (id === 'title' && !visible) return;
        setVisibleColumns((prev) => {
            const next = { ...prev, [id]: visible };
            const visibleCount = REQ_TABLE_COLUMNS.filter((c) => next[c.id]).length;
            if (visibleCount === 0) return prev;
            try { localStorage.setItem(VISIBLE_COLUMNS_STORAGE_KEY, JSON.stringify(next)); } catch (_) { /* ignore */ }
            return next;
        });
    };
    const toggleAllColumns = (checked: boolean) => {
        setVisibleColumns(() => {
            const next = {} as Record<ReqTableColumnId, boolean>;
            REQ_TABLE_COLUMNS.forEach(({ id }) => { next[id] = checked || id === 'title'; });
            try { localStorage.setItem(VISIBLE_COLUMNS_STORAGE_KEY, JSON.stringify(next)); } catch (_) { /* ignore */ }
            return next;
        });
    };
    const updateColumnOrder = (newOrder: ReqTableColumnId[]) => {
        setColumnOrder(newOrder);
        try { localStorage.setItem(COLUMN_ORDER_STORAGE_KEY, JSON.stringify(newOrder)); } catch (_) { /* ignore */ }
    };
    const resetColumnSettings = () => {
        const defaultVisible = REQ_TABLE_COLUMNS.reduce((acc, { id }) => ({ ...acc, [id]: true }), {} as Record<ReqTableColumnId, boolean>);
        setVisibleColumns(defaultVisible);
        setColumnOrder([...DEFAULT_COLUMN_ORDER]);
        try {
            localStorage.setItem(VISIBLE_COLUMNS_STORAGE_KEY, JSON.stringify(defaultVisible));
            localStorage.setItem(COLUMN_ORDER_STORAGE_KEY, JSON.stringify(DEFAULT_COLUMN_ORDER));
        } catch (_) { /* ignore */ }
    };
    const [draggedColumnId, setDraggedColumnId] = useState<ReqTableColumnId | null>(null);
    const handleColumnDragStart = (id: ReqTableColumnId) => { setDraggedColumnId(id); };
    const handleColumnDragOver = (e: React.DragEvent) => { e.preventDefault(); };
    const handleColumnDrop = (targetId: ReqTableColumnId) => {
        if (!draggedColumnId || draggedColumnId === targetId) { setDraggedColumnId(null); return; }
        const newOrder = [...columnOrder];
        const fromIdx = newOrder.indexOf(draggedColumnId);
        const toIdx = newOrder.indexOf(targetId);
        if (fromIdx === -1 || toIdx === -1) { setDraggedColumnId(null); return; }
        newOrder.splice(fromIdx, 1);
        newOrder.splice(toIdx, 0, draggedColumnId);
        updateColumnOrder(newOrder);
        setDraggedColumnId(null);
    };
    const [hoveredColumnId, setHoveredColumnId] = useState<ReqTableColumnId | null>(null);
    const [columnMenuId, setColumnMenuId] = useState<ReqTableColumnId | null>(null);
    const moveColumn = (colId: ReqTableColumnId, direction: 'left' | 'right') => {
        const visible = orderedVisibleColumns;
        const idx = visible.indexOf(colId);
        if (direction === 'left' && idx <= 0) return;
        if (direction === 'right' && idx >= visible.length - 1) return;
        const targetId = visible[direction === 'left' ? idx - 1 : idx + 1];
        const newOrder = [...columnOrder];
        const fromIdx = newOrder.indexOf(colId);
        const toIdx = newOrder.indexOf(targetId);
        [newOrder[fromIdx], newOrder[toIdx]] = [newOrder[toIdx], newOrder[fromIdx]];
        updateColumnOrder(newOrder);
    };
    const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
    const toggleGroupCollapse = (groupKey: string) => {
        setCollapsedGroups(prev => {
            const next = new Set(prev);
            if (next.has(groupKey)) next.delete(groupKey);
            else next.add(groupKey);
            return next;
        });
    };
    const [evaluatingPRDId, setEvaluatingPRDId] = useState<string | null>(null);
    const [isEvaluatingPRD, setIsEvaluatingPRD] = useState(false);
    const [showPRDEvaluationModal, setShowPRDEvaluationModal] = useState(false);
    const [prdEvaluationModalData, setPrdEvaluationModalData] = useState<PRDEvaluationModalState | null>(null);
    const [prdEvaluationModalMode, setPrdEvaluationModalMode] = useState<'report' | 'queued'>('report');
    const useMockData = searchParams.get('mock') === 'true';
    const reqStatusFilterKey = useMemo(() => reqStatusFilter.join('|'), [reqStatusFilter]);
    const reqFeatureFilterKey = useMemo(() => reqFeatureFilter.join('|'), [reqFeatureFilter]);

    useEffect(() => {
        if (routeRequirementId) {
            setSelectedRequirementId(routeRequirementId);
            return;
        }
        setSelectedRequirementId(null);
    }, [routeRequirementId]);

    useEffect(() => {
        if (!showSourceFilter && !showPriorityFilter && !showStatusFilter && !showManagerFilter && !showProductLineFilter && !showCustomerFilter && !showFeatureFilter && !showColumnsDropdown && !columnMenuId) return;

        const handleDocumentClick = (event: MouseEvent) => {
            const target = event.target as HTMLElement;
            if (!target.closest('.filter-dropdown') && !target.closest('.filter-button') && !target.closest('.columns-dropdown') && !target.closest('.col-action-menu')) {
                setShowSourceFilter(false);
                setShowPriorityFilter(false);
                setShowStatusFilter(false);
                setShowManagerFilter(false);
                setShowProductLineFilter(false);
                setShowCustomerFilter(false);
                setShowFeatureFilter(false);
                setShowColumnsDropdown(false);
                setColumnMenuId(null);
            }
        };

        document.addEventListener('mousedown', handleDocumentClick);
        return () => document.removeEventListener('mousedown', handleDocumentClick);
    }, [showSourceFilter, showPriorityFilter, showStatusFilter, showManagerFilter, showProductLineFilter, showCustomerFilter, showFeatureFilter, showColumnsDropdown, columnMenuId]);

    const loadData = async () => {
        try {
            setLoading(true);

            let requirementsData: any[];
            let productLinesData: any[];
            let prdDocsData: any[];
            let customersData: any[];

            if (useMockData) {
                requirementsData = _mockReqs;
                productLinesData = _mockPLs;
                prdDocsData = _mockPRDs;
                customersData = _mockCusts;
            } else {
                const requirementFilters: Record<string, string | number> = {};
                if (reqSourceFilter !== 'ALL') requirementFilters.source = reqSourceFilter;
                if (reqPriorityFilter !== 'ALL') requirementFilters.priority = reqPriorityFilter;
                if (reqStatusFilter.length > 0) {
                    requirementFilters.statuses = reqStatusFilter.join(',');
                }
                if (reqProductLineFilter !== 'ALL') requirementFilters.productLineId = reqProductLineFilter;
                if (reqCustomerFilter !== 'ALL') requirementFilters.customerId = reqCustomerFilter;
                if (reqManagerFilter !== 'ALL') {
                    if (reqManagerFilter.startsWith('name:')) {
                        requirementFilters.productManagerName = decodeURIComponent(reqManagerFilter.slice(5));
                    } else {
                        requirementFilters.productManagerId = reqManagerFilter;
                    }
                }
                if (reqFeatureFilter.length > 0) {
                    requirementFilters.featureNames = reqFeatureFilter.join('|');
                }
                if (urlSearchQuery.trim()) {
                    requirementFilters.search = urlSearchQuery.trim();
                }
                if (reqSortBy && reqSortOrder) {
                    requirementFilters.sortBy = reqSortBy;
                    requirementFilters.sortOrder = reqSortOrder;
                }
                requirementFilters.page = reqPage;
                requirementFilters.limit = reqPageSize;

                const [reqRes, pls, prdRes] = await Promise.all([
                    api.getProductRequirements(requirementFilters),
                    api.getProductLinesDirectory(),
                    api.getPRDDocumentsPage({ page: 1, limit: prdPageSize, q: '' }),
                ]);
                const paged =
                    reqRes &&
                    typeof reqRes === 'object' &&
                    !Array.isArray(reqRes) &&
                    Array.isArray((reqRes as { data?: unknown[] }).data);
                requirementsData = paged
                    ? (reqRes as { data: any[] }).data
                    : Array.isArray(reqRes)
                      ? reqRes
                      : [];
                if (paged) {
                    const pg = (reqRes as { pagination?: { total?: number; totalPages?: number } }).pagination;
                    setReqListTotal(Number(pg?.total ?? requirementsData.length));
                    setReqListTotalPages(Math.max(1, Number(pg?.totalPages ?? 1)));
                } else {
                    setReqListTotal(requirementsData.length);
                    setReqListTotalPages(1);
                }
                productLinesData = pls;
                prdDocsData = (prdRes as { data: PRDDocument[] }).data || [];
                setPrdTotal((prdRes as { pagination: { total: number } }).pagination?.total ?? 0);
                setPrdPage(1);

                const customerIds = Array.from(
                    new Set(
                        (requirementsData || []).flatMap((req: any) =>
                            Array.isArray(req?.customerIds) ? req.customerIds.map((id: any) => String(id)) : []
                        )
                    )
                );
                customersData =
                    customerIds.length > 0 ? await api.getCustomerDirectory(customerIds) : [];
            }

            // Map product line and customer IDs to names
            const enrichedRequirements = requirementsData.map((req: any) => ({
                ...req,
                productLineNames: req.productLineIds?.map((id: string) => {
                    const pl = productLinesData.find((p: any) => String(p.id) === String(id));
                    return pl?.name || id;
                }) || [],
                productLines: req.productLineIds?.map((id: string) => {
                    const pl = productLinesData.find((p: any) => String(p.id) === String(id));
                    return {
                        id,
                        name: pl?.name || id,
                        logoUrl: pl?.logo_url || ''
                    };
                }) || [],
                customerNames: req.customerIds?.map((id: string) => {
                    const customer = customersData.find((c: any) => String(c.id) === String(id));
                    return customer?.shortName || customer?.companyName || id;
                }) || [],
                customers: req.customerIds?.map((id: string) => {
                    const customer = customersData.find((c: any) => String(c.id) === String(id));
                    return {
                        id,
                        name: customer?.shortName || customer?.companyName || id,
                        logoUrl: customer?.logo || ''
                    };
                }) || []
            }));

            setRequirements(enrichedRequirements);
            setPrdDocuments(prdDocsData || []);
            if (useMockData) setPrdTotal((prdDocsData || []).length);
        } catch (error) {
            console.error('Failed to load data:', error);
            showNotification(t('requirement.error.load'), 'error');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        void loadData();
        // loadData is intentionally omitted: effect should track URL/filter inputs only
         
    }, [
        useMockData,
        reqPriorityFilter,
        reqSourceFilter,
        reqPage,
        reqPageSize,
        reqStatusFilterKey,
        reqProductLineFilter,
        reqCustomerFilter,
        reqManagerFilter,
        reqFeatureFilterKey,
        reqSortBy,
        reqSortOrder,
        urlSearchQuery,
    ]);

    useEffect(() => {
        if (useMockData) return;
        if (reqListTotalPages >= 1 && reqPage > reqListTotalPages) {
            setReqPage(reqListTotalPages);
        }
    }, [useMockData, reqPage, reqListTotalPages, setReqPage]);

    const loadPRDData = useCallback(async (pageOverride?: number) => {
        if (useMockData) return;
        setPrdLoading(true);
        try {
            const page = pageOverride ?? prdPage;
            const res = await api.getPRDDocumentsPage({
                page,
                limit: prdPageSize,
                q: searchTerm.trim() || undefined
            });
            setPrdDocuments(res.data);
            setPrdTotal(res.pagination.total);
            if (pageOverride != null) setPrdPage(pageOverride);
        } catch (e) {
            console.error('Failed to load PRD documents:', e);
            showNotification(t('requirement.error.load'), 'error');
        } finally {
            setPrdLoading(false);
        }
    }, [prdPage, prdPageSize, searchTerm, useMockData, showNotification, t, setPrdPage]);

    const prevPrdSearchTermRef = useRef(searchTerm);
    useEffect(() => {
        if (activeTab !== 'PRD' || useMockData) return;
        const searchJustChanged = prevPrdSearchTermRef.current !== searchTerm;
        if (searchJustChanged) {
            prevPrdSearchTermRef.current = searchTerm;
            setPrdPage(1);
        }
        const pageToFetch = searchJustChanged ? 1 : prdPage;
        setPrdLoading(true);
        api.getPRDDocumentsPage({
            page: pageToFetch,
            limit: prdPageSize,
            q: searchTerm.trim() || undefined
        })
            .then((res) => {
                setPrdDocuments(res.data);
                setPrdTotal(res.pagination.total);
                if (searchJustChanged) setPrdPage(1);
            })
            .catch((e) => {
                console.error('Failed to load PRD documents:', e);
                showNotification(t('requirement.error.load'), 'error');
            })
            .finally(() => setPrdLoading(false));
        // 仅在这些真正影响请求的参数变化时重新请求；不把 showNotification/t 放入 deps 避免每次渲染触发请求
     
    }, [activeTab, prdPage, prdPageSize, searchTerm, useMockData]);

    const filteredRequirements = useMemo(() => {
        if (!useMockData) {
            return requirements;
        }
        let filtered = requirements;

        if (reqStatusFilter.length > 0) {
            filtered = filtered.filter((req) => reqStatusFilter.includes(req.status || 'Pending'));
        }

        if (searchTerm.trim()) {
            const lowerSearch = searchTerm.toLowerCase();
            filtered = filtered.filter(
                (req) =>
                    req.title.toLowerCase().includes(lowerSearch) ||
                    req.description?.toLowerCase().includes(lowerSearch) ||
                    req.projectName?.toLowerCase().includes(lowerSearch) ||
                    req.customerNames?.some((name) => name.toLowerCase().includes(lowerSearch)) ||
                    req.productLineNames?.some((name) => name.toLowerCase().includes(lowerSearch))
            );
        }

        if (reqProductLineFilter !== 'ALL') {
            filtered = filtered.filter((req) =>
                (req.productLines || []).some((pl) => String(pl.id) === String(reqProductLineFilter))
            );
        }

        if (reqCustomerFilter !== 'ALL') {
            filtered = filtered.filter((req) =>
                (req.customers || []).some((customer) => String(customer.id) === String(reqCustomerFilter))
            );
        }

        if (reqManagerFilter !== 'ALL') {
            filtered = filtered.filter((req) => {
                const managerKey = req.productManagerId ? String(req.productManagerId) : '';
                const managerNameKey = req.productManagerName ? `name:${req.productManagerName}` : '';
                return managerKey === reqManagerFilter || managerNameKey === reqManagerFilter;
            });
        }

        if (reqFeatureFilter.length > 0) {
            filtered = filtered.filter((req) =>
                (req.featureNames || []).some((name) => reqFeatureFilter.includes(name))
            );
        }

        if (reqSortBy && reqSortOrder) {
            filtered = [...filtered].sort((a, b) => {
                if (reqSortBy === 'priority') {
                    const priorityOrder: Record<string, number> = {
                        Critical: 4,
                        High: 3,
                        Medium: 2,
                        Low: 1,
                    };
                    const aValue = priorityOrder[a.priority] || 0;
                    const bValue = priorityOrder[b.priority] || 0;
                    return reqSortOrder === 'desc' ? bValue - aValue : aValue - bValue;
                }
                if (reqSortBy === 'manager') {
                    const aStr = (a.productManagerName ?? '').trim();
                    const bStr = (b.productManagerName ?? '').trim();
                    const cmp = aStr.localeCompare(bStr, undefined, { sensitivity: 'base' });
                    return reqSortOrder === 'desc' ? -cmp : cmp;
                }
                if (reqSortBy === 'status') {
                    const aStr = (a.status ?? '').trim();
                    const bStr = (b.status ?? '').trim();
                    const cmp = aStr.localeCompare(bStr, undefined, { sensitivity: 'base' });
                    return reqSortOrder === 'desc' ? -cmp : cmp;
                }
                if (reqSortBy === 'productLine') {
                    const aStr =
                        (a.productLineNames && a.productLineNames.length > 0
                            ? a.productLineNames.join(', ')
                            : (a.productLines || []).map((pl) => pl.name).join(', ')) || '';
                    const bStr =
                        (b.productLineNames && b.productLineNames.length > 0
                            ? b.productLineNames.join(', ')
                            : (b.productLines || []).map((pl) => pl.name).join(', ')) || '';
                    const cmp = aStr.localeCompare(bStr, undefined, { sensitivity: 'base' });
                    return reqSortOrder === 'desc' ? -cmp : cmp;
                }
                if (reqSortBy === 'customer') {
                    const aStr =
                        (a.customerNames && a.customerNames.length > 0
                            ? a.customerNames.join(', ')
                            : (a.customers || []).map((c) => c.name).join(', ')) || '';
                    const bStr =
                        (b.customerNames && b.customerNames.length > 0
                            ? b.customerNames.join(', ')
                            : (b.customers || []).map((c) => c.name).join(', ')) || '';
                    const cmp = aStr.localeCompare(bStr, undefined, { sensitivity: 'base' });
                    return reqSortOrder === 'desc' ? -cmp : cmp;
                }

                const aDate = a.expectedDeliveryDate || a.expected_delivery_date;
                const bDate = b.expectedDeliveryDate || b.expected_delivery_date;
                const aTime = aDate ? new Date(aDate).getTime() : null;
                const bTime = bDate ? new Date(bDate).getTime() : null;

                if (!aTime && !bTime) return 0;
                if (!aTime) return 1;
                if (!bTime) return -1;
                return reqSortOrder === 'desc' ? bTime - aTime : aTime - bTime;
            });
        }

        return filtered;
    }, [
        useMockData,
        requirements,
        searchTerm,
        reqStatusFilter,
        reqProductLineFilter,
        reqCustomerFilter,
        reqManagerFilter,
        reqFeatureFilter,
        reqSortBy,
        reqSortOrder,
    ]);

    const reqTotalItems = useMockData ? filteredRequirements.length : reqListTotal;
    const paginatedRequirements = useMemo(() => {
        if (!useMockData) {
            return filteredRequirements;
        }
        const start = (reqPage - 1) * reqPageSize;
        return filteredRequirements.slice(start, start + reqPageSize);
    }, [useMockData, filteredRequirements, reqPage, reqPageSize]);
    type GroupEntry = { groupKey: string; groupLabel: string; count: number; items: Requirement[] };
    const groupedView = useMemo((): GroupEntry[] => {
        if (reqGroupBy === 'none' || !paginatedRequirements.length) {
            return [{ groupKey: '_', groupLabel: '', count: paginatedRequirements.length, items: paginatedRequirements }];
        }
        const priorityOrder: Record<string, number> = {
            Critical: 0,
            High: 1,
            Medium: 2,
            Low: 3
        };
        const getKey = (req: Requirement): string => {
            switch (reqGroupBy) {
                case 'priority':
                    return req.priority || 'Unknown';
                case 'customer': {
                    const name = (req.customerNames && req.customerNames[0]) || (req.customers && req.customers[0]?.name);
                    return name || '—';
                }
                case 'status':
                    return req.status || 'Pending';
                case 'manager':
                    return req.productManagerName || '—';
                case 'productLine': {
                    const name = (req.productLineNames && req.productLineNames[0]) || (req.productLines && req.productLines[0]?.name);
                    return name || '—';
                }
                case 'createdBy':
                    return req.createdByName || req.createdBy || '—';
                case 'involvedFeatures': {
                    const names = req.featureNames;
                    return (names && names.length > 0) ? names[0] : '—';
                }
                default:
                    return '_';
            }
        };
        const getLabel = (key: string): string => {
            if (reqGroupBy === 'priority' && key !== '—' && key !== 'Unknown') {
                return t(`requirement.priority.${key.toLowerCase()}`) || key;
            }
            if (reqGroupBy === 'status' && key !== '—') {
                const statusKey = key === 'In Progress' ? 'inprogress' : key.toLowerCase().replace(' ', '');
                return t(`requirement.status.${statusKey}`) || key;
            }
            return key;
        };
        const map = new Map<string, Requirement[]>();
        for (const req of paginatedRequirements) {
            const key = getKey(req);
            const list = map.get(key) || [];
            list.push(req);
            map.set(key, list);
        }
        const entries: GroupEntry[] = Array.from(map.entries()).map(([groupKey, items]) => ({
            groupKey,
            groupLabel: getLabel(groupKey),
            count: items.length,
            items
        }));
        if (reqGroupBy === 'priority') {
            const order = ['Critical', 'High', 'Medium', 'Low', 'Unknown'];
            entries.sort((a, b) => (priorityOrder[a.groupKey] ?? 4) - (priorityOrder[b.groupKey] ?? 4));
        } else {
            entries.sort((a, b) => a.groupLabel.localeCompare(b.groupLabel, undefined, { sensitivity: 'base' }));
        }
        return entries;
    }, [paginatedRequirements, reqGroupBy, t]);

    const managerFilterOptions = useMemo(
        () => Array.from(new Map(
            requirements
                .filter((req) => !!req.productManagerName)
                .map((req) => {
                    const id = req.productManagerId ? String(req.productManagerId) : `name:${req.productManagerName}`;
                    return [id, {
                        id,
                        name: req.productManagerName as string,
                        avatarUrl: req.productManagerAvatarUrl || ''
                    }];
                })
        ).values()).sort((a, b) => a.name.localeCompare(b.name)),
        [requirements]
    );

    const productLineFilterOptions = useMemo(
        () => Array.from(new Map(
            requirements.flatMap((req) => (req.productLines || []).map((pl) => [String(pl.id), pl.name]))
        ).entries()).map(([id, name]) => ({ id, name: String(name) })).sort((a, b) => a.name.localeCompare(b.name)),
        [requirements]
    );
    const customerFilterOptions = useMemo(
        () => Array.from(new Map(
            requirements.flatMap((req) => (req.customers || []).map((customer) => [String(customer.id), customer.name]))
        ).entries()).map(([id, name]) => ({ id, name: String(name) })).sort((a, b) => a.name.localeCompare(b.name)),
        [requirements]
    );

    const filteredPRDDocuments = useMemo(() => {
        if (useMockData && searchTerm.trim()) {
            const lowerSearch = searchTerm.toLowerCase();
            return prdDocuments.filter((doc) =>
                (doc.name || '').toLowerCase().includes(lowerSearch) ||
                (doc.version || '').toLowerCase().includes(lowerSearch) ||
                (doc.ownerName || '').toLowerCase().includes(lowerSearch)
            );
        }
        return prdDocuments;
    }, [prdDocuments, searchTerm, useMockData]);

    const selectedRequirement = useMemo(
        () => requirements.find((req) => String(req.id) === String(selectedRequirementId || '')) || null,
        [requirements, selectedRequirementId]
    );
    const openRequirementDetail = (requirementId: string) => {
        setSelectedRequirementId(requirementId);
    };

    const closeRequirementDetail = () => {
        const returnTo = searchParams.get('returnTo');
        const returnIterationId = searchParams.get('iterationId');
        if (returnTo === 'iteration' && returnIterationId) {
            navigate(`/product?tab=ROADMAP&view=ITERATIONS&iterationId=${encodeURIComponent(returnIterationId)}`, { replace: true });
        } else {
            navigate('/product?tab=PRODUCT_REQUIREMENTS&reqTab=REQUIREMENTS', { replace: true });
        }
        setSelectedRequirementId(null);
    };

    const closeRequirementDrawer = () => {
        setIsDrawerOpen(false);
        setEditingRequirementId(undefined);
        setIsRequirementDrawerReadOnly(false);
        if (!selectedRequirementId) {
            const next = new URLSearchParams(searchParams);
            next.delete('requirementId');
            setSearchParams(next, { replace: true });
        }
    };

    const getPriorityBadge = (priority: string) => {
        const styles = {
            'Critical': 'bg-red-100 text-red-700 border border-red-300',
            'High': 'bg-orange-100 text-orange-700',
            'Medium': 'bg-blue-100 text-blue-700',
            'Low': 'bg-gray-100 text-gray-700'
        };
        return (
            <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold ${styles[priority as keyof typeof styles] || styles.Low}`}>
                {t(`requirement.priority.${priority.toLowerCase()}`) || priority}
            </span>
        );
    };

    const renderEntityPills = (
        items: Array<{ id: string; name: unknown; logoUrl?: string }> = [],
        theme: 'purple' | 'blue' = 'purple',
        showLogo: boolean = true,
        stackVertically: boolean = false
    ) => {
        if (!items.length) {
            return <span className="text-gray-400 text-sm">-</span>;
        }
        const shown = items.slice(0, 2);
        const themeClass = theme === 'purple'
            ? 'bg-purple-50 text-purple-700 border-purple-200'
            : 'bg-blue-50 text-blue-700 border-blue-200';
        return (
            <div className={stackVertically ? 'flex flex-col items-start gap-1' : 'flex flex-nowrap gap-1 overflow-hidden'}>
                {shown.map((item) => {
                    const displayName = String(item.name ?? '?');
                    const logoUrl = getPrivateAvatarProxyUrl(item.logoUrl);
                    const logoInitial = displayName.slice(0, 1).toUpperCase();
                    return (
                        <span key={item.id} className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded border whitespace-nowrap ${themeClass}`}>
                            {showLogo && (
                                logoUrl && logoUrl.length > 10 ? (
                                    <img
                                        src={logoUrl}
                                        alt={displayName}
                                        className="w-3.5 h-3.5 rounded-full object-cover border border-white/60 shrink-0"
                                    />
                                ) : (
                                    <div className="w-3.5 h-3.5 rounded-full bg-white/80 text-[9px] font-bold flex items-center justify-center shrink-0">
                                        {logoInitial}
                                    </div>
                                )
                            )}
                            {displayName}
                        </span>
                    );
                })}
                {items.length > 2 && (
                    <span className="text-xs text-gray-500">+{items.length - 2}</span>
                )}
            </div>
        );
    };


    const getSourceBadge = (source?: string, projectName?: string, projectId?: string) => {
        const sourceValue = source || 'Internal';
        const styles = {
            'Internal': 'bg-slate-100 text-slate-700 border border-slate-200',
            'Sales Project': 'bg-indigo-100 text-indigo-700 border border-indigo-200',
            'Ticket': 'bg-cyan-100 text-cyan-700 border border-cyan-200',
            'RDProject': 'bg-violet-100 text-violet-700 border border-violet-200',
            'Customer Request': 'bg-emerald-100 text-emerald-700 border border-emerald-200'
        };

        // Get the translated source label
        const sourceLabel = t(getSourceLocaleKey(sourceValue)) || sourceValue;

        // If source is Sales Project and we have a project name, show two badges
        if (sourceValue === 'Sales Project' && projectName) {
            return (
                <div className="flex flex-col gap-1 max-w-[180px]">
                    <span className={`inline-flex w-fit max-w-full items-center px-2 py-0.5 rounded text-xs font-medium ${styles[sourceValue as keyof typeof styles]}`}>
                        {sourceLabel}
                    </span>
                    {projectId ? (
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                navigate(`/salesprojects/${projectId}`);
                            }}
                            className="inline-flex w-fit max-w-full items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-700 border border-gray-200 hover:bg-gray-200 transition-colors text-left overflow-hidden"
                        >
                            <span className="truncate max-w-[150px]">{projectName}</span>
                        </button>
                    ) : (
                        <span className="inline-flex w-fit max-w-full items-center px-2 py-0.5 rounded text-xs font-medium bg-rose-100 text-rose-700 border border-rose-200 overflow-hidden">
                            <span className="truncate max-w-[150px]">{t('project.link.missingSalesProject')}</span>
                        </span>
                    )}
                </div>
            );
        }

        // Otherwise show single badge
        return (
            <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${styles[sourceValue as keyof typeof styles] || styles.Internal}`}>
                {sourceLabel}
            </span>
        );
    };

    const formatDate = (dateString?: string) => {
        const formatted = formatDateForDisplay(dateString, '-');
        return /^\d{4}-\d{2}-\d{2}$/.test(formatted) ? formatted : '-';
    };

    const getRequirementStatusBadge = (status?: string) => {
        const value = status || 'Pending';
        const styleMap: Record<string, string> = {
            Pending: 'bg-yellow-100 text-yellow-700 border-yellow-200',
            'In Progress': 'bg-blue-100 text-blue-700 border-blue-200',
            Completed: 'bg-green-100 text-green-700 border-green-200',
            Cancelled: 'bg-gray-100 text-gray-600 border-gray-200'
        };
        const keyMap: Record<string, string> = {
            Pending: 'requirement.status.pending',
            'In Progress': 'requirement.status.inprogress',
            Completed: 'requirement.status.completed',
            Cancelled: 'requirement.status.cancelled'
        };
        const key = keyMap[value];
        const translated = key ? t(key) : value;
        const label = translated && translated !== key ? translated : value;

        return (
            <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-xs font-medium ${styleMap[value] || styleMap.Pending}`}>
                {label}
            </span>
        );
    };

    const getLinkWarningLabel = (code: string) => {
        const known = t(`project.link.warning.${code}`);
        if (known && known !== `project.link.warning.${code}`) {
            return known;
        }
        return code.replace(/_/g, ' ');
    };

    const extractRiskLevel = (riskEvaluation?: string) => {
        const report = parseRiskReport(riskEvaluation);
        if (report?.overallRisk) return report.overallRisk;
        return riskEvaluation
            ? t('requirement.prd.risk.unknown')
            : t('requirement.prd.risk.notEvaluated');
    };

    const openPRDEvaluationModal = (doc: PRDDocument) => {
        setPrdEvaluationModalMode('report');
        setPrdEvaluationModalData({
            id: doc.id,
            name: doc.name,
            version: doc.version,
            status: doc.status,
            riskEvaluation: doc.risk_evaluation
        });
        setShowPRDEvaluationModal(true);
    };

    const closeAllFilterDropdowns = () => {
        setShowSourceFilter(false);
        setShowPriorityFilter(false);
        setShowStatusFilter(false);
        setShowManagerFilter(false);
        setShowProductLineFilter(false);
        setShowCustomerFilter(false);
        setShowFeatureFilter(false);
        setColumnMenuId(null);
    };

    const renderSortButton = (sortKey: string, titleKey: string) => (
        <button
            onClick={(e) => { e.stopPropagation(); handleRequirementSort(sortKey as Parameters<typeof handleRequirementSort>[0]); }}
            className={`${STANDARD_CARD_LIST_STYLES.sortButton} ${reqSortBy === sortKey ? 'text-blue-600' : ''}`}
            title={t(titleKey)}
        >
            {reqSortBy === sortKey && reqSortOrder === 'desc' ? <ArrowDown size={14} /> : reqSortBy === sortKey && reqSortOrder === 'asc' ? <ArrowUp size={14} /> : <ArrowUpDown size={14} />}
        </button>
    );

    const renderColumnThContent = (colId: ReqTableColumnId): React.ReactNode => {
        switch (colId) {
            case 'title':
                return <span>{t('requirement.form.title')}</span>;
            case 'description':
                return <span>{t('requirement.form.description')}</span>;
            case 'branch':
                return <span>{t('requirement.table.branch') || 'Branch'}</span>;
            case 'prdStatus':
                return <span>{t('requirement.table.prdStatus') || 'PRD Status'}</span>;
            case 'createdBy':
                return <span>{t('requirement.createdBy')}</span>;
            case 'sourceAndRisk':
                return <span>{t('requirement.table.sourceAndRisk')}</span>;
            case 'manager':
                return (
                    <>
                        <div className="flex items-center gap-1">
                            <span>{t('requirement.table.manager')}</span>
                            {renderSortButton('manager', 'requirement.sort.byManager')}
                            <button onClick={(e) => { e.stopPropagation(); closeAllFilterDropdowns(); setShowManagerFilter(!showManagerFilter); }} className={`${STANDARD_CARD_LIST_STYLES.filterButton} ${reqManagerFilter !== 'ALL' ? 'text-blue-600' : ''}`} title={t('common.filter')}><Filter size={14} /></button>
                        </div>
                        {showManagerFilter && (
                            <div className={`${STANDARD_CARD_LIST_STYLES.filterDropdown} min-w-[220px]`}>
                                <div className="py-1 flex flex-col max-h-64 overflow-y-auto">
                                    <button onClick={() => { setRequirementsFilter('reqManager', 'ALL'); setShowManagerFilter(false); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 ${reqManagerFilter === 'ALL' ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>{t('common.all')}</button>
                                    {managerFilterOptions.map((option) => (
                                        <button key={option.id} onClick={() => { setRequirementsFilter('reqManager', option.id); setShowManagerFilter(false); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 flex items-center justify-between ${reqManagerFilter === option.id ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>
                                            <span className="truncate">{option.name}</span>
                                            {reqManagerFilter === option.id && <CheckCircle2 size={12} />}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                    </>
                );
            case 'priority':
                return (
                    <>
                        <div className="flex items-center gap-1">
                            <span>{t('requirement.form.priority')}</span>
                            {renderSortButton('priority', 'requirement.sort.byPriority')}
                            <button onClick={(e) => { e.stopPropagation(); closeAllFilterDropdowns(); setShowPriorityFilter(!showPriorityFilter); }} className={`${STANDARD_CARD_LIST_STYLES.filterButton} ${reqPriorityFilter !== 'ALL' ? 'text-blue-600' : ''}`} title={t('common.filter')}><Filter size={14} /></button>
                        </div>
                        {showPriorityFilter && (
                            <div className={`${STANDARD_CARD_LIST_STYLES.filterDropdown} min-w-[170px]`}>
                                <div className="py-1 flex flex-col">
                                    <button onClick={() => { setRequirementsFilter('reqPriority', 'ALL'); setShowPriorityFilter(false); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 ${reqPriorityFilter === 'ALL' ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>{t('common.all')}</button>
                                    {['Low', 'Medium', 'High', 'Critical'].map((priority) => (
                                        <button key={priority} onClick={() => { setRequirementsFilter('reqPriority', priority); setShowPriorityFilter(false); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 flex items-center justify-between ${reqPriorityFilter === priority ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>
                                            {t(`requirement.priority.${priority.toLowerCase()}`) || priority}
                                            {reqPriorityFilter === priority && <CheckCircle2 size={12} />}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                    </>
                );
            case 'status':
                return (
                    <>
                        <div className="flex items-center gap-1">
                            <span>{t('requirement.form.status')}</span>
                            {renderSortButton('status', 'requirement.sort.byStatus')}
                            <button onClick={(e) => { e.stopPropagation(); closeAllFilterDropdowns(); setShowStatusFilter(!showStatusFilter); }} className={`${STANDARD_CARD_LIST_STYLES.filterButton} ${reqStatusFilter.length > 0 ? 'text-blue-600' : ''}`} title={t('common.filter')}><Filter size={14} /></button>
                        </div>
                        {showStatusFilter && (
                            <div className={`${STANDARD_CARD_LIST_STYLES.filterDropdown} min-w-[200px]`}>
                                <div className="py-1 flex flex-col">
                                    <button type="button" onClick={() => { setReqStatusFilter([]); setShowStatusFilter(false); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 ${reqStatusFilter.length === 0 ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>{t('common.all')}</button>
                                    {ALL_REQ_STATUSES.map((status) => (
                                        <label key={status} className="flex items-center gap-2 px-4 py-2 hover:bg-gray-100 cursor-pointer text-sm text-gray-700">
                                            <input type="checkbox" checked={reqStatusFilter.includes(status)} onChange={(e) => toggleReqStatusInFilter(status, e.target.checked)} className="rounded border-gray-300 text-blue-600 focus:ring-blue-500" />
                                            <span>{status === 'Pending' ? t('requirement.status.pending') : status === 'In Progress' ? t('requirement.status.inprogress') : status === 'Completed' ? t('requirement.status.completed') : t('requirement.status.cancelled')}</span>
                                        </label>
                                    ))}
                                </div>
                            </div>
                        )}
                    </>
                );
            case 'productLine':
                return (
                    <>
                        <div className="flex items-center gap-1">
                            <span>{t('requirement.form.productLines')}</span>
                            {renderSortButton('productLine', 'requirement.sort.byProductLine')}
                            <button onClick={(e) => { e.stopPropagation(); closeAllFilterDropdowns(); setShowProductLineFilter(!showProductLineFilter); }} className={`${STANDARD_CARD_LIST_STYLES.filterButton} ${reqProductLineFilter !== 'ALL' ? 'text-blue-600' : ''}`} title={t('common.filter')}><Filter size={14} /></button>
                        </div>
                        {showProductLineFilter && (
                            <div className={`${STANDARD_CARD_LIST_STYLES.filterDropdown} min-w-[220px]`}>
                                <div className="py-1 flex flex-col max-h-64 overflow-y-auto">
                                    <button onClick={() => { setRequirementsFilter('reqProductLine', 'ALL'); setShowProductLineFilter(false); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 ${reqProductLineFilter === 'ALL' ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>{t('common.all')}</button>
                                    {productLineFilterOptions.map((option) => (
                                        <button key={option.id} onClick={() => { setRequirementsFilter('reqProductLine', option.id); setShowProductLineFilter(false); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 flex items-center justify-between ${reqProductLineFilter === option.id ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>
                                            {option.name}
                                            {reqProductLineFilter === option.id && <CheckCircle2 size={12} />}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                    </>
                );
            case 'customer':
                return (
                    <>
                        <div className="flex items-center gap-1">
                            <span>{t('requirement.form.relatedCustomers')}</span>
                            {renderSortButton('customer', 'requirement.sort.byCustomer')}
                            <button onClick={(e) => { e.stopPropagation(); closeAllFilterDropdowns(); setShowCustomerFilter(!showCustomerFilter); }} className={`${STANDARD_CARD_LIST_STYLES.filterButton} ${reqCustomerFilter !== 'ALL' ? 'text-blue-600' : ''}`} title={t('common.filter')}><Filter size={14} /></button>
                        </div>
                        {showCustomerFilter && (
                            <div className={`${STANDARD_CARD_LIST_STYLES.filterDropdown} min-w-[220px]`}>
                                <div className="py-1 flex flex-col max-h-64 overflow-y-auto">
                                    <button onClick={() => { setRequirementsFilter('reqCustomer', 'ALL'); setShowCustomerFilter(false); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 ${reqCustomerFilter === 'ALL' ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>{t('common.all')}</button>
                                    {customerFilterOptions.map((option) => (
                                        <button key={option.id} onClick={() => { setRequirementsFilter('reqCustomer', option.id); setShowCustomerFilter(false); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 flex items-center justify-between ${reqCustomerFilter === option.id ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>
                                            {option.name}
                                            {reqCustomerFilter === option.id && <CheckCircle2 size={12} />}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                    </>
                );
            case 'involvedFeatures':
                return (
                    <>
                        <div className="flex items-center gap-1">
                            <span>{t('requirement.form.involvedFeatures') || '涉及功能'}</span>
                            <button onClick={(e) => { e.stopPropagation(); closeAllFilterDropdowns(); setShowFeatureFilter(!showFeatureFilter); }} className={`${STANDARD_CARD_LIST_STYLES.filterButton} ${reqFeatureFilter.length > 0 ? 'text-blue-600' : ''}`} title={t('common.filter')}><Filter size={14} /></button>
                        </div>
                        {showFeatureFilter && (
                            <div className={`${STANDARD_CARD_LIST_STYLES.filterDropdown} min-w-[220px] max-h-64 overflow-y-auto`}>
                                <div className="py-1 flex flex-col">
                                    <button type="button" onClick={() => { setReqFeatureFilter([]); setShowFeatureFilter(false); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 ${reqFeatureFilter.length === 0 ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>{t('common.all')}</button>
                                    {featureFilterOptions.length === 0 ? (
                                        <div className="px-4 py-2 text-sm text-gray-500">{t('requirement.form.involvedFeatures.noFeatures') || '当前产品线暂无功能'}</div>
                                    ) : (
                                        featureFilterOptions.map((name) => (
                                            <label key={name} className="flex items-center gap-2 px-4 py-2 hover:bg-gray-100 cursor-pointer text-sm text-gray-700">
                                                <input type="checkbox" checked={reqFeatureFilter.includes(name)} onChange={(e) => toggleReqFeatureInFilter(name, e.target.checked)} className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500" />
                                                <span className="truncate">{name}</span>
                                            </label>
                                        ))
                                    )}
                                </div>
                            </div>
                        )}
                    </>
                );
            case 'expectedDeliveryDate':
                return (
                    <div className="flex items-center gap-1">
                        <span>{t('requirement.form.expectedDeliveryDate')}</span>
                        {renderSortButton('dueDate', 'requirement.sort.byDueDate')}
                    </div>
                );
            default:
                return null;
        }
    };

    const renderColumnTdContent = (colId: ReqTableColumnId, req: Requirement): React.ReactNode => {
        switch (colId) {
            case 'title':
                return (
                    <div className="min-w-0">
                        <div className="text-xs font-semibold text-gray-800 truncate" title={req.title}>{req.title}</div>
                        {req.prdId ? (
                            <div className="flex flex-wrap gap-1 mt-0.5">
                                <button type="button" onClick={(e) => { e.stopPropagation(); navigate('/product?reqTab=PRD'); }} className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-indigo-100 text-indigo-700 border border-indigo-200 hover:bg-indigo-200 transition-colors truncate max-w-full">
                                    <span className="truncate">{req.prdName || t('project.link.openPRDList')}</span>
                                </button>
                            </div>
                        ) : null}
                    </div>
                );
            case 'description': {
                const descContent = req.description ? ensureHtml(req.description) : '';
                return (
                    <div className="min-w-0 max-h-[4.5rem] overflow-y-auto text-xs text-gray-700 prose prose-sm max-w-none prose-p:my-0.5 prose-ul:my-0.5 prose-li:my-0 prose-p:text-xs prose-li:text-xs">
                        {descContent
                            ? <div dangerouslySetInnerHTML={{ __html: descContent }} />
                            : null}
                    </div>
                );
            }
            case 'branch': {
                const branch = req.cursorBranch || req.cursor_branch;
                return branch ? (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-medium bg-violet-100 text-violet-700 border border-violet-200 truncate max-w-full" title={branch}>
                        <GitBranch size={12} className="shrink-0" />
                        <span className="truncate">{branch}</span>
                    </span>
                ) : <span className="text-gray-400">—</span>;
            }
            case 'prdStatus': {
                const status = req.prdStatus || req.prd_status;
                const link = req.prdLink || req.prd_link;

                if (status === 'generating' && !link) {
                    return (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-medium bg-amber-100 text-amber-700 border border-amber-200">
                            <Loader2 size={12} className="shrink-0 animate-spin" />
                            <span>{t('requirement.prdStatus.generating') || 'Generating'}</span>
                        </span>
                    );
                }
                if (status === 'generated' || link) {
                    return (
                        <span className="inline-flex items-center gap-1 min-w-0">
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-medium bg-emerald-100 text-emerald-700 border border-emerald-200 shrink-0">
                                <CheckCircle2 size={12} className="shrink-0" />
                                <span>{t('requirement.prdStatus.generated') || 'Generated'}</span>
                            </span>
                            {link ? (
                                <a href={link} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="inline-flex items-center gap-0.5 text-xs text-blue-600 hover:underline truncate max-w-full" title={link}>
                                    <Link2 size={12} className="shrink-0" />
                                    <span className="truncate">{t('requirement.prdStatus.viewLink') || 'Link'}</span>
                                </a>
                            ) : null}
                        </span>
                    );
                }
                if (status === 'generating') {
                    return (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-medium bg-amber-100 text-amber-700 border border-amber-200">
                            <Loader2 size={12} className="shrink-0 animate-spin" />
                            <span>{t('requirement.prdStatus.generating') || 'Generating'}</span>
                        </span>
                    );
                }
                return <span className="text-gray-400">—</span>;
            }
            case 'createdBy':
                return <UserNameAvatar name={req.createdByName || req.createdBy || '-'} avatarSize={22} />;
            case 'sourceAndRisk':
                return (
                    <div className="flex flex-col gap-1">
                        {getSourceBadge(req.source, req.projectName, req.projectId)}
                        {(req.linkWarnings || []).filter((w) => w !== 'missing_rdtask_link').map((warning) => (
                            <span key={`${req.id}-${warning}`} className="inline-flex w-fit items-center px-2 py-0.5 rounded text-[10px] font-medium bg-rose-100 text-rose-700 border border-rose-200">{getLinkWarningLabel(warning)}</span>
                        ))}
                    </div>
                );
            case 'manager':
                return req.productManagerName ? (
                    <div className="flex items-center gap-2 min-w-0">
                        {(() => {
                            const pmUrl = getPrivateAvatarProxyUrl(req.productManagerAvatarUrl);
                            const pmName = req.productManagerName || '?';
                            const pmInitials = pmName.slice(0, 2).toUpperCase();
                            return pmUrl && pmUrl.length > 10 ? (
                                <img
                                    src={pmUrl}
                                    alt={req.productManagerName}
                                    className="w-6 h-6 rounded-full object-cover border border-gray-200 shrink-0"
                                />
                            ) : (
                                <div className="w-6 h-6 rounded-full bg-blue-100 text-blue-700 border border-blue-200 flex items-center justify-center text-[10px] font-semibold shrink-0">
                                    {pmInitials}
                                </div>
                            );
                        })()}
                        <span className="text-sm text-gray-700 truncate">{req.productManagerName}</span>
                    </div>
                ) : <span className="text-gray-400 text-sm">-</span>;
            case 'priority':
                return getPriorityBadge(req.priority);
            case 'status':
                return getRequirementStatusBadge(req.status);
            case 'productLine':
                return renderEntityPills(req.productLines, 'purple');
            case 'customer':
                return renderEntityPills(req.customers, 'blue', false, true);
            case 'involvedFeatures':
                return <span className="text-sm text-gray-700 line-clamp-2" title={(req.featureNames || []).join(', ')}>{(req.featureNames && req.featureNames.length > 0) ? req.featureNames.join(', ') : '-'}</span>;
            case 'expectedDeliveryDate':
                return (
                    <div className="flex items-center gap-1.5 text-sm text-gray-600">
                        <Calendar size={14} className="text-gray-400" />
                        {formatDate(req.expectedDeliveryDate || req.expected_delivery_date)}
                    </div>
                );
            default:
                return null;
        }
    };

    const handleEvaluatePRD = async (doc: PRDDocument) => {
        const pollEvaluationJob = async (jobId: string, prdId: string) => {
            const maxAttempts = 45;
            for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
                try {
                    const job = await api.getAsyncJobStatus(jobId);
                    const status = String(job?.status || '').toLowerCase();
                    const isDone = status === 'success' || status === 'failed' || status === 'error';
                    if (!isDone) {
                        await new Promise((resolve) => setTimeout(resolve, 2000));
                        continue;
                    }

                    const latest = await api.getPRDDocument(prdId).catch(() => null);
                    if (latest) {
                        setPrdDocuments((prev) => prev.map((item) => (
                            item.id === prdId
                                ? {
                                    ...item,
                                    status: latest.status,
                                    risk_evaluation: latest.risk_evaluation,
                                    updated_at: latest.updated_at
                                }
                                : item
                        )));
                        setPrdEvaluationModalData((prev) => (
                            prev && prev.id === prdId
                                ? {
                                    ...prev,
                                    status: latest.status,
                                    riskEvaluation: latest.risk_evaluation
                                }
                                : prev
                        ));
                    } else {
                        void loadPRDData();
                    }

                    setPrdEvaluationModalMode('report');
                    showNotification(
                        status === 'success'
                            ? (t('requirement.prd.evaluateSuccess') || 'Risk evaluation completed')
                            : (t('requirement.prd.error') || 'Risk evaluation failed'),
                        status === 'success' ? 'success' : 'error'
                    );
                    return;
                } catch {
                    await new Promise((resolve) => setTimeout(resolve, 2000));
                }
            }

            showNotification(t('requirement.prd.error') || 'Risk evaluation timeout', 'error');
        };

        try {
            setEvaluatingPRDId(doc.id);
            setIsEvaluatingPRD(true);
            setPrdEvaluationModalMode('queued');
            setPrdEvaluationModalData({
                id: doc.id,
                name: doc.name,
                version: doc.version,
                status: doc.status,
                riskEvaluation: doc.risk_evaluation
            });
            setShowPRDEvaluationModal(true);

            const job = await api.evaluatePRDRiskAsync(doc.id);
            setPrdDocuments((prev) => prev.map((item) => (
                item.id === doc.id
                    ? { ...item, status: 'Evaluating' }
                    : item
            )));
            setPrdEvaluationModalData((prev) => (
                prev && prev.id === doc.id
                    ? { ...prev, status: 'Evaluating' }
                    : prev
            ));
            showNotification(t('requirement.prd.evaluateSuccess'), 'success');
            if (job?.id) {
                void pollEvaluationJob(String(job.id), doc.id);
            } else {
                void loadPRDData();
            }
        } catch (error) {
            console.error('Failed to evaluate PRD risk', error);
            setPrdEvaluationModalMode('report');
            showNotification(t('requirement.prd.error'), 'error');
        } finally {
            setEvaluatingPRDId(null);
            setIsEvaluatingPRD(false);
        }
    };

    return (
        <StandardCardList
            title={t('roadmap.productRequirements.title')}
            subtitle={t('roadmap.productRequirements.subtitle')}
            titleIcon={<ClipboardList className="text-indigo-600" size={24} />}
            searchPlaceholder={t('requirement.search')}
            searchValue={searchTerm}
            onSearchChange={setSearchTerm}
            onSearchClear={() => setSearchTerm('')}
            headerActions={activeTab === 'REQUIREMENTS' ? (
                <button
                    onClick={() => {
                        setEditingRequirementId(undefined);
                        setIsRequirementDrawerReadOnly(false);
                        setIsDrawerOpen(true);
                    }}
                    className={STANDARD_CARD_LIST_STYLES.headerActionButtonPrimary}
                >
                    <Plus size={18} />
                    {t('requirement.add')}
                </button>
            ) : (
                <button
                    onClick={() => {
                        setEditingPRDId(undefined);
                        setIsPRDDrawerOpen(true);
                    }}
                    className={STANDARD_CARD_LIST_STYLES.headerActionButtonSecondary}
                >
                    <Plus size={18} />
                    {t('requirement.prd.addDocument')}
                </button>
            )}
            tabs={[
                { id: 'REQUIREMENTS', label: t('requirement.tab.requirements'), icon: <ClipboardList size={16} />, count: requirements.length, accent: 'indigo' },
                { id: 'PRD', label: t('requirement.tab.prd'), icon: <FileText size={16} />, count: prdTotal || prdDocuments.length, accent: 'purple' }
            ]}
            activeTab={activeTab}
            onTabChange={(tabId) => setActiveTab(tabId)}
            tabsActions={activeTab === 'REQUIREMENTS' ? (
                <div className="relative columns-dropdown">
                    <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); setShowColumnsDropdown((v) => !v); setShowSourceFilter(false); setShowPriorityFilter(false); setShowStatusFilter(false); setShowManagerFilter(false); setShowProductLineFilter(false); setShowCustomerFilter(false); setShowFeatureFilter(false); }}
                        className={`${STANDARD_CARD_LIST_STYLES.toolbarIconLabelButton} ${showColumnsDropdown ? 'bg-indigo-50 border-indigo-200 text-indigo-700' : ''}`}
                        title={t('requirement.table.chooseColumns') || 'Choose Columns'}
                    >
                        <Columns2 size={16} />
                        {t('requirement.table.columns') || 'Columns'}
                    </button>
                    {showColumnsDropdown && (
                        <div className="columns-dropdown absolute right-0 left-auto top-full mt-1 min-w-[240px] z-[100] bg-white border border-gray-200 rounded-lg shadow-lg">
                            <div className="px-4 py-2 border-b border-gray-100">
                                <label className="flex items-center gap-2 cursor-pointer text-sm font-medium text-gray-700">
                                    <input
                                        type="checkbox"
                                        checked={allColumnsVisible}
                                        onChange={(e) => toggleAllColumns(e.target.checked)}
                                        className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                                    />
                                    <span>{t('requirement.table.selectAll')}</span>
                                </label>
                            </div>
                            <div className="py-1 flex flex-col max-h-72 overflow-y-auto">
                                {columnOrder.map((colId) => {
                                    const col = getColumnConfig(colId);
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
                                    {t('requirement.table.resetColumnsToDefault')}
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            ) : null}
        >
            {/* Requirement detail panel (shared with iteration detail) */}
            <RequirementDetailPanel
                requirementId={selectedRequirementId}
                isOpen={!!selectedRequirement}
                onClose={closeRequirementDetail}
                onSaved={loadData}
            />

            {/* Tab Content */}
            {activeTab === 'REQUIREMENTS' && (
                <>
                    {/* Search Results Indicator */}
                    {searchTerm.trim() && (
                        <div className="px-5 py-2 bg-indigo-50 border-b border-indigo-100">
                            <p className="text-sm text-indigo-700">
                                {filteredRequirements.length === 0 ? (
                                    <>{t('requirement.noResults')}</>
                                ) : (
                                    <>{t('requirement.resultsFound')?.replace('{count}', String(filteredRequirements.length)) || `Found ${filteredRequirements.length} requirements`}</>
                                )}
                            </p>
                        </div>
                    )}

                    {/* Table: minWidth per column; listWrapper overflow-x-auto when total width exceeds card */}
                    <div className={STANDARD_CARD_LIST_STYLES.listWrapper}>
                        <table className="w-full text-left border-collapse table-auto">
                            <thead>
                                <tr className={STANDARD_CARD_LIST_STYLES.listHeadRow}>
                                    {orderedVisibleColumns.map((colId, colIdx) => {
                                        const col = getColumnConfig(colId);
                                        const isHighlighted = hoveredColumnId === colId;
                                        const stickyClass = col.sticky === 'left'
                                            ? `sticky left-0 z-[12] shadow-[2px_0_4px_rgba(0,0,0,0.06)] ${isHighlighted ? 'bg-[#f4f6fd]' : 'bg-gray-50'}`
                                            : col.sticky === 'right'
                                                ? `sticky right-0 z-[12] shadow-[-2px_0_4px_rgba(0,0,0,0.06)] ${isHighlighted ? 'bg-[#f4f6fd]' : 'bg-gray-50'}`
                                                : (isHighlighted ? 'bg-indigo-50/50' : '');
                                        const showTrigger = (hoveredColumnId === colId || columnMenuId === colId) && colId !== 'title';
                                        const showMenu = columnMenuId === colId;
                                        const groupByKey = COLUMN_GROUPBY_MAP[colId];
                                        const isGroupedByThis = groupByKey && reqGroupBy === groupByKey;
                                        return (
                                            <th
                                                key={colId}
                                                className={`px-6 py-4 font-medium text-xs relative whitespace-nowrap overflow-visible transition-colors duration-150 ${stickyClass} ${isHighlighted ? 'border-t-2 border-t-indigo-400' : 'border-t-2 border-t-transparent'}`}
                                                style={{ minWidth: col.minWidth }}
                                                onMouseEnter={() => setHoveredColumnId(colId)}
                                                onMouseLeave={() => { if (columnMenuId !== colId) setHoveredColumnId(null); }}
                                            >
                                                <div className="flex items-center gap-1">
                                                    <div className="flex-1 min-w-0">{renderColumnThContent(colId)}</div>
                                                    {colId !== 'title' && (
                                                        <button
                                                            type="button"
                                                            className={`col-action-menu shrink-0 p-0.5 rounded hover:bg-gray-200 text-gray-400 hover:text-gray-600 transition-opacity ${showTrigger ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
                                                            onClick={(e) => { e.stopPropagation(); closeAllFilterDropdowns(); setShowColumnsDropdown(false); setColumnMenuId(showMenu ? null : colId); }}
                                                            title={t('requirement.table.columnActions')}
                                                        >
                                                            <MoreVertical size={14} />
                                                        </button>
                                                    )}
                                                </div>
                                                {showMenu && (
                                                    <div className="col-action-menu absolute top-full right-0 mt-1 z-30 bg-white rounded-lg shadow-lg border border-gray-200 py-1 min-w-[140px]">
                                                        {colIdx > 0 && (
                                                            <button type="button" onClick={(e) => { e.stopPropagation(); moveColumn(colId, 'left'); setColumnMenuId(null); }} className="w-full text-left px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-100 flex items-center gap-2">
                                                                <ChevronLeft size={14} className="text-gray-400" />
                                                                {t('requirement.table.moveLeft')}
                                                            </button>
                                                        )}
                                                        {colIdx < orderedVisibleColumns.length - 1 && (
                                                            <button type="button" onClick={(e) => { e.stopPropagation(); moveColumn(colId, 'right'); setColumnMenuId(null); }} className="w-full text-left px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-100 flex items-center gap-2">
                                                                <ChevronRight size={14} className="text-gray-400" />
                                                                {t('requirement.table.moveRight')}
                                                            </button>
                                                        )}
                                                        <button type="button" onClick={(e) => { e.stopPropagation(); setColumnVisible(colId, false); setColumnMenuId(null); }} className="w-full text-left px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-100 flex items-center gap-2">
                                                            <EyeOff size={14} className="text-gray-400" />
                                                            {t('requirement.table.hideColumn')}
                                                        </button>
                                                        {groupByKey && (
                                                            <>
                                                                <div className="border-t border-gray-100 my-1" />
                                                                <button
                                                                    type="button"
                                                                    onClick={(e) => { e.stopPropagation(); setRequirementsGroupBy(isGroupedByThis ? 'none' : groupByKey); setColumnMenuId(null); }}
                                                                    className={`w-full text-left px-3 py-1.5 text-sm hover:bg-gray-100 flex items-center gap-2 ${isGroupedByThis ? 'text-indigo-600 font-medium' : 'text-gray-700'}`}
                                                                >
                                                                    <Layers size={14} className={isGroupedByThis ? 'text-indigo-500' : 'text-gray-400'} />
                                                                    {isGroupedByThis ? t('requirement.table.ungroupThis') : t('requirement.table.groupByThis')}
                                                                </button>
                                                            </>
                                                        )}
                                                    </div>
                                                )}
                                            </th>
                                        );
                                    })}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                                {groupedView.map(({ groupKey, groupLabel, count, items }) => (
                                    <React.Fragment key={groupKey}>
                                        {reqGroupBy !== 'none' && groupLabel && (
                                            <tr className="bg-gray-100 border-y border-gray-200 cursor-pointer select-none hover:bg-gray-200/60 transition-colors" onClick={() => toggleGroupCollapse(groupKey)}>
                                                <td colSpan={visibleColumnCount} className="px-6 py-2.5 text-sm font-semibold text-gray-700">
                                                    <span className="inline-flex items-center gap-1.5">
                                                        {collapsedGroups.has(groupKey)
                                                            ? <ChevronRight size={16} className="text-gray-500 shrink-0" />
                                                            : <ChevronDown size={16} className="text-gray-500 shrink-0" />}
                                                        {groupLabel}
                                                        <span className="font-normal text-gray-500">({count})</span>
                                                    </span>
                                                </td>
                                            </tr>
                                        )}
                                        {!(reqGroupBy !== 'none' && collapsedGroups.has(groupKey)) && items.map(req => (
                                            <tr
                                                key={req.id}
                                                onClick={() => { openRequirementDetail(req.id); }}
                                                className={`${STANDARD_CARD_LIST_STYLES.listRow} group`}
                                            >
                                                {orderedVisibleColumns.map((colId) => {
                                                    const col = getColumnConfig(colId);
                                                    const isColHighlighted = hoveredColumnId === colId;
                                                    const stickyClass = col.sticky === 'left'
                                                        ? `sticky left-0 z-[2] shadow-[2px_0_4px_rgba(0,0,0,0.06)] ${isColHighlighted ? 'bg-[#fafbff]' : 'bg-white'} group-hover:bg-[#fafbff]`
                                                        : col.sticky === 'right'
                                                            ? `sticky right-0 z-[2] shadow-[-2px_0_4px_rgba(0,0,0,0.06)] ${isColHighlighted ? 'bg-[#fafbff]' : 'bg-white'} group-hover:bg-[#fafbff]`
                                                            : (isColHighlighted ? 'bg-indigo-50/30' : '');
                                                    return (
                                                        <td
                                                            key={colId}
                                                            className={`px-6 py-3 transition-colors duration-150 ${stickyClass}`}
                                                            style={{ minWidth: col.minWidth }}
                                                            onMouseEnter={() => setHoveredColumnId(colId)}
                                                            onMouseLeave={() => { if (columnMenuId !== colId) setHoveredColumnId(null); }}
                                                        >
                                                            {renderColumnTdContent(colId, req)}
                                                        </td>
                                                    );
                                                })}
                                            </tr>
                                        ))}
                                    </React.Fragment>
                                ))}
                                {!loading && filteredRequirements.length === 0 && (
                                    <tr className="animate-fade-in">
                                        <td colSpan={visibleColumnCount} className="px-6 py-16 text-center text-gray-500">
                                            <div className="flex flex-col items-center gap-3">
                                                <div className="w-16 h-16 bg-gray-50 rounded-full flex items-center justify-center mb-1">
                                                    <ClipboardList size={32} className="text-gray-300" />
                                                </div>
                                                <p className="font-medium text-lg">{t('requirement.noRequirements')}</p>
                                                <p className="text-sm text-gray-400">
                                                    {searchTerm
                                                        ? t('requirement.tryAdjustingSearch')
                                                        : t('requirement.requirementsFromProjects')}
                                                </p>
                                            </div>
                                        </td>
                                    </tr>
                                )}
                                {loading && (
                                    <tr>
                                        <td colSpan={visibleColumnCount} className="px-6 py-20 text-center text-gray-500">
                                            <div className="flex flex-col items-center justify-center">
                                                <div className="w-8 h-8 border-4 border-indigo-200 border-t-indigo-600 rounded-full animate-spin mb-3"></div>
                                                <p>{t('common.loading')}</p>
                                            </div>
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>

                    {/* Pagination Footer */}
                    <CardListFooterPager
                        totalItems={reqTotalItems}
                        currentPage={reqPage}
                        pageSize={reqPageSize}
                        onPageChange={setReqPage}
                        onPageSizeChange={setReqPageSize}
                        labels={{
                            showing: t('common.showing'),
                            to: t('common.to'),
                            of: t('common.of'),
                            results: t('common.results'),
                            page: t('common.page'),
                            go: t('customerList.pagination.go') || t('requirement.prd.pagination.go') || 'Go',
                        }}
                    />
                </>
            )}

            {/* PRD Tab */}
            {activeTab === 'PRD' && (
                <div className="flex-1 flex flex-col">
                    {/* PRD Table */}
                    <div className={STANDARD_CARD_LIST_STYLES.listWrapper}>
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className={STANDARD_CARD_LIST_STYLES.listHeadRow}>
                                    <th className="px-6 py-4 font-medium w-[30%] min-w-[420px]">
                                        {t('requirement.prd.table.name')}
                                    </th>
                                    <th className="px-6 py-4 font-medium">
                                        {t('requirement.prd.table.file')}
                                    </th>
                                    <th className="px-6 py-4 font-medium">
                                        {t('requirement.prd.table.version')}
                                    </th>
                                    <th className="px-6 py-4 font-medium">
                                        {t('requirement.prd.table.owner')}
                                    </th>
                                    <th className="px-6 py-4 font-medium">
                                        {t('requirement.prd.table.status')}
                                    </th>
                                    <th className="px-6 py-4 font-medium w-[18%] min-w-[260px] max-w-[280px]">
                                        {t('requirement.prd.table.riskEvaluation')}
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                                {filteredPRDDocuments.map((doc) => (
                                    <tr
                                        key={doc.id}
                                        onClick={() => {
                                            setEditingPRDId(doc.id);
                                            setIsPRDDrawerOpen(true);
                                        }}
                                        className={`${STANDARD_CARD_LIST_STYLES.listRow} hover:bg-purple-50/30`}
                                    >
                                        <td className="px-6 py-4 font-medium text-gray-800 w-[30%] min-w-[420px]">{doc.name || t('roadmap.common.emptyValue')}</td>
                                        <td className="px-6 py-4 text-sm text-gray-600">{doc.file_path || t('roadmap.common.emptyValue')}</td>
                                        <td className="px-6 py-4 text-sm text-gray-600">{doc.version || t('roadmap.common.emptyValue')}</td>
                                        <td className="px-6 py-4 text-sm text-gray-600">
                                            <div className="flex items-center gap-2 min-w-0">
                                                {(() => {
                                                    const ownerUrl = getPrivateAvatarProxyUrl(doc.ownerAvatarUrl);
                                                    const ownerLabel = String(doc.ownerName ?? '?');
                                                    const ownerInitials = ownerLabel.slice(0, 2).toUpperCase();
                                                    return ownerUrl && ownerUrl.length > 10 ? (
                                                        <img
                                                            src={ownerUrl}
                                                            alt={t('requirement.prd.ownerAvatarAlt')}
                                                            className="w-7 h-7 rounded-full object-cover border border-gray-200 shrink-0"
                                                        />
                                                    ) : (
                                                        <div className="w-7 h-7 rounded-full bg-purple-100 text-purple-700 border border-purple-200 flex items-center justify-center text-xs font-semibold shrink-0">
                                                            {ownerInitials}
                                                        </div>
                                                    );
                                                })()}
                                                <span className="truncate">{doc.ownerName || t('roadmap.common.emptyValue')}</span>
                                            </div>
                                        </td>
                                        <td className="px-6 py-4">
                                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-purple-100 text-purple-700">
                                                {t(`requirement.prd.status.${(doc.status || 'Draft').toLowerCase()}`) || doc.status || t('requirement.prd.status.draft')}
                                            </span>
                                        </td>
                                        <td className="px-6 py-4 text-sm text-gray-600 relative w-[18%] min-w-[260px] max-w-[280px] overflow-hidden">
                                            <RiskBadge risk={extractRiskLevel(doc.risk_evaluation)} />
                                            <div className="absolute right-3 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity inline-flex items-center gap-2 pointer-events-none group-hover:pointer-events-auto">
                                                <button
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        openPRDEvaluationModal(doc);
                                                    }}
                                                    disabled={!doc.risk_evaluation}
                                                    className={`${STANDARD_CARD_LIST_STYLES.hoverActionLabelButton} text-blue-700/95 bg-blue-50/85 border border-blue-200/80 hover:bg-blue-100/90 disabled:opacity-50 disabled:cursor-not-allowed`}
                                                >
                                                    {t('requirement.prd.report')}
                                                </button>
                                                <button
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        void handleEvaluatePRD(doc);
                                                    }}
                                                    disabled={evaluatingPRDId === doc.id}
                                                    className={`${STANDARD_CARD_LIST_STYLES.hoverActionLabelButton} text-amber-700/95 bg-amber-50/85 border border-amber-200/80 hover:bg-amber-100/90 disabled:opacity-60 disabled:cursor-not-allowed`}
                                                >
                                                    {evaluatingPRDId === doc.id
                                                        ? t('requirement.prd.evaluating')
                                                        : t('requirement.prd.evaluateRisk')}
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                                {prdLoading && (
                                    <tr>
                                        <td colSpan={6} className="px-6 py-8 text-center text-gray-500">
                                            <Loader2 className="w-6 h-6 animate-spin inline-block mr-2" />
                                            {t('requirement.loading') || 'Loading…'}
                                        </td>
                                    </tr>
                                )}
                                {!prdLoading && !loading && filteredPRDDocuments.length === 0 && (
                                    <tr>
                                        <td colSpan={6} className="px-6 py-12">
                                            <div className="text-center">
                                                <div className="w-16 h-16 bg-purple-100 rounded-full flex items-center justify-center mx-auto mb-4">
                                                    <FileText size={32} className="text-purple-600" />
                                                </div>
                                                <h4 className="text-lg font-medium text-gray-800 mb-2">
                                                    {t('requirement.prd.noPRDs')}
                                                </h4>
                                                <p className="text-gray-500 mb-4">
                                                    {t('requirement.prd.getStarted')}
                                                </p>
                                            </div>
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>

                    {/* Footer: 与客户列表/代理商一致的分页 UI */}
                    {useMockData ? (
                        <div className="px-6 py-4 border-t border-gray-100 bg-gray-50 text-xs text-gray-500">
                            {t('requirement.showing')?.replace('{count}', String(filteredPRDDocuments.length)) || `Showing ${filteredPRDDocuments.length}`}
                            <span className="ml-2 text-gray-400">
                                {t('requirement.totalRequirements')?.replace('{total}', String(prdDocuments.length)) || `Total: ${prdDocuments.length}`}
                            </span>
                        </div>
                    ) : (
                        <CardListFooterPager
                            totalItems={prdTotal}
                            currentPage={prdPage}
                            pageSize={prdPageSize}
                            onPageChange={setPrdPage}
                            onPageSizeChange={setPrdPageSize}
                            labels={{
                                showing: t('common.showing'),
                                to: t('common.to'),
                                of: t('common.of'),
                                results: t('common.results'),
                                page: t('common.page'),
                                go: t('customerList.pagination.go') || t('requirement.prd.pagination.go') || 'Go',
                            }}
                        />
                    )}
                </div>
            )}

            {/* Requirement Drawer */}
            <ProductRequirementDrawer
                isOpen={isDrawerOpen}
                onClose={closeRequirementDrawer}
                onSaved={() => {
                    loadData();
                }}
                requirementId={editingRequirementId}
                readOnly={isRequirementDrawerReadOnly}
            />

            <PRDDocumentDrawer
                isOpen={isPRDDrawerOpen}
                onClose={() => {
                    setIsPRDDrawerOpen(false);
                    setEditingPRDId(undefined);
                }}
                onSaved={() => {
                    loadData();
                    setPrdPage(1);
                    void loadPRDData(1);
                }}
                documentId={editingPRDId}
            />

            {showPRDEvaluationModal && createPortal(
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
                    <div
                        className="absolute inset-0 bg-black/30 backdrop-blur-sm transition-opacity"
                        onClick={() => {
                            setPrdEvaluationModalMode('report');
                            setShowPRDEvaluationModal(false);
                        }}
                    />
                    <div className="relative w-full max-w-5xl bg-white rounded-xl shadow-2xl animate-scale-in max-h-[90vh] overflow-y-auto">
                        <div className="p-6">
                            <div className="flex items-center justify-between mb-6">
                                <div className="flex items-center gap-3">
                                    <div className="w-10 h-10 rounded-full bg-purple-100 flex items-center justify-center">
                                        <Sparkles className="text-purple-600" size={20} />
                                    </div>
                                    <div>
                                        <h2 className="text-xl font-bold text-gray-800">
                                            {t('requirement.prd.evaluationTitle')}
                                        </h2>
                                        {prdEvaluationModalData && (
                                            <p className="text-sm text-gray-500">
                                                {prdEvaluationModalData.name} {prdEvaluationModalData.version ? `· ${prdEvaluationModalData.version}` : ''}
                                            </p>
                                        )}
                                    </div>
                                </div>
                                <button
                                    onClick={() => {
                                        setPrdEvaluationModalMode('report');
                                        setShowPRDEvaluationModal(false);
                                    }}
                                    className="p-2 hover:bg-gray-100 rounded-full transition-colors"
                                >
                                    <span className="text-gray-400 text-2xl">×</span>
                                </button>
                            </div>

                            {prdEvaluationModalMode === 'queued' ? (
                                <div className="py-12 text-center">
                                    {isEvaluatingPRD ? (
                                        <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-purple-600 mb-4"></div>
                                    ) : (
                                        <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-emerald-100 text-emerald-700 mb-4 text-xl">✓</div>
                                    )}
                                    <p className="text-gray-700">
                                        {isEvaluatingPRD ? t('requirement.prd.evaluating') : t('requirement.prd.evaluateSuccess')}
                                    </p>
                                    <p className="text-sm text-gray-400 mt-2">{t('requirement.prd.evaluatingHint')}</p>
                                    <button
                                        onClick={() => {
                                            setPrdEvaluationModalMode('report');
                                            setShowPRDEvaluationModal(false);
                                        }}
                                        className="mt-6 px-6 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors font-medium"
                                    >
                                        {t('common.close')}
                                    </button>
                                </div>
                            ) : (
                                <div className="space-y-4">
                                    {(() => {
                                        const report = parseRiskReport(prdEvaluationModalData?.riskEvaluation);
                                        if (!report) {
                                            return (
                                                <div className="bg-gray-50 rounded-lg p-4 border border-gray-200">
                                                    <div className="text-center text-gray-400 py-8 italic">
                                                        {t('requirement.prd.noRiskEvaluation')}
                                                    </div>
                                                </div>
                                            );
                                        }

                                        const renderListBlock = (title: string, items: string[], accentClass: string) => (
                                            <div className="bg-white rounded-lg border border-gray-200 p-4">
                                                <h4 className={`text-sm font-semibold mb-3 ${accentClass}`}>{title}</h4>
                                                {items.length > 0 ? (
                                                    <ul className="space-y-2">
                                                        {items.map((item, index) => (
                                                            <li key={`${title}-${index}`} className="text-sm text-gray-700 leading-relaxed flex items-start gap-2">
                                                                <span className="text-gray-400 mt-0.5">•</span>
                                                                <span>{item}</span>
                                                            </li>
                                                        ))}
                                                    </ul>
                                                ) : (
                                                    <p className="text-sm text-gray-400">-</p>
                                                )}
                                            </div>
                                        );

                                        return (
                                            <div className="space-y-4">
                                                <div className="bg-gradient-to-r from-purple-50 to-blue-50 rounded-lg p-4 border border-purple-100">
                                                    <div className="flex flex-wrap items-center gap-3 justify-between">
                                                        <div className="space-y-1">
                                                            <div className="text-xs text-gray-500">{t('requirement.prd.labels.model')}</div>
                                                            <div className="text-sm font-medium text-gray-700">{report.model || t('roadmap.common.emptyValue')}</div>
                                                        </div>
                                                        <div className="space-y-1">
                                                            <div className="text-xs text-gray-500">{t('requirement.prd.labels.prompt')}</div>
                                                            <div className="text-sm font-medium text-gray-700">{report.promptVersion || t('roadmap.common.emptyValue')}</div>
                                                        </div>
                                                        <div className="space-y-1">
                                                            <div className="text-xs text-gray-500">{t('requirement.prd.labels.confidence')}</div>
                                                            <div className="text-sm font-medium text-gray-700">
                                                                {report.confidence !== undefined ? `${report.confidence}%` : '-'}
                                                            </div>
                                                        </div>
                                                        <div className="space-y-1">
                                                            <div className="text-xs text-gray-500">{t('requirement.prd.labels.overallRisk')}</div>
                                                            <RiskBadge risk={report.overallRisk} />
                                                        </div>
                                                        <div className="space-y-1 min-w-[220px]">
                                                            <div className="text-xs text-gray-500">{t('requirement.prd.labels.decision')}</div>
                                                            <div className="text-sm font-semibold text-gray-800">{report.decision || t('roadmap.common.emptyValue')}</div>
                                                        </div>
                                                    </div>
                                                </div>

                                                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                                                    {renderListBlock(t('requirement.prd.labels.topRisks'), report.topRisks, 'text-red-700')}
                                                    {renderListBlock(t('requirement.prd.labels.mitigations'), report.mitigations, 'text-green-700')}
                                                </div>
                                                {renderListBlock(t('requirement.prd.labels.compliance'), report.compliance, 'text-blue-700')}

                                                <details className="bg-gray-50 rounded-lg border border-gray-200 p-3">
                                                    <summary className="text-xs text-gray-500 cursor-pointer select-none">{t('requirement.prd.labels.rawText')}</summary>
                                                    <pre className="mt-2 text-xs text-gray-600 whitespace-pre-wrap font-sans leading-relaxed">
                                                        {report.rawBody}
                                                    </pre>
                                                </details>
                                            </div>
                                        );
                                    })()}
                                    <div className="flex justify-end pt-2 border-t border-gray-200">
                                        <button
                                            onClick={async () => {
                                                if (!prdEvaluationModalData?.id) return;
                                                await api.submitPRDEvaluationFeedback(prdEvaluationModalData.id, { verdict: 'accepted' });
                                                showNotification(t('requirement.prd.feedbackAccepted'), 'success');
                                            }}
                                            className="mr-2 px-4 py-2 bg-emerald-100 text-emerald-700 rounded-lg hover:bg-emerald-200 transition-colors font-medium text-sm"
                                        >
                                            {t('requirement.prd.feedback.accept')}
                                        </button>
                                        <button
                                            onClick={async () => {
                                                if (!prdEvaluationModalData?.id) return;
                                                await api.submitPRDEvaluationFeedback(prdEvaluationModalData.id, { verdict: 'rejected' });
                                                showNotification(t('requirement.prd.feedbackRejected'), 'success');
                                            }}
                                            className="mr-2 px-4 py-2 bg-rose-100 text-rose-700 rounded-lg hover:bg-rose-200 transition-colors font-medium text-sm"
                                        >
                                            {t('requirement.prd.feedback.reject')}
                                        </button>
                                        <button
                                            onClick={() => {
                                                setPrdEvaluationModalMode('report');
                                                setShowPRDEvaluationModal(false);
                                            }}
                                            className="px-6 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors font-medium"
                                        >
                                            {t('common.close')}
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </div>,
                document.body
            )}
        </StandardCardList>
    );
};

export default ProductRequirementsList;
