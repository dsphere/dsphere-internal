import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Archive, ArrowDown, ArrowLeft, ArrowUp, ArrowUpDown, Check, CheckCircle2, ChevronDown, Columns2, Download, Eye, Filter, GripVertical, Link2, Loader2, MoreHorizontal, Plus, RotateCcw, Search, Sparkles, Trash2, Upload, X } from 'lucide-react';
import * as XLSX from 'xlsx';
import { api } from '../../../services/api';
import ConfirmDialog from '../../uicontrols/ConfirmDialog';
import { STANDARD_CARD_LIST_STYLES } from '../../uicontrols/StandardCardList';
import { ProductLine, ProductIteration, QATestCase, QATestCaseArchive, QATestCaseArchiveDetail, QATestCaseArchiveItem, QATestCaseArchiveModule, QATestCaseResourceMenuRefV1 } from '../../../types';
import CardListFooterPager from '../../uicontrols/CardListFooterPager';
import QAModuleTreeSidebar from '../QAModuleTreeSidebar';
import QACatalogTreeSidebar, { type CatalogTreeSelection } from '../QACatalogTreeSidebar';
import ProductLineMultiSelect from '../../uicontrols/ProductLineMultiSelect';
import StandardDrawer from '../../uicontrols/StandardDrawer';
import type { ModuleTreeNode } from '../hooks/useQAModuleTree';
import MemberAvatarName from '../shared/MemberAvatarName';
import { parseMenuJsonToRootRecord } from '../../../utils/resourceVersionMenuStrategyParse';

interface QATestCasesTabProps {
    testCases: QATestCase[];
    search: string;
    setSearch: (value: string) => void;
    setParam: (key: string, value?: string | null) => void;
    onSearchCommit?: (value: string) => void;
    t: (key: string) => string;
    navigate: (to: string) => void;
    pageTab: 'inventory' | 'testcases' | 'dashboard' | 'environment';
    stripHtml: (value?: string) => string;
    productLines: ProductLine[];
    productLineMetaMap: Map<string, ProductLine>;
    copyCaseLink: (caseId: string) => Promise<void>;
    copiedCaseId: string | null;
    setIsAiModalOpen: (open: boolean) => void;
    setIsCreateDrawerOpen: (open: boolean) => void;
    onImported: () => Promise<void>;
    pagination?: { page: number; limit: number; total: number; totalPages: number };
    onPageChange?: (page: number) => void;
    onPageSizeChange?: (limit: number) => void;
    onCatalogFilterChange?: (params: {
        productLineId?: string | null;
        moduleDomain?: string | null;
        moduleNodeUid?: string | null;
        moduleNodePath?: string | null;
    }) => void;
}

interface QAImportPreviewRow {
    rowNumber: number;
    payload: Partial<QATestCase>;
    unresolvedReasons: string[];
}

const IMPORT_PRIORITY_OPTIONS = ['Level 1', 'Level 2', 'Level 3', 'Level 4', 'Level 5'] as const;
const IMPORT_TEST_CASE_TYPE_OPTIONS = [
    'Unit Testing',
    'Interface Testing',
    'Functional Testing',
    'Performance Testing',
    'Security Testing',
    'Compatibility Testing',
    'Reliability Testing',
    'Others'
] as const;
const IMPORT_APPLICABLE_PHASE_OPTIONS = [
    'Unit Testing Phase',
    'Functional Testing Phase',
    'Integration Testing Phase',
    'System Testing Phase',
    'Smoke Testing Phase',
    'Version Verification Phase'
] as const;
const IMPORT_TEST_CASE_TYPE_KEY_MAP: Record<string, string> = {
    'Unit Testing': 'unit',
    'Interface Testing': 'interface',
    'Functional Testing': 'functional',
    'Performance Testing': 'performance',
    'Security Testing': 'security',
    'Compatibility Testing': 'compatibility',
    'Reliability Testing': 'reliability',
    'Others': 'others'
};
const IMPORT_APPLICABLE_PHASE_KEY_MAP: Record<string, string> = {
    'Unit Testing Phase': 'unit',
    'Functional Testing Phase': 'functional',
    'Integration Testing Phase': 'integration',
    'System Testing Phase': 'system',
    'Smoke Testing Phase': 'smoke',
    'Version Verification Phase': 'versionVerification'
};
const normalizeText = (value: unknown) => String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[\s_\-]+/g, '');

type ImportMenuNode = {
    uid: string;
    name: string;
    path: string;
    segments: Array<{ uid: string; name: string }>;
    resourceVersionId: string;
    versionLabel?: string;
};

const matchByNormalized = (value: string, options: string[]) => {
    const normalized = normalizeText(value);
    if (!normalized) return '';
    const exact = options.find((item) => normalizeText(item) === normalized);
    if (exact) return exact;
    const partial = options.find((item) => normalizeText(item).includes(normalized) || normalized.includes(normalizeText(item)));
    return partial || '';
};

