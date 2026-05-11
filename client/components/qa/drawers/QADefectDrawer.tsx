import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Bug, Copy, Check, Loader2, MessageSquare, MoreVertical, Save, Trash2, Info, Link2, ListChecks, Paperclip } from 'lucide-react';
import { api } from '../../../services/api';
import { RDTask, RDTaskFollowUp, ProductLine, ProductIteration, ProductRequirement, QAModule, QAModulesResponse, SalesMember } from '../../../types';
import MemberSingleSelect from '../../uicontrols/MemberSingleSelect';
import DatePicker from '../../uicontrols/DatePicker';
import ConfirmDialog from '../../uicontrols/ConfirmDialog';
import RichTextEditor from '../../uicontrols/RichTextEditor';
import AttachmentManager from '../../uicontrols/AttachmentManager';
import RDTaskFollowUpList from '../../rdproject/RDTaskFollowUpList';
import RDTaskFollowUpDrawer from '../../rdproject/RDTaskFollowUpDrawer';
import { useAuth } from '../../../contexts/useAuth';
import ResourceMenuCascadeSelect from '../../uicontrols/ResourceMenuCascadeSelect';
import type { QATestCaseResourceMenuRefV1 } from '../../../types';
import { normalizeRdTaskStatus } from '../../../utils/rdTaskStatus';
import StandardDrawer from '../../uicontrols/StandardDrawer';
import StandardCombox from '../../uicontrols/StandardCombox';

let defectDrawerMetaPromise: Promise<{
    members: SalesMember[];
    iterations: ProductIteration[];
    requirements: ProductRequirement[];
}> | null = null;
let defectDrawerMetaCache: {
    members: SalesMember[];
    iterations: ProductIteration[];
    requirements: ProductRequirement[];
} | null = null;

interface QADefectDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    mode: 'create' | 'edit';
    task: RDTask | null;
    loadingDetail?: boolean;
    t: (key: string) => string;
    productLines: ProductLine[];
    onSaved: () => void;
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

