import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Plus, ChevronDown, X, Loader2, Bug, Calendar, Filter, Link2, Check, Settings } from 'lucide-react';
import { api } from '../../../services/api';
import { RDTask, ProductLine, ProductIteration, SalesMember, QAModule, QAModulesResponse } from '../../../types';
import DatePicker from '../../uicontrols/DatePicker';
import ListColumnFilter from '../../uicontrols/ListColumnFilter';
import StandardCardList, { STANDARD_CARD_LIST_STYLES } from '../../uicontrols/StandardCardList';
import CardListFooterPager from '../../uicontrols/CardListFooterPager';
import QACatalogTreeSidebar, { type CatalogTreeSelection } from '../QACatalogTreeSidebar';
import MemberAvatarName from '../shared/MemberAvatarName';
import { normalizeRdTaskStatus } from '../../../utils/rdTaskStatus';

interface QADefectsTabProps {
    t: (key: string) => string;
    /** Fires once after the first defect list request completes (success or error). Used to lazy-load product lines for filters / defect drawer when global list is empty. */
    onFirstDefectListLoaded?: () => void;
    onOpenDrawer: (mode: 'create' | 'edit', task?: RDTask | null) => void;
    productLines: ProductLine[];
}

const STATUS_OPTIONS: { val: string; key: string }[] = [
    { val: 'New', key: 'new' },
    { val: 'InProgress', key: 'inProgress' },
    { val: 'ReadyForTest', key: 'readyForTest' },
    { val: 'Testing', key: 'testing' },
    { val: 'TestFailed', key: 'testFailed' },
    { val: 'Closed', key: 'closed' },
    { val: 'Rejected', key: 'rejected' },
    { val: 'Suspended', key: 'suspended' },
];
const PRIORITY_OPTIONS: { val: string; key: string }[] = [
    { val: 'Critical', key: 'critical' },
    { val: 'High', key: 'high' },
    { val: 'Medium', key: 'medium' },
    { val: 'Low', key: 'low' },
];
const SEVERITY_OPTIONS: { val: string; key: string }[] = [
    { val: 'Fatal', key: 'fatal' },
    { val: 'Serious', key: 'serious' },
    { val: 'Normal', key: 'normal' },
    { val: 'Hint', key: 'hint' },
];
const TECH_STACK_OPTIONS: { val: string; key: string }[] = [
    { val: 'Backend', key: 'backend' },
    { val: 'Frontend', key: 'frontend' },
    { val: 'Client', key: 'client' },
];

const getStatusBadgeClass = (status: string) => {
    const normalized = normalizeRdTaskStatus(status);
    const map: Record<string, string> = {
        Closed: 'bg-green-100 text-green-800',
        InProgress: 'bg-purple-100 text-purple-800',
        ReadyForTest: 'bg-blue-100 text-blue-800',
        Testing: 'bg-blue-100 text-blue-800',
        TestFailed: 'bg-red-100 text-red-800',
        Rejected: 'bg-red-100 text-red-800',
        Suspended: 'bg-orange-100 text-orange-800',
        New: 'bg-yellow-100 text-yellow-800',
    };
    return map[normalized] || 'bg-yellow-100 text-yellow-800';
};

const getPriorityBadgeClass = (priority: string) => {
    if (priority === 'Critical') return 'bg-red-100 text-red-800';
    if (priority === 'High') return 'bg-orange-100 text-orange-800';
    if (priority === 'Medium') return 'bg-yellow-100 text-yellow-800';
    return 'bg-gray-100 text-gray-600';
};

const getSeverityBadgeClass = (severity: string) => {
    if (severity === 'Fatal') return 'bg-red-100 text-red-800';
    if (severity === 'Serious') return 'bg-orange-100 text-orange-800';
    if (severity === 'Normal') return 'bg-yellow-100 text-yellow-800';
    return 'bg-gray-100 text-gray-600';
};

interface MultiSelectDropdownProps {
    options: { val: string; label: string }[];
    selected: string[];
    onChange: (vals: string[]) => void;
    allLabel: string;
    className?: string;
}

