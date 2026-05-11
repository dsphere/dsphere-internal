import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
    Calendar,
    ListTodo,
    Loader2,
    FileText,
    User,
    Building2,
    Pencil,
    Plus,
    Clock,
    ChevronDown,
    ChevronRight,
    Search,
    ArrowUpDown,
    ArrowUp,
    ArrowDown,
    Layers,
    Filter,
    CheckCircle2,
    MoreVertical,
    Tag,
    Mail,
    Check,
    Rocket,
    Trash2,
    Target,
    X
} from 'lucide-react';
import { api } from '../../../services/api';
import { useLanguage } from '../../../contexts/useLanguage';
import { useNotification } from '../../../contexts/useNotification';
import StandardSubPage from '../../uicontrols/StandardSubPage';
import StatusBadge from '../../uicontrols/StatusBadge';
import RDTaskPickerDrawer from '../../uicontrols/RDTaskPickerDrawer';
import RequirementDetailPanel from '../Requirement/RequirementDetailPanel';
import RDTaskDrawer from '../../rdproject/RDTaskDrawer';
import type { RDTaskDrawerHandle } from '../../rdproject/RDTaskDrawer.types';
import UserNameAvatar from '../../uicontrols/UserNameAvatar';
import DeployDialog from '../Deployment/DeployDialog';
import DeployProgressModal from '../Deployment/DeployProgressModal';
import { STANDARD_CARD_LIST_STYLES } from '../../uicontrols/StandardCardList';
import { getPrivateAvatarProxyUrl } from '../../../utils/avatar';
import { formatDateForDisplay } from '../../../utils/dateDisplay';
import { normalizeIterationStatus, getAvailableActions, type IterationAction } from '../../../utils/iterationStatus';
import { normalizeRdTaskStatus } from '../../../utils/rdTaskStatus';

const RD_TASK_BADGE_MAP: Record<string, string> = {
    Closed: 'bg-green-100 text-green-800',
    InProgress: 'bg-purple-100 text-purple-800',
    ReadyForTest: 'bg-blue-100 text-blue-800',
    Testing: 'bg-blue-100 text-blue-800',
    TestFailed: 'bg-red-100 text-red-800',
    Rejected: 'bg-red-100 text-red-800',
    Suspended: 'bg-orange-100 text-orange-800',
    New: 'bg-yellow-100 text-yellow-800',
};
function iterationDetailGetRdTaskBadgeClass(status: string): string {
    return RD_TASK_BADGE_MAP[normalizeRdTaskStatus(status)] || 'bg-yellow-100 text-yellow-800';
}

const getIterationActionIcon = (action: IterationAction) => {
    const normalized = String(action || '').toLowerCase();
    if (normalized.includes('pause')) return <Clock size={16} />;
    if (normalized.includes('resume')) return <ArrowUp size={16} />;
    if (normalized.includes('reject') || normalized.includes('rollback') || normalized.includes('cancel')) return <ArrowDown size={16} />;
    if (normalized.includes('release') || normalized.includes('publish') || normalized.includes('complete') || normalized.includes('close')) {
        return <CheckCircle2 size={16} />;
    }
    if (normalized.includes('start') || normalized.includes('begin')) return <Rocket size={16} />;
    return <ArrowUpDown size={16} />;
};
import { loadRdTasksForIterationLinkPicker } from '../../../utils/rdTaskPickerScopeLoad';
import { ProductIteration, RDTask, Customer, CustomerStatus, SalesMember } from '../../../types';
import IterationEditForm, {
    type IterationFormData,
    iterationToFormData,
    getEmptyIterationFormData,
    type IterationEditFormSubmitHandle
} from './IterationEditForm';
import PublishDrawer from '../Release/PublishDrawer';
import ConfirmDialog from '../../uicontrols/ConfirmDialog';
import FeishuHeaderActions from '../../feishu/FeishuHeaderActions';
import { useFeishuBinding } from '../../feishu/useFeishuBinding';
import { stripRichTextToPlain } from '../../rdproject/RDTaskDrawerDispatch.helpers';

type IterationTab = 'WORK_ITEMS' | 'RD_TASKS';

type WorkItemType = 'requirement' | 'defect' | 'task';

interface WorkItem {
    id: string;
    type: WorkItemType;
    title: string;
    priority?: string;
    status?: string;
    assigneeName?: string;
    assigneeAvatarUrl?: string;
    customerNames?: string[];
    productLineNames?: string[];
    dueDate?: string;
    raw: any;
}

/**
 * 迭代里关联的只有产研工作台 RD 任务；类型列与产研任务 category 对齐，不依赖产品需求 ID 等额外字段。
 * - Product Demand → 需求
 * - Issue → 缺陷
 * - 其他 → 任务
 */
function getWorkItemTypeForDisplay(item: WorkItem): WorkItemType {
    if (item.type === 'requirement') return 'requirement';
    if (item.type === 'defect') return 'defect';
    const raw = item.raw as RDTask | undefined;
    const cat = String(raw?.category || '').trim();
    if (cat === 'Product Demand') return 'requirement';
    return 'task';
}

function workItemRawBodyPlain(item: WorkItem): string {
    const r = item.raw;
    if (!r || typeof r !== 'object') return '';
    if (item.type === 'requirement') {
        const anyr = r as Record<string, unknown>;
        const d = anyr.description ?? anyr.goalDescription ?? (anyr as { goal_description?: unknown }).goal_description;
        return stripRichTextToPlain(d);
    }
    const tr = r as RDTask;
    const desc = stripRichTextToPlain(tr.description || '');
    const exp = stripRichTextToPlain(tr.expectation || '');
    return [desc, exp].filter(Boolean).join('\n\n').trim();
}

/** Tags / labels on requirement API payload (for workflow bundle tagging & tenant‑aware policy lines). */
function requirementTagsPlainFromRaw(raw: unknown): string {
    if (!raw || typeof raw !== 'object') return '';
    const r = raw as Record<string, unknown>;
    const cand = r.tags ?? r.tagNames ?? r.tag_list ?? r.requirementTags ?? r.labels;
    if (!Array.isArray(cand)) {
        const s = r.tagNames as unknown;
        if (typeof s === 'string' && s.trim()) return s.trim();
        return '';
    }
    return cand
        .map((x) => {
            if (typeof x === 'string') return x.trim();
            if (x && typeof x === 'object') {
                const o = x as Record<string, unknown>;
                return String(o.name ?? o.label ?? o.tagName ?? '').trim();
            }
            return '';
        })
        .filter(Boolean)
        .join(', ');
}

interface IterationDetailProps {
    iterationId: string;
    reloadToken?: number;
    onBack: () => void;
    onIterationSaved?: () => Promise<void> | void;
    onEdit?: (iteration: ProductIteration) => void;
}