const stripRichText = (value: string) =>
    String(value || '')
        .replace(/<[^>]*>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .trim();

const hasRichTextContent = (value: string) => {
    const raw = String(value || '');
    if (stripRichText(raw)) return true;
    return /<(img|video|audio|iframe|embed|object|svg|canvas)\b/i.test(raw);
};

const normalizeQaResourceMenuRef = (raw: any): QATestCaseResourceMenuRefV1 | null => {
    if (!raw) return null;
    const parsed = typeof raw === 'string' ? (() => {
        try { return JSON.parse(raw); } catch { return null; }
    })() : raw;
    if (!parsed || typeof parsed !== 'object') return null;
    const p = parsed as any;
    if (p.v !== 1 || !Array.isArray(p.segments)) return null;
    return p as QATestCaseResourceMenuRefV1;
};

const toDefectDraftSnapshot = (draft: {
    title: string;
    description: string;
    status: string;
    priority: string;
    severity: string;
    assignedTo: number | string | null;
    dueDate: string;
    productLineIds: string[];
    qaModuleIds: string[];
    qaResourceMenuRef: QATestCaseResourceMenuRefV1 | null;
    iterationId: string;
    productRequirementId: string;
    productModule: string;
    attachments: string[];
}) => JSON.stringify({
    title: String(draft.title || ''),
    description: String(draft.description || ''),
    status: String(draft.status || ''),
    priority: String(draft.priority || ''),
    severity: String(draft.severity || ''),
    assignedTo: draft.assignedTo == null ? '' : String(draft.assignedTo),
    dueDate: String(draft.dueDate || ''),
    productLineIds: (draft.productLineIds || []).map((v) => String(v || '')).filter(Boolean),
    qaModuleIds: (draft.qaModuleIds || []).map((v) => String(v || '')).filter(Boolean),
    qaResourceMenuRef: draft.qaResourceMenuRef ? {
        v: draft.qaResourceMenuRef.v,
        segments: Array.isArray(draft.qaResourceMenuRef.segments)
            ? draft.qaResourceMenuRef.segments.map((seg) => ({
                uid: String(seg.uid || ''),
                name: String(seg.name || ''),
            }))
            : []
    } : null,
    iterationId: String(draft.iterationId || ''),
    productRequirementId: String(draft.productRequirementId || ''),
    productModule: String(draft.productModule || ''),
    attachments: (draft.attachments || []).map((v) => String(v || '')),
});

const EMPTY_DEFECT_DRAFT_SNAPSHOT = toDefectDraftSnapshot({
    title: '',
    description: '',
    status: 'New',
    priority: 'Medium',
    severity: 'Normal',
    assignedTo: null,
    dueDate: '',
    productLineIds: [],
    qaModuleIds: [],
    qaResourceMenuRef: null,
    iterationId: '',
    productRequirementId: '',
    productModule: '',
    attachments: [],
});

const QADefectDrawer: React.FC<QADefectDrawerProps> = ({
    isOpen, onClose, mode, task, loadingDetail = false, t, productLines, onSaved
}) => {
    const tt = (key: string, fallback: string) => {
        const translated = t(key);
        return translated && translated !== key ? translated : fallback;
    };
    const cardTitleClass = 'text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-3';
    const cardTitleIconClass = 'w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0';
    const { user } = useAuth();
    const lastSyncedTaskVersionRef = React.useRef<string | null>(null);
    const wasOpenRef = React.useRef(false);
    const [activeTab, setActiveTab] = useState<'basic' | 'followups'>('basic');
    const [isEditing, setIsEditing] = useState(mode === 'create');
    const [linkCopied, setLinkCopied] = useState(false);
    const [isMoreActionsOpen, setIsMoreActionsOpen] = useState(false);
    const moreActionsRef = React.useRef<HTMLDivElement>(null);

    const [title, setTitle] = useState('');
    const [description, setDescription] = useState('');
    const [status, setStatus] = useState<string>('New');
    const [priority, setPriority] = useState<string>('Medium');
    const [severity, setSeverity] = useState<string>('Normal');
    const [assignedTo, setAssignedTo] = useState<number | string | null>(null);
    const [dueDate, setDueDate] = useState<string>('');
    const [productLineIds, setProductLineIds] = useState<string[]>([]);
    const [qaModuleIds, setQaModuleIds] = useState<string[]>([]);
    const [qaResourceMenuRef, setQaResourceMenuRef] = useState<QATestCaseResourceMenuRefV1 | null>(null);
    const [iterationId, setIterationId] = useState<string>('');
    const [productRequirementId, setProductRequirementId] = useState<string>('');
    const [productModule, setProductModule] = useState<string>('');
    const [attachments, setAttachments] = useState<string[]>([]);
    const [saving, setSaving] = useState(false);
    const [saveAttempted, setSaveAttempted] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
    const [showUnsavedConfirm, setShowUnsavedConfirm] = useState(false);

    const [members, setMembers] = useState<SalesMember[]>([]);
    const [modules, setModules] = useState<QAModule[]>([]);
    const [loadingModules, setLoadingModules] = useState(false);
    const [iterations, setIterations] = useState<ProductIteration[]>([]);
    const [requirements, setRequirements] = useState<ProductRequirement[]>([]);
    const statusSelectOptions = STATUS_OPTIONS.map((s) => ({ value: s.val, label: tt(`qa.defects.status.${s.key}`, s.val) }));
    const prioritySelectOptions = PRIORITY_OPTIONS.map((p) => ({ value: p.val, label: tt(`qa.defects.priority.${p.key}`, p.val) }));
    const severitySelectOptions = SEVERITY_OPTIONS.map((s) => ({ value: s.val, label: tt(`qa.defects.severity.${s.key}`, s.val) }));
    const iterationSelectOptions = [
        { value: '', label: tt('qa.defects.selectIteration', 'Select Iteration') },
        ...iterations.map((it) => ({ value: it.id, label: `${it.name}${it.version ? ` (${it.version})` : ''}` })),
    ];
    const techStackSelectOptions = [
        { value: '', label: tt('qa.defects.selectTechStack', 'Select Tech Stack') },
        ...TECH_STACK_OPTIONS.map((opt) => ({ value: opt.val, label: tt(`qa.defects.techStack.${opt.key}`, opt.val) })),
    ];
    const requirementSelectOptions = [
        { value: '', label: tt('qa.defects.selectRequirement', 'Select Requirement') },
        ...requirements.map((r) => ({ value: r.id, label: r.title || r.id })),
    ];

    const [followUps, setFollowUps] = useState<RDTaskFollowUp[]>([]);
    const [loadingFollowUps, setLoadingFollowUps] = useState(false);
    const [isFollowUpDrawerOpen, setIsFollowUpDrawerOpen] = useState(false);
    const [editingFollowUp, setEditingFollowUp] = useState<RDTaskFollowUp | null>(null);
    const [fetchedProductLines, setFetchedProductLines] = useState<ProductLine[]>([]);

    const taskResourceMenuRef = useMemo(
        () => normalizeQaResourceMenuRef((task as any)?.qaResourceMenuRef ?? (task as any)?.qa_resource_menu_ref),
        [task]
    );

    const normalizeDirectoryMembers = (rows: any[]): SalesMember[] => {
        if (!Array.isArray(rows)) return [];
        return rows.map((member: any) => ({
            id: String(member.id || ''),
            name: member.name || '-',
            email: member.email || '',
            role: member.role || 'member',
            roles: Array.isArray(member.roles) ? member.roles : [member.role || 'member'],
            activeClients: Number(member.activeClients || 0),
            totalRevenue: Number(member.totalRevenue || 0),
            avatarUrl: member.avatarUrl || undefined,
            roleTitle: member.title || member.roleTitle || undefined,
            teamName: member.teamName || undefined
        }));
    };

    useEffect(() => {
        if (!isOpen) {
            setFetchedProductLines([]);
            return;
        }
        if (productLines.length > 0) return;
        let cancelled = false;
        void api
            .getProductLines()
            .then((lines) => {
                if (!cancelled) setFetchedProductLines(Array.isArray(lines) ? lines : []);
            })
            .catch(() => {
                if (!cancelled) setFetchedProductLines([]);
            });
        return () => {
            cancelled = true;
        };
    }, [isOpen, productLines.length]);

    const resolvedProductLines = useMemo(
        () => (productLines.length > 0 ? productLines : fetchedProductLines),
        [productLines, fetchedProductLines],
    );
    const productLineSelectOptions = resolvedProductLines.map((pl) => ({ value: pl.id, label: pl.name }));

    useEffect(() => {
        if (!isMoreActionsOpen) return;
        const handleClickOutside = (event: MouseEvent) => {
            if (moreActionsRef.current && !moreActionsRef.current.contains(event.target as Node)) {
                setIsMoreActionsOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, [isMoreActionsOpen]);

    useEffect(() => {
        if (!isOpen) return;
        let cancelled = false;
        if (defectDrawerMetaCache) {
            setMembers(defectDrawerMetaCache.members);
            setIterations(defectDrawerMetaCache.iterations);
            setRequirements(defectDrawerMetaCache.requirements);
            return;
        }
        if (!defectDrawerMetaPromise) {
            defectDrawerMetaPromise = Promise.all([
                api.getMembers().catch(() => []),
                api.getCustomerDirectoryMembers().catch(() => []),
                api.getProductIterationsDirectory().catch(() => []),
                api.getProductRequirements().catch(() => []),
            ]).then(([m, directoryMembers, iters, reqs]) => {
                const primaryMembers = Array.isArray(m) ? m : [];
                const fallbackDirectoryMembers = normalizeDirectoryMembers(Array.isArray(directoryMembers) ? directoryMembers : []);
                const mergedMembers = [...primaryMembers, ...fallbackDirectoryMembers].filter((member, index, arr) => {
                    const id = String((member as any)?.id || '');
                    if (!id) return false;
                    return arr.findIndex((item) => String((item as any)?.id || '') === id) === index;
                }) as SalesMember[];
                defectDrawerMetaCache = {
                    members: mergedMembers,
                    iterations: Array.isArray(iters) ? iters : [],
                    requirements: Array.isArray(reqs) ? reqs : []
                };
                return defectDrawerMetaCache;
            }).finally(() => {
                defectDrawerMetaPromise = null;
            });
        }
        defectDrawerMetaPromise.then((meta) => {
            if (cancelled || !meta) return;
            setMembers(meta.members);
            setIterations(meta.iterations);
            setRequirements(meta.requirements);
        });
        return () => {
            cancelled = true;
        };
    }, [isOpen]);

    const currentTaskId = mode === 'edit' && task?.id ? String(task.id) : null;

    useEffect(() => {
        if (!isOpen) {
            wasOpenRef.current = false;
            lastSyncedTaskVersionRef.current = null;
            return;
        }
        if (!wasOpenRef.current) {
            setIsEditing(mode === 'create');
            wasOpenRef.current = true;
        }
    }, [isOpen, mode]);

    useEffect(() => {
        if (!isOpen) return;
        // When switching to another defect record, always return to read-only mode first.
        if (mode === 'edit') {
            setIsEditing(false);
        }
    }, [currentTaskId, isOpen, mode]);

    useEffect(() => {
        if (isOpen) {
            setActiveTab('basic');
            setLinkCopied(false);
            setIsMoreActionsOpen(false);
            if (mode === 'edit' && !task) {
                // Clear old record state immediately while waiting for next detail payload.
                setTitle('');
                setDescription('');
                setStatus('New');
                setPriority('Medium');
                setSeverity('Normal');
                setAssignedTo(null);
                setDueDate('');
                setProductLineIds([]);
                setQaModuleIds([]);
                setQaResourceMenuRef(null);
                setIterationId('');
                setProductRequirementId('');
                setProductModule('');
                setAttachments([]);
                setFollowUps([]);
                lastSyncedTaskVersionRef.current = null;
                return;
            }
            if (mode === 'edit' && task) {
                const incomingVersion = `${task.id}|${String(task.updatedAt || '')}|${String(task.createdAt || '')}`;
                if (isEditing && lastSyncedTaskVersionRef.current === incomingVersion) {
                    return;
                }
                setTitle(task.title || '');
                setDescription(task.description || '');
                setStatus(normalizeRdTaskStatus(task.status));
                setPriority(task.priority || 'Medium');
                setSeverity(task.severity || 'Normal');
                setAssignedTo(task.assignedTo ?? null);
                setDueDate(task.dueDate ? String(task.dueDate).slice(0, 10) : '');
                setProductLineIds(task.productLineId ? [task.productLineId] : []);
                setQaModuleIds(task.qaModuleId ? [task.qaModuleId] : []);
                setQaResourceMenuRef(taskResourceMenuRef);
                setIterationId(task.iterationId || '');
                setProductRequirementId(task.productRequirementId || '');
                setProductModule(task.productModule || '');
                setAttachments(Array.isArray(task.attachments) ? task.attachments : []);
                lastSyncedTaskVersionRef.current = incomingVersion;
            } else {
                setTitle('');
                setDescription('');
                setStatus('New');
                setPriority('Medium');
                setSeverity('Normal');
                setAssignedTo(null);
                setDueDate('');
                setProductLineIds([]);
                setQaModuleIds([]);
                setQaResourceMenuRef(null);
                setIterationId('');
                setProductRequirementId('');
                setProductModule('');
                setAttachments([]);
                lastSyncedTaskVersionRef.current = null;
            }
            setFollowUps([]);
        }
    }, [isEditing, isOpen, mode, task, taskResourceMenuRef]);

    const loadModules = useCallback(async (plIds: string[]) => {
        if (plIds.length === 0) { setModules([]); return; }
        setLoadingModules(true);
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
            setLoadingModules(false);
        }
    }, []);

    useEffect(() => {
        if (!isOpen) return;
        if (productLineIds.length > 0) {
            void loadModules(productLineIds);
        } else {
            setModules([]);
            setQaModuleIds([]);
        }
    }, [isOpen, productLineIds, loadModules]);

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
        const pathCount = new Map<string, number>();
        for (const m of result) pathCount.set(m.path, (pathCount.get(m.path) || 0) + 1);
        for (const m of result) {
            if ((pathCount.get(m.path) || 0) > 1) {
                const mod = modules.flatMap(function collect(n: QAModule): QAModule[] { return [n, ...(n.children || []).flatMap(collect)]; }).find(n => n.id === m.id);
                if (mod?.sourceUid) m.path = `${m.path} (${mod.sourceUid})`;
            }
        }
        return result;
    }, [modules]);

    const selectedModulePaths = useMemo(() => {
        if (qaResourceMenuRef?.segments?.length) {
            return qaResourceMenuRef.segments.map((s) => s.name).join(' / ');
        }
        if (taskResourceMenuRef?.segments?.length) {
            return taskResourceMenuRef.segments.map((s) => s.name).join(' / ');
        }
        if (mode === 'edit' && task?.qaModulePath) {
            return task.qaModulePath;
        }
        if (mode === 'edit' && task?.qaModuleName) {
            return task.qaModuleName;
        }
        if (qaModuleIds.length === 0) return '';
        return qaModuleIds.map(id => flatModules.find(m => m.id === id)?.path || '').filter(Boolean).join(', ');
    }, [flatModules, mode, qaModuleIds, qaResourceMenuRef, task?.qaModuleName, task?.qaModulePath, taskResourceMenuRef]);

    const currentSnapshot = useMemo(() => toDefectDraftSnapshot({
        title,
        description,
        status,
        priority,
        severity,
        assignedTo,
        dueDate,
        productLineIds,
        qaModuleIds,
        qaResourceMenuRef,
        iterationId,
        productRequirementId,
        productModule,
        attachments,
    }), [
        title,
        description,
        status,
        priority,
        severity,
        assignedTo,
        dueDate,
        productLineIds,
        qaModuleIds,
        qaResourceMenuRef,
        iterationId,
        productRequirementId,
        productModule,
        attachments,
    ]);

    const baselineSnapshot = useMemo(() => {
        if (mode === 'create') return EMPTY_DEFECT_DRAFT_SNAPSHOT;
        if (!task) return EMPTY_DEFECT_DRAFT_SNAPSHOT;
        return toDefectDraftSnapshot({
            title: task.title || '',
            description: task.description || '',
            status: normalizeRdTaskStatus(task.status),
            priority: task.priority || 'Medium',
            severity: task.severity || 'Normal',
            assignedTo: task.assignedTo ?? null,
            dueDate: task.dueDate ? String(task.dueDate).slice(0, 10) : '',
            productLineIds: task.productLineId ? [task.productLineId] : [],
            qaModuleIds: task.qaModuleId ? [task.qaModuleId] : [],
            qaResourceMenuRef: taskResourceMenuRef,
            iterationId: task.iterationId || '',
            productRequirementId: task.productRequirementId || '',
            productModule: task.productModule || '',
            attachments: Array.isArray(task.attachments) ? task.attachments : [],
        });
    }, [mode, task, taskResourceMenuRef]);

    const readOnlyInEditMode = mode === 'edit' && !isEditing;

    const loadFollowUps = useCallback(async () => {
        if (!task?.id) return;
        setLoadingFollowUps(true);
        try {
            const data = await api.getRDTaskFollowUps(task.id);
            setFollowUps(Array.isArray(data) ? data : []);
        } catch {
            setFollowUps([]);
        } finally {
            setLoadingFollowUps(false);
        }
    }, [task?.id]);

    useEffect(() => {
        if (activeTab === 'followups' && mode === 'edit' && task?.id) {
            loadFollowUps();
        }
    }, [activeTab, mode, task?.id, loadFollowUps]);

    const handleSaveFollowUp = async (content: string, followUpId?: string) => {
        if (!task?.id) return;
        if (followUpId) {
            await api.updateRDTaskFollowUp(followUpId, content);
        } else {
            await api.createRDTaskFollowUp(task.id, content);
        }
        await loadFollowUps();
    };

    const handleDeleteFollowUp = async (followUpId: string) => {
        await api.deleteRDTaskFollowUp(followUpId);
        setFollowUps(prev => prev.filter(f => f.id !== followUpId));
    };

    const handleCopyLink = () => {
        if (!task) return;
        const url = `${window.location.origin}/qa?tab=defects&defectId=${task.id}`;
        navigator.clipboard.writeText(url).then(() => {
            setLinkCopied(true);
            setTimeout(() => setLinkCopied(false), 2000);
        });
    };

    const handleSave = async () => {
        const effectiveQaResourceMenuRef = qaResourceMenuRef || taskResourceMenuRef || null;
        const effectiveQaModuleId = qaModuleIds.length > 0
            ? qaModuleIds[0]
            : (task?.qaModuleId || '');
        const hasModule = Boolean(effectiveQaResourceMenuRef?.segments?.length) || Boolean(String(effectiveQaModuleId || '').trim());
        const hasDescription = hasRichTextContent(description);
        const hasRequiredFields = Boolean(
            title.trim()
            && hasDescription
            && String(status || '').trim()
            && String(priority || '').trim()
            && String(severity || '').trim()
            && assignedTo
            && productLineIds.length > 0
            && hasModule
            && String(productModule || '').trim()
        );
        if (!hasRequiredFields) {
            setSaveAttempted(true);
            return;
        }
        setSaving(true);
        try {
            const payload: any = {
                title: title.trim(),
                description,
                status,
                priority,
                severity,
                category: 'Issue',
                assignedTo: assignedTo ? String(assignedTo) : undefined,
                dueDate: dueDate || undefined,
                productLineId: productLineIds.length > 0 ? productLineIds[0] : undefined,
                qaModuleId: effectiveQaResourceMenuRef ? undefined : (effectiveQaModuleId || undefined),
                qaResourceMenuRef: effectiveQaResourceMenuRef || undefined,
                iterationId: iterationId || undefined,
                productRequirementId: productRequirementId || undefined,
                productModule: productModule || undefined,
                attachments,
            };
            if (mode === 'edit' && task) {
                await api.updateRDTask({ ...payload, id: task.id });
            } else {
                await api.createRDTask(payload);
            }
            onSaved();
            onClose();
            setSaveAttempted(false);
        } catch (err) {
            console.error('Failed to save defect:', err);
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async () => {
        if (!task?.id) return;
        setDeleting(true);
        try {
            await api.deleteRDTask(task.id);
            onSaved();
            onClose();
        } catch (err) {
            console.error('Failed to delete defect:', err);
        } finally {
            setDeleting(false);
            setShowDeleteConfirm(false);
        }
    };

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

    const hasUnsavedChanges = !readOnlyInEditMode && currentSnapshot !== baselineSnapshot;

    const handleAttemptClose = () => {
        if (saving || deleting) return;
        if (hasUnsavedChanges) {
            setShowUnsavedConfirm(true);
            return;
        }
        onClose();
    };

    if (!isOpen) return null;

    const attachmentLabels = {
        title: t('qa.defects.fieldAttachments'),
        uploading: t('qa.defects.attachmentUploading'),
        addFile: t('qa.defects.attachmentAddFile'),
        supportPaste: t('qa.defects.attachmentSupportPaste'),
        newFile: t('qa.defects.attachmentNewFile'),
        noAttachments: t('qa.defects.attachmentNoFiles'),
        preview: t('qa.defects.attachmentPreview'),
        download: t('qa.defects.attachmentDownload'),
        remove: t('qa.defects.attachmentRemove'),
    };

    const productLineName = productLineIds.map(id => resolvedProductLines.find(pl => pl.id === id)?.name).filter(Boolean).join(', ');
    const effectiveQaResourceMenuRef = qaResourceMenuRef || taskResourceMenuRef || null;
    const effectiveQaModuleId = qaModuleIds.length > 0
        ? qaModuleIds[0]
        : (task?.qaModuleId || '');
    const hasModule = Boolean(effectiveQaResourceMenuRef?.segments?.length) || Boolean(String(effectiveQaModuleId || '').trim());
    const hasDescription = hasRichTextContent(description);
    const hasRequiredFields = Boolean(
        title.trim()
        && hasDescription
        && String(status || '').trim()
        && String(priority || '').trim()
        && String(severity || '').trim()
        && assignedTo
        && productLineIds.length > 0
        && hasModule
        && String(productModule || '').trim()
    );

    const drawer = (
        <>
            <StandardDrawer
                isOpen={isOpen}
                onClose={handleAttemptClose}
                title={mode === 'edit' ? (String(task?.title || '').trim() || t('qa.defects.editTitle')) : t('qa.defects.createTitle')}
                subtitle={mode === 'edit' && task
                    ? `${task.taskNo ? `BUG-${task.taskNo}` : ''}${productLineName ? ` · ${productLineName}` : ''}${selectedModulePaths ? ` / ${selectedModulePaths}` : ''}`
                    : undefined}
                widthClass="w-full md:w-[72vw] md:min-w-[820px]"
                headerIcon={<div className="bg-white/20 p-2 rounded-lg"><Bug size={22} className="text-white" /></div>}
                headerActions={(
                    <div className="flex items-center gap-2">
                            {mode === 'edit' && task && readOnlyInEditMode && (
                                <button
                                    type="button"
                                    onClick={() => setIsEditing(true)}
                                    className="flex items-center gap-2 px-4 py-2 bg-white/10 hover:bg-white/20 text-white border border-white/30 rounded-lg transition-colors text-sm font-medium shadow-sm"
                                >
                                    {t('common.edit')}
                                </button>
                            )}
                            {mode === 'edit' && task && (
                                <button
                                    type="button"
                                    onClick={handleCopyLink}
                                    className="flex items-center gap-2 px-4 py-2 bg-white/10 hover:bg-white/20 text-white border border-white/30 rounded-lg transition-colors text-sm font-medium shadow-sm"
                                    title={t('qa.defects.copyLink')}
                                >
                                    {linkCopied ? <Check size={14} /> : <Copy size={14} />}
                                    {linkCopied ? t('qa.defects.linkCopied') : t('qa.defects.copyLink')}
                                </button>
                            )}
                            {mode === 'edit' && task && (
                                <div className="relative" ref={moreActionsRef}>
                                    <button
                                        type="button"
                                        onClick={() => setIsMoreActionsOpen(!isMoreActionsOpen)}
                                        className="p-2 text-white hover:bg-white/20 rounded-full transition-colors"
                                    >
                                        <MoreVertical size={20} />
                                    </button>
                                    {isMoreActionsOpen && (
                                        <div className="absolute right-0 mt-2 w-44 bg-white rounded-lg shadow-xl border border-gray-200 py-1 z-10">
                                            <button
                                                type="button"
                                                onClick={() => { setIsMoreActionsOpen(false); setShowDeleteConfirm(true); }}
                                                className="w-full text-left px-3 py-2 text-sm text-red-600 hover:bg-red-50 flex items-center gap-2"
                                            >
                                                <Trash2 size={14} />
                                                {t('qa.defects.delete')}
                                            </button>
                                        </div>
                                    )}
                                </div>
                            )}
                    </div>
                )}
                headerTabItems={mode === 'edit' ? [
                    {
                        id: 'basic',
                        label: tt('qa.defects.tabBasicInfo', 'Basic Info'),
                        icon: <Info size={16} />,
                        isActive: activeTab === 'basic',
                        onClick: () => setActiveTab('basic')
                    },
                    {
                        id: 'followups',
                        label: tt('qa.defects.tabFollowUps', 'Follow-ups'),
                        icon: <MessageSquare size={16} />,
                        badge: followUps.length > 0 ? followUps.length : undefined,
                        isActive: activeTab === 'followups',
                        onClick: () => setActiveTab('followups')
                    }
                ] : undefined}
                footer={(
                    <div className="flex items-center justify-between gap-3 px-6 py-4 border-t border-gray-100 bg-gray-50 shrink-0">
                        <div>
                            {mode === 'edit' && task && (
                                <button
                                    type="button"
                                    onClick={() => setShowDeleteConfirm(true)}
                                    className="flex items-center gap-2 px-4 py-2 border border-red-200 text-red-600 rounded-lg hover:bg-red-50 transition-colors text-sm font-medium"
                                >
                                    <Trash2 size={16} />
                                    {t('qa.defects.delete')}
                                </button>
                            )}
                        </div>
                        <div className="flex items-center gap-3">
                            <button
                                onClick={handleAttemptClose}
                                className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
                            >
                                {t('qa.defects.cancel')}
                            </button>
                            {!readOnlyInEditMode && (
                                <button
                                    onClick={handleSave}
                                    disabled={loadingDetail || saving || !hasRequiredFields}
                                    className="inline-flex items-center gap-2 px-6 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors shadow-sm"
                                >
                                    {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={16} />}
                                    {t('qa.defects.save')}
                                </button>
                            )}
                        </div>
                    </div>
                )}
            >

                {/* Body */}
                {(activeTab === 'basic' || mode === 'create') ? (
                    <div className="flex-1 overflow-y-auto bg-gray-50/50">
                        {mode === 'edit' && loadingDetail && !task ? (
                            <div className="h-64 flex items-center justify-center text-gray-500">
                                <Loader2 size={20} className="animate-spin mr-2" />
                                <span>{t('common.loadingGeneric')}</span>
                            </div>
                        ) : (
                            <>
                        {/* Basic Info Card */}
                        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm mb-4">
                            <h3 className={cardTitleClass}>
                                <span className={cardTitleIconClass}>
                                    <Info size={14} />
                                </span>
                                <span>{tt('qa.defects.tabBasicInfo', 'Basic Info')}</span>
                            </h3>
                        <div className="col-span-2">
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                                {t('qa.defects.fieldTitle')} <span className="text-red-500">*</span>
                            </label>
                            <input
                                type="text"
                                value={title}
                                onChange={e => setTitle(e.target.value)}
                                readOnly={readOnlyInEditMode}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                placeholder={t('qa.defects.fieldTitlePlaceholder')}
                            />
                        </div>

                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                                {t('qa.defects.fieldDescription')} <span className="text-red-500">*</span>
                            </label>
                            {readOnlyInEditMode ? (
                                <div
                                    className="border border-gray-200 bg-gray-50 rounded-lg p-3 text-sm text-gray-700 whitespace-pre-wrap break-words min-h-[220px]"
                                    dangerouslySetInnerHTML={{ __html: description || '<span class="text-gray-400">-</span>' }}
                                />
                            ) : (
                                <div className="border border-gray-300 rounded-lg overflow-hidden">
                                    {/* key: RichTextEditor only syncs non-empty value into an empty editor; remount when defect changes while drawer stays open */}
                                    <RichTextEditor
                                        key={mode === 'edit' && task?.id ? `qa-defect-desc-${task.id}-${String(task.updatedAt || '')}-${readOnlyInEditMode ? 'ro' : 'rw'}` : 'qa-defect-desc-new'}
                                        value={description}
                                        onChange={(val) => { if (!readOnlyInEditMode) setDescription(val); }}
                                        placeholder={t('qa.defects.fieldDescriptionPlaceholder')}
                                        className="[&_[contenteditable='true']]:min-h-[220px]"
                                        readOnly={readOnlyInEditMode}
                                    />
                                </div>
                            )}
                        </div>
                        </div>

                        {/* Status & Priority Card */}
                        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm mb-4">
                            <h3 className={cardTitleClass}>
                                <span className={cardTitleIconClass}>
                                    <ListChecks size={14} />
                                </span>
                                <span>{tt('qa.defects.drawer.section.statusPriority', 'Status & Priority')}</span>
                            </h3>
                        <div className="grid grid-cols-2 gap-4">
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">
                                    {t('qa.defects.fieldStatus')} <span className="text-red-500">*</span>
                                </label>
                                <StandardCombox
                                    options={statusSelectOptions}
                                    value={status}
                                    onChange={(value) => setStatus(String(value || 'New'))}
                                    disabled={readOnlyInEditMode}
                                    className="w-full"
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">
                                    {t('qa.defects.fieldPriority')} <span className="text-red-500">*</span>
                                </label>
                                <StandardCombox
                                    options={prioritySelectOptions}
                                    value={priority}
                                    onChange={(value) => setPriority(String(value || 'Medium'))}
                                    disabled={readOnlyInEditMode}
                                    className="w-full"
                                />
                            </div>
                        </div>
                        </div>

                        {/* Severity & Assignee Card */}
                        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm mb-4">
                            <h3 className={cardTitleClass}>
                                <span className={cardTitleIconClass}>
                                    <ListChecks size={14} />
                                </span>
                                <span>{tt('qa.defects.drawer.section.severityAssignee', 'Severity & Assignee')}</span>
                            </h3>
                        <div className="grid grid-cols-2 gap-4">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">
                                    {t('qa.defects.fieldSeverity')} <span className="text-red-500">*</span>
                                </label>
                                <StandardCombox
                                    options={severitySelectOptions}
                                    value={severity}
                                    onChange={(value) => setSeverity(String(value || 'Normal'))}
                                    disabled={readOnlyInEditMode}
                                    className="w-full"
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">
                                    {t('qa.defects.fieldAssignee')} <span className="text-red-500">*</span>
                                </label>
                                <MemberSingleSelect
                                    members={members}
                                    selectedId={assignedTo}
                                    onChange={(id) => { if (!readOnlyInEditMode) setAssignedTo(id); }}
                                    placeholder={t('qa.defects.fieldAssigneePlaceholder')}
                                    allowClear
                                    disabled={readOnlyInEditMode}
                                />
                            </div>
                        </div>
                        </div>

                        {/* Product Line & Module Card */}
                        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm mb-4">
                        <h3 className={cardTitleClass}>
                            <span className={cardTitleIconClass}>
                                <Link2 size={14} />
                            </span>
                            <span>{tt('qa.defects.drawer.section.productModule', 'Product Line & Module')}</span>
                        </h3>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                                {t('qa.defects.fieldProductLine')} <span className="text-red-500">*</span>
                            </label>
                            <StandardCombox
                                options={productLineSelectOptions}
                                mode="multi"
                                value={productLineIds}
                                onChange={(ids) => {
                                    const next = Array.isArray(ids) ? ids.map(String) : [];
                                    setProductLineIds(next);
                                    setQaModuleIds([]);
                                    setQaResourceMenuRef(null);
                                }}
                                placeholder={t('qa.defects.selectProductLine')}
                                disabled={readOnlyInEditMode}
                            />
                        </div>
                        <div className="mt-4">
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                                {t('qa.defects.fieldModule')} <span className="text-red-500">*</span>
                            </label>
                            <div className={readOnlyInEditMode ? 'hidden' : 'block'}>
                                <ResourceMenuCascadeSelect
                                    productLineId={productLineIds[0] || null}
                                    value={qaResourceMenuRef || taskResourceMenuRef}
                                    onChange={(ref) => {
                                        setQaResourceMenuRef(ref);
                                        setQaModuleIds(ref ? [] : qaModuleIds);
                                    }}
                                    disabled={productLineIds.length === 0}
                                    t={t}
                                />
                            </div>
                            {readOnlyInEditMode ? (
                                <div className="w-full px-3 py-2 border border-gray-200 bg-gray-50 rounded-lg text-sm text-gray-700 min-h-[38px]">
                                    {mode === 'edit' && loadingDetail && !task ? (t('common.loadingGeneric') || 'Loading...') : (selectedModulePaths || '—')}
                                </div>
                            ) : null}
                        </div>
                        </div>

                        {/* Iteration & Tech Stack & Due Date Card */}
                        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm mb-4">
                            <h3 className={cardTitleClass}>
                                <span className={cardTitleIconClass}>
                                    <ListChecks size={14} />
                                </span>
                                <span>{tt('qa.defects.drawer.section.iterationTechDueDate', 'Iteration, Tech Stack & Due Date')}</span>
                            </h3>
                        <div className="grid grid-cols-3 gap-4">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.defects.fieldIteration')}</label>
                                <StandardCombox
                                    options={iterationSelectOptions}
                                    value={iterationId}
                                    onChange={(value) => setIterationId(String(value || ''))}
                                    disabled={readOnlyInEditMode}
                                    className="w-full"
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">
                                    {t('qa.defects.fieldTechStack')} <span className="text-red-500">*</span>
                                </label>
                                <StandardCombox
                                    options={techStackSelectOptions}
                                    value={productModule}
                                    onChange={(value) => setProductModule(String(value || ''))}
                                    disabled={readOnlyInEditMode}
                                    className="w-full"
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.defects.fieldDueDate')}</label>
                                <DatePicker
                                    value={dueDate}
                                    onChange={(value) => { if (!readOnlyInEditMode) setDueDate(value); }}
                                    disabled={readOnlyInEditMode}
                                />
                            </div>
                        </div>
                        </div>

                        {/* Requirement Card */}
                        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm mb-4">
                            <h3 className={cardTitleClass}>
                                <span className={cardTitleIconClass}>
                                    <Link2 size={14} />
                                </span>
                                <span>{tt('qa.defects.fieldRequirement', 'Requirement')}</span>
                            </h3>
                        <div>
                            <StandardCombox
                                options={requirementSelectOptions}
                                value={productRequirementId}
                                onChange={(value) => setProductRequirementId(String(value || ''))}
                                disabled={readOnlyInEditMode}
                                className="w-full"
                            />
                        </div>
                        </div>

                        {/* Attachments Card */}
                        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm mb-4">
                        <h3 className={cardTitleClass}>
                            <span className={cardTitleIconClass}>
                                <Paperclip size={14} />
                            </span>
                            <span>{tt('qa.defects.drawer.section.attachments', 'Attachments')}</span>
                        </h3>
                        <div>
                            {saveAttempted && !hasRequiredFields ? (
                                <p className="text-xs text-red-600 mb-3">
                                    {t('qa.defects.requiredFieldsHint')}
                                </p>
                            ) : null}
                            <AttachmentManager
                                attachments={attachments}
                                onAttachmentsChange={(next) => { if (!readOnlyInEditMode) setAttachments(next); }}
                                uploadFolder="defect-attachments"
                                labels={attachmentLabels}
                                readOnly={readOnlyInEditMode}
                            />
                        </div>
                        </div>

                        {/* Creator metadata intentionally hidden in both readonly and edit modes per QA detail UX requirements. */}
                            </>
                        )}
                    </div>
                ) : (
                    <div className="flex-1 overflow-y-auto px-6 py-5">
                        <RDTaskFollowUpList
                            followUps={followUps}
                            loading={loadingFollowUps}
                            currentUserId={user?.id}
                            currentUserRole={user?.role}
                            onEdit={(fu) => { setEditingFollowUp(fu); setIsFollowUpDrawerOpen(true); }}
                            onDelete={handleDeleteFollowUp}
                            onAdd={() => { setEditingFollowUp(null); setIsFollowUpDrawerOpen(true); }}
                            t={t}
                            showAddButton
                        />
                    </div>
                )}
            </StandardDrawer>

            <ConfirmDialog
                isOpen={showUnsavedConfirm}
                title={t('qa.defects.unsavedConfirmTitle')}
                message={t('qa.defects.unsavedConfirmMessage')}
                confirmText={t('qa.defects.unsavedConfirmClose')}
                cancelText={t('qa.defects.cancel')}
                onConfirm={() => {
                    setShowUnsavedConfirm(false);
                    onClose();
                }}
                onCancel={() => setShowUnsavedConfirm(false)}
                variant="warning"
            />

            <ConfirmDialog
                isOpen={showDeleteConfirm}
                title={t('qa.defects.deleteConfirmTitle')}
                message={t('qa.defects.deleteConfirmMessage')}
                confirmText={t('qa.defects.delete')}
                cancelText={t('qa.defects.cancel')}
                onConfirm={handleDelete}
                onCancel={() => setShowDeleteConfirm(false)}
                variant="danger"
            />

            {mode === 'edit' && task && (
                <RDTaskFollowUpDrawer
                    isOpen={isFollowUpDrawerOpen}
                    onClose={() => { setIsFollowUpDrawerOpen(false); setEditingFollowUp(null); }}
                    task={task as RDTask}
                    followUp={editingFollowUp}
                    onSave={handleSaveFollowUp}
                />
            )}
        </>
    );

    return drawer;
};

export default QADefectDrawer;