const MultiSelectDropdown: React.FC<MultiSelectDropdownProps> = ({ options, selected, onChange, allLabel, className }) => {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!open) return;
        const handleClick = (e: MouseEvent) => {
            if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
        };
        document.addEventListener('mousedown', handleClick);
        return () => document.removeEventListener('mousedown', handleClick);
    }, [open]);

    const toggle = (val: string) => {
        onChange(selected.includes(val) ? selected.filter(v => v !== val) : [...selected, val]);
    };

    const displayLabel = selected.length === 0 ? allLabel : selected.length === 1 ? options.find(o => o.val === selected[0])?.label || selected[0] : `${selected.length} ${allLabel.replace(/^全部/, '').replace(/^All\s?/, '')}`;

    return (
        <div className={`relative ${className || ''}`} ref={ref}>
            <button
                type="button"
                onClick={() => setOpen(!open)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs border rounded-lg transition-colors whitespace-nowrap ${selected.length > 0 ? 'border-blue-300 bg-blue-50 text-blue-700' : 'border-gray-300 text-gray-600 hover:bg-gray-50'}`}
            >
                {displayLabel}
                <ChevronDown size={12} />
            </button>
            {open && (
                <div className="absolute z-20 mt-1 w-48 max-h-64 overflow-y-auto bg-white border border-gray-200 rounded-lg shadow-lg py-1">
                    {selected.length > 0 && (
                        <button type="button" onClick={() => { onChange([]); setOpen(false); }} className="w-full text-left px-3 py-1.5 text-xs text-gray-500 hover:bg-gray-50">
                            {allLabel}
                        </button>
                    )}
                    {options.map(opt => (
                        <label key={opt.val} className="flex items-center gap-2 px-3 py-1.5 text-xs hover:bg-gray-50 cursor-pointer">
                            <input type="checkbox" checked={selected.includes(opt.val)} onChange={() => toggle(opt.val)} className="rounded border-gray-300 text-blue-600 focus:ring-blue-500" />
                            {opt.label}
                        </label>
                    ))}
                </div>
            )}
        </div>
    );
};

const DEFECT_ALL_COLUMNS = [
    { key: 'severity', labelKey: 'qa.defects.colSeverity' },
    { key: 'priority', labelKey: 'qa.defects.colPriority' },
    { key: 'status', labelKey: 'qa.defects.colStatus' },
    { key: 'assignee', labelKey: 'qa.defects.colAssignee' },
    { key: 'module', labelKey: 'qa.defects.colModule' },
    { key: 'techStack', labelKey: 'qa.defects.colTechStack' },
    { key: 'iteration', labelKey: 'qa.defects.colIteration' },
    { key: 'createdBy', labelKey: 'qa.defects.colCreatedBy' },
    { key: 'createdAt', labelKey: 'qa.defects.colCreatedAt' },
] as const;
const DEFECT_DEFAULT_VISIBLE = ['severity', 'priority', 'status', 'assignee', 'techStack', 'iteration', 'createdBy', 'createdAt'];
const DEFECT_ITERATION_FILTER_STORAGE_KEY = 'qa.defects.iterationFilter.v1';

const QADefectsTab: React.FC<QADefectsTabProps> = ({ t, onFirstDefectListLoaded, onOpenDrawer, productLines: propProductLines }) => {
    const [catalogSelection, setCatalogSelection] = useState<CatalogTreeSelection | null>(null);
    const [tasks, setTasks] = useState<RDTask[]>([]);
    const [loading, setLoading] = useState(true);
    const [page, setPage] = useState(1);
    const [total, setTotal] = useState(0);
    const [limit, setLimit] = useState(20);

    const [search, setSearch] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState<string[]>([]);
    const [priorityFilter, setPriorityFilter] = useState<string[]>([]);
    const [severityFilter, setSeverityFilter] = useState<string[]>([]);
    const [productLineFilter, setProductLineFilter] = useState<string[]>([]);
    const [moduleFilter, setModuleFilter] = useState<string[]>([]);
    const [iterationFilter, setIterationFilter] = useState<string[]>(() => {
        if (typeof window === 'undefined') return [];
        try {
            const raw = window.localStorage.getItem(DEFECT_ITERATION_FILTER_STORAGE_KEY);
            if (!raw) return [];
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? parsed.map((item) => String(item || '').trim()).filter(Boolean) : [];
        } catch {
            return [];
        }
    });
    const [assigneeFilter, setAssigneeFilter] = useState<string[]>([]);
    const [createdByFilter, setCreatedByFilter] = useState<string[]>([]);
    const [techStackFilter, setTechStackFilter] = useState<string[]>([]);
    const [dateFrom, setDateFrom] = useState<string>('');
    const [dateTo, setDateTo] = useState<string>('');
    const [showFilters, setShowFilters] = useState(false);
    const [showSeverityColFilter, setShowSeverityColFilter] = useState(false);
    const [showPriorityColFilter, setShowPriorityColFilter] = useState(false);
    const [showStatusColFilter, setShowStatusColFilter] = useState(false);

    const [modules, setModules] = useState<QAModule[]>([]);
    const [modulesLoading, setModulesLoading] = useState(false);
    const [members, setMembers] = useState<SalesMember[]>([]);
    const [memberDirectoryById, setMemberDirectoryById] = useState<Map<string, { name: string; avatarUrl?: string }>>(new Map());
    const [iterations, setIterations] = useState<ProductIteration[]>([]);
    const [filterProductLines, setFilterProductLines] = useState<ProductLine[]>([]);
    const [filtersMetaLoading, setFiltersMetaLoading] = useState(false);
    const filtersMetaLoadedRef = useRef(false);
    const firstDefectListSignalSentRef = useRef(false);
    const [copiedTaskId, setCopiedTaskId] = useState<string | null>(null);

    const [visibleColumns, setVisibleColumns] = useState<Set<string>>(new Set(DEFECT_DEFAULT_VISIBLE));
    const [showColumnSettings, setShowColumnSettings] = useState(false);
    const [pendingColumns, setPendingColumns] = useState<Set<string>>(new Set(DEFECT_DEFAULT_VISIBLE));
    const columnSettingsRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!showColumnSettings) return;
        const handle = (e: MouseEvent) => { if (columnSettingsRef.current && !columnSettingsRef.current.contains(e.target as Node)) setShowColumnSettings(false); };
        document.addEventListener('mousedown', handle);
        return () => document.removeEventListener('mousedown', handle);
    }, [showColumnSettings]);

    const handleCopyLink = (e: React.MouseEvent, taskId: string) => {
        e.stopPropagation();
        const url = `${window.location.origin}/qa?tab=defects&defectId=${taskId}`;
        navigator.clipboard.writeText(url).then(() => {
            setCopiedTaskId(taskId);
            setTimeout(() => setCopiedTaskId(prev => prev === taskId ? null : prev), 1500);
        });
    };

    useEffect(() => {
        if (!showFilters || filtersMetaLoadedRef.current) return;
        filtersMetaLoadedRef.current = true;
        setFiltersMetaLoading(true);
        Promise.all([
            api.getMembers().catch(() => []),
            api.getProductIterationsDirectory().catch(() => []),
            api.getProductLines().catch(() => []),
        ])
            .then(([m, iters, pls]) => {
                setMembers(Array.isArray(m) ? m : []);
                setIterations(Array.isArray(iters) ? iters : []);
                setFilterProductLines(Array.isArray(pls) ? pls : []);
            })
            .finally(() => setFiltersMetaLoading(false));
    }, [showFilters]);

    useEffect(() => {
        const timer = setTimeout(() => setDebouncedSearch(search), 400);
        return () => clearTimeout(timer);
    }, [search]);

    const loadModules = useCallback(async (plIds: string[]) => {
        if (plIds.length === 0) {
            setModules([]);
            return;
        }
        setModulesLoading(true);
        try {
            const allModules: QAModule[] = [];
            for (const plId of plIds) {
                const res: QAModulesResponse = await api.getQAModules(plId);
                if (res.modules) allModules.push(...res.modules);
            }
            setModules(allModules);
        } catch {
            setModules([]);
        } finally {
            setModulesLoading(false);
        }
    }, []);

    useEffect(() => {
        loadModules(productLineFilter);
        setModuleFilter([]);
    }, [productLineFilter, loadModules]);

    const flatModules = useMemo(() => {
        const result: { id: string; name: string; depth: number; path: string }[] = [];
        const flatten = (items: QAModule[], depth: number, parentPath: string) => {
            for (const m of items) {
                const path = parentPath ? `${parentPath} / ${m.name}` : m.name;
                result.push({ id: m.id, name: m.name, depth, path });
                if (m.children?.length) flatten(m.children, depth + 1, path);
            }
        };
        flatten(modules, 0, '');
        return result;
    }, [modules]);

    const getModulePath = useCallback((task: RDTask) => {
        if (!task.qaModuleId) return '—';
        if (task.qaModulePath) return task.qaModulePath;
        const found = flatModules.find(m => m.id === task.qaModuleId);
        if (found) return found.path;
        return task.qaModuleName || '—';
    }, [flatModules]);

    const getStatusLabel = (val: string) => {
        const normalized = normalizeRdTaskStatus(val);
        const opt = STATUS_OPTIONS.find(s => s.val === normalized);
        return opt ? t(`qa.defects.status.${opt.key}`) : val;
    };

    const getSeverityLabel = (val: string) => {
        const opt = SEVERITY_OPTIONS.find(s => s.val === val);
        return opt ? t(`qa.defects.severity.${opt.key}`) : val;
    };

    const getPriorityLabel = (val: string) => {
        const opt = PRIORITY_OPTIONS.find(s => s.val === val);
        return opt ? t(`qa.defects.priority.${opt.key}`) : val;
    };

    const getTechStackLabel = (val: string) => {
        const opt = TECH_STACK_OPTIONS.find(s => s.val === val);
        return opt ? t(`qa.defects.techStack.${opt.key}`) : val;
    };

    const loadTasks = useCallback(async () => {
        setLoading(true);
        try {
            const filters: Record<string, any> = { category: 'Issue', compact: true };
            if (statusFilter.length) filters.status = statusFilter;
            if (priorityFilter.length) filters.priority = priorityFilter;
            if (severityFilter.length) filters.severity = severityFilter.length === 1 ? severityFilter[0] : severityFilter;
            if (productLineFilter.length) filters.productLineIds = productLineFilter;
            if (moduleFilter.length) filters.qaModuleId = moduleFilter.length === 1 ? moduleFilter[0] : moduleFilter;
            if (iterationFilter.length) filters.iterationId = iterationFilter.length === 1 ? iterationFilter[0] : iterationFilter;
            if (assigneeFilter.length) filters.assignee = assigneeFilter;
            if (createdByFilter.length) filters.createdBy = createdByFilter;
            if (techStackFilter.length) filters.productModule = techStackFilter;
            if (dateFrom) filters.createdAtStart = dateFrom;
            if (dateTo) filters.createdAtEnd = dateTo;
            const res = await api.getRDTasksList(debouncedSearch || undefined, page, limit, filters);
            setTasks(res.data || []);
            setTotal(res.pagination?.total || 0);
        } catch {
            setTasks([]);
        } finally {
            setLoading(false);
            if (!firstDefectListSignalSentRef.current) {
                firstDefectListSignalSentRef.current = true;
                onFirstDefectListLoaded?.();
            }
        }
    }, [page, limit, debouncedSearch, statusFilter, priorityFilter, severityFilter, productLineFilter, moduleFilter, iterationFilter, assigneeFilter, createdByFilter, techStackFilter, dateFrom, dateTo, onFirstDefectListLoaded]);

    useEffect(() => {
        if (!catalogSelection) {
            setModuleFilter([]);
        } else {
            setProductLineFilter([catalogSelection.productLineId]);
        }
    }, [catalogSelection]);

    const displayTasks = useMemo(() => {
        if (!catalogSelection?.nodeUid) return tasks;
        return tasks.filter((task) => {
            const ref = (task as any).qaResourceMenuRef;
            if (!ref?.segments?.length) return false;
            return ref.segments.some((s: { uid: string }) => s.uid === catalogSelection.nodeUid);
        });
    }, [tasks, catalogSelection?.nodeUid]);

    useEffect(() => {
        const memberIds = Array.from(
            new Set(
                displayTasks
                    .flatMap((task) => [task.assignedTo, task.createdBy])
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
    }, [displayTasks]);

    useEffect(() => {
        loadTasks();
    }, [loadTasks]);

    useEffect(() => {
        setPage(1);
    }, [debouncedSearch, statusFilter, priorityFilter, severityFilter, productLineFilter, moduleFilter, iterationFilter, assigneeFilter, createdByFilter, techStackFilter, dateFrom, dateTo]);

    useEffect(() => {
        if (typeof window === 'undefined') return;
        if (!iterationFilter.length) {
            window.localStorage.removeItem(DEFECT_ITERATION_FILTER_STORAGE_KEY);
            return;
        }
        window.localStorage.setItem(DEFECT_ITERATION_FILTER_STORAGE_KEY, JSON.stringify(iterationFilter));
    }, [iterationFilter]);

    const activeFilterCount =
        statusFilter.length + priorityFilter.length + severityFilter.length +
        productLineFilter.length + moduleFilter.length + iterationFilter.length +
        assigneeFilter.length + createdByFilter.length + techStackFilter.length +
        (dateFrom ? 1 : 0) + (dateTo ? 1 : 0);

    const clearFilters = () => {
        setStatusFilter([]);
        setPriorityFilter([]);
        setSeverityFilter([]);
        setProductLineFilter([]);
        setModuleFilter([]);
        setIterationFilter([]);
        if (typeof window !== 'undefined') {
            window.localStorage.removeItem(DEFECT_ITERATION_FILTER_STORAGE_KEY);
        }
        setAssigneeFilter([]);
        setCreatedByFilter([]);
        setTechStackFilter([]);
        setDateFrom('');
        setDateTo('');
    };

    const memberOptions = useMemo(() => members.map(m => ({ val: String(m.id), label: m.name })), [members]);
    const iterationOptions = useMemo(() => iterations.map(it => ({ val: it.id, label: it.name + (it.version ? ` (${it.version})` : '') })), [iterations]);
    const productLineOptions = useMemo(() => filterProductLines.map(pl => ({ val: pl.id, label: pl.name })), [filterProductLines]);
    const moduleOptions = useMemo(() => flatModules.map(m => ({ val: m.id, label: m.path })), [flatModules]);

    const severityColumnFilterOptions = useMemo(
        () => SEVERITY_OPTIONS.map((s) => ({ key: s.val, label: t(`qa.defects.severity.${s.key}`) })),
        [t],
    );
    const priorityColumnFilterOptions = useMemo(
        () => PRIORITY_OPTIONS.map((p) => ({ key: p.val, label: t(`qa.defects.priority.${p.key}`) })),
        [t],
    );
    const statusColumnFilterOptions = useMemo(
        () => STATUS_OPTIONS.map((s) => ({ key: s.val, label: t(`qa.defects.status.${s.key}`) })),
        [t],
    );

    return (
        <div className="min-h-0 min-w-0 w-full p-4 overflow-hidden h-full">
            <StandardCardList
                title={t('qa.tab.defects')}
                titleIcon={<Bug size={18} className="text-indigo-600" aria-hidden />}
                searchPlaceholder={t('qa.defects.searchPlaceholder')}
                searchValue={search}
                onSearchChange={setSearch}
                onSearchClear={() => setSearch('')}
                titleSectionBelowHeader={showFilters ? (
                    <div className="space-y-3">
                        {filtersMetaLoading && (
                            <div className="flex items-center gap-2 text-xs text-gray-500">
                                <Loader2 className="animate-spin shrink-0" size={14} aria-hidden />
                                <span>{t('common.loadingGeneric')}</span>
                            </div>
                        )}
                        <div className="flex flex-wrap gap-2 items-center">
                            <span className="text-xs font-medium text-gray-500 mr-1">{t('qa.defects.filter')}:</span>
                            <MultiSelectDropdown
                                options={productLineOptions}
                                selected={productLineFilter}
                                onChange={setProductLineFilter}
                                allLabel={t('qa.defects.allProductLines')}
                            />
                            <MultiSelectDropdown
                                options={moduleOptions}
                                selected={moduleFilter}
                                onChange={setModuleFilter}
                                allLabel={t('qa.defects.allModules')}
                            />
                            <MultiSelectDropdown
                                options={iterationOptions}
                                selected={iterationFilter}
                                onChange={setIterationFilter}
                                allLabel={t('qa.defects.allIterations')}
                            />
                            <MultiSelectDropdown
                                options={memberOptions}
                                selected={assigneeFilter}
                                onChange={setAssigneeFilter}
                                allLabel={t('qa.defects.allAssignees')}
                            />
                            <MultiSelectDropdown
                                options={memberOptions}
                                selected={createdByFilter}
                                onChange={setCreatedByFilter}
                                allLabel={t('qa.defects.allCreators')}
                            />
                            <MultiSelectDropdown
                                options={TECH_STACK_OPTIONS.map(s => ({ val: s.val, label: getTechStackLabel(s.val) }))}
                                selected={techStackFilter}
                                onChange={setTechStackFilter}
                                allLabel={t('qa.defects.allTechStacks')}
                            />
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <Calendar size={14} className="text-gray-500 shrink-0" aria-hidden />
                            <span className="text-xs text-gray-600">{t('qa.defects.dateRange')}:</span>
                            <DatePicker value={dateFrom} onChange={setDateFrom} />
                            <span className="text-gray-400">—</span>
                            <DatePicker value={dateTo} onChange={setDateTo} />
                            {(dateFrom || dateTo) && (
                                <button type="button" onClick={() => { setDateFrom(''); setDateTo(''); }} className="text-xs text-gray-500 hover:text-gray-700 ml-1 p-0.5 rounded hover:bg-gray-100" aria-label={t('qa.defects.clearFilters')}>
                                    <X size={14} />
                                </button>
                            )}
                        </div>
                    </div>
                ) : undefined}
                headerActions={(
                    <>
                        <button
                            type="button"
                            onClick={() => setShowFilters(!showFilters)}
                            className={`inline-flex items-center gap-1.5 px-3 py-2 text-sm border rounded-lg transition-colors whitespace-nowrap ${activeFilterCount > 0 ? 'border-blue-300 bg-blue-50 text-blue-700' : 'border-gray-300 text-gray-700 hover:bg-gray-50'}`}
                        >
                            <Filter size={14} aria-hidden />
                            {t('qa.defects.filter')}
                            {activeFilterCount > 0 && (
                                <span className="inline-flex items-center justify-center min-w-[1.25rem] h-5 px-1 text-xs font-semibold bg-blue-600 text-white rounded-full">{activeFilterCount}</span>
                            )}
                        </button>
                        {activeFilterCount > 0 && (
                            <button type="button" onClick={clearFilters} className="text-sm text-gray-500 hover:text-gray-700 whitespace-nowrap">
                                {t('qa.defects.clearFilters')}
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={() => onOpenDrawer('create')}
                            className={STANDARD_CARD_LIST_STYLES.headerActionButtonPrimary}
                        >
                            <Plus size={16} aria-hidden />
                            {t('qa.defects.create')}
                        </button>
                    </>
                )}
            >
                <div className="flex flex-1 min-h-0 overflow-hidden">
                <QACatalogTreeSidebar
                    productLines={propProductLines}
                    selection={catalogSelection}
                    onSelectionChange={setCatalogSelection}
                    t={t}
                    topBarHeightClassName="h-[52px]"
                />
                <div className="flex-1 min-w-0 flex flex-col min-h-0">
                <div className={`${STANDARD_CARD_LIST_STYLES.listWrapper} max-h-[min(70vh,640px)]`}>
                    <table className="w-full text-sm min-w-[800px] border-collapse text-left">
                        <thead>
                            <tr className={STANDARD_CARD_LIST_STYLES.listHeadRow}>
                                <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-20 whitespace-nowrap sticky left-0 z-20 bg-gray-50`}>{t('qa.defects.colNo')}</th>
                                <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} min-w-[200px] sticky left-20 z-20 bg-gray-50`}>{t('qa.defects.colTitle')}</th>
                                {visibleColumns.has('severity') && (
                                    <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} relative overflow-visible w-28 whitespace-nowrap`}>
                                        <div className="flex items-center gap-1 min-w-0">
                                            <span className="truncate">{t('qa.defects.colSeverity')}</span>
                                            <ListColumnFilter
                                                title={t('qa.defects.colSeverity')}
                                                onToggle={(e) => {
                                                    e.stopPropagation();
                                                    setShowSeverityColFilter((open) => !open);
                                                    setShowPriorityColFilter(false);
                                                    setShowStatusColFilter(false);
                                                }}
                                                isOpen={showSeverityColFilter}
                                                activeCount={severityFilter.length}
                                                allLabel={t('qa.defects.allSeverities')}
                                                isAllSelected={severityFilter.length === 0}
                                                onClear={() => setSeverityFilter([])}
                                                options={severityColumnFilterOptions}
                                                selectedKeys={severityFilter}
                                                onToggleOption={(key) => {
                                                    setSeverityFilter((prev) =>
                                                        prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key],
                                                    );
                                                }}
                                                enableSearch
                                                searchPlaceholder={t('common.search')}
                                                dropdownClassName="min-w-[220px]"
                                            />
                                        </div>
                                    </th>
                                )}
                                {visibleColumns.has('priority') && (
                                    <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} relative overflow-visible w-28 whitespace-nowrap`}>
                                        <div className="flex items-center gap-1 min-w-0">
                                            <span className="truncate">{t('qa.defects.colPriority')}</span>
                                            <ListColumnFilter
                                                title={t('qa.defects.colPriority')}
                                                onToggle={(e) => {
                                                    e.stopPropagation();
                                                    setShowPriorityColFilter((open) => !open);
                                                    setShowSeverityColFilter(false);
                                                    setShowStatusColFilter(false);
                                                }}
                                                isOpen={showPriorityColFilter}
                                                activeCount={priorityFilter.length}
                                                allLabel={t('qa.defects.allPriorities')}
                                                isAllSelected={priorityFilter.length === 0}
                                                onClear={() => setPriorityFilter([])}
                                                options={priorityColumnFilterOptions}
                                                selectedKeys={priorityFilter}
                                                onToggleOption={(key) => {
                                                    setPriorityFilter((prev) =>
                                                        prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key],
                                                    );
                                                }}
                                                enableSearch
                                                searchPlaceholder={t('common.search')}
                                                dropdownClassName="min-w-[200px]"
                                            />
                                        </div>
                                    </th>
                                )}
                                {visibleColumns.has('status') && (
                                    <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} relative overflow-visible w-36 whitespace-nowrap`}>
                                        <div className="flex items-center gap-1 min-w-0">
                                            <span className="truncate">{t('qa.defects.colStatus')}</span>
                                            <ListColumnFilter
                                                title={t('qa.defects.colStatus')}
                                                onToggle={(e) => {
                                                    e.stopPropagation();
                                                    setShowStatusColFilter((open) => !open);
                                                    setShowSeverityColFilter(false);
                                                    setShowPriorityColFilter(false);
                                                }}
                                                isOpen={showStatusColFilter}
                                                activeCount={statusFilter.length}
                                                allLabel={t('qa.defects.allStatuses')}
                                                isAllSelected={statusFilter.length === 0}
                                                onClear={() => setStatusFilter([])}
                                                options={statusColumnFilterOptions}
                                                selectedKeys={statusFilter}
                                                onToggleOption={(key) => {
                                                    setStatusFilter((prev) =>
                                                        prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key],
                                                    );
                                                }}
                                                enableSearch
                                                searchPlaceholder={t('common.search')}
                                                dropdownClassName="min-w-[260px]"
                                            />
                                        </div>
                                    </th>
                                )}
                                {visibleColumns.has('assignee') && <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase tracking-wider w-28 whitespace-nowrap">{t('qa.defects.colAssignee')}</th>}
                                {visibleColumns.has('module') && <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase tracking-wider w-44 whitespace-nowrap">{t('qa.defects.colModule')}</th>}
                                {visibleColumns.has('techStack') && <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase tracking-wider w-20 whitespace-nowrap">{t('qa.defects.colTechStack')}</th>}
                                {visibleColumns.has('iteration') && <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase tracking-wider w-28 whitespace-nowrap">{t('qa.defects.colIteration')}</th>}
                                {visibleColumns.has('createdBy') && <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase tracking-wider w-24 whitespace-nowrap">{t('qa.defects.colCreatedBy')}</th>}
                                {visibleColumns.has('createdAt') && <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase tracking-wider w-28 whitespace-nowrap">{t('qa.defects.colCreatedAt')}</th>}
                                <th className="px-2 py-2 w-10 text-center">
                                    <div className="relative" ref={columnSettingsRef}>
                                        <button type="button" onClick={() => { setShowColumnSettings(!showColumnSettings); setPendingColumns(new Set(visibleColumns)); }} className="p-1 rounded hover:bg-gray-200 transition-colors text-gray-400 hover:text-gray-600" title={t('qa.customColumns')}>
                                            <Settings size={14} />
                                        </button>
                                        {showColumnSettings && (
                                            <div className="absolute right-0 top-full mt-1 w-52 bg-white border border-gray-200 rounded-lg shadow-xl z-30 py-2">
                                                <div className="px-3 py-1.5 text-xs font-semibold text-gray-500 border-b border-gray-100 mb-1">{t('qa.customColumns')}</div>
                                                {DEFECT_ALL_COLUMNS.map(col => (
                                                    <label key={col.key} className="flex items-center gap-2 px-3 py-1.5 text-sm hover:bg-gray-50 cursor-pointer">
                                                        <input type="checkbox" checked={pendingColumns.has(col.key)} onChange={() => { const next = new Set(pendingColumns); if (next.has(col.key)) next.delete(col.key); else next.add(col.key); setPendingColumns(next); }} className="w-3.5 h-3.5 rounded border-gray-300 text-blue-600" />
                                                        {t(col.labelKey)}
                                                    </label>
                                                ))}
                                                <div className="border-t border-gray-100 mt-1 pt-1 px-3 flex gap-2">
                                                    <button type="button" onClick={() => { setVisibleColumns(new Set(pendingColumns)); setShowColumnSettings(false); }} className="flex-1 px-2 py-1 text-xs bg-blue-600 text-white rounded hover:bg-blue-700">{t('qa.customColumns.apply')}</button>
                                                    <button type="button" onClick={() => { setPendingColumns(new Set(DEFECT_DEFAULT_VISIBLE)); setVisibleColumns(new Set(DEFECT_DEFAULT_VISIBLE)); setShowColumnSettings(false); }} className="flex-1 px-2 py-1 text-xs border border-gray-300 text-gray-600 rounded hover:bg-gray-50">{t('qa.customColumns.reset')}</button>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {loading ? (
                                <tr><td colSpan={2 + visibleColumns.size + 1} className="px-4 py-12 text-center"><Loader2 className="animate-spin text-blue-600 mx-auto" size={28} /></td></tr>
                            ) : displayTasks.length === 0 ? (
                                <tr><td colSpan={2 + visibleColumns.size + 1} className="px-4 py-12 text-center text-gray-400"><Bug className="mx-auto mb-2" size={32} />{t('qa.defects.empty')}</td></tr>
                            ) : (
                                displayTasks.map(task => (
                                    <tr key={task.id} onClick={() => onOpenDrawer('edit', task)} className="group/row hover:bg-blue-50/50 cursor-pointer transition-colors">
                                        <td className="px-4 py-3 text-gray-500 font-mono text-xs whitespace-nowrap sticky left-0 z-[5] bg-white group-hover/row:bg-blue-50/50">
                                            {task.taskNo ? `BUG-${task.taskNo}` : '—'}
                                        </td>
                                        <td className="px-4 py-3 whitespace-nowrap sticky left-20 z-[5] bg-white group-hover/row:bg-blue-50/50">
                                            <div className="flex items-center gap-1.5">
                                                <span className="text-gray-800 font-medium truncate max-w-[280px]" title={task.title}>{task.title}</span>
                                                <button type="button" onClick={(e) => handleCopyLink(e, task.id)} className="opacity-0 group-hover/row:opacity-100 p-0.5 rounded text-gray-400 hover:text-blue-600 hover:bg-blue-50 transition-all shrink-0" title={t('qa.defects.copyLink')}>
                                                    {copiedTaskId === task.id ? <Check size={13} className="text-green-500" /> : <Link2 size={13} />}
                                                </button>
                                            </div>
                                        </td>
                                        {visibleColumns.has('severity') && <td className="px-4 py-3 whitespace-nowrap">{task.severity ? <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${getSeverityBadgeClass(task.severity)}`}>{getSeverityLabel(task.severity)}</span> : '—'}</td>}
                                        {visibleColumns.has('priority') && <td className="px-4 py-3 whitespace-nowrap"><span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${getPriorityBadgeClass(task.priority)}`}>{getPriorityLabel(task.priority)}</span></td>}
                                        {visibleColumns.has('status') && <td className="px-4 py-3 whitespace-nowrap"><span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${getStatusBadgeClass(task.status)}`}>{getStatusLabel(task.status)}</span></td>}
                                        {visibleColumns.has('assignee') && (
                                            <td className="px-4 py-3 text-gray-600 text-xs whitespace-nowrap">
                                                <MemberAvatarName
                                                    name={task.assignedToName}
                                                    avatarUrl={memberDirectoryById.get(String(task.assignedTo || ''))?.avatarUrl}
                                                    size="xs"
                                                    textClassName="text-gray-600 text-xs"
                                                />
                                            </td>
                                        )}
                                        {visibleColumns.has('module') && <td className="px-4 py-3 text-gray-600 text-xs whitespace-nowrap" title={getModulePath(task)}>{getModulePath(task)}</td>}
                                        {visibleColumns.has('techStack') && <td className="px-4 py-3 text-gray-600 text-xs whitespace-nowrap">{task.productModule ? getTechStackLabel(task.productModule) : '—'}</td>}
                                        {visibleColumns.has('iteration') && <td className="px-4 py-3 text-gray-600 text-xs whitespace-nowrap" title={task.iterationName}>{task.iterationName || '—'}</td>}
                                        {visibleColumns.has('createdBy') && (
                                            <td className="px-4 py-3 text-gray-600 text-xs whitespace-nowrap">
                                                <MemberAvatarName
                                                    name={task.createdByName}
                                                    avatarUrl={memberDirectoryById.get(String(task.createdBy || ''))?.avatarUrl}
                                                    size="xs"
                                                    textClassName="text-gray-600 text-xs"
                                                />
                                            </td>
                                        )}
                                        {visibleColumns.has('createdAt') && <td className="px-4 py-3 text-gray-400 text-xs whitespace-nowrap">{task.createdAt ? new Date(task.createdAt).toLocaleDateString() : '—'}</td>}
                                        <td className="px-2 py-3 w-10" />
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>

                <CardListFooterPager
                    className="flex items-center justify-between px-6 py-3 border-t border-gray-200 text-sm text-gray-500 bg-white rounded-b-xl"
                    totalItems={total}
                    currentPage={page}
                    pageSize={limit}
                    leftSummary={<span>{t('qa.defects.totalCount').replace('{count}', String(total))}</span>}
                    onPageChange={(p) => setPage(p)}
                    onPageSizeChange={(size) => {
                        setLimit(size);
                        setPage(1);
                    }}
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
            </StandardCardList>
        </div>
    );
};

export default QADefectsTab;