const QATestCasesTab: React.FC<QATestCasesTabProps> = ({
    testCases,
    search,
    setSearch,
    setParam,
    onSearchCommit,
    t,
    navigate,
    pageTab,
    stripHtml,
    productLines,
    productLineMetaMap,
    copyCaseLink,
    copiedCaseId,
    setIsAiModalOpen,
    setIsCreateDrawerOpen,
    onImported,
    pagination,
    onPageChange,
    onPageSizeChange,
    onCatalogFilterChange
}) => {
    const [catalogSelection, setCatalogSelection] = useState<CatalogTreeSelection | null>(null);
    const lastCatalogFilterPayloadRef = useRef<string>('');

    useEffect(() => {
        const productLineId = String(catalogSelection?.productLineId || '').trim();
        const moduleDomain = String(catalogSelection?.domain || '').trim();
        const moduleNodeUid = String(catalogSelection?.nodeUid || '').trim();
        const moduleNodePath = (catalogSelection?.nodePathLabels || [])
            .map((label) => String(label || '').trim())
            .filter(Boolean)
            .join(' / ');

        const payload = {
            productLineId: productLineId || null,
            moduleDomain: moduleDomain || null,
            moduleNodeUid: moduleNodeUid || null,
            moduleNodePath: moduleNodePath || null
        };
        const payloadKey = JSON.stringify(payload);
        if (payloadKey === lastCatalogFilterPayloadRef.current) return;
        lastCatalogFilterPayloadRef.current = payloadKey;
        onCatalogFilterChange?.(payload);
    }, [catalogSelection, onCatalogFilterChange]);

    const getPriorityBadgeClass = (priority?: string | null) => {
        switch (String(priority || '').trim()) {
            case 'Level 1':
                return 'bg-red-50 text-red-700 border-red-200';
            case 'Level 2':
                return 'bg-orange-50 text-orange-700 border-orange-200';
            case 'Level 3':
                return 'bg-amber-50 text-amber-700 border-amber-200';
            case 'Level 4':
                return 'bg-blue-50 text-blue-700 border-blue-200';
            case 'Level 5':
                return 'bg-gray-100 text-gray-700 border-gray-200';
            default:
                return 'bg-gray-100 text-gray-700 border-gray-200';
        }
    };

    const getCaseStatusBadgeClass = (status?: string | null) => {
        switch (status) {
            case 'PendingReview': return 'bg-yellow-100 text-yellow-800';
            case 'Normal': return 'bg-green-100 text-green-800';
            case 'Blocked': return 'bg-red-100 text-red-800';
            case 'Researching': return 'bg-blue-100 text-blue-800';
            default: return 'bg-gray-100 text-gray-600';
        }
    };

    const getCaseStatusKey = (status?: string | null) => {
        switch (status) {
            case 'PendingReview': return 'pendingReview';
            case 'Normal': return 'normal';
            case 'Blocked': return 'blocked';
            case 'Researching': return 'researching';
            default: return 'pendingReview';
        }
    };

    type CaseColumnId = 'priority' | 'caseStatus' | 'productLine' | 'qaModule' | 'createdBy' | 'createdAt' | 'updatedAt' | 'result';
    const CASE_ALL_COLUMN_IDS: CaseColumnId[] = ['priority', 'caseStatus', 'productLine', 'qaModule', 'createdBy', 'createdAt', 'updatedAt', 'result'];
    const CASE_COLUMN_CONFIG: Record<CaseColumnId, { labelKey: string }> = {
        priority: { labelKey: 'qa.field.priority' },
        caseStatus: { labelKey: 'qa.field.caseStatus' },
        productLine: { labelKey: 'qa.field.productLine' },
        qaModule: { labelKey: 'qa.field.qaModule' },
        createdBy: { labelKey: 'qa.case.colCreatedBy' },
        createdAt: { labelKey: 'qa.case.colCreatedAt' },
        updatedAt: { labelKey: 'qa.table.updatedAt' },
        result: { labelKey: 'qa.case.colResult' },
    };
    const CASE_DEFAULT_VISIBLE: CaseColumnId[] = ['priority', 'caseStatus', 'createdBy', 'createdAt', 'updatedAt', 'result'];
    const CASE_COL_VIS_KEY = 'qa.testcases.visibleColumns';
    const CASE_COL_ORDER_KEY = 'qa.testcases.columnOrder';

    const [visibleColumns, setVisibleColumns] = useState<Set<string>>(() => {
        try {
            const raw = localStorage.getItem(CASE_COL_VIS_KEY);
            if (raw) { const arr = JSON.parse(raw); if (Array.isArray(arr)) return new Set(arr); }
        } catch { /* use default */ }
        return new Set<string>(CASE_DEFAULT_VISIBLE);
    });
    const [columnOrder, setColumnOrder] = useState<CaseColumnId[]>(() => {
        try {
            const raw = localStorage.getItem(CASE_COL_ORDER_KEY);
            if (raw) {
                const arr = JSON.parse(raw) as string[];
                const valid = arr.filter((id): id is CaseColumnId => CASE_ALL_COLUMN_IDS.includes(id as CaseColumnId));
                const missing = CASE_ALL_COLUMN_IDS.filter((id) => !valid.includes(id));
                if (valid.length > 0) return [...valid, ...missing];
            }
        } catch { /* use default */ }
        return [...CASE_ALL_COLUMN_IDS];
    });
    const [showColumnsDropdown, setShowColumnsDropdown] = useState(false);
    const [draggedColumnId, setDraggedColumnId] = useState<CaseColumnId | null>(null);
    const columnsDropdownRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!showColumnsDropdown) return;
        const handle = (e: MouseEvent) => { if (columnsDropdownRef.current && !columnsDropdownRef.current.contains(e.target as Node)) setShowColumnsDropdown(false); };
        document.addEventListener('mousedown', handle);
        return () => document.removeEventListener('mousedown', handle);
    }, [showColumnsDropdown]);

    useEffect(() => {
        localStorage.setItem(CASE_COL_VIS_KEY, JSON.stringify([...visibleColumns]));
    }, [visibleColumns]);
    useEffect(() => {
        localStorage.setItem(CASE_COL_ORDER_KEY, JSON.stringify(columnOrder));
    }, [columnOrder]);

    const allColumnsVisible = CASE_ALL_COLUMN_IDS.every((id) => visibleColumns.has(id));
    const toggleAllColumns = (checked: boolean) => {
        setVisibleColumns(checked ? new Set(CASE_ALL_COLUMN_IDS) : new Set<string>());
    };
    const toggleColumn = (colId: CaseColumnId) => {
        setVisibleColumns((prev) => { const next = new Set(prev); if (next.has(colId)) next.delete(colId); else next.add(colId); return next; });
    };
    const handleColumnDragStart = (colId: CaseColumnId) => setDraggedColumnId(colId);
    const handleColumnDragOver = (e: React.DragEvent) => e.preventDefault();
    const handleColumnDrop = (targetId: CaseColumnId) => {
        if (!draggedColumnId || draggedColumnId === targetId) return;
        setColumnOrder((prev) => {
            const next = prev.filter((id) => id !== draggedColumnId);
            const idx = next.indexOf(targetId);
            next.splice(idx, 0, draggedColumnId);
            return next;
        });
        setDraggedColumnId(null);
    };
    const resetColumnSettings = () => {
        setVisibleColumns(new Set<string>(CASE_DEFAULT_VISIBLE));
        setColumnOrder([...CASE_ALL_COLUMN_IDS]);
        setShowColumnsDropdown(false);
        localStorage.removeItem(CASE_COL_VIS_KEY);
        localStorage.removeItem(CASE_COL_ORDER_KEY);
    };

    const lastVisibleTableColumn = useMemo((): 'title' | CaseColumnId => {
        let last: 'title' | CaseColumnId = 'title';
        for (const col of columnOrder) {
            if (visibleColumns.has(col)) last = col;
        }
        return last;
    }, [visibleColumns]);

    const [sortBy, setSortBy] = useState<'priority' | 'updated' | null>(null);
    const [sortOrder, setSortOrder] = useState<'asc' | 'desc' | null>(null);
    const [filterStatus, setFilterStatus] = useState<string>('');
    const [filterPriority, setFilterPriority] = useState<string>('');
    const [filterCreator, setFilterCreator] = useState<string>('');
    const [filterDateFrom, setFilterDateFrom] = useState<string>('');
    const [filterDateTo, setFilterDateTo] = useState<string>('');
    const [showFilters, setShowFilters] = useState(false);
    const activeFilterCount = [filterStatus, filterPriority, filterCreator, filterDateFrom || filterDateTo].filter(Boolean).length;
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
    const [rowReviewOpenCaseId, setRowReviewOpenCaseId] = useState<string | null>(null);
    const [showBatchDeleteConfirm, setShowBatchDeleteConfirm] = useState(false);
    const [deleteTargetIds, setDeleteTargetIds] = useState<string[]>([]);
    const [batchProcessing, setBatchProcessing] = useState(false);
    const [showMoreToolbarMenu, setShowMoreToolbarMenu] = useState(false);
    const moreToolbarMenuRef = useRef<HTMLDivElement>(null);
    const importInputRef = useRef<HTMLInputElement | null>(null);
    const [isImportModalOpen, setIsImportModalOpen] = useState(false);
    const [isParsingImport, setIsParsingImport] = useState(false);
    const [isImporting, setIsImporting] = useState(false);
    const [importFileName, setImportFileName] = useState('');
    const [importSkippedRows, setImportSkippedRows] = useState(0);
    const [importPreviewRows, setImportPreviewRows] = useState<QAImportPreviewRow[]>([]);
    const [blockUnresolvedRows, setBlockUnresolvedRows] = useState(true);
    const [importError, setImportError] = useState('');
    const [selectedImportProductLineId, setSelectedImportProductLineId] = useState<string>('');
    // Archive state
    const [subView, setSubView] = useState<'cases' | 'archives'>('cases');
    const [isArchiveDialogOpen, setIsArchiveDialogOpen] = useState(false);
    const [archiveCreating, setArchiveCreating] = useState(false);
    const [archiveIterations, setArchiveIterations] = useState<ProductIteration[]>([]);
    const [archiveFormIteration, setArchiveFormIteration] = useState('');
    const [archiveFormVersion, setArchiveFormVersion] = useState('');
    const [archiveFormRemark, setArchiveFormRemark] = useState('');
    const [archiveSelectedPLs, setArchiveSelectedPLs] = useState<Set<string>>(new Set());
    const [archiveList, setArchiveList] = useState<QATestCaseArchive[]>([]);
    const [archiveListLoading, setArchiveListLoading] = useState(false);
    const [archiveDetail, setArchiveDetail] = useState<QATestCaseArchiveDetail | null>(null);
    const [archiveDetailLoading, setArchiveDetailLoading] = useState(false);
    const [archiveTreeNodes, setArchiveTreeNodes] = useState<ModuleTreeNode[]>([]);
    const [archiveTreeExpanded, setArchiveTreeExpanded] = useState<Set<string>>(new Set());
    const [archiveTreeSelected, setArchiveTreeSelected] = useState<string | null>(null);
    const [archiveCaseDetailOpen, setArchiveCaseDetailOpen] = useState(false);
    const [archiveActiveCase, setArchiveActiveCase] = useState<QATestCaseArchiveItem | null>(null);
    const [archiveCasesPage, setArchiveCasesPage] = useState(1);
    const [archiveCasesLimit, setArchiveCasesLimit] = useState(20);
    const [memberDirectoryById, setMemberDirectoryById] = useState<Map<string, { name: string; avatarUrl?: string }>>(new Map());

    const loadArchiveList = useCallback(async () => {
        setArchiveListLoading(true);
        try {
            const data = await api.getQATestCaseArchives();
            setArchiveList(data || []);
        } catch (e) {
            console.error('Failed to load archives:', e);
        } finally {
            setArchiveListLoading(false);
        }
    }, []);

    useEffect(() => {
        if (subView === 'archives') {
            void loadArchiveList();
        }
    }, [subView, loadArchiveList]);

    const openArchiveDialog = useCallback(async () => {
        setArchiveFormIteration('');
        setArchiveFormVersion('');
        setArchiveFormRemark('');
        setArchiveSelectedPLs(new Set(productLines.map(pl => pl.id)));
        try {
            const iters = await api.getProductIterationsDirectory();
            setArchiveIterations(iters || []);
        } catch {
            setArchiveIterations([]);
        }
        setIsArchiveDialogOpen(true);
    }, [productLines]);

    const handleArchiveConfirm = useCallback(async () => {
        if (archiveSelectedPLs.size === 0) return;
        setArchiveCreating(true);
        try {
            for (const plId of archiveSelectedPLs) {
                try {
                    await api.createQATestCaseArchive({
                        productLineId: plId,
                        iterationId: archiveFormIteration || null,
                        version: archiveFormVersion || null,
                        remark: archiveFormRemark || ''
                    });
                } catch (e) {
                    console.error(`Failed to archive product line ${plId}:`, e);
                }
            }
            setIsArchiveDialogOpen(false);
            setSubView('archives');
            await loadArchiveList();
        } finally {
            setArchiveCreating(false);
        }
    }, [archiveSelectedPLs, archiveFormIteration, archiveFormVersion, archiveFormRemark, loadArchiveList]);

    const resolveArchiveItemModuleKey = useCallback((item: QATestCaseArchiveItem): string | null => {
        const path = String(item.qaModulePath || '').trim();
        if (path) return `path:${path}`;
        if (item.qaModuleId) return String(item.qaModuleId);
        return null;
    }, []);

    const buildArchiveTreeFromItemsLegacy = useCallback((items: QATestCaseArchiveDetail['items'], plId: string, plName: string): ModuleTreeNode[] => {
        const nodeMap = new Map<string, ModuleTreeNode>();
        for (const item of items) {
            const moduleKey = resolveArchiveItemModuleKey(item);
            const modulePath = String(item.qaModulePath || '').trim();
            if (!moduleKey || !modulePath) continue;
            if (nodeMap.has(moduleKey)) continue;
            const segments = modulePath.split(' / ').filter(Boolean);
            let parentChildren: ModuleTreeNode[] | null = null;
            for (let i = 0; i < segments.length; i++) {
                const segKey = segments.slice(0, i + 1).join(' / ');
                if (!nodeMap.has(segKey)) {
                    const isLeaf = i === segments.length - 1;
                    const node: ModuleTreeNode = {
                        id: isLeaf ? moduleKey : `path_${segKey}`,
                        name: segments[i],
                        sourceUid: null,
                        moduleNo: isLeaf ? (item as any).moduleNo ?? null : null,
                        productLineId: plId,
                        productLineName: plName,
                        isProductLine: false,
                        children: [],
                    };
                    nodeMap.set(segKey, node);
                    if (parentChildren) {
                        const exists = parentChildren.find(c => c.name === node.name);
                        if (!exists) parentChildren.push(node);
                    }
                }
                parentChildren = nodeMap.get(segKey)!.children;
            }
        }
        const topLevel: ModuleTreeNode[] = [];
        for (const item of items) {
            const modulePath = String(item.qaModulePath || '').trim();
            if (!modulePath) continue;
            const segments = modulePath.split(' / ').filter(Boolean);
            if (segments.length > 0) {
                const topKey = segments[0];
                const node = nodeMap.get(topKey);
                if (node && !topLevel.includes(node)) topLevel.push(node);
            }
        }
        return topLevel;
    }, [resolveArchiveItemModuleKey]);

    const buildArchiveTreeFromSnapshot = useCallback((modules: QATestCaseArchiveModule[], plId: string, plName: string): ModuleTreeNode[] => {
        if (!Array.isArray(modules) || modules.length <= 0) return [];
        const nodeByKey = new Map<string, ModuleTreeNode>();
        const parentByKey = new Map<string, string | null>();
        const orderByKey = new Map<string, number>();
        modules.forEach((moduleRow, index) => {
            const key = String(moduleRow.moduleKey || '').trim();
            if (!key) return;
            const name = String(moduleRow.moduleName || '').trim() || String(moduleRow.modulePath || key).split(' / ').pop() || key;
            nodeByKey.set(key, {
                id: key,
                name,
                sourceUid: moduleRow.moduleUid || null,
                moduleNo: null,
                productLineId: plId,
                productLineName: plName,
                isProductLine: false,
                children: [],
            });
            parentByKey.set(key, moduleRow.parentModuleKey ? String(moduleRow.parentModuleKey) : null);
            orderByKey.set(key, Number(moduleRow.sortOrder ?? index));
        });

        const roots: ModuleTreeNode[] = [];
        const linkedChildren = new Set<string>();
        for (const [key, node] of nodeByKey.entries()) {
            const parentKey = parentByKey.get(key);
            if (parentKey && nodeByKey.has(parentKey)) {
                nodeByKey.get(parentKey)!.children.push(node);
                linkedChildren.add(key);
            }
        }
        for (const [key, node] of nodeByKey.entries()) {
            if (!linkedChildren.has(key)) roots.push(node);
        }
        const sortNodes = (list: ModuleTreeNode[]) => {
            list.sort((a, b) => {
                const orderA = orderByKey.get(a.id) ?? 0;
                const orderB = orderByKey.get(b.id) ?? 0;
                if (orderA !== orderB) return orderA - orderB;
                return String(a.name || '').localeCompare(String(b.name || ''));
            });
            list.forEach((node) => sortNodes(node.children));
        };
        sortNodes(roots);
        return roots;
    }, []);

    const handleViewArchiveDetail = useCallback(async (archiveId: string) => {
        setArchiveDetailLoading(true);
        setArchiveTreeSelected(null);
        setArchiveCaseDetailOpen(false);
        setArchiveActiveCase(null);
        try {
            const detail = await api.getQATestCaseArchiveDetail(archiveId);
            setArchiveDetail(detail);

            if (detail.productLineId) {
                const plName = detail.productLineName || '';
                const modules = (detail.modules || []).length > 0
                    ? buildArchiveTreeFromSnapshot(detail.modules || [], detail.productLineId, plName)
                    : buildArchiveTreeFromItemsLegacy(detail.items || [], detail.productLineId, plName);
                const root: ModuleTreeNode = {
                    id: `pl_${detail.productLineId}`, name: plName, sourceUid: null,
                    moduleNo: null,
                    productLineId: detail.productLineId!, productLineName: plName,
                    isProductLine: true, children: modules,
                };
                setArchiveTreeNodes([root]);
                setArchiveTreeExpanded(new Set([root.id]));
            } else {
                setArchiveTreeNodes([]);
            }
        } catch (e) {
            console.error('Failed to load archive detail:', e);
        } finally {
            setArchiveDetailLoading(false);
        }
    }, [buildArchiveTreeFromItemsLegacy, buildArchiveTreeFromSnapshot]);

    const archiveTreeToggleExpand = useCallback((key: string) => {
        setArchiveTreeExpanded(prev => {
            const next = new Set(prev);
            if (next.has(key)) next.delete(key); else next.add(key);
            return next;
        });
    }, []);

    const collectArchiveModuleIds = useCallback((node: ModuleTreeNode): string[] => {
        const ids: string[] = [];
        if (!node.isProductLine) ids.push(node.id);
        for (const child of node.children) ids.push(...collectArchiveModuleIds(child));
        return ids;
    }, []);

    const archiveFilteredItems = useMemo(() => {
        if (!archiveDetail) return [];
        const items = archiveDetail.items || [];
        if (!archiveTreeSelected) return items;
        const findNode = (nodes: ModuleTreeNode[]): ModuleTreeNode | null => {
            for (const n of nodes) {
                if (n.id === archiveTreeSelected) return n;
                const found = findNode(n.children);
                if (found) return found;
            }
            return null;
        };
        const node = findNode(archiveTreeNodes);
        if (!node) return items;
        if (node.isProductLine) return items;
        const allowedIds = new Set(collectArchiveModuleIds(node));
        return items.filter((item) => {
            const moduleKey = resolveArchiveItemModuleKey(item);
            return moduleKey ? allowedIds.has(moduleKey) : false;
        });
    }, [archiveDetail, archiveTreeSelected, archiveTreeNodes, collectArchiveModuleIds, resolveArchiveItemModuleKey]);

    useEffect(() => {
        setArchiveCasesPage(1);
    }, [archiveTreeSelected, archiveDetail?.id]);

    const archiveFilteredTotal = archiveFilteredItems.length;
    const archiveFilteredTotalPages = Math.max(1, Math.ceil(archiveFilteredTotal / archiveCasesLimit));
    const archiveFilteredItemsPage = useMemo(() => {
        const safePage = Math.min(archiveCasesPage, archiveFilteredTotalPages);
        const start = (safePage - 1) * archiveCasesLimit;
        return archiveFilteredItems.slice(start, start + archiveCasesLimit);
    }, [archiveCasesLimit, archiveCasesPage, archiveFilteredItems, archiveFilteredTotalPages]);

    useEffect(() => {
        if (archiveCasesPage > archiveFilteredTotalPages) {
            setArchiveCasesPage(archiveFilteredTotalPages);
        }
    }, [archiveCasesPage, archiveFilteredTotalPages]);

    const openArchiveCaseDetail = useCallback((item: QATestCaseArchiveItem) => {
        setArchiveActiveCase(item);
        setArchiveCaseDetailOpen(true);
    }, []);

    const logImportParse = (...args: any[]) => {
        console.log('[QA Import Parse]', ...args);
    };
    const localizeTestCaseType = (value: unknown) => {
        const label = String(value || '').trim();
        if (!label) return '-';
        const key = IMPORT_TEST_CASE_TYPE_KEY_MAP[label] || 'others';
        return t(`qa.option.testCaseType.${key}`);
    };
    const localizeApplicablePhase = (value: unknown) => {
        const label = String(value || '').trim();
        if (!label) return '';
        const key = IMPORT_APPLICABLE_PHASE_KEY_MAP[label] || 'versionVerification';
        return t(`qa.option.applicablePhase.${key}`);
    };
    const localizeUnresolvedField = (field: string) => {
        switch (field) {
            case 'product line':
                return t('qa.import.field.productLine');
            case 'product page':
                return t('qa.import.field.productPage');
            case 'product feature':
                return t('qa.import.field.productFeature');
            case 'module':
                return t('qa.field.qaModule');
            case 'steps':
                return t('qa.import.field.steps');
            default:
                return field;
        }
    };

    const resolveLineMeta = (item: QATestCase) => {
        const productLine = item.productLineId ? productLineMetaMap.get(String(item.productLineId)) : null;
        const lineName = item.productLineName || productLine?.name || t('qa.catalog.unassignedProductLine');
        const lineKey = String(item.productLineId || lineName);
        return { lineKey, lineName };
    };
    const handleSortToggle = (field: 'priority' | 'updated') => {
        if (sortBy !== field) {
            setSortBy(field);
            setSortOrder('desc');
            return;
        }
        if (sortOrder === 'desc') {
            setSortOrder('asc');
            return;
        }
        setSortBy(null);
        setSortOrder(null);
    };
    const unresolvedPreviewRows = useMemo(
        () => importPreviewRows.filter((row) => row.unresolvedReasons.length > 0),
        [importPreviewRows]
    );
    const importBlockedByStrictMode = blockUnresolvedRows && unresolvedPreviewRows.length > 0;

    const resetImportState = () => {
        setImportFileName('');
        setImportSkippedRows(0);
        setImportPreviewRows([]);
        setImportError('');
        setBlockUnresolvedRows(true);
        setSelectedImportProductLineId('');
    };
    const closeImportModal = () => {
        if (isImporting || isParsingImport) return;
        setIsImportModalOpen(false);
        resetImportState();
    };
    const parseStepsFallback = (raw: string) => {
        const lines = String(raw || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
        if (lines.length === 0) return [{ stepNumber: 1, stepDescription: '', expectedResult: '' }];
        return lines.map((line, index) => ({
            stepNumber: index + 1,
            stepDescription: line.replace(/^\d+[\.\)\-:\s]*/, '').trim(),
            expectedResult: ''
        }));
    };
    const parseNumberedItems = (raw: string) => {
        const text = String(raw || '').replace(/\r\n/g, '\n').trim();
        if (!text) return [] as string[];
        const lines = text.split('\n').map((line) => String(line || '').trim());
        const numberLine = /^\s*(\d+)\s*[\.\)\-、:：]?\s*(.*)$/;
        const items: string[] = [];
        let buffer: string | null = null;
        let hasAnyNumberedLine = false;
        const flush = () => {
            if (buffer == null) return;
            const value = String(buffer || '').trim();
            // In numbered mode we must preserve empty placeholders (e.g. "1.").
            if (hasAnyNumberedLine) {
                items.push(value);
            } else if (value) {
                items.push(value);
            }
            buffer = null;
        };
        for (const line of lines) {
            if (!line) continue;
            const match = line.match(numberLine);
            if (match && Number.isFinite(Number(match[1]))) {
                hasAnyNumberedLine = true;
                flush();
                buffer = String(match[2] || '');
                continue;
            }
            buffer = buffer == null ? line : `${buffer}\n${line}`;
        }
        flush();
        if (hasAnyNumberedLine) {
            return items;
        }
        // No numbering marker: treat each non-empty line as one block.
        const plainLines = lines.filter(Boolean);
        return plainLines.length > 0 ? plainLines : [text];
    };
    const isSingleEmptyExpectationMarker = (raw: string) => {
        const text = String(raw || '').replace(/\r\n/g, '\n').trim();
        if (!text) return false;
        const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
        if (lines.length !== 1) return false;
        const line = lines[0];
        return /^\s*1\s*[\.\)\-、:：]?\s*$/.test(line);
    };
    const normalizeModulePath = (raw: string) => {
        const normalized = String(raw || '')
            .replace(/\r\n/g, '\n')
            .replace(/[\\>＞→|]+/g, '/')
            .replace(/\s*\/\s*/g, '/')
            .replace(/\n+/g, '/')
            .trim();
        if (!normalized) return '';
        return normalized
            .split('/')
            .map((part) => normalizeText(part))
            .filter(Boolean)
            .join('/');
    };
    const buildTestStepsFromRaw = (stepsRaw: string, expectionsRaw: string) => {
        const stepItems = parseNumberedItems(stepsRaw);
        const expectionItems = parseNumberedItems(expectionsRaw);
        if (stepItems.length === 0 && expectionItems.length === 0) {
            return parseStepsFallback(stepsRaw);
        }
        const safeSteps = stepItems.length > 0 ? stepItems : [''];
        if (isSingleEmptyExpectationMarker(expectionsRaw)) {
            return safeSteps.map((stepText, index) => ({
                stepNumber: index + 1,
                stepDescription: stepText,
                expectedResult: ''
            }));
        }
        const safeExpections = expectionItems.length > 0
            ? expectionItems
            : (String(expectionsRaw || '').trim() ? [String(expectionsRaw || '').trim()] : []);
        const result = safeSteps.map((stepText, index) => ({
            stepNumber: index + 1,
            stepDescription: stepText,
            expectedResult: String(safeExpections[index] || '').trim()
        }));
        // Keep non-1:1 scenarios stable: one expected applies to all steps.
        if (safeExpections.length === 1 && safeSteps.length > 1) {
            const shared = String(safeExpections[0] || '').trim();
            return result.map((row) => ({ ...row, expectedResult: shared }));
        }
        return result;
    };
    const resolvePriority = (raw: string) => {
        const text = String(raw || '').trim();
        const numericMatch = text.match(/\d+/);
        const n = numericMatch ? Number(numericMatch[0]) : NaN;
        if (n === 1) return 'Level 1';
        if (n === 2) return 'Level 2';
        if (n === 3) return 'Level 3';
        if (n === 4) return 'Level 4';
        if (n === 5) return 'Level 5';
        return 'Level 3';
    };
    const resolveTestCaseType = (raw: string) => {
        const matched = matchByNormalized(raw, [...IMPORT_TEST_CASE_TYPE_OPTIONS]);
        if (matched) return matched as QATestCase['testCaseType'];
        const text = normalizeText(raw);
        if (text.includes('unit') || text.includes('单元')) return 'Unit Testing';
        if (text.includes('interface') || text.includes('api') || text.includes('接口')) return 'Interface Testing';
        if (text.includes('functional') || text.includes('功能')) return 'Functional Testing';
        if (text.includes('performance') || text.includes('性能')) return 'Performance Testing';
        if (text.includes('security') || text.includes('安全')) return 'Security Testing';
        if (text.includes('compatibility') || text.includes('兼容')) return 'Compatibility Testing';
        if (text.includes('reliability') || text.includes('稳定') || text.includes('可靠')) return 'Reliability Testing';
        return 'Others';
    };
    const resolveApplicablePhases = (raw: string | string[]) => {
        const list = Array.isArray(raw) ? raw : String(raw || '').split(/[,;/|\n]+/);
        const normalized = Array.from(new Set(list
            .map((x) => {
                const value = String(x || '').trim();
                const matched = matchByNormalized(value, [...IMPORT_APPLICABLE_PHASE_OPTIONS]);
                if (matched) return matched;
                const text = normalizeText(value);
                if (text.includes('unit') || text.includes('单元')) return 'Unit Testing Phase';
                if (text.includes('functional') || text.includes('功能')) return 'Functional Testing Phase';
                if (text.includes('integration') || text.includes('集成')) return 'Integration Testing Phase';
                if (text.includes('system') || text.includes('系统')) return 'System Testing Phase';
                if (text.includes('smoke') || text.includes('冒烟')) return 'Smoke Testing Phase';
                if (text.includes('version') || text.includes('版本') || text.includes('验收')) return 'Version Verification Phase';
                return '';
            })
            .filter(Boolean)));
        return normalized as QATestCase['applicablePhase'];
    };
    const getFeatureCatalog = async (productLineId: string, cache: Map<string, Array<{ page: string; feature: string }>>) => {
        const key = String(productLineId || '');
        if (!key) return [] as Array<{ page: string; feature: string }>;
        if (cache.has(key)) return cache.get(key) || [];
        const features = await api.getProductLineFeatures(key);
        const catalog = (Array.isArray(features) ? features : []).map((item: any) => ({
            page: String(item.page_menu || '').trim(),
            feature: String(item.feature_name || '').trim()
        })).filter((item: any) => item.page && item.feature);
        cache.set(key, catalog);
        return catalog;
    };
    const handleImportFile = async (file: File) => {
        if (!file) return;
        try {
            setIsParsingImport(true);
            setImportError('');
            setImportFileName(file.name);
            logImportParse('start', { fileName: file.name, fileSize: file.size, fileType: file.type });
            const buffer = await file.arrayBuffer();
            const workbook = XLSX.read(buffer, { type: 'array' });
            const sheet = workbook.Sheets[workbook.SheetNames[0]];
            const rows = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1 });
            logImportParse('workbook loaded', {
                sheetName: workbook.SheetNames[0],
                totalRows: rows.length
            });
            if (rows.length < 2) {
                setImportPreviewRows([]);
                setImportError(t('qa.import.error.emptyFile'));
                logImportParse('abort: empty file (no data rows)');
                return;
            }

            const header = (rows[0] || []).map((h) => normalizeText(h));
            const findIdx = (...names: string[]) => header.findIndex((h) => names.some((name) => {
                const n = normalizeText(name);
                return h === n || h.includes(n) || n.includes(h);
            }));
            const productLineIdx = findIdx('product line', '所属产品', '产品线', '产品');
            const featureIdx = findIdx('product feature', 'feature name', 'feature', '所属模块', '模块');
            const titleIdx = findIdx('case title', 'title', '用例标题', '标题');
            const preconditionsIdx = findIdx('preconditions', 'precondition', '前置条件');
            const stepsIdx = findIdx('steps', 'step', '步骤');
            const expectionsIdx = findIdx('expections', 'expectations', 'description', '预期');
            const priorityIdx = findIdx('priorty', 'priority', '优先级');
            const typeIdx = findIdx('test case type', 'testcasetype', '用例类型');
            const phaseIdx = findIdx('applicable phase', 'applicablephase', '适用阶段');
            const caseIdIdx = findIdx('id', '用例id');
            logImportParse('header parsed', {
                normalizedHeader: header,
                columnIndex: {
                    featureIdx,
                    titleIdx,
                    preconditionsIdx,
                    stepsIdx,
                    expectionsIdx,
                    priorityIdx,
                    typeIdx,
                    phaseIdx
                }
            });

            if (!selectedImportProductLineId) {
                setImportPreviewRows([]);
                setImportError(t('qa.import.error.selectProductLine'));
                logImportParse('abort: no product line selected');
                return;
            }

            if (titleIdx < 0) {
                setImportPreviewRows([]);
                setImportError(t('qa.import.error.missingColumns'));
                logImportParse('abort: missing title column');
                return;
            }

            const sourceRows = rows.slice(1);
            const previewRows: QAImportPreviewRow[] = [];
            let skippedRows = 0;
            logImportParse('parse rows begin', {
                dataRowCount: sourceRows.length,
                selectedImportProductLineId,
                mode: 'direct-no-ai'
            });

            let importMenuNodes: ImportMenuNode[] = [];
            try {
                const versions = await api.getProductLineResourceVersions(selectedImportProductLineId);
                const activeVersion = (versions || []).find((row: any) => row?.is_active) || (versions || [])[0];
                if (activeVersion?.id) {
                    const versionId = String(activeVersion.id);
                    const versionLabel = String(activeVersion.version || '').trim() || undefined;
                    const detail = await api.getLicenseResourceVersion(versionId);
                    const menuRecord = parseMenuJsonToRootRecord(detail?.menu_json);
                    const walkNode = (
                        node: unknown,
                        parentPath: string,
                        parentSegments: Array<{ uid: string; name: string }>
                    ) => {
                        if (!node || typeof node !== 'object' || Array.isArray(node)) return;
                        const rawNode = node as Record<string, unknown>;
                        const uid = String(rawNode.uid ?? rawNode.id ?? rawNode.code ?? '').trim();
                        if (!uid) return;
                        const name = String(rawNode.name ?? rawNode.title ?? rawNode.label ?? uid).trim() || uid;
                        const path = parentPath ? `${parentPath} / ${name}` : name;
                        const segments = [...parentSegments, { uid, name }];
                        importMenuNodes.push({
                            uid,
                            name,
                            path,
                            segments,
                            resourceVersionId: versionId,
                            ...(versionLabel ? { versionLabel } : {})
                        });
                        const children = Array.isArray(rawNode.children) ? rawNode.children : [];
                        children.forEach((child) => walkNode(child, path, segments));
                    };
                    Object.values(menuRecord || {}).forEach((rootNode) => walkNode(rootNode, '', []));
                };
            } catch { /* ignore */ }

            const resolveQaModule = (rawModule: string): ImportMenuNode | null => {
                if (!rawModule) return null;

                const trimmed = String(rawModule).trim();
                const byUid = importMenuNodes.find((m) => m.uid === trimmed);
                if (byUid) {
                    return byUid;
                }

                const n = normalizeModulePath(rawModule);
                if (!n) return null;

                let found = importMenuNodes.find((m) => normalizeModulePath(m.path) === n);
                if (found) return found;

                const inputSegments = n.split('/');
                const inputLeaf = inputSegments[inputSegments.length - 1];

                found = importMenuNodes.find((m) => {
                    const mp = normalizeModulePath(m.path);
                    const segs = mp.split('/');
                    if (segs.length !== inputSegments.length) return false;
                    return segs.every((s, i) => s === inputSegments[i]);
                });
                if (found) return found;

                const nameMatches = importMenuNodes.filter((m) => normalizeText(m.name) === inputLeaf);
                if (nameMatches.length === 1) return nameMatches[0];

                if (nameMatches.length > 1 && inputSegments.length > 1) {
                    const bestMatch = nameMatches.find((m) => {
                        const mp = normalizeModulePath(m.path);
                        return mp === n || mp.endsWith('/' + n) || n.endsWith('/' + mp);
                    });
                    if (bestMatch) return bestMatch;
                }

                if (inputSegments.length > 1) {
                    const candidates = importMenuNodes
                        .filter((m) => {
                            const mp = normalizeModulePath(m.path);
                            return mp.endsWith('/' + inputLeaf) || mp === inputLeaf;
                        })
                        .sort((a, b) => normalizeModulePath(b.path).length - normalizeModulePath(a.path).length);
                    if (candidates.length > 0) {
                        const best = candidates.find((m) => {
                            const mp = normalizeModulePath(m.path);
                            return n.endsWith(mp) || mp.endsWith(n);
                        });
                        if (best) return best;
                        return null;
                    }
                }

                // Duplicate leaf names across different directories are ambiguous.
                if (nameMatches.length > 1) return null;
                return nameMatches[0] || null;
            };

            for (let index = 0; index < sourceRows.length; index += 1) {
                const row = sourceRows[index];
                const raw = {
                    productFeature: featureIdx >= 0 ? String(row[featureIdx] || '').trim() : '',
                    caseTitle: String(row[titleIdx] || '').trim(),
                    preconditions: preconditionsIdx >= 0 ? String(row[preconditionsIdx] || '').trim() : '',
                    steps: stepsIdx >= 0 ? String(row[stepsIdx] || '').trim() : '',
                    expections: expectionsIdx >= 0 ? String(row[expectionsIdx] || '').trim() : '',
                    priorty: priorityIdx >= 0 ? String(row[priorityIdx] || '').trim() : '',
                    testCaseType: typeIdx >= 0 ? String(row[typeIdx] || '').trim() : '',
                    applicablePhase: phaseIdx >= 0 ? String(row[phaseIdx] || '').trim() : '',
                    caseId: caseIdIdx >= 0 ? String(row[caseIdIdx] || '').trim() : ''
                };
                logImportParse('row raw', { rowNumber: index + 2, raw });
                if (!raw.caseTitle) {
                    skippedRows += 1;
                    logImportParse('row skipped: empty title', { rowNumber: index + 2 });
                    continue;
                }

                const resolvedLineId = String(selectedImportProductLineId || '').trim();
                const resolvedModule = resolveQaModule(raw.productFeature);
                const normalizedSteps = buildTestStepsFromRaw(raw.steps, raw.expections);
                const unresolvedReasons: string[] = [];
                if (!resolvedLineId) unresolvedReasons.push('product line');
                if (raw.productFeature && !resolvedModule) unresolvedReasons.push('module');
                logImportParse('row resolved', {
                    rowNumber: index + 2,
                    resolvedLineId,
                    resolvedModuleId: resolvedModule?.uid,
                    resolvedModulePath: resolvedModule?.path,
                    stepCount: normalizedSteps.length,
                    unresolvedReasons
                });

                const parsedCaseNo = raw.caseId ? parseInt(raw.caseId, 10) : NaN;
                const payloadResourceRef: QATestCaseResourceMenuRefV1 | null = resolvedModule
                    ? {
                        v: 1,
                        resourceVersionId: resolvedModule.resourceVersionId,
                        domain: 'menu',
                        ...(resolvedModule.versionLabel ? { versionLabel: resolvedModule.versionLabel } : {}),
                        segments: resolvedModule.segments
                    }
                    : null;
                previewRows.push({
                    rowNumber: index + 2,
                    unresolvedReasons,
                    payload: {
                        title: String(raw.caseTitle || '').trim(),
                        ...(Number.isFinite(parsedCaseNo) && parsedCaseNo > 0 ? { caseNo: parsedCaseNo } : {}),
                        productLineId: resolvedLineId || null,
                        qaModuleId: null,
                        qaModulePath: resolvedModule?.path || null,
                        qaResourceMenuRef: payloadResourceRef,
                        preconditions: String(raw.preconditions || '').trim(),
                        expections: String(raw.expections || '').trim(),
                        priority: resolvePriority(String(raw.priorty || '')),
                        caseStatus: 'PendingReview',
                        testCaseType: resolveTestCaseType(String(raw.testCaseType || '')),
                        applicablePhase: resolveApplicablePhases(raw.applicablePhase || ''),
                        testSteps: normalizedSteps
                    }
                });
            }

            setImportSkippedRows(skippedRows);
            setImportPreviewRows(previewRows);
            logImportParse('parse completed', {
                totalRows: sourceRows.length,
                parsedRows: previewRows.length,
                skippedRows,
                unresolvedRows: previewRows.filter((x) => x.unresolvedReasons.length > 0).length
            });
            if (previewRows.length === 0) {
                setImportError(t('qa.import.error.noValidRows'));
                logImportParse('completed with no valid rows');
            }
        } catch (error) {
            console.error('Failed to parse QA batch import file:', error);
            setImportPreviewRows([]);
            setImportError(t('qa.import.error.parseFailed'));
            logImportParse('parse failed', error);
        } finally {
            setIsParsingImport(false);
            logImportParse('end');
        }
    };
    const handleConfirmImport = async () => {
        if (importPreviewRows.length === 0) {
            setImportError(t('qa.import.error.uploadFirst'));
            return;
        }
        if (importBlockedByStrictMode) return;
        try {
            setIsImporting(true);
            setImportError('');
            let failCount = 0;
            for (const row of importPreviewRows) {
                try {
                    await api.createQATestCase(row.payload);
                } catch (e) {
                    failCount += 1;
                    console.error(`Failed to import row ${row.rowNumber}:`, e);
                }
            }
            if (failCount > 0) {
                setImportError(`${failCount} / ${importPreviewRows.length} rows failed to import`);
            }
            await onImported();
            if (failCount === 0) {
                setIsImportModalOpen(false);
                resetImportState();
            }
        } catch (error) {
            console.error('Failed to import QA test cases:', error);
            setImportError((error as Error)?.message || t('qa.import.error.importFailed'));
        } finally {
            setIsImporting(false);
        }
    };

    const handleDownloadTemplate = () => {
        const headers = [
            t('qa.field.productLine'),
            t('qa.field.qaModule'),
            t('qa.field.title'),
            t('qa.field.preconditions'),
            t('qa.field.testSteps'),
            t('qa.field.expectedResult'),
            t('qa.field.priority'),
            t('qa.field.testCaseType'),
            t('qa.field.applicablePhase'),
            'ID',
        ];
        const exampleRow = [
            'DSphere',
            '系统设置 / 用户管理',
            '验证用户登录功能',
            '1. 已注册账号\n2. 网络正常',
            '1. 打开登录页\n2. 输入账号密码\n3. 点击登录',
            '1. 页面正常显示\n2. 输入框可输入\n3. 跳转到首页',
            'Level 2',
            'Functional Testing',
            'Functional Testing Phase',
            '',
        ];
        const ws = XLSX.utils.aoa_to_sheet([headers, exampleRow]);
        const colWidths = [16, 24, 28, 28, 36, 36, 12, 20, 24, 10];
        ws['!cols'] = colWidths.map(w => ({ wch: w }));
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Template');
        XLSX.writeFile(wb, 'test_case_import_template.xlsx');
    };


    const creatorOptions = useMemo(() => {
        const names = new Set<string>();
        for (const tc of testCases) {
            const name = tc.createdByName || tc.assignedToName;
            if (name) names.add(name);
        }
        return Array.from(names).sort((a, b) => a.localeCompare(b));
    }, [testCases]);

    const filteredTestCases = useMemo(() => {
        let result = testCases;
        if (filterStatus) {
            result = result.filter((item) => item.caseStatus === filterStatus);
        }
        if (filterPriority) {
            result = result.filter((item) => String(item.priority || 'Level 3') === filterPriority);
        }
        if (filterCreator) {
            result = result.filter((item) => (item.createdByName || item.assignedToName || '') === filterCreator);
        }
        if (filterDateFrom) {
            const from = new Date(filterDateFrom).getTime();
            result = result.filter((item) => item.createdAt && new Date(item.createdAt).getTime() >= from);
        }
        if (filterDateTo) {
            const to = new Date(filterDateTo).setHours(23, 59, 59, 999);
            result = result.filter((item) => item.createdAt && new Date(item.createdAt).getTime() <= to);
        }
        if (sortBy && sortOrder) {
            result = [...result].sort((a, b) => {
                if (sortBy === 'priority') {
                    const order: Record<string, number> = {
                        'Level 1': 5,
                        'Level 2': 4,
                        'Level 3': 3,
                        'Level 4': 2,
                        'Level 5': 1
                    };
                    const aValue = order[String(a.priority || 'Level 3')] || 0;
                    const bValue = order[String(b.priority || 'Level 3')] || 0;
                    return sortOrder === 'desc' ? bValue - aValue : aValue - bValue;
                }
                const aTime = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
                const bTime = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
                return sortOrder === 'desc' ? bTime - aTime : aTime - bTime;
            });
        }
        return result;
    }, [testCases, filterStatus, filterPriority, filterCreator, filterDateFrom, filterDateTo, sortBy, sortOrder, catalogSelection]);

    const caseNavIds = useMemo(
        () => filteredTestCases.map((item) => String(item.id || '')).filter(Boolean),
        [filteredTestCases]
    );

    const openCaseDetail = useCallback((testCase: QATestCase) => {
        const params = new URLSearchParams();
        params.set('qaTab', pageTab);
        if (pagination?.page) params.set('casePage', String(pagination.page));
        if (pagination?.limit) params.set('caseLimit', String(pagination.limit));
        const navPayload = caseNavIds.join(',');
        // Keep URL size bounded while still enabling quick prev/next navigation.
        if (navPayload.length > 0 && navPayload.length <= 3500) {
            params.set('caseNav', navPayload);
        }
        navigate(`/qa/${encodeURIComponent(testCase.id)}?${params.toString()}`);
    }, [caseNavIds, navigate, pageTab, pagination?.limit, pagination?.page]);

    useEffect(() => {
        const memberIds = Array.from(
            new Set(
                [
                    ...filteredTestCases.flatMap((item) => [item.createdBy, item.assignedTo]),
                    ...archiveList.map((arc) => arc.archivedBy),
                    ...((archiveDetail?.items || []).flatMap((item) => [item.createdBy, item.assignedTo])),
                    archiveDetail?.archivedBy
                ]
                    .filter((memberId): memberId is string => Boolean(memberId))
                    .map((memberId) => String(memberId))
            )
        );
        if (!memberIds.length) {
            setMemberDirectoryById(new Map());
            return;
        }
        let cancelled = false;
        api.getCustomerDirectoryMembers(memberIds)
            .then((rows) => {
                if (cancelled) return;
                const nextMap = new Map<string, { name: string; avatarUrl?: string }>();
                (Array.isArray(rows) ? rows : []).forEach((member) => {
                    nextMap.set(String(member.id), {
                        name: String(member.name || '-'),
                        avatarUrl: member.avatarUrl || undefined
                    });
                });
                setMemberDirectoryById(nextMap);
            })
            .catch(() => {
                if (!cancelled) setMemberDirectoryById(new Map());
            });
        return () => { cancelled = true; };
    }, [filteredTestCases, archiveList, archiveDetail]);

    const caseTotalCount = useMemo(() => {
        return Number(pagination?.total ?? testCases.length);
    }, [pagination?.total, testCases.length]);

    const toggleSelect = (id: string) => {
        setSelectedIds(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id); else next.add(id);
            return next;
        });
    };
    const toggleSelectAll = () => {
        if (selectedIds.size === filteredTestCases.length) {
            setSelectedIds(new Set());
        } else {
            setSelectedIds(new Set(filteredTestCases.map(tc => tc.id)));
        }
    };
    const isAllSelected = filteredTestCases.length > 0 && selectedIds.size === filteredTestCases.length;

    useEffect(() => {
        if (!rowReviewOpenCaseId) return;
        const handle = (e: MouseEvent) => {
            const root = document.querySelector(`[data-qa-case-review-anchor="${rowReviewOpenCaseId}"]`);
            if (root && !root.contains(e.target as Node)) setRowReviewOpenCaseId(null);
        };
        document.addEventListener('mousedown', handle);
        return () => document.removeEventListener('mousedown', handle);
    }, [rowReviewOpenCaseId]);

    useEffect(() => {
        if (!showMoreToolbarMenu) return;
        const handle = (e: MouseEvent) => {
            if (moreToolbarMenuRef.current && !moreToolbarMenuRef.current.contains(e.target as Node)) {
                setShowMoreToolbarMenu(false);
            }
        };
        document.addEventListener('mousedown', handle);
        return () => document.removeEventListener('mousedown', handle);
    }, [showMoreToolbarMenu]);

    const runCaseReview = useCallback(async (ids: string[], action: 'approve' | 'continue') => {
        if (ids.length === 0 || batchProcessing) return;
        setBatchProcessing(true);
        try {
            if (action === 'approve') {
                await api.batchUpdateCaseStatus(ids, 'Normal');
            }
            setRowReviewOpenCaseId(null);
            setSelectedIds((prev) => {
                const next = new Set(prev);
                ids.forEach((id) => next.delete(id));
                return next;
            });
            if (onImported) await onImported();
        } catch (error) {
            console.error('Case review failed:', error);
        } finally {
            setBatchProcessing(false);
        }
    }, [batchProcessing, onImported]);

    const handleConfirmDeleteCases = useCallback(async () => {
        if (deleteTargetIds.length === 0 || batchProcessing) return;
        setBatchProcessing(true);
        try {
            await api.batchDeleteTestCases(deleteTargetIds);
            setSelectedIds((prev) => {
                const next = new Set(prev);
                deleteTargetIds.forEach((id) => next.delete(id));
                return next;
            });
            setDeleteTargetIds([]);
            setShowBatchDeleteConfirm(false);
            if (onImported) await onImported();
        } catch (error) {
            console.error('Delete test cases failed:', error);
        } finally {
            setBatchProcessing(false);
        }
    }, [deleteTargetIds, batchProcessing, onImported]);

    const renderCaseRowHoverActions = (item: QATestCase) => (
        <div
            role="presentation"
            className="pointer-events-none absolute inset-y-0 right-6 z-20 flex items-center justify-end gap-2 bg-gradient-to-l from-white via-white to-transparent pl-12 opacity-0 transition-opacity group-hover:pointer-events-auto group-hover:opacity-100 group-hover:from-gray-50 group-hover:via-gray-50"
            onMouseDown={(e) => e.stopPropagation()}
        >
            <span className="relative inline-flex shrink-0" data-qa-case-review-anchor={item.id}>
                <button
                    type="button"
                    disabled={batchProcessing}
                    title={t('qa.batch.reviewTooltip')}
                    className={`${STANDARD_CARD_LIST_STYLES.hoverActionLabelButton} border border-blue-200 bg-blue-50 text-blue-600 shadow-sm hover:bg-blue-100 disabled:opacity-60 disabled:pointer-events-none`}
                    onClick={(e) => {
                        e.stopPropagation();
                        setRowReviewOpenCaseId((v) => (v === item.id ? null : item.id));
                    }}
                >
                    {t('qa.batch.review')}
                    <ChevronDown size={12} className={`shrink-0 transition-transform ${rowReviewOpenCaseId === item.id ? 'rotate-180' : ''}`} />
                </button>
                {rowReviewOpenCaseId === item.id && (
                    <div className="absolute right-0 top-full z-30 mt-1 min-w-[168px] rounded-lg border border-gray-200 bg-white py-1 shadow-lg">
                        <button
                            type="button"
                            disabled={batchProcessing}
                            title={t('qa.batch.reviewApproveTooltip')}
                            className="w-full px-3 py-2 text-left text-sm text-gray-700 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-60"
                            onClick={(e) => {
                                e.stopPropagation();
                                void runCaseReview([item.id], 'approve');
                            }}
                        >
                            {t('qa.batch.reviewApprove')}
                        </button>
                        <button
                            type="button"
                            disabled={batchProcessing}
                            title={t('qa.batch.reviewContinueTooltip')}
                            className="w-full px-3 py-2 text-left text-sm text-gray-700 hover:bg-amber-50 hover:text-amber-700 disabled:opacity-60"
                            onClick={(e) => {
                                e.stopPropagation();
                                void runCaseReview([item.id], 'continue');
                            }}
                        >
                            {t('qa.batch.reviewContinue')}
                        </button>
                    </div>
                )}
            </span>
            <button
                type="button"
                disabled={batchProcessing}
                title={t('qa.batch.deleteTooltip')}
                className={`${STANDARD_CARD_LIST_STYLES.hoverActionLabelButton} border border-red-200 bg-red-50 text-red-600 shadow-sm hover:bg-red-100 disabled:opacity-60 disabled:pointer-events-none`}
                onClick={(e) => {
                    e.stopPropagation();
                    setDeleteTargetIds([item.id]);
                    setShowBatchDeleteConfirm(true);
                }}
            >
                <Trash2 size={12} className="shrink-0" />
                {t('common.delete')}
            </button>
        </div>
    );

    return (
        <div className="bg-white rounded-xl shadow-md overflow-hidden flex flex-col animate-fade-in h-full min-h-0">
            <div className="p-5 border-b border-gray-100 bg-gradient-to-r from-indigo-50 to-blue-50">
                <div className="flex flex-col md:flex-row gap-4 justify-between items-start md:items-center">
                    <div>
                        <h2 className="text-xl font-bold text-gray-800">{t('qa.tab.testCases')}</h2>
                        <p className="text-sm text-gray-600 mt-1">{t('qa.page.subtitle')}</p>
                    </div>
                    <div className="flex flex-col lg:flex-row lg:items-center gap-3 w-full md:w-auto md:ml-auto md:justify-end">
                        <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full lg:w-auto min-w-0 lg:max-w-none">
                            <div className="relative w-full sm:min-w-[220px] md:w-80 shrink-0">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                                <input
                                    type="text"
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                            if (onSearchCommit) onSearchCommit(search);
                                            setParam('casePage', '1');
                                            setParam('q', search.trim() || null);
                                        }
                                    }}
                                    placeholder={t('qa.case.search')}
                                    className="w-full pl-10 pr-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                />
                            </div>
                        </div>
                        <div className="flex items-center gap-3 flex-wrap justify-end shrink-0">
                            <button
                                type="button"
                                onClick={() => setIsAiModalOpen(true)}
                                className="flex items-center gap-2 px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors font-medium whitespace-nowrap"
                            >
                                <Sparkles size={18} />
                                {t('ticket.ai.button') || 'AI Create'}
                            </button>
                            <button
                                type="button"
                                onClick={() => setIsCreateDrawerOpen(true)}
                                className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors font-medium whitespace-nowrap"
                            >
                                <Plus size={18} />
                                {t('qa.case.create')}
                            </button>
                            <div className="relative" ref={moreToolbarMenuRef}>
                                <button
                                    type="button"
                                    onClick={() => setShowMoreToolbarMenu((open) => !open)}
                                    className="flex items-center gap-1.5 px-3 py-2 bg-white text-gray-700 border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors font-medium whitespace-nowrap"
                                    aria-expanded={showMoreToolbarMenu}
                                    aria-haspopup="menu"
                                >
                                    <MoreHorizontal size={18} className="text-gray-600" />
                                    <span>{t('qa.toolbar.more')}</span>
                                    <ChevronDown size={16} className={`text-gray-500 transition-transform ${showMoreToolbarMenu ? 'rotate-180' : ''}`} />
                                </button>
                                {showMoreToolbarMenu && (
                                    <div
                                        className="absolute right-0 top-full mt-1 min-w-[180px] bg-white border border-gray-200 rounded-lg shadow-xl z-30 py-1"
                                        role="menu"
                                    >
                                        <button
                                            type="button"
                                            role="menuitem"
                                            className="w-full flex items-center gap-2 px-3 py-2.5 text-sm text-indigo-700 hover:bg-indigo-50 text-left"
                                            onClick={() => {
                                                setShowMoreToolbarMenu(false);
                                                setIsImportModalOpen(true);
                                            }}
                                        >
                                            <Upload size={16} className="shrink-0" />
                                            {t('qa.import.button')}
                                        </button>
                                        <button
                                            type="button"
                                            role="menuitem"
                                            disabled={productLines.length === 0}
                                            className="w-full flex items-center gap-2 px-3 py-2.5 text-sm text-gray-700 hover:bg-gray-50 text-left disabled:opacity-50 disabled:pointer-events-none"
                                            onClick={() => {
                                                setShowMoreToolbarMenu(false);
                                                void openArchiveDialog();
                                            }}
                                        >
                                            <Archive size={16} className="shrink-0" />
                                            {t('qa.archive.btn')}
                                        </button>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            </div>
            <div className="border-b border-gray-200 bg-white px-5 py-1 flex items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                    <button
                        type="button"
                        onClick={() => { setSubView('cases'); setArchiveDetail(null); }}
                        className={`px-3 py-2 text-sm font-medium border-b-2 transition-colors ${subView === 'cases' ? 'border-blue-600 text-blue-700' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
                    >
                        {t('qa.archive.subTab.cases')}
                    </button>
                    <button
                        type="button"
                        onClick={() => setSubView('archives')}
                        className={`px-3 py-2 text-sm font-medium border-b-2 transition-colors ${subView === 'archives' ? 'border-blue-600 text-blue-700' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
                    >
                        {t('qa.archive.subTab.archives')}
                    </button>
                </div>
                {subView === 'cases' ? (
                    <div className="flex items-center gap-2 shrink-0">
                        {selectedIds.size > 0 ? (
                            <button
                                type="button"
                                disabled={batchProcessing}
                                onClick={() => { void runCaseReview(Array.from(selectedIds), 'approve'); }}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs border border-green-200 bg-green-50 text-green-700 hover:bg-green-100 transition-colors disabled:opacity-60 disabled:pointer-events-none"
                                title={t('qa.batch.reviewApproveTooltip') || 'Approve selected test cases'}
                            >
                                <CheckCircle2 size={14} />
                                {t('qa.batch.reviewApprove') || 'Approve'}
                                <span className="ml-0.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-green-600 text-white text-[10px] font-bold">
                                    {selectedIds.size}
                                </span>
                            </button>
                        ) : null}
                        {selectedIds.size > 0 ? (
                            <button
                                type="button"
                                disabled={batchProcessing}
                                onClick={() => {
                                    setDeleteTargetIds(Array.from(selectedIds));
                                    setShowBatchDeleteConfirm(true);
                                }}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 transition-colors disabled:opacity-60 disabled:pointer-events-none"
                                title={t('qa.batch.deleteTooltip')}
                            >
                                <Trash2 size={14} />
                                {t('qa.batch.deleteTitle')}
                                <span className="ml-0.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold">
                                    {selectedIds.size}
                                </span>
                            </button>
                        ) : null}
                        <button
                            type="button"
                            onClick={() => setShowFilters(prev => !prev)}
                            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs border transition-colors ${showFilters || activeFilterCount ? 'bg-blue-50 text-blue-700 border-blue-200' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}
                        >
                            <Filter size={14} />
                            {t('qa.filter.title') || 'Filter'}
                            {activeFilterCount > 0 && (
                                <span className="ml-1 w-4 h-4 flex items-center justify-center rounded-full bg-blue-600 text-white text-[10px] font-bold">
                                    {activeFilterCount}
                                </span>
                            )}
                        </button>
                        <div className="relative columns-dropdown shrink-0" ref={columnsDropdownRef}>
                            <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); setShowColumnsDropdown((v) => !v); }}
                                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-sm font-medium transition-colors ${showColumnsDropdown ? 'bg-indigo-50 border-indigo-200 text-indigo-700' : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50'}`}
                                title={t('requirement.table.chooseColumns') || 'Choose Columns'}
                            >
                                <Columns2 size={16} />
                                {t('requirement.table.columns') || 'Columns'}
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
                                            const conf = CASE_COLUMN_CONFIG[colId];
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
                                                            checked={visibleColumns.has(colId)}
                                                            onChange={() => toggleColumn(colId)}
                                                            className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                                                        />
                                                        <span className="truncate">{t(conf.labelKey) || colId}</span>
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
                    </div>
                ) : null}
            </div>
            {subView === 'cases' && <>
            <div className="flex flex-1 min-h-0 overflow-hidden">
            <QACatalogTreeSidebar
                productLines={productLines}
                selection={catalogSelection}
                onSelectionChange={setCatalogSelection}
                t={t}
                topBarHeightClassName="h-12"
            />
            <div className="flex-1 min-w-0 flex flex-col min-h-0">
            {showFilters && (
            <div className="border-b border-gray-200 bg-white px-5 py-2 flex flex-wrap items-center gap-2 gap-y-2">
                            <select
                                value={filterStatus}
                                onChange={(e) => setFilterStatus(e.target.value)}
                                className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs text-gray-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
                            >
                                <option value="">{t('qa.field.caseStatus')}</option>
                                <option value="PendingReview">{t('qa.caseStatus.pendingReview')}</option>
                                <option value="Normal">{t('qa.caseStatus.normal')}</option>
                                <option value="Blocked">{t('qa.caseStatus.blocked')}</option>
                                <option value="Researching">{t('qa.caseStatus.researching')}</option>
                            </select>
                            <select
                                value={filterPriority}
                                onChange={(e) => setFilterPriority(e.target.value)}
                                className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs text-gray-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
                            >
                                <option value="">{t('qa.field.priority')}</option>
                                <option value="Level 1">Level 1</option>
                                <option value="Level 2">Level 2</option>
                                <option value="Level 3">Level 3</option>
                                <option value="Level 4">Level 4</option>
                                <option value="Level 5">Level 5</option>
                            </select>
                            <select
                                value={filterCreator}
                                onChange={(e) => setFilterCreator(e.target.value)}
                                className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs text-gray-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
                            >
                                <option value="">{t('qa.detail.createdBy')}</option>
                                {creatorOptions.map(name => (
                                    <option key={name} value={name}>{name}</option>
                                ))}
                            </select>
                            <input
                                type="date"
                                value={filterDateFrom}
                                onChange={(e) => setFilterDateFrom(e.target.value)}
                                className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs text-gray-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
                                title={t('qa.filter.dateFrom') || 'From'}
                            />
                            <span className="text-gray-400 text-xs">–</span>
                            <input
                                type="date"
                                value={filterDateTo}
                                onChange={(e) => setFilterDateTo(e.target.value)}
                                className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs text-gray-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
                                title={t('qa.filter.dateTo') || 'To'}
                            />
                            {(filterStatus || filterPriority || filterCreator || filterDateFrom || filterDateTo) && (
                                <button
                                    type="button"
                                    onClick={() => { setFilterStatus(''); setFilterPriority(''); setFilterCreator(''); setFilterDateFrom(''); setFilterDateTo(''); }}
                                    className="px-2 py-1.5 text-xs text-red-500 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors"
                                >
                                    {t('qa.filter.clear') || 'Clear'}
                                </button>
                            )}
            </div>
            )}
            <div className="flex-1 min-h-0 flex flex-col">
                    <div className="overflow-x-auto overflow-y-auto flex-1 relative max-h-[min(70vh,640px)]">
                        <table className="w-full text-left border-collapse min-w-[800px]">
                    <thead>
                        <tr className="bg-gray-50 text-gray-600 text-xs uppercase tracking-wider sticky top-0 z-10 border-b border-gray-200">
                            <th className="px-2 py-3 w-10 sticky left-0 z-20 bg-gray-50">
                                <input type="checkbox" checked={isAllSelected} onChange={toggleSelectAll} className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500" />
                            </th>
                            <th className="px-4 py-3 font-medium w-16 sticky left-10 z-20 bg-gray-50">{t('qa.case.colId')}</th>
                            <th className="px-6 py-4 font-medium min-w-[200px] sticky left-[104px] z-20 bg-gray-50">
                                <div className="flex items-center gap-1">
                                    <span>{t('qa.table.title')}</span>
                                    <button type="button" onClick={(e) => { e.stopPropagation(); handleSortToggle('priority'); }} className={`p-1 rounded hover:bg-gray-200 transition-colors ${sortBy === 'priority' ? 'text-blue-600' : ''}`} title="Sort by priority">
                                        {sortBy === 'priority' && sortOrder === 'desc' ? <ArrowDown size={14} /> : sortBy === 'priority' && sortOrder === 'asc' ? <ArrowUp size={14} /> : <ArrowUpDown size={14} />}
                                    </button>
                                </div>
                            </th>
                            {columnOrder.map((colId) => {
                                if (!visibleColumns.has(colId)) return null;
                                if (colId === 'updatedAt') {
                                    return (
                                        <th key={colId} className="px-4 py-3 font-medium w-28 whitespace-nowrap">
                                            <div className="flex items-center gap-1">
                                                <span>{t('qa.table.updatedAt')}</span>
                                                <button type="button" onClick={(e) => { e.stopPropagation(); handleSortToggle('updated'); }} className={`p-1 rounded hover:bg-gray-200 transition-colors ${sortBy === 'updated' ? 'text-blue-600' : ''}`} title="Sort by updated time">
                                                    {sortBy === 'updated' && sortOrder === 'desc' ? <ArrowDown size={14} /> : sortBy === 'updated' && sortOrder === 'asc' ? <ArrowUp size={14} /> : <ArrowUpDown size={14} />}
                                                </button>
                                            </div>
                                        </th>
                                    );
                                }
                                const widths: Record<string, string> = { priority: 'w-24', caseStatus: 'w-24', productLine: 'w-32', qaModule: 'w-36', createdBy: 'w-28', createdAt: 'w-28', result: 'w-20' };
                                return <th key={colId} className={`px-4 py-3 font-medium ${widths[colId] || 'w-28'} whitespace-nowrap`}>{t(CASE_COLUMN_CONFIG[colId].labelKey)}</th>;
                            })}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                        {filteredTestCases.length === 0 ? (
                            <tr><td colSpan={3 + visibleColumns.size} className="px-6 py-12 text-center text-gray-500">{t('qa.case.empty')}</td></tr>
                        ) : filteredTestCases.map((item) => (
                            <tr
                                key={item.id}
                                onClick={() => { openCaseDetail(item); }}
                                className="group hover:bg-gray-50 cursor-pointer transition-colors"
                            >
                                <td className="px-2 py-3 sticky left-0 z-[5] bg-white group-hover:bg-gray-50" onClick={(e) => e.stopPropagation()}>
                                    <input type="checkbox" checked={selectedIds.has(item.id)} onChange={() => toggleSelect(item.id)} className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500" />
                                </td>
                                <td className="px-4 py-3 text-gray-500 font-mono text-xs whitespace-nowrap sticky left-10 z-[5] bg-white group-hover:bg-gray-50">{item.caseNo ?? '—'}</td>
                                <td className={`px-6 py-4 text-sm text-gray-900 min-w-[200px] sticky left-[104px] z-[5] bg-white group-hover:bg-gray-50 align-top ${lastVisibleTableColumn === 'title' ? 'relative overflow-visible' : ''}`}>
                                    <div className="flex items-start gap-1.5 pr-1">
                                        <div className="font-medium leading-snug min-w-0 flex-1" title={item.title}>{item.title || '—'}</div>
                                        <button type="button" onClick={(e) => { e.stopPropagation(); copyCaseLink(item.id); }} className="opacity-0 group-hover:opacity-100 p-0.5 rounded text-gray-400 hover:text-blue-600 hover:bg-blue-50 transition-all shrink-0 mt-0.5" title={t('qa.defects.copyLink')}>
                                            {copiedCaseId === item.id ? <Check size={13} className="text-green-500" /> : <Link2 size={13} />}
                                        </button>
                                    </div>
                                    {lastVisibleTableColumn === 'title' && renderCaseRowHoverActions(item)}
                                </td>
                                {columnOrder.map((colId) => {
                                    if (!visibleColumns.has(colId)) return null;
                                    const isLast = lastVisibleTableColumn === colId;
                                    const baseCls = `px-4 py-3 whitespace-nowrap ${isLast ? 'relative overflow-visible' : ''}`;
                                    if (colId === 'priority') return (
                                        <td key={colId} className={baseCls}>
                                            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${getPriorityBadgeClass(item.priority)}`}>{item.priority || 'Level 3'}</span>
                                            {isLast && renderCaseRowHoverActions(item)}
                                        </td>
                                    );
                                    if (colId === 'caseStatus') return (
                                        <td key={colId} className={baseCls}>
                                            <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${getCaseStatusBadgeClass(item.caseStatus)}`}>{t(`qa.caseStatus.${getCaseStatusKey(item.caseStatus)}`)}</span>
                                            {isLast && renderCaseRowHoverActions(item)}
                                        </td>
                                    );
                                    if (colId === 'productLine') return (
                                        <td key={colId} className={`${baseCls} text-gray-600 text-xs`}>
                                            {item.productLineName || (item.productLineId ? productLineMetaMap.get(String(item.productLineId))?.name : '') || '—'}
                                            {isLast && renderCaseRowHoverActions(item)}
                                        </td>
                                    );
                                    if (colId === 'qaModule') return (
                                        <td key={colId} className={`${baseCls} text-gray-600 text-xs`}>
                                            {item.qaModulePath || item.qaModuleName || '—'}
                                            {isLast && renderCaseRowHoverActions(item)}
                                        </td>
                                    );
                                    if (colId === 'createdBy') return (
                                        <td key={colId} className={`${baseCls} text-gray-600 text-xs`}>
                                            <MemberAvatarName
                                                name={item.createdByName}
                                                avatarUrl={memberDirectoryById.get(String(item.createdBy || ''))?.avatarUrl}
                                                size="xs"
                                                textClassName="text-gray-600 text-xs"
                                            />
                                            {isLast && renderCaseRowHoverActions(item)}
                                        </td>
                                    );
                                    if (colId === 'createdAt') return (
                                        <td key={colId} className={`${baseCls} text-gray-400 text-xs`}>
                                            {item.createdAt ? new Date(item.createdAt).toLocaleDateString() : '—'}
                                            {isLast && renderCaseRowHoverActions(item)}
                                        </td>
                                    );
                                    if (colId === 'updatedAt') return (
                                        <td key={colId} className={`${baseCls} text-gray-400 text-xs`}>
                                            {item.updatedAt ? new Date(item.updatedAt).toLocaleDateString() : '—'}
                                            {isLast && renderCaseRowHoverActions(item)}
                                        </td>
                                    );
                                    if (colId === 'result') return (
                                        <td key={colId} className={`${baseCls} text-gray-500 text-xs`}>
                                            —
                                            {isLast && renderCaseRowHoverActions(item)}
                                        </td>
                                    );
                                    return null;
                                })}
                            </tr>
                        ))}
                    </tbody>
                        </table>
                    </div>
                    <CardListFooterPager
                        className="px-6 py-4 border-t border-gray-100 bg-gray-50 text-xs text-gray-500 flex justify-between items-center gap-4"
                        totalItems={pagination?.total ?? 0}
                        currentPage={pagination?.page ?? 1}
                        pageSize={pagination?.limit ?? 20}
                        leftSummary={
                            <span className="flex flex-wrap items-center gap-4">
                                <span>{t('qa.environment.showing').replace('{count}', String(filteredTestCases.length))}</span>
                                <span>{t('qa.environment.total').replace('{count}', String(pagination?.total ?? testCases.length))}</span>
                            </span>
                        }
                        onPageChange={(p) => onPageChange?.(p)}
                        onPageSizeChange={(s) => onPageSizeChange?.(s)}
                        labels={{
                            showing: t('common.showing'),
                            to: t('common.to'),
                            of: t('common.of'),
                            results: t('common.results'),
                            page: t('common.page'),
                            go: t('customerList.pagination.go'),
                        }}
                    />
            </div>
            </div>
            </div>
            </>}
            {subView === 'archives' && (
                <div className="flex-1 min-h-0 flex flex-col p-5 overflow-hidden">
                    {archiveDetail ? (
                        <div className="flex flex-col gap-4 flex-1 min-h-0">
                            <div className="flex items-center gap-3">
                                <button type="button" onClick={() => { setArchiveDetail(null); setArchiveTreeNodes([]); setArchiveTreeSelected(null); }} className="flex items-center gap-1 text-sm text-blue-600 hover:text-blue-800">
                                    <ArrowLeft size={16} />
                                    {t('qa.archive.back')}
                                </button>
                                <h3 className="text-lg font-semibold text-gray-800">{t('qa.archive.detailTitle')}</h3>
                            </div>
                            <div className="grid grid-cols-2 md:grid-cols-5 gap-4 bg-gray-50 rounded-lg p-4 text-sm">
                                <div><span className="text-gray-500">{t('qa.archive.productLine')}:</span> <span className="font-medium text-gray-800">{archiveDetail.productLineName || '—'}</span></div>
                                <div><span className="text-gray-500">{t('qa.archive.version')}:</span> <span className="font-medium text-gray-800">{archiveDetail.version || '—'}</span></div>
                                <div><span className="text-gray-500">{t('qa.archive.iteration')}:</span> <span className="font-medium text-gray-800">{archiveDetail.iterationName || '—'}</span></div>
                                <div>
                                    <span className="text-gray-500">{t('qa.archive.archivedBy')}:</span>{' '}
                                    <span className="inline-flex align-middle">
                                        <MemberAvatarName
                                            name={archiveDetail.archivedByName}
                                            avatarUrl={memberDirectoryById.get(String(archiveDetail.archivedBy || ''))?.avatarUrl}
                                            size="xs"
                                            textClassName="font-medium text-gray-800 text-sm"
                                        />
                                    </span>
                                </div>
                                <div><span className="text-gray-500">{t('qa.archive.archivedAt')}:</span> <span className="font-medium text-gray-800">{archiveDetail.archivedAt ? new Date(archiveDetail.archivedAt).toLocaleString() : '—'}</span></div>
                                {archiveDetail.remark && <div className="col-span-2 md:col-span-5"><span className="text-gray-500">{t('qa.archive.remark')}:</span> <span className="font-medium text-gray-800">{archiveDetail.remark}</span></div>}
                            </div>
                            {archiveDetailLoading ? (
                                <div className="flex items-center justify-center py-12 text-gray-400"><Loader2 size={24} className="animate-spin" /></div>
                            ) : (
                                <div className="flex-1 min-h-0 max-h-[min(70vh,640px)] flex border border-gray-200 rounded-lg overflow-hidden">
                                    <QAModuleTreeSidebar
                                        tree={archiveTreeNodes}
                                        loading={false}
                                        selectedNodeId={archiveTreeSelected}
                                        onSelect={setArchiveTreeSelected}
                                        expandedKeys={archiveTreeExpanded}
                                        onToggleExpand={archiveTreeToggleExpand}
                                        t={t}
                                    />
                                    <div className="flex-1 min-w-0 flex flex-col min-h-0">
                                        <div className="flex-1 min-h-0 overflow-x-auto overflow-y-auto">
                                            <table className="w-full text-left border-collapse min-w-[760px]">
                                                <thead>
                                                    <tr className="bg-gray-50 text-gray-600 text-xs uppercase tracking-wider sticky top-0 z-10 border-b border-gray-200">
                                                        <th className="px-4 py-3 font-medium w-16">ID</th>
                                                        <th className="px-4 py-3 font-medium min-w-[200px]">{t('qa.table.title')}</th>
                                                        <th className="px-4 py-3 font-medium w-24">{t('qa.field.priority')}</th>
                                                        <th className="px-4 py-3 font-medium w-28">{t('qa.field.caseStatus')}</th>
                                                        <th className="px-4 py-3 font-medium w-32">{t('qa.field.qaModule')}</th>
                                                        <th className="px-4 py-3 font-medium w-32">{t('qa.field.testCaseType')}</th>
                                                        <th className="px-4 py-3 font-medium w-24">{t('qa.detail.createdBy')}</th>
                                                        <th className="px-4 py-3 font-medium w-28">{t('qa.case.colCreatedAt')}</th>
                                                        <th className="px-4 py-3 font-medium w-24">{t('common.action')}</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {archiveFilteredItemsPage.map((item) => (
                                                        <tr key={item.id} className="border-t border-gray-100 hover:bg-gray-50 cursor-pointer" onClick={() => openArchiveCaseDetail(item)}>
                                                            <td className="px-4 py-3 text-blue-700 text-xs font-mono whitespace-nowrap">{item.caseNo || '—'}</td>
                                                            <td className="px-4 py-3 text-gray-800 text-sm whitespace-nowrap">{item.title}</td>
                                                            <td className="px-4 py-3 whitespace-nowrap"><span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${getPriorityBadgeClass(item.priority)}`}>{item.priority || 'Level 3'}</span></td>
                                                            <td className="px-4 py-3 whitespace-nowrap"><span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${getCaseStatusBadgeClass(item.caseStatus)}`}>{t(`qa.caseStatus.${getCaseStatusKey(item.caseStatus)}`)}</span></td>
                                                            <td className="px-4 py-3 text-gray-600 text-xs whitespace-nowrap">{item.qaModulePath || item.qaModuleName || '—'}</td>
                                                            <td className="px-4 py-3 text-gray-600 text-xs whitespace-nowrap">{item.testCaseType || '—'}</td>
                                                            <td className="px-4 py-3 text-gray-600 text-xs whitespace-nowrap">
                                                                <MemberAvatarName
                                                                    name={item.createdByName}
                                                                    avatarUrl={memberDirectoryById.get(String(item.createdBy || ''))?.avatarUrl}
                                                                    size="xs"
                                                                    textClassName="text-gray-600 text-xs"
                                                                />
                                                            </td>
                                                            <td className="px-4 py-3 text-gray-400 text-xs whitespace-nowrap">{item.createdAt ? new Date(item.createdAt).toLocaleDateString() : '—'}</td>
                                                            <td className="px-4 py-3 whitespace-nowrap">
                                                                <button
                                                                    type="button"
                                                                    onClick={(e) => { e.stopPropagation(); openArchiveCaseDetail(item); }}
                                                                    className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-800 text-xs"
                                                                >
                                                                    <Eye size={14} />
                                                                    {t('qa.archive.viewDetail')}
                                                                </button>
                                                            </td>
                                                        </tr>
                                                    ))}
                                                    {archiveFilteredItemsPage.length === 0 && (
                                                        <tr><td colSpan={9} className="px-4 py-12 text-center text-gray-400">{t('qa.archive.detailEmpty')}</td></tr>
                                                    )}
                                                </tbody>
                                            </table>
                                        </div>
                                        <div className="px-4 py-3 border-t border-gray-200 bg-white flex flex-wrap items-center justify-between gap-3 text-sm">
                                            <span className="text-gray-600">
                                                {t('qa.environment.total').replace('{count}', String(archiveFilteredTotal))}
                                            </span>
                                            <div className="flex items-center gap-3 text-sm">
                                                <label className="flex items-center gap-2 text-gray-600">
                                                    <span>Rows</span>
                                                    <select
                                                        value={String(archiveCasesLimit)}
                                                        onChange={(e) => {
                                                            const nextLimit = Math.max(1, Number(e.target.value) || 20);
                                                            setArchiveCasesLimit(nextLimit);
                                                            setArchiveCasesPage(1);
                                                        }}
                                                        className="px-2 py-1 border border-gray-300 rounded-md bg-white text-gray-700"
                                                    >
                                                        <option value="10">10</option>
                                                        <option value="20">20</option>
                                                        <option value="50">50</option>
                                                        <option value="100">100</option>
                                                    </select>
                                                </label>
                                                <button
                                                    type="button"
                                                    onClick={() => setArchiveCasesPage((prev) => Math.max(1, prev - 1))}
                                                    disabled={archiveCasesPage <= 1}
                                                    className="px-3 py-1 border border-gray-300 rounded-md bg-white text-gray-700 hover:bg-gray-100 disabled:opacity-50"
                                                >
                                                    Prev
                                                </button>
                                                <span className="text-gray-600 min-w-[90px] text-center">
                                                    {`${Math.min(archiveCasesPage, archiveFilteredTotalPages)} / ${archiveFilteredTotalPages}`}
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() => setArchiveCasesPage((prev) => Math.min(archiveFilteredTotalPages, prev + 1))}
                                                    disabled={archiveCasesPage >= archiveFilteredTotalPages}
                                                    className="px-3 py-1 border border-gray-300 rounded-md bg-white text-gray-700 hover:bg-gray-100 disabled:opacity-50"
                                                >
                                                    Next
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>
                    ) : (
                        <>
                            {archiveListLoading ? (
                                <div className="flex items-center justify-center py-12 text-gray-400"><Loader2 size={24} className="animate-spin" /></div>
                            ) : archiveList.length === 0 ? (
                                <div className="text-center py-12 text-gray-400">{t('qa.archive.empty')}</div>
                            ) : (
                                <div className="flex-1 min-h-0 max-h-[min(70vh,640px)] overflow-x-auto overflow-y-auto border border-gray-200 rounded-lg">
                                    <table className="w-full text-left border-collapse">
                                        <thead>
                                            <tr className="bg-gray-50 text-gray-600 text-xs uppercase tracking-wider border-b border-gray-200">
                                                <th className="px-4 py-3 font-medium">{t('qa.archive.productLine')}</th>
                                                <th className="px-4 py-3 font-medium">{t('qa.archive.table.version')}</th>
                                                <th className="px-4 py-3 font-medium">{t('qa.archive.table.iteration')}</th>
                                                <th className="px-4 py-3 font-medium">{t('qa.archive.table.caseCount')}</th>
                                                <th className="px-4 py-3 font-medium">{t('qa.archive.table.archivedBy')}</th>
                                                <th className="px-4 py-3 font-medium">{t('qa.archive.table.archivedAt')}</th>
                                                <th className="px-4 py-3 font-medium">{t('qa.archive.table.remark')}</th>
                                                <th className="px-4 py-3 font-medium">{t('qa.archive.table.action')}</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {archiveList.map((arc) => (
                                                <tr key={arc.id} className="border-t border-gray-100 hover:bg-gray-50">
                                                    <td className="px-4 py-3 text-gray-800 text-sm">{arc.productLineName || '—'}</td>
                                                    <td className="px-4 py-3 text-gray-800 text-sm font-medium">{arc.version || '—'}</td>
                                                    <td className="px-4 py-3 text-gray-600 text-sm">{arc.iterationName || '—'}</td>
                                                    <td className="px-4 py-3 text-gray-700 text-sm">{arc.caseCount || 0}</td>
                                                    <td className="px-4 py-3 text-gray-600 text-sm">
                                                        <MemberAvatarName
                                                            name={arc.archivedByName}
                                                            avatarUrl={memberDirectoryById.get(String(arc.archivedBy || ''))?.avatarUrl}
                                                            size="xs"
                                                            textClassName="text-gray-600 text-sm"
                                                        />
                                                    </td>
                                                    <td className="px-4 py-3 text-gray-400 text-sm">{arc.archivedAt ? new Date(arc.archivedAt).toLocaleString() : '—'}</td>
                                                    <td className="px-4 py-3 text-gray-500 text-sm max-w-[200px] truncate">{arc.remark || '—'}</td>
                                                    <td className="px-4 py-3">
                                                        <button
                                                            type="button"
                                                            onClick={() => void handleViewArchiveDetail(arc.id)}
                                                            className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-800 text-sm"
                                                        >
                                                            <Eye size={14} />
                                                            {t('qa.archive.viewDetail')}
                                                        </button>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </>
                    )}
                </div>
            )}
            {isArchiveDialogOpen && (
                <div className="fixed inset-0 bg-black/35 backdrop-blur-[1px] z-50 flex items-center justify-center p-4">
                    <div className="w-full max-w-lg bg-white rounded-xl shadow-2xl border border-gray-200 flex flex-col overflow-hidden">
                        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between bg-gray-50">
                            <h3 className="text-lg font-semibold text-gray-800">{t('qa.archive.dialogTitle')}</h3>
                            <button type="button" onClick={() => setIsArchiveDialogOpen(false)} className="text-gray-400 hover:text-gray-600"><X size={20} /></button>
                        </div>
                        <div className="px-6 py-5 space-y-4 max-h-[60vh] overflow-y-auto">
                            <ProductLineMultiSelect
                                productLines={productLines}
                                selectedIds={Array.from(archiveSelectedPLs)}
                                onChange={(ids) => setArchiveSelectedPLs(new Set(ids))}
                                label={t('qa.archive.productLine')}
                            />
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.archive.iteration')}</label>
                                <select
                                    value={archiveFormIteration}
                                    onChange={(e) => {
                                        setArchiveFormIteration(e.target.value);
                                        const iter = archiveIterations.find(i => i.id === e.target.value);
                                        if (iter?.version) setArchiveFormVersion(iter.version);
                                    }}
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                >
                                    <option value="">{t('qa.archive.iterationPlaceholder')}</option>
                                    {archiveIterations.map((iter) => (
                                        <option key={iter.id} value={iter.id}>{iter.name}{iter.version ? ` (${iter.version})` : ''}</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.archive.version')}</label>
                                <input
                                    type="text"
                                    value={archiveFormVersion}
                                    onChange={(e) => setArchiveFormVersion(e.target.value)}
                                    placeholder={t('qa.archive.versionPlaceholder')}
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.archive.remark')}</label>
                                <textarea
                                    value={archiveFormRemark}
                                    onChange={(e) => setArchiveFormRemark(e.target.value)}
                                    placeholder={t('qa.archive.remarkPlaceholder')}
                                    rows={3}
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 resize-none"
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.archive.archivedAt')}</label>
                                <div className="px-3 py-2 bg-gray-100 rounded-lg text-sm text-gray-700">{new Date().toLocaleString()}</div>
                            </div>
                        </div>
                        <div className="px-6 py-4 border-t border-gray-100 bg-gray-50 flex items-center justify-end gap-3">
                            <button
                                type="button"
                                onClick={() => setIsArchiveDialogOpen(false)}
                                disabled={archiveCreating}
                                className="px-4 py-2 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-100 text-sm font-medium disabled:opacity-60"
                            >
                                {t('common.cancel')}
                            </button>
                            <button
                                type="button"
                                onClick={() => void handleArchiveConfirm()}
                                disabled={archiveCreating || archiveSelectedPLs.size === 0}
                                className="px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 text-sm font-medium disabled:opacity-60 inline-flex items-center gap-2"
                            >
                                {archiveCreating ? (
                                    <>
                                        <Loader2 size={15} className="animate-spin" />
                                        {t('qa.archive.creating')}
                                    </>
                                ) : (
                                    t('qa.archive.confirm')
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            )}
            <StandardDrawer
                isOpen={archiveCaseDetailOpen}
                onClose={() => { setArchiveCaseDetailOpen(false); setArchiveActiveCase(null); }}
                title={t('qa.case.detail')}
                subtitle={archiveActiveCase?.caseNo ? `CASE - ${archiveActiveCase.caseNo}` : `ID: ${archiveActiveCase?.id || '-'}`}
                widthClass="w-full md:w-[900px]"
                footer={(
                    <button
                        type="button"
                        onClick={() => { setArchiveCaseDetailOpen(false); setArchiveActiveCase(null); }}
                        className="px-6 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-100 transition-colors font-medium"
                    >
                        {t('common.close') || t('common.cancel')}
                    </button>
                )}
            >
                <div className="p-6 space-y-4 bg-gray-50/50">
                    {archiveActiveCase ? (
                        <>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.title')}</label>
                                    <div className="px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-900">{archiveActiveCase.title || '-'}</div>
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.qaModule')}</label>
                                    <div className="px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-800">{archiveActiveCase.qaModulePath || archiveActiveCase.qaModuleName || '-'}</div>
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.testCaseType')}</label>
                                    <div className="px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-800">{archiveActiveCase.testCaseType || '-'}</div>
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.priority')}</label>
                                    <div className="px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-800">{archiveActiveCase.priority || 'Level 3'}</div>
                                </div>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.preconditions')}</label>
                                <div className="px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-800 whitespace-pre-wrap break-words">
                                    {archiveActiveCase.preconditions || '-'}
                                </div>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.notes')}</label>
                                <div className="px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-800 whitespace-pre-wrap break-words">
                                    {archiveActiveCase.caseNotes || '-'}
                                </div>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.expections')}</label>
                                <div
                                    className="px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-800 prose prose-sm max-w-none break-words"
                                    dangerouslySetInnerHTML={{ __html: String(archiveActiveCase.expections || '').trim() || '<p>-</p>' }}
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.testSteps')}</label>
                                <div className="overflow-x-auto border border-gray-200 rounded-lg bg-white">
                                    <table className="w-full text-left border-collapse min-w-[760px]">
                                        <thead>
                                            <tr className="bg-gray-50 text-gray-600 text-xs uppercase tracking-wider border-b border-gray-200">
                                                <th className="px-3 py-2 font-medium w-20">{t('qa.field.stepNo')}</th>
                                                <th className="px-3 py-2 font-medium">{t('qa.field.operation')}</th>
                                                <th className="px-3 py-2 font-medium">{t('qa.field.expectedResult')}</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-100">
                                            {Array.isArray(archiveActiveCase.testSteps) && archiveActiveCase.testSteps.length > 0 ? (
                                                archiveActiveCase.testSteps.map((step, index) => (
                                                    <tr key={`${archiveActiveCase.id}-archive-step-${index}`}>
                                                        <td className="px-3 py-2 text-sm text-gray-600 align-top">{step?.stepNumber || index + 1}</td>
                                                        <td className="px-3 py-2 text-sm text-gray-800 whitespace-pre-wrap break-words align-top">{step?.stepDescription || '-'}</td>
                                                        <td className="px-3 py-2 text-sm text-gray-800 whitespace-pre-wrap break-words align-top">{step?.expectedResult || '-'}</td>
                                                    </tr>
                                                ))
                                            ) : (
                                                <tr>
                                                    <td colSpan={3} className="px-3 py-4 text-sm text-gray-500">{t('qa.case.empty')}</td>
                                                </tr>
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        </>
                    ) : null}
                </div>
            </StandardDrawer>
            {isImportModalOpen && typeof document !== 'undefined' && createPortal((
                <div className="fixed inset-0 bg-black/35 backdrop-blur-[1px] z-[120] flex items-center justify-center p-4">
                    <div
                        className={`w-full max-h-[94vh] bg-white rounded-xl shadow-2xl border border-gray-200 flex flex-col overflow-hidden ${
                            importPreviewRows.length > 0 ? 'max-w-[96vw] xl:max-w-[1800px]' : 'max-w-5xl'
                        }`}
                    >
                        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between bg-gray-50">
                            <div className="flex items-center gap-2">
                                <Upload size={18} className="text-blue-600" />
                                <h3 className="text-lg font-semibold text-gray-800">{t('qa.import.title')}</h3>
                            </div>
                            <button
                                type="button"
                                onClick={closeImportModal}
                                disabled={isImporting || isParsingImport}
                                className="text-gray-400 hover:text-gray-600 disabled:opacity-40"
                            >
                                <X size={18} />
                            </button>
                        </div>
                        <div className="p-6 space-y-5 overflow-auto">
                            <div className="bg-blue-50 border border-blue-100 rounded-lg p-4 text-sm text-blue-800">
                                <p className="font-semibold mb-1">{t('qa.import.spec.title')}</p>
                                <p>{t('qa.import.spec.fileType')}</p>
                                <p className="mt-1">{t('qa.import.spec.requiredColumns')}</p>
                                <p className="mt-1">{t('qa.import.spec.notes')}</p>
                                <button
                                    type="button"
                                    onClick={handleDownloadTemplate}
                                    className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-medium hover:bg-blue-700 transition-colors"
                                >
                                    <Download size={14} />
                                    {t('qa.import.downloadTemplate')}
                                </button>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.field.productLine')}</label>
                                    <div className="relative">
                                        <select
                                            value={selectedImportProductLineId}
                                            onChange={(e) => setSelectedImportProductLineId(String(e.target.value || ''))}
                                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 appearance-none"
                                            disabled={isImporting || isParsingImport}
                                        >
                                            <option value="">{t('qa.import.selectProductLinePlaceholder')}</option>
                                            {productLines.map((line) => (
                                                <option key={String(line.id)} value={String(line.id)}>
                                                    {String(line.name || line.id)}
                                                </option>
                                            ))}
                                        </select>
                                        <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={16} />
                                    </div>
                                </div>
                            </div>
                            <input
                                ref={importInputRef}
                                type="file"
                                className="hidden"
                                accept=".xlsx"
                                onChange={(e) => {
                                    const file = e.target.files?.[0];
                                    if (file) void handleImportFile(file);
                                }}
                            />
                            <div className="flex items-center gap-3">
                                <button
                                    type="button"
                                    onClick={() => importInputRef.current?.click()}
                                    disabled={isImporting || isParsingImport}
                                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-blue-200 text-blue-700 bg-white hover:bg-blue-50 transition-colors text-sm font-medium disabled:opacity-60"
                                >
                                    {isParsingImport ? (
                                        <>
                                            <Loader2 size={16} className="animate-spin" />
                                            {t('qa.import.parsing')}
                                        </>
                                    ) : (
                                        <>
                                            <Upload size={16} />
                                            {t('qa.import.uploadXlsx')}
                                        </>
                                    )}
                                </button>
                                <span className="text-sm text-gray-600 truncate">{importFileName || t('qa.import.noFileSelected')}</span>
                            </div>
                            {importError && (
                                <div className="text-sm text-red-600">{importError}</div>
                            )}
                            {importPreviewRows.length > 0 && (
                                <div className="space-y-4">
                                    <div className="text-sm text-gray-700">
                                        <span className="font-semibold">
                                            {t('qa.import.preview.readyRows').replace('{count}', String(importPreviewRows.length))}
                                        </span>
                                        {importSkippedRows > 0 && (
                                            <span className="ml-2 text-amber-700">
                                                {t('qa.import.preview.skippedRows').replace('{count}', String(importSkippedRows))}
                                            </span>
                                        )}
                                        {unresolvedPreviewRows.length > 0 && (
                                            <span className="ml-2 text-amber-700">
                                                {t('qa.import.preview.unresolvedRows').replace('{count}', String(unresolvedPreviewRows.length))}
                                            </span>
                                        )}
                                    </div>
                                    <label className="flex items-center gap-2 text-sm text-gray-700">
                                        <input
                                            type="checkbox"
                                            checked={blockUnresolvedRows}
                                            onChange={(e) => setBlockUnresolvedRows(e.target.checked)}
                                            className="w-4 h-4 accent-blue-600"
                                        />
                                        <span>{t('qa.import.strictMode')}</span>
                                    </label>
                                    {importBlockedByStrictMode && (
                                        <div className="text-xs text-red-600">
                                            {t('qa.import.strictModeHint')}
                                        </div>
                                    )}
                                    {unresolvedPreviewRows.length > 0 && (
                                        <div className="bg-amber-50 border border-amber-200 rounded-lg p-4">
                                            <div className="flex items-center gap-2 text-amber-800 font-medium text-sm mb-2">
                                                <AlertTriangle size={15} />
                                                {t('qa.import.unresolved.title')}
                                            </div>
                                            <div className="space-y-2 max-h-40 overflow-auto text-xs text-amber-900">
                                                {unresolvedPreviewRows.map((row) => (
                                                    <div key={`warn-${row.rowNumber}`} className="border border-amber-200 bg-white rounded p-2">
                                                        <span className="font-semibold">
                                                            {t('qa.import.unresolved.row').replace('{row}', String(row.rowNumber))}
                                                        </span>
                                                        <span className="ml-2">
                                                            {t('qa.import.unresolved.missing').replace('{fields}', row.unresolvedReasons.map(localizeUnresolvedField).join(', '))}
                                                        </span>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                    <div className="border border-gray-200 rounded-lg overflow-hidden">
                                        <div className="max-h-[68vh] overflow-auto">
                                            <table className="w-full text-left text-xs table-fixed">
                                                <thead className="bg-gray-50 text-gray-500 uppercase sticky top-0">
                                                    <tr>
                                                        <th className="px-3 py-2 w-14 whitespace-nowrap">{t('qa.import.table.row')}</th>
                                                        <th className="px-3 py-2 w-16 whitespace-nowrap">ID</th>
                                                        <th className="px-3 py-2 w-28 whitespace-nowrap">{t('qa.import.table.productLine')}</th>
                                                        <th className="px-3 py-2 w-32 whitespace-nowrap">{t('qa.field.qaModule')}</th>
                                                        <th className="px-3 py-2 w-32 whitespace-nowrap">{t('qa.import.table.title')}</th>
                                                        <th className="px-3 py-2 w-20 whitespace-nowrap">{t('qa.import.table.priority')}</th>
                                                        <th className="px-3 py-2 w-24 whitespace-nowrap">{t('qa.import.table.type')}</th>
                                                        <th className="px-3 py-2 w-28 whitespace-nowrap">{t('qa.field.applicablePhase')}</th>
                                                        <th className="px-3 py-2 w-48 whitespace-nowrap">{t('qa.field.preconditions')}</th>
                                                        <th className="px-3 py-2 w-56 whitespace-nowrap">{t('qa.field.testSteps')}</th>
                                                        <th className="px-3 py-2 w-56 whitespace-nowrap">{t('qa.field.expectedResult')}</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {importPreviewRows.map((row) => (
                                                        <tr key={`row-${row.rowNumber}`} className="border-t border-gray-100">
                                                            <td className="px-3 py-2 text-gray-500">{row.rowNumber}</td>
                                                            <td className="px-3 py-2 text-gray-600">{row.payload.caseNo || '-'}</td>
                                                            <td className={`px-3 py-2 ${row.payload.productLineId ? 'text-gray-700' : 'text-amber-700'}`}>
                                                                {row.payload.productLineId ? (productLineMetaMap.get(String(row.payload.productLineId || ''))?.name || row.payload.productLineId) : '-'}
                                                            </td>
                                                            <td className={`${(row.payload.qaResourceMenuRef || row.payload.qaModuleId) ? 'text-gray-700' : 'text-amber-700'} px-3 py-2 break-words`}>{String(row.payload.qaModulePath || row.payload.qaModuleId || '-')}</td>
                                                            <td className="px-3 py-2 text-gray-800 whitespace-pre-wrap break-words">{String(row.payload.title || '-')}</td>
                                                            <td className="px-3 py-2 text-gray-700">{String(row.payload.priority || 'Level 3')}</td>
                                                            <td className="px-3 py-2 text-gray-700">{localizeTestCaseType(row.payload.testCaseType || 'Others')}</td>
                                                            <td className="px-3 py-2 text-gray-700 whitespace-pre-wrap break-words">
                                                                {Array.isArray(row.payload.applicablePhase) && row.payload.applicablePhase.length > 0
                                                                    ? row.payload.applicablePhase.map((phase) => localizeApplicablePhase(phase)).filter(Boolean).join(' / ')
                                                                    : '-'}
                                                            </td>
                                                            <td className="px-3 py-2 text-gray-700 whitespace-pre-wrap break-words">
                                                                {String(row.payload.preconditions || '').trim() || '-'}
                                                            </td>
                                                            <td className="px-3 py-2 text-gray-700 whitespace-pre-wrap break-words">
                                                                {Array.isArray(row.payload.testSteps) && row.payload.testSteps.length > 0
                                                                    ? row.payload.testSteps.map((step: any, index: number) => {
                                                                        const stepNo = Number(step?.stepNumber || index + 1);
                                                                        const stepText = String(step?.stepDescription || '').trim();
                                                                        return `${Number.isFinite(stepNo) && stepNo > 0 ? stepNo : index + 1}. ${stepText}`;
                                                                    }).join('\n')
                                                                    : '-'}
                                                            </td>
                                                            <td className="px-3 py-2 text-gray-700 whitespace-pre-wrap break-words">
                                                                {(Array.isArray(row.payload.testSteps) && row.payload.testSteps.length > 0
                                                                    ? row.payload.testSteps.map((step: any, index: number) => {
                                                                        const stepNo = Number(step?.stepNumber || index + 1);
                                                                        const expectedText = String(step?.expectedResult || '').trim();
                                                                        return `${Number.isFinite(stepNo) && stepNo > 0 ? stepNo : index + 1}. ${expectedText}`;
                                                                    }).join('\n')
                                                                    : '')
                                                                    || String(row.payload.expections || '').trim()
                                                                    || '-'}
                                                            </td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>
                        <div className="px-6 py-4 border-t border-gray-100 bg-gray-50 flex items-center justify-end gap-3">
                            <button
                                type="button"
                                onClick={closeImportModal}
                                disabled={isImporting || isParsingImport}
                                className="px-4 py-2 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-100 text-sm font-medium disabled:opacity-60"
                            >
                                {t('common.cancel')}
                            </button>
                            <button
                                type="button"
                                onClick={() => void handleConfirmImport()}
                                disabled={isImporting || isParsingImport || importPreviewRows.length === 0 || importBlockedByStrictMode}
                                className="px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 text-sm font-medium disabled:opacity-60 inline-flex items-center gap-2"
                            >
                                {isImporting ? (
                                    <>
                                        <Loader2 size={15} className="animate-spin" />
                                        {t('qa.import.importing')}
                                    </>
                                ) : (
                                    t('qa.import.confirm')
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            ), document.body)}
            <ConfirmDialog
                isOpen={showBatchDeleteConfirm}
                title={t('qa.batch.deleteTitle')}
                message={t('qa.batch.deleteMessage').replace('{count}', String(deleteTargetIds.length))}
                variant="danger"
                confirmText={t('common.delete')}
                cancelText={t('common.cancel')}
                onConfirm={handleConfirmDeleteCases}
                onCancel={() => {
                    setShowBatchDeleteConfirm(false);
                    setDeleteTargetIds([]);
                }}
            />
        </div>
    );
};

export default QATestCasesTab;