const IterationDetail: React.FC<IterationDetailProps> = ({ iterationId, reloadToken, onBack, onIterationSaved, onEdit }) => {
    const { t } = useLanguage();
    const { showNotification } = useNotification();
    const [iteration, setIteration] = useState<ProductIteration | null>(null);
    const [workItems, setWorkItems] = useState<WorkItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [productLines, setProductLines] = useState<Array<{ id: string; name: string; logo_url?: string }>>([]);

    const [activeTab, setActiveTab] = useState<IterationTab>('WORK_ITEMS');

    const [previewRequirementId, setPreviewRequirementId] = useState<string | null>(null);
    const [previewBugTaskId, setPreviewBugTaskId] = useState<string | null>(null);
    const [previewBugTask, setPreviewBugTask] = useState<RDTask | null>(null);

    const [showLinkRdTaskModal, setShowLinkRdTaskModal] = useState(false);
    const [showDeployDialog, setShowDeployDialog] = useState(false);
    const [progressModalData, setProgressModalData] = useState<{ deploymentId: string; monitorUrl: string } | null>(null);
    const [allRdTasksForPicker, setAllRdTasksForPicker] = useState<RDTask[]>([]);
    const [linkRdTaskSelectedIds, setLinkRdTaskSelectedIds] = useState<string[]>([]);
    const [linkingRdTasks, setLinkingRdTasks] = useState(false);

    const [tasksWithIterationId, setTasksWithIterationId] = useState<RDTask[]>([]);

    const [publishDrawerOpen, setPublishDrawerOpen] = useState(false);
    const [showNotifyConfirm, setShowNotifyConfirm] = useState(false);
    const [sendingNotification, setSendingNotification] = useState(false);
    const [moreMenuOpen, setMoreMenuOpen] = useState(false);
    const moreMenuRef = useRef<HTMLDivElement>(null);

    const [isEditMode, setIsEditMode] = useState(false);
    const [editFormData, setEditFormData] = useState<IterationFormData>(getEmptyIterationFormData());
    const initialProductLineIdsEditRef = useRef<string[]>([]);
    const editFormSubmitRef = useRef<IterationEditFormSubmitHandle>(null);
    const [editFormMeta, setEditFormMeta] = useState({ isSaving: false, canSubmit: false });
    const [editCustomers, setEditCustomers] = useState<Customer[]>([]);
    const [editMembers, setEditMembers] = useState<SalesMember[]>([]);
    const [showDeleteIterationConfirm, setShowDeleteIterationConfirm] = useState(false);
    const [deletingIteration, setDeletingIteration] = useState(false);
    const actionsWrapperRef = useRef<HTMLDivElement>(null);
    const rdTaskDrawerRef = useRef<RDTaskDrawerHandle | null>(null);
    const [showInlineActions, setShowInlineActions] = useState(true);

    /** 各产品线当前迭代资源快照版本号，及是否与激活基线不一致 */
    const [resourceVersionSummary, setResourceVersionSummary] = useState<
        Array<{ productLineId: string; productLineName: string; version: string; drifted: boolean }>
    >([]);

    const handleEditFormMetaChange = useCallback((next: { isSaving: boolean; canSubmit: boolean }) => {
        setEditFormMeta((prev) => (
            prev.isSaving === next.isSaving && prev.canSubmit === next.canSubmit ? prev : next
        ));
    }, []);

    const feishu = useFeishuBinding({
        entityType: 'iteration',
        entityId: iterationId,
        entityName: iteration?.name || '',
        memberUserIds: iteration?.memberIds?.map(Number).filter(Number.isFinite),
    });

    const [searchQuery, setSearchQuery] = useState('');
    const [sortField, setSortField] = useState<string | null>(null);
    const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
    const [groupBy, setGroupBy] = useState<string>('none');
    const [showGroupDropdown, setShowGroupDropdown] = useState(false);
    const groupDropdownRef = useRef<HTMLDivElement>(null);

    const COL_WIDTHS_KEY = 'iter-detail-col-widths';
    const defaultColWidths: Record<string, number> = {
        title: 240, type: 90, priority: 100, status: 110,
        productLine: 140, customer: 150, assignee: 130, dueDate: 140,
    };
    const [colWidths, setColWidths] = useState<Record<string, number>>(() => {
        try {
            const saved = localStorage.getItem(COL_WIDTHS_KEY);
            return saved ? { ...defaultColWidths, ...JSON.parse(saved) } : { ...defaultColWidths };
        } catch {
            return { ...defaultColWidths };
        }
    });
    const resizingRef = useRef<{ field: string; startX: number; startWidth: number } | null>(null);
    const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
    const [activeFilterColumn, setActiveFilterColumn] = useState<string | null>(null);
    const [typeFilter, setTypeFilter] = useState('ALL');
    const [priorityFilter, setPriorityFilter] = useState('ALL');
    const [statusFilter, setStatusFilter] = useState<string[]>([]);
    const [assigneeFilter, setAssigneeFilter] = useState('ALL');
    const [customerFilter, setCustomerFilter] = useState('ALL');
    const [productLineFilter, setProductLineFilter] = useState('ALL');
    const filterAreaRef = useRef<HTMLTableSectionElement>(null);

    useEffect(() => {
        if (!iteration?.id || !(iteration.productLineIds?.length ?? 0)) {
            setResourceVersionSummary([]);
            return;
        }
        let cancelled = false;
        (async () => {
            try {
                const plIds = iteration.productLineIds || [];
                const rows = await Promise.all(
                    plIds.map(async (plId) => {
                        const [iterVers, baseVers] = await Promise.all([
                            api.getProductLineResourceVersions(String(plId), { iterationId: iteration.id }),
                            api.getProductLineResourceVersions(String(plId), {}),
                        ]);
                        const snap = iterVers[0];
                        const activeBase = baseVers.find((v) => v.is_active);
                        const drifted = Boolean(
                            snap && activeBase && String(snap.version) !== String(activeBase.version)
                        );
                        const plName =
                            productLines.find((p) => String(p.id) === String(plId))?.name?.trim() ||
                            String(plId);
                        return {
                            productLineId: String(plId),
                            productLineName: plName,
                            version: snap?.version || '—',
                            drifted,
                        };
                    })
                );
                if (!cancelled) setResourceVersionSummary(rows);
            } catch {
                if (!cancelled) setResourceVersionSummary([]);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [iteration?.id, iteration?.productLineIds, productLines]);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (groupDropdownRef.current && !groupDropdownRef.current.contains(event.target as Node)) {
                setShowGroupDropdown(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    useEffect(() => {
        if (!activeFilterColumn) return;
        const handleClick = (e: MouseEvent) => {
            if (filterAreaRef.current && !filterAreaRef.current.contains(e.target as Node)) {
                setActiveFilterColumn(null);
            }
        };
        document.addEventListener('mousedown', handleClick);
        return () => document.removeEventListener('mousedown', handleClick);
    }, [activeFilterColumn]);

    useEffect(() => {
        const handleMouseMove = (e: MouseEvent) => {
            if (!resizingRef.current) return;
            const { field, startX, startWidth } = resizingRef.current;
            const newWidth = Math.max(60, startWidth + (e.clientX - startX));
            setColWidths(prev => ({ ...prev, [field]: newWidth }));
        };
        const handleMouseUp = () => {
            if (!resizingRef.current) return;
            resizingRef.current = null;
            document.body.style.cursor = '';
            document.body.style.userSelect = '';
            setColWidths(prev => {
                try { localStorage.setItem(COL_WIDTHS_KEY, JSON.stringify(prev)); } catch {}
                return prev;
            });
        };
        document.addEventListener('mousemove', handleMouseMove);
        document.addEventListener('mouseup', handleMouseUp);
        return () => {
            document.removeEventListener('mousemove', handleMouseMove);
            document.removeEventListener('mouseup', handleMouseUp);
        };
    }, []);

    const handleResizeStart = (field: string, e: React.MouseEvent) => {
        e.stopPropagation();
        e.preventDefault();
        resizingRef.current = { field, startX: e.clientX, startWidth: colWidths[field] };
        document.body.style.cursor = 'col-resize';
        document.body.style.userSelect = 'none';
    };

    const toggleGroup = useCallback((groupName: string) => {
        setCollapsedGroups(prev => {
            const next = new Set(prev);
            if (next.has(groupName)) next.delete(groupName);
            else next.add(groupName);
            return next;
        });
    }, []);

    const loadDetail = useCallback(async () => {
        if (!iterationId) return;

        let iter: any;
        try {
            iter = await api.getIterationById(iterationId);
        } catch (e) {
            console.error('Failed to fetch iteration:', e);
            setIteration(null);
            return;
        }
        setIteration(iter);

        try {
            const lines = await api.getProductLines();
            setProductLines(Array.isArray(lines) ? lines : []);
        } catch (_) {
            setProductLines([]);
        }

        try {
            const reqIds = Array.isArray(iter.requirementIds) ? iter.requirementIds : [];
            let requirements: any[] = [];
            if (reqIds.length > 0) {
                const reqList = await api.getProductRequirements({ ids: reqIds });
                requirements = Array.isArray(reqList) ? reqList : [];
            }

            let directTasks: RDTask[] = [];
            try {
                const taskResult = await api.getRDTasks({ view: 'sales_project_detail', iterationIds: [iterationId] });
                directTasks = Array.isArray(taskResult) ? taskResult : [];
            } catch (_) { /* ignore */ }
            setTasksWithIterationId(directTasks);

            const items: WorkItem[] = [];

            for (const req of requirements) {
                items.push({
                    id: req.id,
                    type: 'requirement',
                    title: req.title || '',
                    priority: req.priority,
                    status: req.status,
                    assigneeName: req.productManagerName,
                    assigneeAvatarUrl: req.productManagerAvatarUrl,
                    customerNames: req.customerNames || (req.customers || []).map((c: any) => c.name),
                    productLineNames: req.productLineNames || (req.productLines || []).map((pl: any) => pl.name),
                    dueDate: req.expectedDeliveryDate || req.expected_delivery_date,
                    raw: req
                });
            }

            for (const task of directTasks) {
                const cat = String(task.category || '').trim();
                const isIssue = cat === 'Issue';
                items.push({
                    id: task.id,
                    type: isIssue ? 'defect' : 'task',
                    title: task.title || '',
                    priority: task.priority,
                    status: task.status,
                    assigneeName: task.assignedToName,
                    assigneeAvatarUrl: undefined,
                    customerNames: task.customerShortNames || task.customerNames,
                    productLineNames: task.productLineName ? [task.productLineName] : [],
                    dueDate: task.dueDate,
                    raw: task
                });
            }

            setWorkItems(items);
        } catch (e) {
            console.error('Failed to load iteration work items:', e);
        }

    }, [iterationId]);

    useEffect(() => {
        let mounted = true;
        setLoading(true);
        loadDetail().finally(() => { if (mounted) setLoading(false); });
        return () => { mounted = false; };
    }, [loadDetail, reloadToken]);

    useEffect(() => {
        setIsEditMode(false);
    }, [reloadToken, iterationId]);

    const mapDirectoryToCustomers = useCallback((rows: any[]): Customer[] =>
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
        })), []);

    const loadEditReferenceData = useCallback(async () => {
        try {
            const [dirRows, memRows] = await Promise.all([
                api.getCustomerDirectory().catch(() => []),
                api.getMemberSimpleDirectory().catch(() => [])
            ]);
            setEditCustomers(Array.isArray(dirRows) ? mapDirectoryToCustomers(dirRows) : []);
            setEditMembers(
                (memRows || []).map((m) => ({
                    id: String(m.id),
                    name: m.name || String(m.id),
                    email: '',
                    role: '',
                    avatarUrl: m.avatarUrl ?? undefined,
                    teamName: m.team ?? undefined,
                    activeClients: 0,
                    totalRevenue: 0
                }))
            );
        } catch {
            setEditCustomers([]);
            setEditMembers([]);
        }
    }, [mapDirectoryToCustomers]);

    /** 迭代详情加载后即拉取客户目录与成员，避免编辑与任务抽屉缺少回显数据 */
    useEffect(() => {
        if (!iteration?.id) return;
        let cancelled = false;
        (async () => {
            try {
                await loadEditReferenceData();
            } catch {
                // loadEditReferenceData 已处理降级
            }
            if (cancelled) return;
        })();
        return () => { cancelled = true; };
    }, [iteration?.id, loadEditReferenceData]);

    /** 任务抽屉打开时兜底拉取成员，避免首次进入详情后立即编辑任务出现空成员列表 */
    useEffect(() => {
        if (!previewBugTaskId || editMembers.length > 0) return;
        void loadEditReferenceData();
    }, [previewBugTaskId, editMembers.length, loadEditReferenceData]);

    /** 编辑态关联客户来源：仅使用迭代自身 customerIds，保持与查看态一致 */
    const iterationEditCustomerIds = useMemo(
        () => (iteration?.customerIds || []).map((id) => String(id)),
        [iteration?.customerIds]
    );

    /** 为目录缺失客户提供稳定显示名（基于迭代自身 customerNames） */
    const iterationEditCustomerNameById = useMemo(() => {
        const byId = new Map<string, string>();
        const setName = (rawId: unknown, rawName: unknown) => {
            const sid = String(rawId ?? '').trim();
            const name = String(rawName ?? '').trim();
            if (!sid || !name || byId.has(sid)) return;
            byId.set(sid, name);
        };

        const iterIds = iteration?.customerIds || [];
        const iterNames = iteration?.customerNames || [];
        iterIds.forEach((id, i) => setName(id, iterNames[i]));
        return byId;
    }, [iteration?.customerIds, iteration?.customerNames]);

    const extraCustomersForSelect = useMemo(() => {
        if (iterationEditCustomerIds.length === 0) return [];
        const dir = new Set(editCustomers.map((c) => String(c.id)));
        const out: Array<{ id: string; companyName: string }> = [];
        iterationEditCustomerIds.forEach((sid) => {
            if (dir.has(sid)) return;
            out.push({
                id: sid,
                companyName: iterationEditCustomerNameById.get(sid) || sid
            });
        });
        return out;
    }, [iterationEditCustomerIds, iterationEditCustomerNameById, editCustomers]);

    const buildEditFormDataFromIteration = useCallback(
        (it: ProductIteration): IterationFormData => iterationToFormData(it),
        []
    );

    const snapshotFormFromIteration = useCallback(
        (it: ProductIteration) => JSON.stringify(buildEditFormDataFromIteration(it)),
        [buildEditFormDataFromIteration]
    );

    const isEditFormDirty = useCallback(() => {
        if (!iteration) return false;
        return JSON.stringify(editFormData) !== snapshotFormFromIteration(iteration);
    }, [iteration, editFormData, snapshotFormFromIteration]);

    const beginEditMode = useCallback(() => {
        if (!iteration) return;
        setEditFormData(buildEditFormDataFromIteration(iteration));
        initialProductLineIdsEditRef.current = Array.isArray(iteration.productLineIds) ? [...iteration.productLineIds] : [];
        setIsEditMode(true);
    }, [iteration, buildEditFormDataFromIteration]);

    const endEditMode = useCallback(() => {
        setIsEditMode(false);
        setEditFormData(getEmptyIterationFormData());
    }, []);

    const cancelEditMode = useCallback(() => {
        if (isEditFormDirty()) {
            const ok = window.confirm(t('iteration.detail.discardEditConfirm') || '放弃未保存的修改？');
            if (!ok) return;
        }
        endEditMode();
    }, [isEditFormDirty, endEditMode, t]);

    const runGlobalSave = useCallback(async () => {
        await editFormSubmitRef.current?.submit();
    }, []);

    const handleSaveIterationFromForm = async (data: Partial<ProductIteration>) => {
        if (!iteration) return;
        await api.updateIteration({ ...data, id: iteration.id });
        showNotification(t('iteration.message.updated'), 'success');
        await loadDetail();
        await onIterationSaved?.();
        endEditMode();
    };

    const handleReloadDetail = useCallback(() => {
        void loadDetail();
    }, [loadDetail]);

    const handleConfirmDeleteIteration = async () => {
        if (!iteration) return;
        setDeletingIteration(true);
        try {
            await api.deleteIteration(iteration.id);
            showNotification(t('iteration.message.deleted'), 'success');
            setShowDeleteIterationConfirm(false);
            endEditMode();
            onBack();
        } catch (e) {
            console.error(e);
            showNotification(t('iteration.message.saveFailed'), 'error');
        } finally {
            setDeletingIteration(false);
        }
    };

    useEffect(() => {
        if (!previewBugTaskId) {
            setPreviewBugTask(null);
            return;
        }
        let mounted = true;
        api.getRDTaskById(previewBugTaskId)
            .then((task) => { if (mounted) setPreviewBugTask(task); })
            .catch(() => { if (mounted) setPreviewBugTask(null); });
        return () => { mounted = false; };
    }, [previewBugTaskId]);

    useEffect(() => {
        if (!moreMenuOpen) return;
        const handleClick = (e: MouseEvent) => {
            if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
                setMoreMenuOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClick);
        return () => document.removeEventListener('mousedown', handleClick);
    }, [moreMenuOpen]);

    useEffect(() => {
        const check = () => {
            // Use viewport width instead of observed header width to avoid
            // resize feedback loops when toggling inline actions.
            setShowInlineActions(window.innerWidth >= 1280);
        };
        check();
        window.addEventListener('resize', check);
        return () => window.removeEventListener('resize', check);
    }, []);

    const openLinkRdTaskModal = async () => {
        if (!iteration) return;
        const currentLinkedIds = new Set(tasksWithIterationId.map((t) => t.id));
        setLinkRdTaskSelectedIds(Array.from(currentLinkedIds));
        setShowLinkRdTaskModal(true);
        try {
            const allTasks = await loadRdTasksForIterationLinkPicker(iteration);
            setAllRdTasksForPicker(allTasks);
        } catch (e) {
            console.error('Failed to load RD tasks', e);
            setAllRdTasksForPicker([]);
            showNotification(t('iteration.message.loadFailed') || 'Failed to load tasks', 'error');
        }
    };

    const handleSaveLinkedRdTasks = async (selectedIds: string[]) => {
        if (!iteration) return;
        setLinkingRdTasks(true);
        try {
            const currentIds = new Set(tasksWithIterationId.map((t) => t.id));
            const toAdd = selectedIds.filter((id) => !currentIds.has(id));
            const toRemove = tasksWithIterationId.filter((t) => !selectedIds.includes(t.id)).map((t) => t.id);
            await Promise.all([
                ...toAdd.map((id) => api.updateRDTask({ id, iterationId } as RDTask & { id: string })),
                ...toRemove.map((id) => api.updateRDTask({ id, iterationId: undefined } as RDTask & { id: string }))
            ]);
            await loadDetail();
            setShowLinkRdTaskModal(false);
        } catch (e) {
            console.error('Failed to update iteration RD tasks', e);
        } finally {
            setLinkingRdTasks(false);
        }
    };

    const formatDate = (d: string | undefined) =>
        d ? new Date(d).toISOString().split('T')[0] : t('common.na');

    const handleStatusChange = async (targetStatus: string) => {
        if (!iteration) return;
        try {
            await api.updateIteration({ ...iteration, status: targetStatus as ProductIteration['status'] });
            showNotification(t('iteration.status.changeSuccess') || '状态更新成功', 'success');
            const updated = await api.getIterationById(iterationId);
            if (updated) setIteration(updated);
        } catch (e) {
            console.error('Failed to update iteration status:', e);
            showNotification(t('iteration.status.changeFailed') || '状态更新失败', 'error');
        }
    };

    const handleActionClick = (action: IterationAction) => {
        if (action === 'publish') {
            setPublishDrawerOpen(true);
        } else {
            const actions = getAvailableActions(iteration?.status);
            const def = actions.find(a => a.action === action);
            if (def?.targetStatus) {
                handleStatusChange(def.targetStatus);
            }
        }
    };

    const handlePublishComplete = async () => {
        setPublishDrawerOpen(false);
        const updated = await api.getIterationById(iterationId);
        if (updated) setIteration(updated);
    };

    const handleSendNotification = async () => {
        if (!iteration || sendingNotification) return;
        setShowNotifyConfirm(false);
        try {
            setSendingNotification(true);
            await api.sendIterationNotification(iteration.id);
            setIteration(prev => prev ? { ...prev, notificationSentAt: new Date().toISOString() } : prev);
            showNotification(t('roadmap.release.sendSuccess') || '通知邮件已发送！', 'success');
        } catch (err: any) {
            const msg = err?.status === 409
                ? (t('roadmap.release.alreadySent') || '通知邮件已发送过')
                : (t('roadmap.release.sendError') || '发送通知邮件失败，请稍后重试');
            showNotification(msg, 'error');
        } finally {
            setSendingNotification(false);
        }
    };

    const getPriorityColor = (p: string | undefined) => {
        switch (p) {
            case 'Critical': return 'bg-red-100 text-red-700 border-red-200';
            case 'High': return 'bg-orange-100 text-orange-700 border-orange-200';
            case 'Medium': return 'bg-amber-100 text-amber-700 border-amber-200';
            case 'Low': return 'bg-green-100 text-green-700 border-green-200';
            default: return 'bg-gray-100 text-gray-700 border-gray-200';
        }
    };

    const getWorkItemTypeBadge = (type: WorkItemType) => {
        switch (type) {
            case 'requirement':
                return <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-blue-100 text-blue-700 border border-blue-200">{t('iteration.workItem.type.requirement')}</span>;
            case 'defect':
                return <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-red-100 text-red-700 border border-red-200">{t('iteration.workItem.type.defect')}</span>;
            case 'task':
                return <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-amber-100 text-amber-700 border border-amber-200">{t('iteration.workItem.type.task')}</span>;
        }
    };

    const renderStatusBadge = (item: WorkItem) => {
        const status = item.status || (item.type === 'requirement' ? 'Pending' : 'New');
        const label = translateStatus(status);
        if (item.type === 'requirement') {
            const styleMap: Record<string, string> = {
                Pending: 'bg-yellow-100 text-yellow-700 border-yellow-200',
                'In Progress': 'bg-blue-100 text-blue-700 border-blue-200',
                Completed: 'bg-green-100 text-green-700 border-green-200',
                Cancelled: 'bg-gray-100 text-gray-600 border-gray-200'
            };
            return (
                <span className={`inline-flex items-center px-2 py-0.5 rounded-full border text-xs font-medium ${styleMap[status] || styleMap.Pending}`}>
                    {label}
                </span>
            );
        }
        const cls = iterationDetailGetRdTaskBadgeClass(status);
        return <span className={`px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${cls}`}>{label}</span>;
    };

    const statusKeyMap: Record<string, string> = {
        // New statuses
        'New': 'rdtask.drawer.status.new',
        'InProgress': 'rdtask.drawer.status.inProgress',
        'ReadyForTest': 'rdtask.drawer.status.readyForTest',
        'Testing': 'rdtask.drawer.status.testing',
        'TestFailed': 'rdtask.drawer.status.testFailed',
        'Test Failed': 'rdtask.drawer.status.testFailed',
        'Closed': 'rdtask.drawer.status.closed',
        'Rejected': 'rdtask.drawer.status.rejected',
        'Suspended': 'rdtask.drawer.status.suspended',
        // Legacy statuses
        'Under PRD': 'rdtask.drawer.status.underPrd',
        'Done PRD': 'rdtask.drawer.status.donePrd',
        'Developing': 'rdtask.drawer.status.developing',
        'Developed': 'rdtask.drawer.status.developed',
        'Ready for Testing': 'rdtask.drawer.status.readyForTesting',
        'Tested': 'rdtask.drawer.status.tested',
        'On Hold': 'rdtask.drawer.status.onHold',
        'Online': 'rdtask.drawer.status.online',
        'Deployed': 'rdtask.drawer.status.deployed',
        // Requirement statuses
        'In Progress': 'requirement.status.inprogress',
        'Cancelled': 'requirement.status.cancelled',
    };

    const translateStatus = (status: string | undefined): string => {
        if (!status) return t('rdtask.drawer.status.new');
        const key = statusKeyMap[status];
        return key ? t(key) : status;
    };

    const priorityOrder: Record<string, number> = { 'Critical': 0, 'High': 1, 'Medium': 2, 'Low': 3 };

    const handleSort = (field: string) => {
        if (sortField === field) {
            setSortDirection(prev => prev === 'asc' ? 'desc' : 'asc');
        } else {
            setSortField(field);
            setSortDirection('asc');
        }
    };

    const filterableFields = useMemo(() => new Set(['type', 'priority', 'status', 'productLine', 'customer', 'assignee']), []);

    const statusFilterOptions = useMemo(() =>
        [...new Set(workItems.map(i => i.status).filter(Boolean))] as string[],
    [workItems]);

    const assigneeFilterOptions = useMemo(() =>
        [...new Map(
            workItems.filter(i => !!i.assigneeName)
                .map(i => [i.assigneeName!, { id: i.assigneeName!, name: i.assigneeName!, avatarUrl: i.assigneeAvatarUrl }])
        ).values()].sort((a, b) => a.name.localeCompare(b.name)),
    [workItems]);

    const productLineFilterOptions = useMemo(() => {
        const names = [...new Set(workItems.flatMap(i => i.productLineNames || []))].filter(Boolean);
        return names.sort((a, b) => a.localeCompare(b)).map(name => ({ id: name, name }));
    }, [workItems]);

    const customerFilterOptions = useMemo(() => {
        const names = [...new Set(workItems.flatMap(i => i.customerNames || []))].filter(Boolean);
        return names.sort((a, b) => a.localeCompare(b)).map(name => ({ id: name, name }));
    }, [workItems]);

    /** 基本信息只读区：仅展示迭代自身关联客户（与编辑态一致） */
    const basicInfoCustomerNames = useMemo(() => {
        const fromIteration = iteration?.customerNames ?? [];
        const seen = new Set<string>();
        const out: string[] = [];
        for (const raw of fromIteration) {
            const s = String(raw ?? '').trim();
            if (!s || seen.has(s)) continue;
            seen.add(s);
            out.push(s);
        }
        return out;
    }, [iteration]);

    /** 基本信息只读区：仅展示迭代自身产品线（与编辑态一致） */
    const basicInfoProductLineNames = useMemo(() => {
        const ids = iteration?.productLineIds ?? [];
        return ids
            .map((id) => productLines.find((pl) => String(pl.id) === String(id))?.name)
            .filter((n): n is string => Boolean(n && String(n).trim()));
    }, [iteration, productLines]);

    const toggleStatusInFilter = (status: string, checked: boolean) => {
        if (checked) setStatusFilter(prev => [...prev, status]);
        else setStatusFilter(prev => prev.filter(s => s !== status));
    };

    const handleFilterButtonClick = (field: string, e: React.MouseEvent) => {
        e.stopPropagation();
        setActiveFilterColumn(prev => prev === field ? null : field);
    };

    const processedWorkItems = useMemo(() => {
        let items = [...workItems];

        if (searchQuery.trim()) {
            const q = searchQuery.toLowerCase();
            items = items.filter(item =>
                item.title.toLowerCase().includes(q) ||
                translateStatus(item.status).toLowerCase().includes(q) ||
                (item.assigneeName || '').toLowerCase().includes(q) ||
                (item.customerNames || []).some(n => n.toLowerCase().includes(q))
            );
        }

        if (typeFilter !== 'ALL') items = items.filter(item => getWorkItemTypeForDisplay(item) === typeFilter);
        if (priorityFilter !== 'ALL') items = items.filter(item => item.priority === priorityFilter);
        if (statusFilter.length > 0) items = items.filter(item => statusFilter.includes(item.status || ''));
        if (productLineFilter !== 'ALL') items = items.filter(item => (item.productLineNames || []).includes(productLineFilter));
        if (assigneeFilter !== 'ALL') items = items.filter(item => (item.assigneeName || '') === assigneeFilter);
        if (customerFilter !== 'ALL') items = items.filter(item => (item.customerNames || []).includes(customerFilter));

        if (sortField) {
            items.sort((a, b) => {
                let cmp = 0;
                switch (sortField) {
                    case 'title': cmp = (a.title || '').localeCompare(b.title || ''); break;
                    case 'type': cmp = getWorkItemTypeForDisplay(a).localeCompare(getWorkItemTypeForDisplay(b)); break;
                    case 'priority':
                        cmp = (priorityOrder[a.priority || ''] ?? 99) - (priorityOrder[b.priority || ''] ?? 99);
                        break;
                    case 'status': cmp = (a.status || '').localeCompare(b.status || ''); break;
                    case 'productLine':
                        cmp = (a.productLineNames || []).join(',').localeCompare((b.productLineNames || []).join(','));
                        break;
                    case 'assignee': cmp = (a.assigneeName || '').localeCompare(b.assigneeName || ''); break;
                    case 'customer':
                        cmp = (a.customerNames || []).join(',').localeCompare((b.customerNames || []).join(','));
                        break;
                    case 'dueDate': cmp = (a.dueDate || '').localeCompare(b.dueDate || ''); break;
                }
                return sortDirection === 'asc' ? cmp : -cmp;
            });
        }

        return items;
    }, [workItems, searchQuery, sortField, sortDirection, typeFilter, priorityFilter, statusFilter, productLineFilter, assigneeFilter, customerFilter]);

    const groupedWorkItems = useMemo((): [string, WorkItem[]][] | null => {
        if (groupBy === 'none') return null;

        const groups: Record<string, WorkItem[]> = {};
        for (const item of processedWorkItems) {
            let key = '';
            switch (groupBy) {
                case 'type': key = t(`iteration.workItem.type.${getWorkItemTypeForDisplay(item)}`); break;
                case 'priority': key = item.priority || '—'; break;
                case 'status': key = translateStatus(item.status); break;
                case 'productLine': key = (item.productLineNames || []).join(', ') || '—'; break;
                case 'assignee': key = item.assigneeName || '—'; break;
                case 'customer': key = (item.customerNames || []).join(', ') || '—'; break;
            }
            if (!groups[key]) groups[key] = [];
            groups[key].push(item);
        }

        return Object.entries(groups);
    }, [processedWorkItems, groupBy]);

    const groupOptions = [
        { value: 'none', label: t('iteration.workItem.groupBy.none') },
        { value: 'type', label: t('iteration.workItem.groupBy.type') },
        { value: 'priority', label: t('iteration.workItem.groupBy.priority') },
        { value: 'status', label: t('iteration.workItem.groupBy.status') },
        { value: 'productLine', label: t('iteration.workItem.groupBy.productLine') },
        { value: 'assignee', label: t('iteration.workItem.groupBy.assignee') },
        { value: 'customer', label: t('iteration.workItem.groupBy.customer') },
    ];

    const columns = useMemo(() => [
        { field: 'title', label: t('requirement.form.title') },
        { field: 'type', label: t('iteration.workItem.typeLabel') },
        { field: 'priority', label: t('requirement.form.priority') },
        { field: 'status', label: t('iteration.table.status') },
        { field: 'productLine', label: t('requirement.form.productLines') },
        { field: 'customer', label: t('requirement.form.relatedCustomers') },
        { field: 'assignee', label: t('rdtask.page.table.assignee') },
        { field: 'dueDate', label: t('requirement.form.expectedDeliveryDate') },
    ], [t]);

    const handleWorkItemClick = (item: WorkItem) => {
        if (item.type === 'requirement') {
            setPreviewBugTaskId(null);
            setPreviewRequirementId((prev) => (prev === item.id ? null : item.id));
        } else {
            setPreviewRequirementId(null);
            setPreviewBugTaskId((prev) => (prev === item.id ? null : item.id));
        }
    };

    const projectForTaskDrawer = useMemo(() => {
        if (!iteration?.projectId) return { id: 'none', name: '' } as any;
        return { id: iteration.projectId, name: '' } as any;
    }, [iteration?.projectId]);

    /** Open task has Cursor branch: same rule as RDTaskDrawerHeader (no Rocket/Workflow in header). */
    const iterationWorkflowCursorBranchBlocked = useMemo(() => (
        Boolean(previewBugTask)
        && Boolean((previewBugTask as any)?.cursorBranch || (previewBugTask as any)?.cursor_branch)
    ), [previewBugTask]);
    /** Single open task in drawer: use its workflow; no Cursor branch. */
    const iterationCanDispatchWorkflow = Boolean(previewBugTask) && !iterationWorkflowCursorBranchBlocked;

    const buildIterationBundleSyntheticTask = useCallback((): RDTask | null => {
        if (!iteration || processedWorkItems.length === 0) return null;
        const iterPlId = String((iteration.productLineIds && iteration.productLineIds[0]) || '').trim();
        const plRow = productLines.find((p) => String(p.id) === iterPlId);
        const lines: string[] = [
            `# ${t('iteration.detail.workflowBundle.sectionTitle')}`,
            '',
            `**${t('iteration.detail.title')}**: ${iteration.name || iteration.id}`,
            '',
        ];
        const hasRequirementRow = processedWorkItems.some((i) => i.type === 'requirement');
        let wroteRequirementSectionHeader = false;
        let bundleItemIndex = 0;
        for (const item of processedWorkItems) {
            if (bundleItemIndex++ > 0) {
                lines.push('---', '');
            }
            if (item.type === 'requirement') {
                if (!wroteRequirementSectionHeader && hasRequirementRow) {
                    lines.push(`## ${t('iteration.detail.workflowBundle.requirementsSection')}`, '');
                    wroteRequirementSectionHeader = true;
                }
                lines.push(`REQ - ${item.title}`, '');
                lines.push(`- **ID**: ${item.id}`);
                if (item.priority) lines.push(`- **${t('requirement.form.priority')}**: ${item.priority}`);
                if (item.status) lines.push(`- **${t('iteration.table.status')}**: ${translateStatus(item.status)}`);
                const tagStr = requirementTagsPlainFromRaw(item.raw);
                if (tagStr) lines.push(`- **${t('iteration.detail.workflowBundle.reqTags')}**: ${tagStr}`);
                if (item.customerNames?.length) {
                    lines.push(`- **${t('iteration.detail.workflowBundle.reqTenants')}**: ${item.customerNames.join('、')}`);
                }
                if (item.productLineNames?.length) {
                    lines.push(`- **${t('requirement.form.productLines')}**: ${item.productLineNames.join('、')}`);
                }
                if (item.assigneeName) lines.push(`- **${t('rdtask.page.table.assignee')}**: ${item.assigneeName}`);
                if (item.dueDate) lines.push(`- **${t('requirement.form.expectedDeliveryDate')}**: ${formatDateForDisplay(item.dueDate)}`);
                const body = workItemRawBodyPlain(item);
                if (body) lines.push('', body);
                lines.push('', '');
                continue;
            }
            const typeLabel = t(`iteration.workItem.type.${getWorkItemTypeForDisplay(item)}`);
            lines.push(`## ${typeLabel} · ${item.title}`);
            lines.push(`- **ID**: ${item.id}`);
            if (item.priority) lines.push(`- **${t('requirement.form.priority')}**: ${item.priority}`);
            if (item.status) lines.push(`- **${t('iteration.table.status')}**: ${translateStatus(item.status)}`);
            if (item.productLineNames?.length) lines.push(`- **${t('requirement.form.productLines')}**: ${item.productLineNames.join(', ')}`);
            if (item.customerNames?.length) lines.push(`- **${t('requirement.form.relatedCustomers')}**: ${item.customerNames.join(', ')}`);
            if (item.assigneeName) lines.push(`- **${t('rdtask.page.table.assignee')}**: ${item.assigneeName}`);
            if (item.dueDate) lines.push(`- **${t('requirement.form.expectedDeliveryDate')}**: ${formatDateForDisplay(item.dueDate)}`);
            const body = workItemRawBodyPlain(item);
            if (body) {
                lines.push('', body, '');
            } else {
                lines.push('');
            }
        }
        const fallbackPlName = processedWorkItems[0]?.productLineNames?.[0] || '';
        return {
            id: `iteration-bundle-${iteration.id}`,
            title: `${t('iteration.detail.workflowBundle.syntheticTitlePrefix')}: ${iteration.name || iteration.id}`,
            description: lines.join('\n'),
            expectation: '',
            category: 'Issue',
            status: 'New',
            priority: 'Medium',
            projectId: String(iteration.projectId || projectForTaskDrawer.id || ''),
            productLineId: iterPlId || '',
            productLineName: plRow?.name || fallbackPlName || '',
            iterationId: iteration.id,
        } as RDTask;
    }, [iteration, processedWorkItems, productLines, projectForTaskDrawer.id, t, translateStatus]);

    const iterationWorkflowButtonEmphasized = !iterationWorkflowCursorBranchBlocked
        && (iterationCanDispatchWorkflow || processedWorkItems.length > 0);

    const renderColumnFilterDropdown = (field: string) => {
        if (activeFilterColumn !== field) return null;
        switch (field) {
            case 'type':
                return (
                    <div className={`${STANDARD_CARD_LIST_STYLES.filterDropdown} min-w-[180px]`} onClick={(e) => e.stopPropagation()}>
                        <div className="py-1 flex flex-col">
                            <button onClick={() => { setTypeFilter('ALL'); setActiveFilterColumn(null); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 ${typeFilter === 'ALL' ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>{t('common.all')}</button>
                            {(['requirement', 'defect', 'task'] as WorkItemType[]).map(type => (
                                <button key={type} onClick={() => { setTypeFilter(type); setActiveFilterColumn(null); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 flex items-center justify-between ${typeFilter === type ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>
                                    <span>{t(`iteration.workItem.type.${type}`)}</span>
                                    {typeFilter === type && <CheckCircle2 size={12} />}
                                </button>
                            ))}
                        </div>
                    </div>
                );
            case 'priority':
                return (
                    <div className={`${STANDARD_CARD_LIST_STYLES.filterDropdown} min-w-[170px]`} onClick={(e) => e.stopPropagation()}>
                        <div className="py-1 flex flex-col">
                            <button onClick={() => { setPriorityFilter('ALL'); setActiveFilterColumn(null); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 ${priorityFilter === 'ALL' ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>{t('common.all')}</button>
                            {['Low', 'Medium', 'High', 'Critical'].map(priority => (
                                <button key={priority} onClick={() => { setPriorityFilter(priority); setActiveFilterColumn(null); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 flex items-center justify-between ${priorityFilter === priority ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>
                                    {t(`rdproject.priority.${priority.toLowerCase()}`) || priority}
                                    {priorityFilter === priority && <CheckCircle2 size={12} />}
                                </button>
                            ))}
                        </div>
                    </div>
                );
            case 'status':
                return (
                    <div className={`${STANDARD_CARD_LIST_STYLES.filterDropdown} min-w-[200px]`} onClick={(e) => e.stopPropagation()}>
                        <div className="py-1 flex flex-col max-h-64 overflow-y-auto">
                            <button type="button" onClick={() => { setStatusFilter([]); setActiveFilterColumn(null); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 ${statusFilter.length === 0 ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>{t('common.all')}</button>
                            {statusFilterOptions.map(status => (
                                <label key={status} className="flex items-center gap-2 px-4 py-2 hover:bg-gray-100 cursor-pointer text-sm text-gray-700">
                                    <input type="checkbox" checked={statusFilter.includes(status)} onChange={(e) => toggleStatusInFilter(status, e.target.checked)} className="rounded border-gray-300 text-blue-600 focus:ring-blue-500" />
                                    <span>{translateStatus(status)}</span>
                                </label>
                            ))}
                        </div>
                    </div>
                );
            case 'assignee':
                return (
                    <div className={`${STANDARD_CARD_LIST_STYLES.filterDropdown} min-w-[220px]`} onClick={(e) => e.stopPropagation()}>
                        <div className="py-1 flex flex-col max-h-64 overflow-y-auto">
                            <button onClick={() => { setAssigneeFilter('ALL'); setActiveFilterColumn(null); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 ${assigneeFilter === 'ALL' ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>{t('common.all')}</button>
                            {assigneeFilterOptions.map(option => (
                                <button key={option.id} onClick={() => { setAssigneeFilter(option.id); setActiveFilterColumn(null); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 flex items-center justify-between ${assigneeFilter === option.id ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>
                                    <span className="truncate">{option.name}</span>
                                    {assigneeFilter === option.id && <CheckCircle2 size={12} />}
                                </button>
                            ))}
                        </div>
                    </div>
                );
            case 'productLine':
                return (
                    <div className={`${STANDARD_CARD_LIST_STYLES.filterDropdown} min-w-[220px]`} onClick={(e) => e.stopPropagation()}>
                        <div className="py-1 flex flex-col max-h-64 overflow-y-auto">
                            <button onClick={() => { setProductLineFilter('ALL'); setActiveFilterColumn(null); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 ${productLineFilter === 'ALL' ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>{t('common.all')}</button>
                            {productLineFilterOptions.map(option => (
                                <button key={option.id} onClick={() => { setProductLineFilter(option.id); setActiveFilterColumn(null); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 flex items-center justify-between ${productLineFilter === option.id ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>
                                    <span className="truncate">{option.name}</span>
                                    {productLineFilter === option.id && <CheckCircle2 size={12} />}
                                </button>
                            ))}
                        </div>
                    </div>
                );
            case 'customer':
                return (
                    <div className={`${STANDARD_CARD_LIST_STYLES.filterDropdown} min-w-[220px]`} onClick={(e) => e.stopPropagation()}>
                        <div className="py-1 flex flex-col max-h-64 overflow-y-auto">
                            <button onClick={() => { setCustomerFilter('ALL'); setActiveFilterColumn(null); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 ${customerFilter === 'ALL' ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>{t('common.all')}</button>
                            {customerFilterOptions.map(option => (
                                <button key={option.id} onClick={() => { setCustomerFilter(option.id); setActiveFilterColumn(null); }} className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 flex items-center justify-between ${customerFilter === option.id ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}>
                                    <span className="truncate">{option.name}</span>
                                    {customerFilter === option.id && <CheckCircle2 size={12} />}
                                </button>
                            ))}
                        </div>
                    </div>
                );
            default:
                return null;
        }
    };

    const renderWorkItemRow = (item: WorkItem) => (
        <tr
            key={`${item.type}-${item.id}`}
            onClick={() => handleWorkItemClick(item)}
            className={STANDARD_CARD_LIST_STYLES.listRow}
        >
            <td className="px-6 py-3 group/title relative">
                <div className="font-semibold text-gray-800 truncate cursor-default">
                    {item.title}
                </div>
                <div className="absolute left-4 top-full z-50 hidden group-hover/title:block bg-gray-900 text-white text-xs rounded-md px-3 py-1.5 max-w-[400px] break-words shadow-lg pointer-events-none whitespace-normal">
                    {item.title}
                </div>
            </td>
            <td className="px-6 py-3 whitespace-nowrap">
                {getWorkItemTypeBadge(getWorkItemTypeForDisplay(item))}
            </td>
            <td className="px-6 py-3 whitespace-nowrap">
                {item.priority ? (
                    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold border ${getPriorityColor(item.priority)}`}>
                        {t(`rdproject.priority.${item.priority.toLowerCase()}`) || item.priority}
                    </span>
                ) : <span className="text-gray-400 text-sm">—</span>}
            </td>
            <td className="px-6 py-3 whitespace-nowrap">
                {renderStatusBadge(item)}
            </td>
            <td className="px-6 py-3 whitespace-nowrap">
                {item.productLineNames && item.productLineNames.length > 0 ? (
                    <div className="flex flex-nowrap gap-1">
                        {item.productLineNames.slice(0, 2).map((name, i) => (
                            <span key={i} className="inline-flex items-center px-2 py-0.5 text-xs rounded border bg-purple-50 text-purple-700 border-purple-200 whitespace-nowrap">
                                {name}
                            </span>
                        ))}
                        {item.productLineNames.length > 2 && (
                            <span className="text-xs text-gray-500 whitespace-nowrap">+{item.productLineNames.length - 2}</span>
                        )}
                    </div>
                ) : <span className="text-gray-400 text-sm">—</span>}
            </td>
            <td className="px-6 py-3 whitespace-nowrap">
                {item.customerNames && item.customerNames.length > 0 ? (
                    <div className="flex flex-nowrap gap-1">
                        {item.customerNames.slice(0, 2).map((name, i) => (
                            <span key={i} className="inline-flex items-center px-2 py-0.5 text-xs rounded border bg-blue-50 text-blue-700 border-blue-200 whitespace-nowrap">
                                {name}
                            </span>
                        ))}
                        {item.customerNames.length > 2 && (
                            <span className="text-xs text-gray-500 whitespace-nowrap">+{item.customerNames.length - 2}</span>
                        )}
                    </div>
                ) : <span className="text-gray-400 text-sm">—</span>}
            </td>
            <td className="px-6 py-3 whitespace-nowrap">
                {item.assigneeName ? (
                    <div className="flex items-center gap-2">
                        {(() => {
                            const asUrl = getPrivateAvatarProxyUrl(item.assigneeAvatarUrl);
                            const asInitials = item.assigneeName.slice(0, 2).toUpperCase();
                            return asUrl && asUrl.length > 10 ? (
                                <img src={asUrl} alt="" className="w-6 h-6 rounded-full object-cover border border-gray-200 shrink-0" />
                            ) : (
                                <div className="w-6 h-6 rounded-full bg-blue-100 text-blue-700 border border-blue-200 flex items-center justify-center text-[10px] font-semibold shrink-0">
                                    {asInitials}
                                </div>
                            );
                        })()}
                        <span className="text-sm text-gray-700">{item.assigneeName}</span>
                    </div>
                ) : <span className="text-gray-400 text-sm">—</span>}
            </td>
            <td className="px-6 py-3 whitespace-nowrap">
                {item.dueDate ? (
                    <div className="flex items-center gap-1.5 text-sm text-gray-600 whitespace-nowrap">
                        <Clock size={14} className="text-gray-400 shrink-0" />
                        {formatDateForDisplay(item.dueDate, '—')}
                    </div>
                ) : <span className="text-gray-400 text-sm">—</span>}
            </td>
        </tr>
    );

    if (loading) {
        return (
            <div className="flex-1 flex items-center justify-center bg-white min-h-[400px]">
                <Loader2 className="w-10 h-10 animate-spin text-blue-600" />
            </div>
        );
    }

    if (!iteration) {
        return (
            <div className="flex-1 flex flex-col items-center justify-center bg-white min-h-[400px] text-gray-500 gap-4">
                <span>{t('iteration.notFound')}</span>
                {onBack && (
                    <button
                        onClick={onBack}
                        className="px-4 py-2 text-sm text-blue-600 hover:text-blue-700 hover:bg-blue-50 rounded-lg transition-colors"
                    >
                        {t('common.back') || 'Back'}
                    </button>
                )}
            </div>
        );
    }

    return (
    <>
        <StandardSubPage
            onBack={onBack}
            title={
                <>
                    <span className="text-gray-800">{iteration.name}</span>
                    <span className="text-gray-400 font-normal text-base">
                        / {t('iteration.detail.title')}
                    </span>
                </>
            }
            headerMeta={
                <div className="flex flex-wrap items-center gap-3 mt-1 text-sm">
                    {iteration.productLineIds && iteration.productLineIds.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                            {iteration.productLineIds.map((lineId) => {
                                const line = productLines.find((pl) => String(pl.id) === String(lineId));
                                if (!line) return null;
                                return (
                                    <span
                                        key={lineId}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 bg-blue-50 text-blue-700 rounded text-xs font-medium border border-blue-100"
                                    >
                                        {line.logo_url && (
                                            <img src={line.logo_url} alt="" className="w-3 h-3 object-contain rounded" />
                                        )}
                                        {line.name}
                                    </span>
                                );
                            })}
                        </div>
                    )}
                    <StatusBadge status={normalizeIterationStatus(iteration.status)} />
                    <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${getPriorityColor(iteration.priority)}`}
                    >
                        {t(`rdproject.priority.${(iteration.priority || 'medium').toLowerCase()}`) || iteration.priority}
                    </span>
                    <div className="flex items-center gap-1.5 text-gray-500">
                        <Calendar size={14} />
                        <span>
                            {formatDate(iteration.startDate)} ~ {formatDate(iteration.endDate)}
                        </span>
                    </div>
                </div>
            }
            headerActions={
                <div ref={actionsWrapperRef} className="contents">
                    {activeTab === 'WORK_ITEMS' && !isEditMode && iteration.status === 'PendingRelease' && (
                        <button
                            type="button"
                            onClick={() => setShowDeployDialog(true)}
                            className={`${STANDARD_CARD_LIST_STYLES.headerActionButtonPrimary} bg-teal-600 hover:bg-teal-700 shrink-0`}
                        >
                            <Rocket size={16} />
                            {t('iteration.deploy.button')}
                        </button>
                    )}
                    {showInlineActions ? (
                        <>
                            {!isEditMode && activeTab === 'WORK_ITEMS' && getAvailableActions(iteration.status).map(({ action, i18nKey, variant }) => {
                                const variantStyles: Record<string, string> = {
                                    primary: 'bg-blue-600 text-white hover:bg-blue-700',
                                    warning: 'bg-amber-500 text-white hover:bg-amber-600',
                                    danger: 'bg-red-500 text-white hover:bg-red-600',
                                    success: 'bg-green-600 text-white hover:bg-green-700',
                                };
                                return (
                                    <button
                                        key={action}
                                        type="button"
                                        onClick={() => handleActionClick(action)}
                                        className={`${STANDARD_CARD_LIST_STYLES.headerActionButtonPrimary} shrink-0 ${variantStyles[variant]}`}
                                    >
                                        {getIterationActionIcon(action)}
                                        {t(i18nKey)}
                                    </button>
                                );
                            })}
                            {!isEditMode && normalizeIterationStatus(iteration.status) === 'Published' && (
                                iteration.notificationSentAt ? (
                                    <span className="inline-flex items-center gap-1.5 px-4 py-2 text-sm text-gray-400 shrink-0">
                                        <Check size={16} />
                                        {t('roadmap.release.actions.notificationSent') || '已通知'}
                                    </span>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() => setShowNotifyConfirm(true)}
                                        disabled={sendingNotification}
                                        className={`${STANDARD_CARD_LIST_STYLES.headerActionButtonPrimary} bg-green-600 hover:bg-green-700 shrink-0 disabled:opacity-50`}
                                    >
                                        {sendingNotification
                                            ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                                            : <Mail size={16} />
                                        }
                                        {t('roadmap.release.actions.sendNotification') || '发送通知'}
                                    </button>
                                )
                            )}
                            {!isEditMode && activeTab !== 'RD_TASKS' && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (activeTab === 'WORK_ITEMS') {
                                            iteration && onEdit?.(iteration);
                                        } else {
                                            beginEditMode();
                                        }
                                    }}
                                    className={`${STANDARD_CARD_LIST_STYLES.headerActionButtonPrimary} shrink-0`}
                                >
                                    <Pencil size={16} />
                                    {t('common.edit')}
                                </button>
                            )}
                            {isEditMode && (
                                <>
                                    <button
                                        type="button"
                                        onClick={() => void runGlobalSave()}
                                        disabled={
                                            editFormMeta.isSaving ||
                                            !editFormMeta.canSubmit
                                        }
                                        className={`${STANDARD_CARD_LIST_STYLES.headerActionButtonPrimary} shrink-0 disabled:opacity-50`}
                                    >
                                        <Check size={16} />
                                        {editFormMeta.isSaving ? t('common.saving') : t('common.save')}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={cancelEditMode}
                                        disabled={editFormMeta.isSaving}
                                        className={`${STANDARD_CARD_LIST_STYLES.toolbarIconLabelButton} shrink-0 disabled:opacity-50`}
                                    >
                                        <X size={16} />
                                        {t('common.cancel')}
                                    </button>
                                </>
                            )}
                            {activeTab === 'RD_TASKS' && (
                                <>
                                    {!isEditMode && (
                                        <>
                                            <div className="relative w-full sm:w-auto sm:min-w-[200px] sm:max-w-[280px] shrink-0">
                                                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                                                <input
                                                    type="text"
                                                    value={searchQuery}
                                                    onChange={(e) => setSearchQuery(e.target.value)}
                                                    placeholder={t('iteration.workItem.search')}
                                                    className="w-full pl-9 pr-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                                />
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => openLinkRdTaskModal()}
                                                className={`${STANDARD_CARD_LIST_STYLES.headerActionButtonPrimary} shrink-0`}
                                            >
                                                <Plus size={16} />
                                                {t('iteration.detail.linkTasks')}
                                            </button>
                                            <button
                                                type="button"
                                                title={
                                                    iterationWorkflowCursorBranchBlocked
                                                        ? t('iteration.detail.workflowDispatchCursorBranch')
                                                        : iterationCanDispatchWorkflow
                                                            ? t('rdtask.drawer.dispatch.title')
                                                            : t('iteration.detail.workflowBundle.toolbarHint')
                                                }
                                                onClick={() => {
                                                    if (iterationWorkflowCursorBranchBlocked) {
                                                        showNotification(t('iteration.detail.workflowDispatchCursorBranch'), 'info');
                                                        return;
                                                    }
                                                    if (iterationCanDispatchWorkflow) {
                                                        void rdTaskDrawerRef.current?.openWorkflowDispatch();
                                                        return;
                                                    }
                                                    const synthetic = buildIterationBundleSyntheticTask();
                                                    if (!synthetic) {
                                                        showNotification(t('iteration.detail.workflowBundle.emptyList'), 'info');
                                                        return;
                                                    }
                                                    void rdTaskDrawerRef.current?.openWorkflowDispatchWithTask(synthetic);
                                                }}
                                                className={`inline-flex items-center gap-2 px-3 py-1.5 sm:px-4 sm:py-2 text-sm font-medium rounded-lg border shrink-0 transition-colors ${
                                                    iterationWorkflowButtonEmphasized
                                                        ? 'text-white bg-emerald-500/80 border-emerald-400/50 hover:bg-emerald-500'
                                                        : 'text-gray-600 bg-gray-100 border-gray-200 hover:bg-gray-200'
                                                }`}
                                            >
                                                <Target size={16} />
                                                {t('rdtask.drawer.dispatch.workflowBtn')}
                                            </button>
                                        </>
                                    )}
                                    <div className="relative shrink-0" ref={groupDropdownRef}>
                                        <button
                                            type="button"
                                            onClick={() => setShowGroupDropdown(!showGroupDropdown)}
                                            className={STANDARD_CARD_LIST_STYLES.toolbarIconLabelButton}
                                        >
                                            <Layers size={14} />
                                            {t('iteration.workItem.groupBy')}
                                            {groupBy !== 'none' && (
                                                <span className="text-xs bg-indigo-100 text-indigo-700 px-1.5 py-0.5 rounded">
                                                    {groupOptions.find(o => o.value === groupBy)?.label}
                                                </span>
                                            )}
                                            <ChevronDown size={14} />
                                        </button>
                                        {showGroupDropdown && (
                                            <div className="absolute right-0 mt-1 w-40 bg-white border border-gray-200 rounded-lg shadow-lg z-50 py-1">
                                                {groupOptions.map(option => (
                                                    <button
                                                        key={option.value}
                                                        type="button"
                                                        onClick={() => { setGroupBy(option.value); setShowGroupDropdown(false); }}
                                                        className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-50 ${groupBy === option.value ? 'text-indigo-700 bg-indigo-50 font-medium' : 'text-gray-700'}`}
                                                    >
                                                        {option.label}
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </>
                            )}
                        </>
                    ) : (
                        <div className="relative" ref={moreMenuRef}>
                            <button
                                type="button"
                                onClick={() => setMoreMenuOpen(prev => !prev)}
                                className="p-2 border border-gray-200 rounded-lg text-gray-600 hover:bg-gray-50"
                            >
                                <MoreVertical size={18} />
                            </button>
                            {moreMenuOpen && (
                                <div className="absolute right-0 top-full mt-1 w-48 bg-white border border-gray-200 rounded-lg shadow-lg z-50 py-1">
                                    {!isEditMode && activeTab === 'WORK_ITEMS' && getAvailableActions(iteration.status).map(({ action, i18nKey, variant }) => {
                                        const textColors: Record<string, string> = {
                                            primary: 'text-blue-600',
                                            warning: 'text-amber-600',
                                            danger: 'text-red-600',
                                            success: 'text-green-600',
                                        };
                                        return (
                                            <button
                                                key={action}
                                                type="button"
                                                onClick={() => { setMoreMenuOpen(false); handleActionClick(action); }}
                                                className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-50 ${textColors[variant]}`}
                                            >
                                                {t(i18nKey)}
                                            </button>
                                        );
                                    })}
                                    {!isEditMode && activeTab !== 'RD_TASKS' && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setMoreMenuOpen(false);
                                                if (activeTab === 'WORK_ITEMS') {
                                                    iteration && onEdit?.(iteration);
                                                } else {
                                                    beginEditMode();
                                                }
                                            }}
                                            className={`${STANDARD_CARD_LIST_STYLES.toolbarIconLabelButton} w-full justify-start`}
                                        >
                                            <Pencil size={16} />
                                            {t('common.edit')}
                                        </button>
                                    )}
                                    {isEditMode && (
                                        <>
                                            <button
                                                type="button"
                                                onClick={() => { setMoreMenuOpen(false); void runGlobalSave(); }}
                                                disabled={
                                                    editFormMeta.isSaving ||
                                                    !editFormMeta.canSubmit
                                                }
                                                className="w-full text-left px-4 py-2 text-sm text-blue-600 hover:bg-gray-50 disabled:opacity-50"
                                            >
                                                {editFormMeta.isSaving ? t('common.saving') : t('common.save')}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => { setMoreMenuOpen(false); cancelEditMode(); }}
                                                disabled={editFormMeta.isSaving}
                                                className="w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                                            >
                                                {t('common.cancel')}
                                            </button>
                                        </>
                                    )}
                                    {!isEditMode && normalizeIterationStatus(iteration.status) === 'Published' && !iteration.notificationSentAt && (
                                        <button
                                            type="button"
                                            onClick={() => { setMoreMenuOpen(false); setShowNotifyConfirm(true); }}
                                            className="w-full text-left px-4 py-2 text-sm text-green-600 hover:bg-gray-50 flex items-center gap-2"
                                        >
                                            <Mail size={14} />
                                            {t('roadmap.release.actions.sendNotification') || '发送通知'}
                                        </button>
                                    )}
                                </div>
                            )}
                        </div>
                    )}
                    {activeTab === 'WORK_ITEMS' && (
                        <FeishuHeaderActions
                            entityType="iteration"
                            binding={feishu.binding}
                            loading={feishu.loading}
                            creating={feishu.creating}
                            pushing={feishu.pushing}
                            sendingNotice={feishu.sendingNotice}
                            sendingDeadline={feishu.sendingDeadline}
                            onCreateGroup={feishu.handleCreate}
                            onSendNotice={feishu.handleSendStartNotice}
                            onSendDeadlineAlert={feishu.handleSendDeadlineAlert}
                            onDelete={feishu.handleDelete}
                        />
                    )}
                </div>
            }
            tabs={
                <>
                    <button
                        onClick={() => setActiveTab('WORK_ITEMS')}
                        className={`px-5 py-3 text-sm font-medium whitespace-nowrap transition-all flex items-center gap-2 border-b-2 ${activeTab === 'WORK_ITEMS' ? 'border-indigo-500 text-indigo-600' : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'}`}
                    >
                        <FileText size={16} /> {t('iteration.tab.basicInfo')}
                    </button>
                    <button
                        onClick={() => setActiveTab('RD_TASKS')}
                        className={`px-5 py-3 text-sm font-medium whitespace-nowrap transition-all flex items-center gap-2 border-b-2 ${activeTab === 'RD_TASKS' ? 'border-indigo-500 text-indigo-600' : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'}`}
                    >
                        <ListTodo size={16} />
                        <span>{t('iteration.detail.tasks')}</span>
                        <span className={`inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full text-[11px] font-semibold ${
                            activeTab === 'RD_TASKS' ? 'bg-indigo-100 text-indigo-700' : 'bg-gray-100 text-gray-600'
                        }`}>
                            {processedWorkItems.length}
                        </span>
                    </button>
                </>
            }
        >
            <div className="space-y-6 w-full">
                {/* 非「基本信息」Tab 时迭代表单不挂载会导致 canSubmit=false 且 ref 为空；编辑态下用隐藏表单保持 ref 与校验元数据 */}
                {isEditMode && iteration && activeTab !== 'WORK_ITEMS' && (
                    <div
                        className="sr-only absolute w-px h-px overflow-hidden p-0 m-0 border-0"
                        aria-hidden
                    >
                        <IterationEditForm
                            ref={editFormSubmitRef}
                            formData={editFormData}
                            setFormData={setEditFormData}
                            customers={editCustomers}
                            productLines={productLines}
                            members={editMembers}
                            initialProductLineIdsRef={initialProductLineIdsEditRef}
                            extraCustomersForSelect={extraCustomersForSelect}
                            isExistingIteration
                            onSave={handleSaveIterationFromForm}
                            layout="embedded"
                            omitFormTag
                            onMetaChange={handleEditFormMetaChange}
                        />
                    </div>
                )}
                {(activeTab === 'WORK_ITEMS' || activeTab === 'RD_TASKS') ? (
                <>
                {/* Basic info card — 查看态完整只读 / 编辑态内嵌表单 */}
                {activeTab === 'WORK_ITEMS' && (
                <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
                    {isEditMode ? (
                        <div className="p-6 space-y-4">
                            <div className="border-l-4 border-indigo-500 bg-indigo-50/60 px-4 py-2 rounded-r-lg text-sm text-indigo-900">
                                {t('iteration.detail.editModeHint')}
                            </div>
                            <IterationEditForm
                                ref={editFormSubmitRef}
                                formData={editFormData}
                                setFormData={setEditFormData}
                                customers={editCustomers}
                                productLines={productLines}
                                members={editMembers}
                                initialProductLineIdsRef={initialProductLineIdsEditRef}
                                extraCustomersForSelect={extraCustomersForSelect}
                                isExistingIteration
                                onSave={handleSaveIterationFromForm}
                                layout="embedded"
                                omitFormTag
                                onMetaChange={handleEditFormMetaChange}
                            />
                        </div>
                    ) : (
                        <div className="p-6 space-y-6">
                            {/* 首行：关联客户 | 版本号；次行：产品线（整行）；再次行：负责人 | 成员。时间线在顶栏已展示，此处不再重复 */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-6">
                                <div>
                                    <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide flex items-center gap-1 mb-1">
                                        <Building2 size={12} />
                                        {t('iteration.form.relatedCustomers')}
                                    </div>
                                    <p className="text-sm text-gray-900">
                                        {basicInfoCustomerNames.length > 0 ? basicInfoCustomerNames.join(', ') : '—'}
                                    </p>
                                </div>
                                <div>
                                    <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide flex items-center gap-1 mb-1">
                                        <Tag size={12} />
                                        {t('iteration.detail.resourceVersionLabel')}
                                    </div>
                                    <ul className="text-sm text-gray-900 space-y-1.5 min-w-0">
                                        {resourceVersionSummary.length > 0 ? (
                                            resourceVersionSummary.map((row) => (
                                                <li key={row.productLineId} className="flex flex-wrap items-center gap-2">
                                                    <span className="text-gray-500 shrink-0">{row.productLineName}:</span>
                                                    <span className="font-mono truncate">{row.version}</span>
                                                    {row.drifted ? (
                                                        <span
                                                            className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200"
                                                            title={t('iteration.detail.resourceVersionDriftHint')}
                                                        >
                                                            {t('iteration.detail.resourceVersionDriftBadge')}
                                                        </span>
                                                    ) : null}
                                                </li>
                                            ))
                                        ) : (
                                            <li className="text-gray-400">—</li>
                                        )}
                                    </ul>
                                    {iteration.version ? (
                                        <p className="text-xs text-gray-500 mt-2">
                                            {t('iteration.detail.releaseVersionLabel')}:{' '}
                                            <span className="font-mono text-gray-800">{iteration.version}</span>
                                        </p>
                                    ) : null}
                                    {iteration.bugfixOnly ? (
                                        <p className="mt-2">
                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200 font-sans">
                                                <CheckCircle2 size={12} className="shrink-0" />
                                                {t('iteration.form.bugfixOnly')}
                                            </span>
                                        </p>
                                    ) : null}
                                </div>
                                <div className="md:col-span-2">
                                    <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide flex items-center gap-1 mb-1">
                                        <Layers size={12} />
                                        {t('iteration.table.productLine')}
                                    </div>
                                    <p className="text-sm text-gray-900">
                                        {basicInfoProductLineNames.length > 0 ? basicInfoProductLineNames.join(', ') : '—'}
                                    </p>
                                </div>
                                <div>
                                    <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide flex items-center gap-1 mb-1">
                                        <User size={12} />
                                        {t('iteration.form.owner')}
                                    </div>
                                    <UserNameAvatar
                                        name={iteration.ownerName?.trim() ? iteration.ownerName : '—'}
                                        avatarUrl={editMembers.find((m) => String(m.id) === String(iteration.ownerId || ''))?.avatarUrl}
                                        avatarSize={22}
                                    />
                                </div>
                                <div>
                                    <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide flex items-center gap-1 mb-1">
                                        <User size={12} />
                                        {t('iteration.form.members')}
                                    </div>
                                    <p className="text-sm text-gray-900">
                                        {iteration.memberNames && iteration.memberNames.length > 0 ? iteration.memberNames.join(', ') : '—'}
                                    </p>
                                </div>
                            </div>
                            <div>
                                <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide flex items-center gap-1 mb-1">
                                    <FileText size={12} />
                                    {t('iteration.form.customerRequirements')}
                                </div>
                                {iteration.customerRequirements ? (
                                    <div
                                        className="text-sm text-gray-800 prose prose-sm max-w-none border border-gray-100 rounded-lg p-3 bg-gray-50/50"
                                        dangerouslySetInnerHTML={{ __html: iteration.customerRequirements }}
                                    />
                                ) : (
                                    <span className="text-sm text-gray-400">—</span>
                                )}
                            </div>
                            <div>
                                <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide flex items-center gap-1 mb-1">
                                    <FileText size={12} />
                                    {t('iteration.form.goal')}
                                </div>
                                {iteration.goalDescription ? (
                                    <div
                                        className="text-sm text-gray-800 prose prose-sm max-w-none border border-gray-100 rounded-lg p-3 bg-gray-50/50"
                                        dangerouslySetInnerHTML={{ __html: iteration.goalDescription }}
                                    />
                                ) : (
                                    <span className="text-sm text-gray-400">—</span>
                                )}
                            </div>
                        </div>
                    )}
                </div>
                )}

                {/* Task list */}
                {activeTab === 'RD_TASKS' && (
                <>
                <div className={STANDARD_CARD_LIST_STYLES.listWrapper}>
                    <table className={STANDARD_CARD_LIST_STYLES.listTable} style={{ tableLayout: 'auto', width: 'max-content', minWidth: '100%' }}>
                            <thead ref={filterAreaRef}>
                                <tr className={STANDARD_CARD_LIST_STYLES.listHeadRow}>
                                    {columns.map(col => {
                                        const isFilterActive = col.field === 'type' ? typeFilter !== 'ALL'
                                            : col.field === 'priority' ? priorityFilter !== 'ALL'
                                            : col.field === 'status' ? statusFilter.length > 0
                                            : col.field === 'productLine' ? productLineFilter !== 'ALL'
                                            : col.field === 'customer' ? customerFilter !== 'ALL'
                                            : col.field === 'assignee' ? assigneeFilter !== 'ALL'
                                            : false;
                                        return (
                                            <th
                                                key={col.field}
                                                className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} relative cursor-pointer select-none hover:bg-gray-100 whitespace-nowrap`}
                                                style={{ minWidth: colWidths[col.field] || 100 }}
                                                onClick={() => handleSort(col.field)}
                                            >
                                                <div className="flex items-center gap-1">
                                                    <span>{col.label}</span>
                                                    {sortField === col.field ? (
                                                        sortDirection === 'asc' ? <ArrowUp size={12} className="text-indigo-600" /> : <ArrowDown size={12} className="text-indigo-600" />
                                                    ) : (
                                                        <ArrowUpDown size={12} className="text-gray-300" />
                                                    )}
                                                    {filterableFields.has(col.field) && (
                                                        <button
                                                            onClick={(e) => handleFilterButtonClick(col.field, e)}
                                                            className={`${STANDARD_CARD_LIST_STYLES.filterButton} ${isFilterActive ? 'text-blue-600' : ''}`}
                                                            title={t('common.filter')}
                                                        >
                                                            <Filter size={14} />
                                                        </button>
                                                    )}
                                                </div>
                                                {renderColumnFilterDropdown(col.field)}
                                                {col.field !== 'title' && (
                                                    <div
                                                        className="absolute right-0 top-0 bottom-0 w-1.5 cursor-col-resize group/resize"
                                                        onMouseDown={(e) => handleResizeStart(col.field, e)}
                                                        onClick={(e) => e.stopPropagation()}
                                                    >
                                                        <div className="w-px h-full mx-auto bg-transparent group-hover/resize:bg-blue-400 transition-colors" />
                                                    </div>
                                                )}
                                            </th>
                                        );
                                    })}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                                {processedWorkItems.length === 0 ? (
                                    <tr>
                                        <td colSpan={columns.length} className="px-6 py-12 text-center text-gray-500">
                                            {t('iteration.detail.noTasks')}
                                        </td>
                                    </tr>
                                ) : groupedWorkItems ? (
                                    groupedWorkItems.map(([groupName, items]) => (
                                        <React.Fragment key={groupName}>
                                            <tr
                                                className="cursor-pointer hover:bg-gray-100 transition-colors"
                                                onClick={() => toggleGroup(groupName)}
                                            >
                                                <td colSpan={columns.length} className="px-6 py-2.5 bg-gray-50 border-b border-gray-200">
                                                    <div className="flex items-center gap-2">
                                                        <ChevronRight
                                                            size={14}
                                                            className={`text-gray-500 transition-transform duration-150 ${!collapsedGroups.has(groupName) ? 'rotate-90' : ''}`}
                                                        />
                                                        <span className="text-sm font-semibold text-gray-700">{groupName}</span>
                                                        <span className="text-xs text-gray-500 bg-gray-200 px-1.5 py-0.5 rounded">{items.length}</span>
                                                    </div>
                                                </td>
                                            </tr>
                                            {!collapsedGroups.has(groupName) && items.map(item => renderWorkItemRow(item))}
                                        </React.Fragment>
                                    ))
                                ) : (
                                    processedWorkItems.map(item => renderWorkItemRow(item))
                                )}
                        </tbody>
                    </table>
                </div>

                {/* Requirement preview panel */}
                <RequirementDetailPanel
                    requirementId={previewRequirementId}
                    isOpen={!!previewRequirementId}
                    onClose={() => setPreviewRequirementId(null)}
                    onSaved={handleReloadDetail}
                />

                {/* RD task detail drawer */}
                <RDTaskDrawer
                    ref={rdTaskDrawerRef}
                    isOpen={!!previewBugTaskId && !!previewBugTask}
                    onClose={() => setPreviewBugTaskId(null)}
                    widthClass="w-full md:w-[90vw] md:min-w-[1200px]"
                    tabParamName="rdTaskTab"
                    project={projectForTaskDrawer}
                    initialTask={previewBugTask}
                    closeDrawerOnCancelEdit
                    defaultIterationId={iteration?.id}
                    members={editMembers}
                    customers={editCustomers}
                    tickets={[]}
                    onSave={handleReloadDetail}
                />

                {/* Drawer: Link RD tasks / defects */}
                {iteration && (
                    <RDTaskPickerDrawer
                        isOpen={showLinkRdTaskModal}
                        onClose={() => {
                            if (!linkingRdTasks) setShowLinkRdTaskModal(false);
                        }}
                        tasks={allRdTasksForPicker}
                        selectedTaskIds={linkRdTaskSelectedIds}
                        onApply={(selectedIds) => {
                            void handleSaveLinkedRdTasks(selectedIds);
                        }}
                        title={t('iteration.detail.linkTasks')}
                    />
                )}
                </>
                )}
                </>
                ) : null}

                <DeployDialog
                    isOpen={showDeployDialog}
                    onClose={() => setShowDeployDialog(false)}
                    iterationId={iterationId}
                    iterationName={iteration?.name || ''}
                    onDeployTriggered={(deployment) => {
                        setShowDeployDialog(false);
                        setProgressModalData({
                            deploymentId: deployment.id,
                            monitorUrl: deployment.monitorUrl,
                        });
                    }}
                />

                {progressModalData && (
                    <DeployProgressModal
                        isOpen={!!progressModalData}
                        onClose={() => setProgressModalData(null)}
                        deployments={[
                            {
                                id: progressModalData.deploymentId,
                                application: '',
                                status: 'pending',
                            },
                        ]}
                        monitorUrl={progressModalData.monitorUrl}
                        iterationId={iterationId}
                        onCompleted={() => {
                            setProgressModalData(null);
                            void loadDetail();
                        }}
                    />
                )}
            </div>
        </StandardSubPage>
        {iteration && (
            <PublishDrawer
                isOpen={publishDrawerOpen}
                onClose={() => setPublishDrawerOpen(false)}
                iteration={iteration}
                iterationId={iterationId}
                onPublishComplete={handlePublishComplete}
            />
        )}
        <ConfirmDialog
            isOpen={showNotifyConfirm}
            title={t('roadmap.release.sendConfirmTitle') || '发送上线通知'}
            message={
                iteration
                    ? (t('roadmap.release.sendConfirmMessage') || '确定要向全员发送「{product} - {version}」的上线通知邮件吗？')
                        .replace('{product}', iteration.name || '')
                        .replace('{version}', iteration.version || '')
                    : ''
            }
            variant="info"
            confirmText={t('roadmap.release.sendConfirmBtn') || '确认发送'}
            onConfirm={handleSendNotification}
            onCancel={() => setShowNotifyConfirm(false)}
        />
    </>
    );
};

export default IterationDetail;
