
import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
    Ticket,
    Customer,
    CustomerStatus,
    SalesMember,
    TicketComment,
    TicketAttachment,
    RDTask,
    ProductLine,
    Project,
    isVisibleProject
} from '../../types';
import { useLanguage } from '../../contexts/useLanguage';
import { useAuth } from '../../contexts/useAuth';
import { useNotification } from '../../contexts/useNotification';
import { X, Trash2, ChevronDown, MessageSquare, FileText, Paperclip, Tag, Edit, ListTodo, User, ChevronRight, Plus, ArrowLeft, FolderKanban, Search, Check, Building2, AlertTriangle, Eye, Users, Send, CheckCircle } from 'lucide-react';
import CustomerSelect from '../uicontrols/CustomerSelect';
import ComboBox from '../uicontrols/ComboBox';
import MemberSingleSelect from '../uicontrols/MemberSingleSelect';
import MemberMultiSelect from '../uicontrols/MemberMultiSelect';
import RichTextEditor from '../uicontrols/RichTextEditor';
import AttachmentManager, { AttachmentManagerHandle } from '../uicontrols/AttachmentManager';
import TicketProgressDrawer from './TicketProgressDrawer';
import { api } from '../../services/api';
import { useDialog } from '../../hooks/useDialog';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import { getPrivateAvatarProxyUrl } from '../../utils/avatar';
import { LOGGED_IN_USER_ROLE_NAME } from '../../constants/permissions';
import {
    buildPrefixedRdTaskTitle,
    mapTicketCategoryToRdTaskCategory,
    pickFirstNumericQaAutomationWatcher,
    pickNumericMemberId,
    resolveDefaultRdAssigneeFromRoadmap,
    selectRoadmapForProductLine
} from '../rdproject/RDTaskDrawer.constants';
import TraceabilityPanel from '../uicontrols/TraceabilityPanel';
import StandardDrawer from '../uicontrols/StandardDrawer';

interface TicketDrawerProps {
    ticket: Ticket | null;
    customers: Customer[];
    members: SalesMember[];
    onClose: () => void;
    onSave: (ticket: Partial<Ticket>) => void;
    onDelete?: (id: string) => void;
    productLines: ProductLine[];
    initialTab?: 'details' | 'progress' | 'attachments' | 'linkedTasks' | 'trace';
    autoOpenProgress?: boolean;
    mode?: 'drawer' | 'page';
    onBack?: () => void;
}

const TicketDrawer: React.FC<TicketDrawerProps> = ({
    ticket,
    customers,
    members,
    productLines,
    onClose,
    onSave,
    onDelete,
    initialTab = 'details',
    autoOpenProgress = false,
    mode = 'drawer',
    onBack
}) => {
    const { t } = useLanguage();
    const { user } = useAuth();
    const { showNotification } = useNotification();
    const navigate = useNavigate();
    const { dialogConfig, showError, showWarning, showDialog, closeDialog } = useDialog();
    const [searchParams, setSearchParams] = useSearchParams();
    const [formData, setFormData] = useState<Partial<Ticket>>({
        customerId: '',
        title: '',
        description: '',
        status: 'Open',
        priority: 'Medium',
        category: '',
        affectRange: [],
        assignedTo: '',
        createdBy: user?.id
    });
    const [pauseReason, setPauseReason] = useState('');

    const urlTab = searchParams.get('ticketTab') as 'details' | 'progress' | 'attachments' | 'linkedTasks' | 'trace' | null;
    const activeTab = urlTab || initialTab;

    const setActiveTab = (tab: 'details' | 'progress' | 'attachments' | 'linkedTasks' | 'trace') => {
        setSearchParams(prev => {
            const newParams = new URLSearchParams(prev);
            newParams.set('ticketTab', tab);
            return newParams;
        }, { replace: true });
    };

    // Progress drawer state
    const [isProgressDrawerOpen, setIsProgressDrawerOpen] = useState(autoOpenProgress);

    // Progress tab state
    const [comments, setComments] = useState<TicketComment[]>([]);
    const [loadingComments, setLoadingComments] = useState(false);
    const [editingComment, setEditingComment] = useState<TicketComment | undefined>(undefined);

    // Attachments state
    const [attachments, setAttachments] = useState<TicketAttachment[]>([]);
    const [loadingAttachments, setLoadingAttachments] = useState(false);

    // Linked R&D Tasks state
    const [linkedTasks, setLinkedTasks] = useState<RDTask[]>([]);
    const [loadingTasks, setLoadingTasks] = useState(false);
    const [previewFile, setPreviewFile] = useState<{ url: string; name: string; type: string } | null>(null);
    const [isUploading, setIsUploading] = useState(false);
    const isPageMode = mode === 'page';
    const [isDetailDrawerOpen, setIsDetailDrawerOpen] = useState(() => isPageMode && !ticket);
    const attachmentManagerRef = useRef<AttachmentManagerHandle>(null);
    const [isAffectRangeOpen, setIsAffectRangeOpen] = useState(false);
    const [affectRangeSearch, setAffectRangeSearch] = useState('');
    const affectRangeRef = useRef<HTMLDivElement>(null);
    const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
    const [deleteConfirmInput, setDeleteConfirmInput] = useState('');
    const [isCreatingGroup, setIsCreatingGroup] = useState(false);
    const [feishuGroup, setFeishuGroup] = useState<any>(null);
    const [isSendingCard, setIsSendingCard] = useState(false);
    const [isRecreateFeishuGroupConfirmOpen, setIsRecreateFeishuGroupConfirmOpen] = useState(false);
    const [watcherIds, setWatcherIds] = useState<(string | number)[]>([]);
    const [createModeCustomers, setCreateModeCustomers] = useState<Customer[]>([]);
    const [createModeMembers, setCreateModeMembers] = useState<SalesMember[]>([]);
    const [customerSalesProjects, setCustomerSalesProjects] = useState<Project[]>([]);
    const [loadingCustomerProjects, setLoadingCustomerProjects] = useState(false);

    // Customer search for CustomerSelect
    const [customerSearchResults, setCustomerSearchResults] = useState<Customer[] | null>(null);
    const [isSearchingCustomers, setIsSearchingCustomers] = useState(false);
    const customerSearchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    // AffectRange dropdown search state
    const [affectRangeSearchResults, setAffectRangeSearchResults] = useState<Customer[] | null>(null);
    const [isSearchingAffectRange, setIsSearchingAffectRange] = useState(false);
    const affectRangeSearchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const searchCustomersFn = useCallback(async (search: string): Promise<Customer[]> => {
        const res = await api.getCustomers({ search, limit: 50, page: 1 });
        const rows = Array.isArray((res as any)?.data) ? (res as any).data : [];
        return rows.map((c: any) => ({
            id: String(c.id),
            companyName: c.companyName || c.shortName || '-',
            shortName: c.shortName || c.companyName || '-',
            logo: c.logo,
            industry: c.industry || '',
            status: c.status || CustomerStatus.Active,
            addresses: c.addresses || [],
            website: c.website || '',
            contacts: c.contacts || [],
            interactions: c.interactions || [],
            followingSalesMember: c.followingSalesMember || '',
            tags: c.tags || []
        }));
    }, []);

    /** Per-ticket, per-tab: fetch comments/attachments/linked tasks only when that tab is opened. */
    const tabDataFetchedRef = useRef<{ ticketId: string; tabs: Set<string> } | null>(null);

    const displayCustomers = useMemo(() => {
        const seen = new Set<string>();
        const out: Customer[] = [];
        for (const c of [...customers, ...createModeCustomers]) {
            const id = String(c.id);
            if (seen.has(id)) continue;
            seen.add(id);
            out.push(c);
        }
        return out;
    }, [customers, createModeCustomers]);

    const salesProjectComboOptions = useMemo(() => {
        const noneLabel = t('ticket.form.salesProjectNone');
        return [
            { value: '', label: noneLabel },
            ...customerSalesProjects.map((p) => ({
                value: String(p.id),
                label: p.name || String(p.id)
            }))
        ];
    }, [customerSalesProjects, t]);

    const displayMembers = useMemo(() => {
        const seen = new Set<string>();
        const out: SalesMember[] = [];
        for (const m of [...members, ...createModeMembers]) {
            const id = String(m.id);
            if (seen.has(id)) continue;
            seen.add(id);
            out.push(m);
        }
        return out;
    }, [members, createModeMembers]);

    useEffect(() => {
        if (ticket) {
            setCreateModeCustomers([]);
            setCreateModeMembers([]);
            return;
        }
        let cancelled = false;
        (async () => {
            try {
                const [custRes, simpleMembers] = await Promise.all([
                    api.getCustomers({ limit: 50, page: 1, search: '' }),
                    api.getMemberSimpleDirectory()
                ]);
                if (cancelled) return;
                const rows = Array.isArray((custRes as any)?.data) ? (custRes as any).data : [];
                setCreateModeCustomers(
                    rows.map((c: any) => ({
                        id: String(c.id),
                        companyName: c.companyName || c.shortName || '-',
                        shortName: c.shortName || c.companyName || '-',
                        logo: c.logo,
                        industry: c.industry || '',
                        status: c.status || CustomerStatus.Active,
                        addresses: c.addresses || [],
                        website: c.website || '',
                        contacts: c.contacts || [],
                        interactions: c.interactions || [],
                        followingSalesMember: c.followingSalesMember || '',
                        tags: c.tags || []
                    }))
                );
                const sm = Array.isArray(simpleMembers) ? simpleMembers : [];
                setCreateModeMembers(
                    sm.map((m: any) => ({
                        id: String(m.id),
                        name: m.name || '-',
                        email: '',
                        role: LOGGED_IN_USER_ROLE_NAME,
                        roles: [LOGGED_IN_USER_ROLE_NAME],
                        activeClients: 0,
                        totalRevenue: 0,
                        avatarUrl: m.avatarUrl || undefined,
                        roleTitle: undefined,
                        teamName: m.team || undefined
                    }))
                );
            } catch (e) {
                console.error('Failed to load create-ticket reference data:', e);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [ticket]);

    useEffect(() => {
        const cid = String(formData.customerId || '').trim();
        if (!cid) {
            setCustomerSalesProjects([]);
            setLoadingCustomerProjects(false);
            setFormData((prev) => (prev.projectId ? { ...prev, projectId: undefined } : prev));
            return;
        }
        let cancelled = false;
        setLoadingCustomerProjects(true);
        (async () => {
            try {
                const list = await api.getProjectsByCustomer(cid);
                if (cancelled) return;
                const arr = Array.isArray(list) ? list : [];
                const visible = arr.filter((p) => isVisibleProject(p));
                const sorted = [...visible].sort((a, b) => {
                    const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
                    const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
                    return tb - ta;
                });
                setCustomerSalesProjects(sorted);
                setFormData((prev) => {
                    if (String(prev.customerId || '').trim() !== cid) return prev;
                    const valid = new Set(sorted.map((p) => String(p.id)));
                    const cur = prev.projectId ? String(prev.projectId) : '';
                    if (cur && valid.has(cur)) return prev;
                    const next =
                        sorted.length === 0 ? undefined : String(sorted[0].id);
                    return { ...prev, projectId: next };
                });
            } catch (e) {
                console.error('Failed to load sales projects for ticket customer', e);
                if (!cancelled) setCustomerSalesProjects([]);
            } finally {
                if (!cancelled) setLoadingCustomerProjects(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [formData.customerId]);

    // productLines provided via props

    // Only sync form from ticket when opening a different ticket (or first open). Avoid resetting
    // while user is editing (e.g. uploading image placeholder) when parent re-renders with new ticket ref.
    const lastSyncedTicketIdRef = useRef<string | null>(null);

    useEffect(() => {
        const ticketId = ticket?.id ? String(ticket.id) : null;
        const prevId = lastSyncedTicketIdRef.current;
        const willSync = ticketId !== prevId;
        if (willSync) {
            lastSyncedTicketIdRef.current = ticketId;
            if (ticket) {
                setFormData({
                    customerId: ticket.customerId,
                    title: ticket.title,
                    description: ticket.description || '',
                    status: ticket.status,
                    priority: ticket.priority,
                    category: ticket.category || '',
                    affectRange: ticket.affectRange || [ticket.customerId],
                    assignedTo: ticket.assignedTo || '',
                    createdBy: ticket.createdBy,
                    projectId: ticket.projectId || undefined
                });
                setPauseReason('');
                setWatcherIds(ticket.watcherIds || []);
                tabDataFetchedRef.current = null;
            } else {
                setFormData({
                    customerId: '',
                    title: '',
                    description: '',
                    status: 'Open',
                    priority: 'Medium',
                    category: '',
                    affectRange: [],
                    assignedTo: '',
                    createdBy: user?.id,
                    projectId: undefined
                });
                setComments([]);
                setAttachments([]);
                setLinkedTasks([]);
                setWatcherIds([]);
                setFeishuGroup(null);
                tabDataFetchedRef.current = null;
            }
        }
    }, [ticket, user?.id]);

    // 加载飞书群组信息
    const loadFeishuGroup = async () => {
        if (!ticket?.id) return;
        try {
            const group = await api.getFeishuGroup(ticket.id);
            setFeishuGroup(group);
        } catch (error) {
            // 没有飞书群组是正常情况，不报错
            setFeishuGroup(null);
        }
    };

    // 加载关注人（拉群/再次拉群时需要；若接口未返回 watcherIds 则由此补全）
    const loadWatchers = async () => {
        if (!ticket?.id) return;
        try {
            const list = await api.getTicketWatchers(ticket.id);
            const ids = (list || []).map((w: { userId?: string }) => String(w.userId ?? '')).filter(Boolean);
            if (ids.length > 0) setWatcherIds(ids);
        } catch {
            // 忽略错误，沿用 ticket.watcherIds
        }
    };

    useEffect(() => {
        if (isPageMode && !ticket) {
            setIsDetailDrawerOpen(true);
        }
    }, [isPageMode, ticket]);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (affectRangeRef.current && !affectRangeRef.current.contains(event.target as Node)) {
                setIsAffectRangeOpen(false);
            }
        };
        if (isAffectRangeOpen) {
            document.addEventListener('mousedown', handleClickOutside);
        }
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, [isAffectRangeOpen]);

    // Fetch customers from backend when affectRangeSearch changes
    useEffect(() => {
        if (!affectRangeSearch.trim()) {
            setAffectRangeSearchResults(null);
            setIsSearchingAffectRange(false);
            return;
        }
        setIsSearchingAffectRange(true);
        if (affectRangeSearchTimeoutRef.current) clearTimeout(affectRangeSearchTimeoutRef.current);
        affectRangeSearchTimeoutRef.current = setTimeout(async () => {
            try {
                const res = await api.getCustomers({ search: affectRangeSearch.trim(), limit: 50, page: 1 });
                const rows = Array.isArray((res as any)?.data) ? (res as any).data : [];
                const mapped = rows.map((c: any) => ({
                    id: String(c.id),
                    companyName: c.companyName || c.shortName || '-',
                    shortName: c.shortName || c.companyName || '-',
                    logo: c.logo,
                    industry: c.industry || '',
                    status: c.status || CustomerStatus.Active,
                    addresses: c.addresses || [],
                    website: c.website || '',
                    contacts: c.contacts || [],
                    interactions: c.interactions || [],
                    followingSalesMember: c.followingSalesMember || '',
                    tags: c.tags || []
                }));
                setAffectRangeSearchResults(mapped);
            } catch {
                setAffectRangeSearchResults([]);
            } finally {
                setIsSearchingAffectRange(false);
            }
        }, 300);
        return () => {
            if (affectRangeSearchTimeoutRef.current) clearTimeout(affectRangeSearchTimeoutRef.current);
        };
    }, [affectRangeSearch]);

    const loadComments = async () => {
        if (!ticket?.id) return;
        try {
            setLoadingComments(true);
            const fetchedComments = await api.getTicketComments(ticket.id);
            setComments(fetchedComments);
        } catch (error) {
            console.error('Error loading comments:', error);
        } finally {
            setLoadingComments(false);
        }
    };


    const loadAttachments = async () => {
        if (!ticket?.id) return;
        try {
            setLoadingAttachments(true);
            const fetchedAttachments = await api.getTicketAttachments(ticket.id);
            setAttachments(fetchedAttachments);
        } catch (error) {
            console.error('Error loading attachments:', error);
        } finally {
            setLoadingAttachments(false);
        }
    };

    const loadLinkedTasks = async () => {
        if (!ticket?.id) return;
        try {
            setLoadingTasks(true);
            // Use the optimized endpoint that leverages denormalized linked_task_ids
            const tasks = await api.getTicketLinkedTasks(ticket.id);
            setLinkedTasks(tasks);
        } catch (error) {
            console.error('Error loading linked tasks:', error);
        } finally {
            setLoadingTasks(false);
        }
    };

    useEffect(() => {
        if (!ticket?.id) {
            tabDataFetchedRef.current = null;
            return;
        }
        const tid = String(ticket.id);
        if (!tabDataFetchedRef.current || tabDataFetchedRef.current.ticketId !== tid) {
            tabDataFetchedRef.current = { ticketId: tid, tabs: new Set() };
        }
        const { tabs } = tabDataFetchedRef.current;
        const tabKey = activeTab || 'details';

        if (tabKey === 'progress' && !tabs.has('progress')) {
            tabs.add('progress');
            void loadComments();
        }
        if (tabKey === 'attachments' && !tabs.has('attachments')) {
            tabs.add('attachments');
            void loadAttachments();
        }
        if (tabKey === 'linkedTasks' && !tabs.has('linkedTasks')) {
            tabs.add('linkedTasks');
            void loadLinkedTasks();
        }
        if (tabKey === 'details' && !tabs.has('details')) {
            tabs.add('details');
            void loadFeishuGroup();
            void loadWatchers();
        }
    }, [ticket?.id, activeTab]);


    const handleTaskClick = (task: RDTask) => {
        sessionStorage.setItem('openTaskId', task.id);
        navigate(`/rdprojects/tasks/${task.id}`);
    };

    const handleCreateLinkedTask = async (productLineId: string) => {
        if (!productLineId || !ticket) return;

        if (linkedTasks.length > 0) {
            showWarning(t('ticket.linkedTasks.error.maxOneLinkedTask'));
            return;
        }

        const existingTask = linkedTasks.find(t => t.productLineId === productLineId);
        if (existingTask) {
            showWarning(t('ticket.linkedTasks.error.alreadyExistsInProductLine') || 'A task already exists for this product line');
            return;
        }

        try {
            setLoadingTasks(true);
            const priorityMap: Record<string, 'Low' | 'Medium' | 'High' | 'Critical'> = {
                'Urgent': 'Critical',
                'High': 'High',
                'Medium': 'Medium',
                'Low': 'Low'
            };

            const rdCategory = mapTicketCategoryToRdTaskCategory(ticket.category);
            const prefixedTitle = buildPrefixedRdTaskTitle(ticket.title, rdCategory);

            let normalizedAssignedTo = pickNumericMemberId(ticket.assignedTo);
            let assigneeDisplayName = normalizedAssignedTo && ticket.assignedToName ? String(ticket.assignedToName).trim() : '';
            if (!normalizedAssignedTo && rdCategory === 'Issue') {
                try {
                    const autoSettings = await api.getProdIssueAutomationSettings();
                    const qaWatcherId = pickFirstNumericQaAutomationWatcher(autoSettings.moduleWatchers);
                    if (qaWatcherId) {
                        normalizedAssignedTo = qaWatcherId;
                        assigneeDisplayName = displayMembers.find((m) => String(m.id) === qaWatcherId)?.name?.trim() || '';
                    }
                } catch (e) {
                    console.error('Failed to resolve QA automation default assignee:', e);
                }
            }
            if (!normalizedAssignedTo) {
                try {
                    const roadmaps = await api.getProductRoadmaps();
                    const roadmapForLine = selectRoadmapForProductLine(roadmaps, productLineId);
                    const fallbackId = resolveDefaultRdAssigneeFromRoadmap(rdCategory, roadmapForLine);
                    if (fallbackId) {
                        normalizedAssignedTo = fallbackId;
                        assigneeDisplayName = displayMembers.find((m) => String(m.id) === fallbackId)?.name?.trim() || '';
                    }
                } catch (e) {
                    console.error('Failed to resolve roadmap default assignee:', e);
                }
            }

            const created = await api.createRDTask({
                projectId: '',
                title: prefixedTitle,
                description: ticket.description,
                status: 'New',
                priority: priorityMap[ticket.priority] || 'Medium',
                category: rdCategory,
                assignedTo: normalizedAssignedTo || undefined,
                customerIds: [ticket.customerId],
                ticketIds: [ticket.id],
                ticketTitles: [ticket.title],
                productLineId,
                attachments: attachments.map(a => `/api/oss/proxy?key=${encodeURIComponent(a.filePath)}`)
            });

            if (!created?.id) {
                console.error('createRDTask returned no task id; linked task may be incomplete');
            }

            await loadLinkedTasks();
        } catch (error) {
            console.error('Error creating linked task:', error);
            showError(t('common.error'));
        } finally {
            setLoadingTasks(false);
        }
    };

    const handleWatcherChange = async (nextIds: (string | number)[]) => {
        if (!ticket?.id) {
            setWatcherIds(nextIds);
            return;
        }
        const currentSet = new Set(watcherIds.map(String));
        const nextSet = new Set(nextIds.map(String));
        const toAdd = [...nextSet].filter((id) => !currentSet.has(id));
        const toRemove = [...currentSet].filter((id) => !nextSet.has(id));

        setWatcherIds(nextIds);

        for (const uid of toAdd) {
            try {
                await api.addTicketWatcher(ticket.id, uid);
            } catch {
                console.error('Failed to add watcher', uid);
            }
        }
        for (const uid of toRemove) {
            try {
                await api.removeTicketWatcher(ticket.id, uid);
            } catch {
                console.error('Failed to remove watcher', uid);
            }
        }
    };

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
        const { name, value } = e.target;
        setFormData(prev => ({ ...prev, [name]: value }));
    };

    const getAffectRangeValues = (): 'ALL_CUSTOMERS' | string[] => {
        const raw = formData.affectRange;
        if (raw === 'ALL_CUSTOMERS') return 'ALL_CUSTOMERS';
        if (Array.isArray(raw)) return raw.map((id) => String(id || '').trim()).filter(Boolean);
        return [];
    };

    const setAffectRangeValues = (next: 'ALL_CUSTOMERS' | string[]) => {
        if (next === 'ALL_CUSTOMERS') {
            setFormData((prev) => ({ ...prev, affectRange: 'ALL_CUSTOMERS' }));
            return;
        }
        const normalized = Array.from(new Set((Array.isArray(next) ? next : []).map((id) => String(id || '').trim()).filter(Boolean)));
        setFormData((prev) => ({ ...prev, affectRange: normalized }));
    };

    const handleSubmit = (e?: React.FormEvent | React.MouseEvent) => {
        if (e) {
            e.preventDefault();
            e.stopPropagation();
        }
        if (!formData.customerId || !formData.title) {
            showWarning(t('ticket.validation.required'));
            return;
        }
        if (formData.status === 'Paused' && !(pauseReason || '').trim()) {
            showWarning(t('ticket.form.pauseReason') + ' ' + (t('ticket.validation.required') || 'is required'));
            return;
        }
        const savePayload: Partial<Ticket> & { pauseReason?: string } = { ...formData, attachments };
        const pid = String(savePayload.projectId || '').trim();
        if (pid) savePayload.projectId = pid;
        else delete savePayload.projectId;
        if (!ticket && watcherIds.length > 0) {
            savePayload.watcherIds = watcherIds.map(String);
        }
        if (formData.status === 'Paused' && (pauseReason || '').trim()) {
            savePayload.pauseReason = pauseReason.trim();
        }
        onSave(savePayload);
    };

    const handleDeleteClick = () => {
        if (ticket && onDelete) {
            setDeleteConfirmInput('');
            setIsDeleteConfirmOpen(true);
        }
    };

    const handleDeleteConfirm = () => {
        if (ticket && onDelete && deleteConfirmInput === ticket.title) {
            setIsDeleteConfirmOpen(false);
            setDeleteConfirmInput('');
            onDelete(ticket.id);
        }
    };

    // Feishu Group Integration
    const handleCreateFeishuGroup = async () => {
        if (!ticket?.id) return;
        setIsRecreateFeishuGroupConfirmOpen(false);
        setIsCreatingGroup(true);
        try {
            // 获取当前工单的参与者（创建人、处理人、关注人）；使用抽屉内关注人状态以支持再次拉群时带关注人
            const memberIds = [
                ticket.createdBy,
                ticket.assignedTo,
                ...(watcherIds || [])
            ].filter(Boolean).map(String);

            const result = await api.createFeishuGroup(ticket.id, memberIds);
            setFeishuGroup(result);
            showNotification(t('ticket.feishu.groupCreated') || '飞书群组创建成功', 'success');
        } catch (error: any) {
            console.error('Failed to create Feishu group:', error);
            showNotification((t('ticket.feishu.createFailed') || '创建飞书群组失败') + (error.message ? ': ' + error.message : ''), 'error');
        } finally {
            setIsCreatingGroup(false);
        }
    };

    const handleRecreateFeishuGroupClick = () => {
        if (feishuGroup) {
            setIsRecreateFeishuGroupConfirmOpen(true);
        } else {
            handleCreateFeishuGroup();
        }
    };

    // 发送卡片消息到绑定的飞书群
    const handleSendFeishuCard = async () => {
        if (!ticket?.id) return;
        
        setIsSendingCard(true);
        try {
            const result = await api.sendFeishuCard(ticket.id);
            showNotification((t('ticket.feishu.cardSent') || '卡片消息发送成功') + (result?.groupName ? ` (${result.groupName})` : ''), 'success');
        } catch (error: any) {
            console.error('Failed to send Feishu card:', error);
            showNotification((t('ticket.feishu.cardFailed') || '发送卡片消息失败') + (error.message ? ': ' + error.message : ''), 'error');
        } finally {
            setIsSendingCard(false);
        }
    };

    const formatDate = (dateString: string) => {
        try {
            const date = new Date(dateString);
            const now = new Date();
            const diffMs = now.getTime() - date.getTime();
            const diffMins = Math.floor(diffMs / 60000);
            const diffHours = Math.floor(diffMs / 3600000);
            const diffDays = Math.floor(diffMs / 86400000);

            if (diffMins < 1) return t('common.justNow');
            if (diffMins < 60) return `${diffMins} ${t('common.minutesAgo')}`;
            if (diffHours < 24) return `${diffHours} ${t('common.hoursAgo')}`;
            if (diffDays < 7) return `${diffDays} ${t('common.daysAgo')}`;
            return date.toLocaleDateString();
        } catch {
            return dateString;
        }
    };

    const getSlaSummary = (activeTicket: Ticket | null) => {
        if (!activeTicket) return null;
        const due = activeTicket.resolutionDueAt || activeTicket.firstResponseDueAt;
        if (!due) return null;
        const dueMs = new Date(due).getTime();
        if (Number.isNaN(dueMs)) return null;

        const diffMs = dueMs - Date.now();
        const diffHours = Math.ceil(diffMs / (1000 * 60 * 60));
        if (activeTicket.status === 'Closed' || activeTicket.status === 'Resolved') {
            return { label: t('ticket.sla.state.closed'), color: 'bg-gray-100 text-gray-700' };
        }
        if (diffMs < 0) {
            return { label: t('ticket.sla.state.breached'), color: 'bg-red-100 text-red-700' };
        }
        if (diffHours <= 24) {
            return { label: t('ticket.sla.state.atRisk'), color: 'bg-amber-100 text-amber-700' };
        }
        return { label: t('ticket.sla.state.onTrack'), color: 'bg-emerald-100 text-emerald-700' };
    };


    const handleAttachmentsChange = async (newUrls: string[]) => {
        const currentUrlMap = new Map<string, TicketAttachment>();
        attachments.forEach(a => {
            const url = `/api/oss/proxy?key=${encodeURIComponent(a.filePath)}&name=${encodeURIComponent(a.fileName)}`;
            currentUrlMap.set(url, a);
        });

        const validUrls = new Set(newUrls);

        const nextAttachments = attachments.filter(a => {
            const url = `/api/oss/proxy?key=${encodeURIComponent(a.filePath)}&name=${encodeURIComponent(a.fileName)}`;
            if (validUrls.has(url)) return true;

            // Delete removed attachment
            if (a.id && !String(a.id).startsWith('temp-')) {
                api.deleteTicketAttachment(String(a.id)).catch(console.error);
            }
            return false;
        });

        setAttachments(nextAttachments);
    };

    const handleEditComment = (comment: TicketComment) => {
        setEditingComment(comment);
        setIsProgressDrawerOpen(true);
    };

    const handleDeleteComment = (commentId: string) => {
        showDialog(
            t('confirm.delete.generic'),
            t('confirm.delete.cannotUndo'),
            'danger',
            async () => {
                try {
                    await api.deleteTicketComment(commentId);
                    loadComments();
                } catch (error) {
                    console.error('Failed to delete comment:', error);
                    showError(t('ticket.error.delete'));
                }
                closeDialog();
            },
            t('common.delete')
        );
    };

    const handleUploadSuccess = async (results: { file: File, response: any }[]) => {
        const newAttachments: TicketAttachment[] = [];

        for (const { file, response } of results) {
            if (ticket?.id) {
                try {
                    const created = await api.createTicketAttachment({
                        ticketId: ticket.id,
                        fileName: file.name,
                        filePath: response.filePath,
                        fileSize: file.size,
                        fileType: file.type
                    });
                    newAttachments.push(created);
                } catch (e) {
                    console.error(e);
                    showError(t('ticket.error.uploadFiles'));
                }
            } else {
                newAttachments.push({
                    id: response.id || `temp-${Date.now()}-${file.name}`,
                    ticketId: '',
                    fileName: file.name,
                    filePath: response.filePath,
                    fileSize: file.size,
                    fileType: file.type,
                    createdAt: new Date().toISOString()
                });
            }
        }
        setAttachments(prev => [...prev, ...newAttachments]);
    };

    const renderDetailsForm = () => (
        <form onSubmit={handleSubmit} className="p-6 space-y-6">
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
                    <FileText size={16} /> {t('ticket.section.ticketInfo')}
                </h3>

                <div>
                    <label className="text-xs font-medium text-gray-500 mb-1 block">
                        {t('ticket.form.title')}
                    </label>
                    <input
                        type="text"
                        name="title"
                        value={formData.title}
                        onChange={handleChange}
                        placeholder={t('ticket.form.titlePlaceholder')}
                        required
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all"
                    />
                </div>

                <div>
                    <label className="text-xs font-medium text-gray-500 mb-1 block">
                        {t('ticket.form.customer')}
                    </label>
                    <CustomerSelect
                        value={formData.customerId || ''}
                        onChange={(val) => {
                            setFormData((prev) => {
                                const previousCustomerId = String(prev.customerId || '');
                                const nextCustomerId = String(val || '');
                                const previousAffectRange = prev.affectRange === 'ALL_CUSTOMERS'
                                    ? 'ALL_CUSTOMERS'
                                    : Array.isArray(prev.affectRange)
                                        ? prev.affectRange.map((id) => String(id || '').trim()).filter(Boolean)
                                        : [];
                                const shouldFollowCustomer =
                                    previousAffectRange !== 'ALL_CUSTOMERS' &&
                                    (previousAffectRange.length === 0 ||
                                        (previousAffectRange.length === 1 && previousAffectRange[0] === previousCustomerId));
                                return {
                                    ...prev,
                                    customerId: nextCustomerId,
                                    projectId: undefined,
                                    affectRange: shouldFollowCustomer ? [nextCustomerId] : previousAffectRange
                                };
                            });
                        }}
                        customers={displayCustomers}
                        required
                        name="customerId"
                        searchFn={searchCustomersFn}
                    />
                </div>

                <div>
                    <label className="text-xs font-medium text-gray-500 mb-1 block" htmlFor="ticket-sales-project">
                        {t('ticket.form.salesProject')}
                    </label>
                    <ComboBox
                        inputId="ticket-sales-project"
                        value={formData.projectId || ''}
                        onChange={(v) =>
                            setFormData((prev) => ({
                                ...prev,
                                projectId: v ? String(v) : undefined
                            }))
                        }
                        options={salesProjectComboOptions}
                        allowCustom={false}
                        displaySelectedOptionLabel
                        selectedOptionValue={formData.projectId || ''}
                        placeholder={
                            loadingCustomerProjects && formData.customerId
                                ? t('ticket.form.salesProjectLoading')
                                : t('ticket.form.salesProjectPlaceholder')
                        }
                        disabled={!formData.customerId || loadingCustomerProjects}
                        portalList
                        emptyMessage={t('ticket.form.salesProjectEmpty')}
                    />
                </div>

                <div>
                    <label className="text-xs font-medium text-gray-500 mb-1 block">
                        {t('ticket.form.affectRange')}
                    </label>
                    <div className="relative" ref={affectRangeRef}>
                        <div
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus-within:ring-2 focus-within:ring-blue-500 bg-white cursor-pointer flex justify-between items-center min-h-[42px] hover:border-blue-400 transition-colors"
                            onClick={() => setIsAffectRangeOpen((prev) => !prev)}
                        >
                            <div className="flex-1 min-w-0">
                                {(() => {
                                    const value = getAffectRangeValues();
                                    if (value !== 'ALL_CUSTOMERS' && value.length === 0) {
                                        return <span className="text-sm text-gray-400">{t('ticket.form.affectRangePlaceholder')}</span>;
                                    }
                                    if (value === 'ALL_CUSTOMERS') {
                                        return (
                                            <span className="inline-flex items-center gap-1.5 px-2 py-1 bg-indigo-50 text-indigo-700 rounded-md text-sm font-medium border border-indigo-100">
                                                <Building2 size={14} />
                                                <span>{t('ticket.form.affectRangeAllCustomers')}</span>
                                            </span>
                                        );
                                    }
                                    return (
                                        <div className="flex flex-wrap gap-1.5">
                                            {value.map((id) => {
                                                const selected = displayCustomers.find((c) => String(c.id) === id);
                                                if (!selected) return null;
                                                return (
                                                    <span key={id} className="inline-flex items-center gap-1.5 px-2 py-1 bg-indigo-50 text-indigo-700 rounded-md text-sm font-medium border border-indigo-100 max-w-[180px]">
                                                        {selected.logo ? (
                                                            <img
                                                                src={selected.logo}
                                                                alt={selected.shortName || selected.companyName}
                                                                className="w-5 h-5 rounded-full object-cover shrink-0 border border-gray-100"
                                                            />
                                                        ) : (
                                                            <div className="w-5 h-5 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-600 text-[10px] font-bold shrink-0">
                                                                {(selected.shortName || selected.companyName || '?').charAt(0)}
                                                            </div>
                                                        )}
                                                        <span className="truncate">{selected.shortName || selected.companyName}</span>
                                                    </span>
                                                );
                                            })}
                                        </div>
                                    );
                                })()}
                            </div>
                            <ChevronDown size={16} className={`text-gray-400 transition-transform flex-shrink-0 ml-2 ${isAffectRangeOpen ? 'rotate-180' : ''}`} />
                        </div>

                        {isAffectRangeOpen && (
                            <div className="absolute top-full left-0 w-full mt-1 bg-white border border-gray-200 rounded-lg shadow-xl z-50 max-h-60 overflow-hidden flex flex-col animate-fade-in">
                                <div className="p-2 border-b border-gray-100">
                                    <div className="relative">
                                        <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
                                        <input
                                            type="text"
                                            placeholder={t('common.search.customers')}
                                            className="w-full pl-8 pr-3 py-1.5 text-sm bg-gray-50 border border-gray-200 rounded-md focus:outline-none focus:border-blue-500"
                                            value={affectRangeSearch}
                                            onChange={(e) => setAffectRangeSearch(e.target.value)}
                                            autoFocus
                                            onClick={(e) => e.stopPropagation()}
                                        />
                                    </div>
                                </div>
                                <div className="overflow-y-auto flex-1">
                                    <div
                                        className={`px-3 py-2.5 cursor-pointer hover:bg-gray-50 flex items-center justify-between border-b border-gray-50 ${getAffectRangeValues() === 'ALL_CUSTOMERS' ? 'bg-indigo-50/50' : ''}`}
                                        onClick={() => {
                                            setAffectRangeValues('ALL_CUSTOMERS');
                                            setIsAffectRangeOpen(false);
                                        }}
                                    >
                                        <div className="flex items-center gap-3 min-w-0">
                                            <div className="w-8 h-8 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-600">
                                                <Building2 size={14} />
                                            </div>
                                            <span className={`text-sm font-semibold ${getAffectRangeValues() === 'ALL_CUSTOMERS' ? 'text-indigo-900' : 'text-gray-900'}`}>
                                                {t('ticket.form.affectRangeAllCustomers')}
                                            </span>
                                        </div>
                                        {getAffectRangeValues() === 'ALL_CUSTOMERS' && <Check size={16} className="text-indigo-600" />}
                                    </div>
                                    {isSearchingAffectRange ? (
                                        <div className="p-3 text-sm text-gray-400 text-center">{t('common.loadingGeneric')}</div>
                                    ) : (
                                        (affectRangeSearchResults !== null ? affectRangeSearchResults : displayCustomers)
                                    ).map((customer) => {
                                            const current = getAffectRangeValues();
                                            const active = current !== 'ALL_CUSTOMERS' && current.includes(String(customer.id));
                                            return (
                                                <div
                                                    key={customer.id}
                                                    className={`px-3 py-2.5 cursor-pointer hover:bg-gray-50 flex items-center justify-between border-b border-gray-50 last:border-0 ${active ? 'bg-indigo-50/50' : ''}`}
                                                    onClick={() => {
                                                        const latest = getAffectRangeValues();
                                                        const base = latest === 'ALL_CUSTOMERS' ? [] : latest;
                                                        const id = String(customer.id);
                                                        const next = base.includes(id)
                                                            ? base.filter((v) => v !== id)
                                                            : [...base, id];
                                                        setAffectRangeValues(next);
                                                    }}
                                                >
                                                    <div className="flex items-center gap-3 min-w-0">
                                                        {customer.logo ? (
                                                            <img
                                                                src={customer.logo}
                                                                alt={customer.shortName || customer.companyName}
                                                                className="w-8 h-8 rounded-full object-cover shrink-0 border border-gray-100"
                                                            />
                                                        ) : (
                                                            <div className="w-8 h-8 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-600 text-xs font-bold shrink-0">
                                                                {(customer.shortName || customer.companyName || '?').charAt(0)}
                                                            </div>
                                                        )}
                                                        <div className="flex flex-col">
                                                            <span className={`text-sm font-semibold ${active ? 'text-indigo-900' : 'text-gray-900'}`}>
                                                                {customer.shortName || customer.companyName}
                                                            </span>
                                                            {customer.shortName && (
                                                                <span className="text-xs text-gray-400">{customer.companyName}</span>
                                                            )}
                                                        </div>
                                                    </div>
                                                    {active && <Check size={16} className="text-indigo-600" />}
                                                </div>
                                            );
                                        })}
                                </div>
                            </div>
                        )}
                    </div>
                </div>

                <div>
                    <label className="text-xs font-medium text-gray-500 mb-1 block">
                        {t('ticket.form.description')}
                    </label>
                    <RichTextEditor
                        value={formData.description || ''}
                        onChange={(html) => setFormData(prev => ({ ...prev, description: html }))}
                        placeholder={t('ticket.form.descriptionPlaceholder')}
                        className="min-h-[200px]"
                    />
                </div>
            </div>

            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
                    <Tag size={16} /> {t('ticket.section.classification')}
                </h3>

                <div className="grid grid-cols-2 gap-4">
                    <div>
                        <label className="text-xs font-medium text-gray-500 mb-1 block">
                            {t('ticket.form.priority')}
                        </label>
                        <div className="relative">
                            <select
                                name="priority"
                                value={formData.priority}
                                onChange={handleChange}
                                className="w-full px-3 py-2 pr-10 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none appearance-none bg-white transition-all"
                            >
                                <option value="Low">{t('ticket.priority.Low')}</option>
                                <option value="Medium">{t('ticket.priority.Medium')}</option>
                                <option value="High">{t('ticket.priority.High')}</option>
                                <option value="Urgent">{t('ticket.priority.Urgent')}</option>
                            </select>
                            <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={16} />
                        </div>
                    </div>

                    <div>
                        <label className="text-xs font-medium text-gray-500 mb-1 block">
                            {t('ticket.form.status')}
                        </label>
                        <div className="relative">
                            <select
                                name="status"
                                value={formData.status}
                                onChange={handleChange}
                                className="w-full px-3 py-2 pr-10 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none appearance-none bg-white transition-all"
                            >
                                <option value="Open">{t('ticket.status.Open')}</option>
                                <option value="In Progress">{t('ticket.status.InProgress')}</option>
                                <option value="Pending Customer">{t('ticket.status.PendingCustomer')}</option>
                                <option value="Paused">{t('ticket.status.Paused')}</option>
                                <option value="Resolved">{t('ticket.status.Resolved')}</option>
                                <option value="Closed">{t('ticket.status.Closed')}</option>
                            </select>
                            <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={16} />
                        </div>
                    </div>

                    {formData.status === 'Paused' && (
                        <div>
                            <label className="text-xs font-medium text-gray-500 mb-1 block">
                                {t('ticket.form.pauseReason')} <span className="text-red-500">*</span>
                            </label>
                            <input
                                type="text"
                                value={pauseReason}
                                onChange={(e) => setPauseReason(e.target.value)}
                                placeholder={t('ticket.form.pauseReasonPlaceholder')}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                            />
                        </div>
                    )}
                </div>

                <div>
                    <label className="text-xs font-medium text-gray-500 mb-1 block">
                        {t('ticket.form.category')}
                    </label>
                    <div className="relative">
                        <select
                            name="category"
                            value={formData.category}
                            onChange={handleChange}
                            className="w-full px-3 py-2 pr-10 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none appearance-none bg-white transition-all"
                        >
                            <option value="">{t('ticket.category.selectPlaceholder')}</option>
                            <option value="Technical Issue">{t('ticket.category.technicalIssue')}</option>
                            <option value="Product Demand">{t('ticket.category.productDemand')}</option>
                            <option value="Performance Issue">{t('ticket.category.performanceIssue')}</option>
                        </select>
                        <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={16} />
                    </div>
                </div>

                <div>
                    <label className="text-xs font-medium text-gray-500 mb-1 block">
                        {t('ticket.form.assignedTo')}
                    </label>
                    <MemberSingleSelect
                        members={displayMembers}
                        selectedId={formData.assignedTo || null}
                        onChange={(id) => setFormData(prev => ({ ...prev, assignedTo: id ? String(id) : '' }))}
                        placeholder={t('ticket.form.selectAssignee')}
                        allowClear={true}
                    />
                </div>

                <div>
                    <label className="text-xs font-medium text-gray-500 mb-1 block flex items-center gap-1.5">
                        <Eye size={14} /> {t('ticket.watchers.label')}
                    </label>
                    <MemberMultiSelect
                        members={displayMembers}
                        selectedIds={watcherIds}
                        onChange={handleWatcherChange}
                        placeholder={t('ticket.watchers.placeholder')}
                    />
                </div>
            </div>
        </form>
    );

    const renderPageDetailsTab = () => (
        <div className="p-6 space-y-6">
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
                    <FileText size={16} /> {t('ticket.tab.details')}
                </h3>
                <div>
                    <label className="text-xs font-medium text-gray-500 mb-1 block">
                        {t('ticket.form.title')}
                    </label>
                    <div className="text-base font-semibold text-gray-900 break-words">
                        {formData.title || '-'}
                    </div>
                </div>
                <div>
                    <label className="text-xs font-medium text-gray-500 mb-1 block">
                        {t('ticket.form.description')}
                    </label>
                    {formData.description ? (
                        <div
                            className="prose prose-sm max-w-none text-gray-700"
                            dangerouslySetInnerHTML={{ __html: String(formData.description) }}
                        />
                    ) : (
                        <div className="text-sm text-gray-400">-</div>
                    )}
                </div>
            </div>
        </div>
    );

    const slaSummary = getSlaSummary(ticket);

    const ticketDrawerHeaderTabItems = useMemo(() => {
        if (!ticket) return undefined;
        const items: NonNullable<React.ComponentProps<typeof StandardDrawer>['headerTabItems']> = [
            {
                id: 'details',
                label: t('ticket.tab.details'),
                icon: <FileText size={16} />,
                isActive: activeTab === 'details',
                onClick: () => setActiveTab('details')
            },
            {
                id: 'attachments',
                label: (
                    <span className="inline-flex items-center gap-1">
                        {t('ticket.tab.attachments')}
                        {attachments.length > 0 && (
                            <span className="ml-1 px-1.5 py-0.5 text-xs rounded-full bg-white/20 text-white">
                                {attachments.length}
                            </span>
                        )}
                    </span>
                ),
                icon: <Paperclip size={16} />,
                isActive: activeTab === 'attachments',
                onClick: () => setActiveTab('attachments')
            },
            {
                id: 'progress',
                label: (
                    <span className="inline-flex items-center gap-1">
                        {t('ticket.tab.progress')}
                        {comments.length > 0 && (
                            <span className="ml-1 px-1.5 py-0.5 text-xs rounded-full bg-white/20 text-white">
                                {comments.length}
                            </span>
                        )}
                    </span>
                ),
                icon: <MessageSquare size={16} />,
                isActive: activeTab === 'progress',
                onClick: () => setActiveTab('progress')
            },
            {
                id: 'linkedTasks',
                label: (
                    <span className="inline-flex items-center gap-1">
                        {t('ticket.section.linkedTasks')}
                        {linkedTasks.length > 0 && (
                            <span className="ml-1 px-1.5 py-0.5 text-xs rounded-full bg-white/20 text-white">
                                {linkedTasks.length}
                            </span>
                        )}
                    </span>
                ),
                icon: <ListTodo size={16} />,
                isActive: activeTab === 'linkedTasks',
                onClick: () => setActiveTab('linkedTasks')
            }
        ];
        if (ticket.id) {
            items.push({
                id: 'trace',
                label: t('ticket.tab.trace'),
                icon: <FolderKanban size={16} />,
                isActive: activeTab === 'trace',
                onClick: () => setActiveTab('trace')
            });
        }
        return items;
    }, [ticket, activeTab, attachments.length, comments.length, linkedTasks.length, t, setActiveTab]);

    const drawerModeFooter = (
        <div className="w-full flex justify-between gap-3">
            <div>
                {ticket && onDelete && ticket.status === 'Open' && (
                    <button
                        type="button"
                        onClick={handleDeleteClick}
                        className="flex items-center gap-2 px-6 py-2 text-red-600 border border-red-300 rounded-lg hover:bg-red-50 transition-colors font-medium"
                    >
                        <Trash2 size={18} /> {t('common.delete')}
                    </button>
                )}
            </div>
            <div className="flex gap-3">
                <button
                    type="button"
                    onClick={onBack || onClose}
                    className="px-6 py-2 text-gray-700 border border-gray-300 rounded-lg hover:bg-gray-100 transition-colors font-medium"
                >
                    {t('common.cancel')}
                </button>
                <button
                    type="button"
                    onClick={handleSubmit}
                    disabled={isUploading}
                    className={`flex items-center gap-2 px-6 py-2 bg-blue-600 text-white rounded-lg transition-colors font-medium shadow-sm ${isUploading ? 'opacity-50 cursor-not-allowed' : 'hover:bg-blue-700'}`}
                >
                    <FileText size={18} /> {isUploading ? t('ticket.attachment.uploading') : t('common.save')}
                </button>
            </div>
        </div>
    );

    const ticketTabPanel = (
        <>
            {/* Details Tab */}
            {activeTab === 'details' && (isPageMode ? renderPageDetailsTab() : renderDetailsForm())}

            {/* Attachments Tab */}
            {activeTab === 'attachments' && (
                <div className="p-6 space-y-6">
                    <AttachmentManager
                        ref={attachmentManagerRef}
                        attachments={attachments.map(a => `/api/oss/proxy?key=${encodeURIComponent(a.filePath)}&name=${encodeURIComponent(a.fileName)}`)}
                        onAttachmentsChange={handleAttachmentsChange}
                        onUploadSuccess={handleUploadSuccess}
                        readOnly={false}
                        uploadFolder="tickets"
                        onUploadStateChange={setIsUploading}
                        showAddButton={!isPageMode}
                        onPreview={(file) => setPreviewFile(file)}
                        labels={{
                            title: '',
                            uploading: t('ticket.attachment.uploading'),
                            addFile: t('rdtask.drawer.addFile'), // Reuse generic or add ticket specific
                            supportPaste: t('rdtask.drawer.supportPaste'),
                            newFile: t('rdtask.drawer.newFile'),
                            noAttachments: t('ticket.attachment.noAttachments'), // check key
                            preview: t('ticket.attachment.preview'),
                            download: t('ticket.attachment.download'),
                            remove: t('ticket.attachment.remove')
                        }}
                    />
                </div>
            )}

            {/* Progress Tab */}
            {activeTab === 'progress' && (
                <div className="p-6 space-y-6">
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                        <div className="space-y-4">
                            {loadingComments ? (
                                <div className="text-center py-8 text-gray-500">{t('common.loadingGeneric')}</div>
                            ) : comments.length === 0 ? (
                                <div className="text-center py-8 text-gray-500">
                                    {t('ticket.progress.noComments')}
                                </div>
                            ) : (
                                <div className="relative">
                                    <div className="absolute left-2 top-0 bottom-0 w-px bg-gray-200" />
                                    <div className="space-y-4">
                                        {comments.map(comment => (
                                            <div key={comment.id} className="relative pl-8 group">
                                                <div className="absolute left-0.5 top-2 w-3 h-3 rounded-full bg-blue-600 border-2 border-white shadow-sm" />
                                                <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-3">
                                                    <div className="flex items-start justify-between gap-3 mb-1">
                                                        <div className="flex items-center gap-2">
                                                            {(() => {
                                                                const cmtUrl = getPrivateAvatarProxyUrl(comment.userAvatar);
                                                                const cmtName = comment.userName || '?';
                                                                const cmtInitials = cmtName.slice(0, 2).toUpperCase();
                                                                return cmtUrl && cmtUrl.length > 10 ? (
                                                                    <img
                                                                        src={cmtUrl}
                                                                        alt={comment.userName}
                                                                        className="w-6 h-6 rounded-full object-cover flex-shrink-0"
                                                                    />
                                                                ) : (
                                                                    <div className="w-6 h-6 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center text-[10px] font-bold flex-shrink-0">
                                                                        {cmtInitials}
                                                                    </div>
                                                                );
                                                            })()}
                                                            <span className="font-semibold text-gray-900 text-sm">
                                                                {comment.userId === user?.id ? t('ticket.progress.you') : comment.userName}
                                                            </span>
                                                            <span className="text-[10px] text-gray-500">
                                                                {formatDate(comment.createdAt)}
                                                            </span>
                                                        </div>
                                                        {comment.userId === user?.id && (
                                                            <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleEditComment(comment)}
                                                                    className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded border border-blue-200 text-blue-700 bg-blue-50 hover:bg-blue-100 transition-colors"
                                                                    title={t('common.edit')}
                                                                >
                                                                    <Edit size={14} />
                                                                    <span>{t('common.edit')}</span>
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleDeleteComment(comment.id)}
                                                                    className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded border border-red-200 text-red-700 bg-red-50 hover:bg-red-100 transition-colors"
                                                                    title={t('common.delete')}
                                                                >
                                                                    <Trash2 size={14} />
                                                                    <span>{t('common.delete')}</span>
                                                                </button>
                                                            </div>
                                                        )}
                                                    </div>
                                                    <div
                                                        className="prose prose-sm max-w-none text-gray-700 text-sm"
                                                        dangerouslySetInnerHTML={{ __html: comment.content }}
                                                    />
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Linked Tasks Tab */}
            {activeTab === 'linkedTasks' && (
                <div className="p-6 space-y-6">
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                        {loadingTasks ? (
                            <div className="text-center py-4 text-gray-500 text-sm">
                                {t('common.loadingGeneric')}
                            </div>
                        ) : linkedTasks.length === 0 ? (
                            <div className="text-center py-6 text-gray-400 text-sm border border-dashed border-gray-300 rounded-lg">
                                {t('ticket.linkedTasks.noTasks')}
                            </div>
                        ) : (
                            <div className="space-y-2">
                                {linkedTasks.map(task => (
                                    <div
                                        key={task.id}
                                        onClick={() => handleTaskClick(task)}
                                        className="flex items-center justify-between p-3 bg-purple-50 border border-purple-200 rounded-lg hover:bg-purple-100 transition-colors group cursor-pointer"
                                    >
                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-center gap-2">
                                                <span className="font-medium text-gray-900 text-sm truncate">
                                                    {task.title}
                                                </span>
                                                <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${task.status === 'Closed' || task.status === 'Deployed' || task.status === 'Online'
                                                    ? 'bg-green-100 text-green-700'
                                                    : task.status === 'Developing' || task.status === 'Testing'
                                                        ? 'bg-blue-100 text-blue-700'
                                                        : task.status === 'On Hold' || task.status === 'Rejected'
                                                            ? 'bg-gray-100 text-gray-700'
                                                            : 'bg-yellow-100 text-yellow-700'
                                                    }`}>
                                                    {task.status}
                                                </span>
                                            </div>
                                            <div className="flex items-center gap-3 mt-1 text-xs text-gray-500">
                                                {task.assignedToName && (
                                                    <span className="flex items-center gap-1">
                                                        <User size={10} /> {task.assignedToName}
                                                    </span>
                                                )}
                                                {task.priority && (
                                                    <span className={`px-1.5 py-0.5 rounded ${task.priority === 'Critical'
                                                        ? 'bg-red-100 text-red-700'
                                                        : task.priority === 'High'
                                                            ? 'bg-orange-100 text-orange-700'
                                                            : task.priority === 'Medium'
                                                                ? 'bg-blue-100 text-blue-700'
                                                                : 'bg-gray-100 text-gray-700'
                                                        }`}>
                                                        {task.priority}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                        <ChevronRight size={16} className="text-gray-400 group-hover:text-purple-600 transition-colors flex-shrink-0" />
                                    </div>
                                ))}
                            </div>

                        )}

                        {ticket?.id && linkedTasks.length === 0 ? (
                            <div className="relative mt-2">
                                <select
                                    value=""
                                    onChange={(e) => handleCreateLinkedTask(e.target.value)}
                                    className="w-full px-3 py-2 pr-10 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none appearance-none bg-white text-sm text-gray-700 transition-all hover:border-blue-400"
                                >
                                    <option value="">{t('ticket.linkedTasks.autoCreateFromProductLine') || 'Auto-create Task from Product Line...'}</option>
                                    {productLines.map(pl => (
                                        <option key={pl.id} value={pl.id}>{pl.name}</option>
                                    ))}
                                </select>
                                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={16} />
                            </div>
                        ) : ticket?.id && linkedTasks.length > 0 ? (
                            <p className="mt-2 text-xs text-gray-500">{t('ticket.linkedTasks.maxOneLinkedHint')}</p>
                        ) : null}
                    </div>
                </div>
            )}

            {activeTab === 'trace' && ticket?.id && (
                <div className="p-6">
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                        <TraceabilityPanel entityType="ticket" entityId={String(ticket.id)} />
                    </div>
                </div>
            )}
        </>
    );

    return (
        <>
            {!isPageMode && (
                <StandardDrawer
                    isOpen
                    onClose={onClose}
                    title={ticket ? t('ticket.drawer.title.edit') : t('ticket.drawer.title.new')}
                    subtitle={ticket?.id ? `ID: ${ticket.id}` : undefined}
                    widthClass="w-full md:w-[750px]"
                    headerIcon={<FolderKanban size={22} />}
                    headerTabItems={ticketDrawerHeaderTabItems}
                    footer={drawerModeFooter}
                >
                    <div className="-m-6" onClick={(e) => e.stopPropagation()}>
                        {ticketTabPanel}
                    </div>
                </StandardDrawer>
            )}

            {isPageMode && (
                <div className="bg-white rounded-xl shadow-md overflow-hidden min-h-[600px] flex flex-col relative animate-fade-in">
                {/* Header */}
                    <div className="p-5 border-b border-gray-100 flex items-center justify-between gap-4 bg-white">
                        <div className="flex items-center gap-4">
                            <button
                                type="button"
                                onClick={onBack || onClose}
                                className="p-2 hover:bg-gray-100 rounded-full transition-colors text-gray-500"
                            >
                                <ArrowLeft size={20} />
                            </button>
                            <div>
                                <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2">
                                    {ticket ? ticket.title : t('ticket.drawer.title.new')}
                                    <span className="text-gray-400 font-normal">/ {t('ticket.tab.details')}</span>
                                </h2>
                                <div className="flex flex-wrap items-center gap-3 mt-1 text-sm text-gray-500">
                                    {ticket?.customerName && (
                                        <div className="flex items-center gap-1.5 font-medium text-gray-700">
                                            {(() => {
                                                const customer = displayCustomers.find((c) => String(c.id) === String(formData.customerId || ticket.customerId || ''));
                                                if (!customer?.logo) return null;
                                                return (
                                                    <img
                                                        src={customer.logo}
                                                        alt={customer.companyName || ticket.customerName || 'Customer'}
                                                        className="h-4 w-4 object-contain"
                                                        loading="lazy"
                                                        decoding="async"
                                                    />
                                                );
                                            })()}
                                            <span>{ticket.customerName}</span>
                                        </div>
                                    )}
                                    {ticket?.affectRange === 'ALL_CUSTOMERS' && (
                                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-violet-100 text-violet-700 border border-violet-200">
                                            {t('ticket.filter.globalTicket')}
                                        </span>
                                    )}
                                    {ticket?.status && (
                                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-indigo-100 text-indigo-700">
                                            {ticket.status === 'In Progress'
                                                ? t('ticket.status.InProgress')
                                                : ticket.status === 'Pending Customer'
                                                    ? t('ticket.status.PendingCustomer')
                                                    : t(`ticket.status.${ticket.status}`)}
                                        </span>
                                    )}
                                    {ticket?.priority && (
                                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-700">
                                            {t(`ticket.priority.${ticket.priority}`)}
                                        </span>
                                    )}
                                    {ticket?.category && (
                                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-700">
                                            {ticket.category}
                                        </span>
                                    )}
                                    {slaSummary && (
                                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${slaSummary.color}`}>
                                            {slaSummary.label}
                                        </span>
                                    )}
                                </div>
                            </div>
                        </div>
                        <div className="flex items-center gap-2">
                            {ticket && (
                                feishuGroup ? (
                                    // 已拉群状态：展示状态 + 再次拉群按钮（二次确认）
                                    <div className="flex items-center gap-2">
                                        <div className="flex items-center gap-2 px-4 py-2 rounded-lg bg-gray-100 text-gray-600 border border-gray-200">
                                            <CheckCircle size={18} className="text-green-500" />
                                            <span>{t('ticket.feishu.groupCreated')}</span>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={handleRecreateFeishuGroupClick}
                                            disabled={isCreatingGroup}
                                            className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-colors shadow-sm font-medium ${
                                                isCreatingGroup
                                                    ? 'bg-gray-300 text-gray-500 cursor-not-allowed'
                                                    : 'bg-amber-600 text-white hover:bg-amber-700'
                                            }`}
                                        >
                                            <Users size={18} />
                                            {isCreatingGroup ? t('ticket.feishu.creating') : t('ticket.feishu.recreateGroup')}
                                        </button>
                                    </div>
                                ) : (
                                    // 未拉群状态
                                    <button
                                        type="button"
                                        onClick={handleCreateFeishuGroup}
                                        disabled={isCreatingGroup}
                                        className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-colors shadow-sm font-medium ${
                                            isCreatingGroup
                                                ? 'bg-gray-300 text-gray-500 cursor-not-allowed'
                                                : 'bg-green-600 text-white hover:bg-green-700'
                                        }`}
                                    >
                                        <Users size={18} />
                                        {isCreatingGroup ? t('ticket.feishu.creating') : t('ticket.feishu.createGroup')}
                                    </button>
                                )
                            )}
                            {/* 隐藏发送工单消息按钮
                            {ticket && (
                                <button
                                    type="button"
                                    onClick={handleSendFeishuCard}
                                    disabled={isSendingCard}
                                    className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-colors shadow-sm font-medium ${
                                        isSendingCard
                                            ? 'bg-gray-300 text-gray-500 cursor-not-allowed'
                                            : 'bg-blue-600 text-white hover:bg-blue-700'
                                    }`}
                                >
                                    <Send size={18} />
                                    {isSendingCard ? '发送中...' : '发送卡片消息'}
                                </button>
                            )}
                            */}
                            {activeTab === 'attachments' && (
                                <button
                                    type="button"
                                    onClick={() => attachmentManagerRef.current?.openFilePicker()}
                                    disabled={isUploading}
                                    className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-colors shadow-sm font-medium ${
                                        isUploading
                                            ? 'bg-blue-300 text-white cursor-not-allowed'
                                            : 'bg-blue-600 text-white hover:bg-blue-700'
                                    }`}
                                >
                                    <Plus size={18} />
                                    {t('rdtask.drawer.addFile')}
                                </button>
                            )}
                            {activeTab === 'progress' && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setEditingComment(undefined);
                                        setIsProgressDrawerOpen(true);
                                    }}
                                    className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-sm font-medium"
                                >
                                    <MessageSquare size={18} />
                                    {t('ticket.progress.title')}
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={() => setIsDetailDrawerOpen(true)}
                                className="flex items-center gap-2 px-4 py-2 border border-gray-200 rounded-lg text-gray-600 hover:bg-gray-50 hover:text-gray-900 font-medium transition-colors shadow-sm"
                            >
                                <FileText size={16} /> <span className="hidden sm:inline">{t('common.detail')}</span>
                            </button>
                        </div>
                    </div>

                {/* Tabs - Only show for existing tickets (page mode) */}
                {ticket && (
                    <div className="flex border-b border-gray-200 px-2 overflow-x-auto bg-white">
                        <button
                            type="button"
                            onClick={() => setActiveTab('details')}
                            className={`px-6 py-4 border-b-2 font-medium text-sm transition-colors whitespace-nowrap flex items-center gap-2 ${activeTab === 'details' ? 'border-blue-500 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
                        >
                            <FileText size={16} />
                            {t('ticket.tab.details')}
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab('attachments')}
                            className={`px-6 py-4 border-b-2 font-medium text-sm transition-colors whitespace-nowrap flex items-center gap-2 ${activeTab === 'attachments' ? 'border-blue-500 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
                        >
                            <Paperclip size={16} />
                            {t('ticket.tab.attachments')}
                            {attachments.length > 0 && (
                                <span className="ml-1 px-1.5 py-0.5 text-xs rounded-full bg-indigo-100 text-indigo-700">
                                    {attachments.length}
                                </span>
                            )}
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab('progress')}
                            className={`px-6 py-4 border-b-2 font-medium text-sm transition-colors whitespace-nowrap flex items-center gap-2 ${activeTab === 'progress' ? 'border-blue-500 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
                        >
                            <MessageSquare size={16} />
                            {t('ticket.tab.progress')}
                            {comments.length > 0 && (
                                <span className="ml-1 px-1.5 py-0.5 text-xs rounded-full bg-blue-100 text-blue-700">
                                    {comments.length}
                                </span>
                            )}
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab('linkedTasks')}
                            className={`px-6 py-4 border-b-2 font-medium text-sm transition-colors whitespace-nowrap flex items-center gap-2 ${activeTab === 'linkedTasks' ? 'border-blue-500 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
                        >
                            <ListTodo size={16} />
                            {t('ticket.section.linkedTasks')}
                            {linkedTasks.length > 0 && (
                                <span className="ml-1 px-1.5 py-0.5 text-xs rounded-full bg-emerald-100 text-emerald-700">
                                    {linkedTasks.length}
                                </span>
                            )}
                        </button>
                        {ticket?.id && (
                        <button
                            type="button"
                            onClick={() => setActiveTab('trace')}
                            className={`px-6 py-4 border-b-2 font-medium text-sm transition-colors whitespace-nowrap flex items-center gap-2 ${activeTab === 'trace' ? 'border-blue-500 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
                        >
                            <FolderKanban size={16} />
                            {t('ticket.tab.trace')}
                        </button>
                        )}
                    </div>
                )}

                {/* Content */}
                <div className="flex-1 overflow-y-auto bg-gray-50/50">
                    {ticketTabPanel}
                </div>

                {isDetailDrawerOpen && (
                    <StandardDrawer
                        isOpen={isDetailDrawerOpen}
                        onClose={() => setIsDetailDrawerOpen(false)}
                        title={t('ticket.tab.details')}
                        widthClass="w-full md:w-[750px]"
                        zIndexClass="z-[70]"
                        backdropZIndexClass="z-[60]"
                        footer={(
                            <div className="w-full flex justify-between gap-3">
                                <div>
                                    {ticket && onDelete && ticket.status === 'Open' && (
                                        <button
                                            type="button"
                                            onClick={handleDeleteClick}
                                            className="flex items-center gap-2 px-6 py-2 text-red-600 border border-red-300 rounded-lg hover:bg-red-50 transition-colors font-medium"
                                        >
                                            <Trash2 size={18} /> {t('common.delete')}
                                        </button>
                                    )}
                                </div>
                                <div className="flex gap-3">
                                    <button
                                        type="button"
                                        onClick={() => setIsDetailDrawerOpen(false)}
                                        className="px-6 py-2 text-gray-700 border border-gray-300 rounded-lg hover:bg-gray-100 transition-colors font-medium"
                                    >
                                        {t('common.cancel')}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleSubmit}
                                        disabled={isUploading}
                                        className={`flex items-center gap-2 px-6 py-2 bg-blue-600 text-white rounded-lg transition-colors font-medium shadow-sm ${isUploading ? 'opacity-50 cursor-not-allowed' : 'hover:bg-blue-700'}`}
                                    >
                                        <FileText size={18} /> {isUploading ? t('ticket.attachment.uploading') : t('common.save')}
                                    </button>
                                </div>
                            </div>
                        )}
                    >
                        <div className="-m-6">
                            {renderDetailsForm()}
                        </div>
                    </StandardDrawer>
                )}
            </div>
            )}

            {/* Progress Drawer */}
            <TicketProgressDrawer
                isOpen={isProgressDrawerOpen}
                ticket={ticket}
                commentToEdit={editingComment}
                onClose={() => setIsProgressDrawerOpen(false)}
                onCommentAdded={() => {
                    loadComments(); // Refresh comments
                    setActiveTab('progress'); // Switch to progress tab
                }}
            />

            {/* Styled Dialog */}
            <ConfirmDialog {...dialogConfig} onCancel={closeDialog} />

            {/* 再次拉群二次确认 */}
            {isRecreateFeishuGroupConfirmOpen && createPortal(
                <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/30 backdrop-blur-sm animate-fade-in">
                    <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-6 transform transition-all scale-100">
                        <div className="flex items-center gap-3 text-amber-600 mb-4">
                            <div className="p-2 bg-amber-100 rounded-full">
                                <AlertTriangle size={24} />
                            </div>
                            <h3 className="text-xl font-bold">{t('ticket.feishu.recreateGroupConfirmTitle')}</h3>
                        </div>
                        <p className="text-gray-600 mb-6">{t('ticket.feishu.recreateGroupConfirmMessage')}</p>
                        <div className="flex justify-end gap-3">
                            <button
                                type="button"
                                onClick={() => setIsRecreateFeishuGroupConfirmOpen(false)}
                                className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg font-medium transition-colors"
                            >
                                {t('common.cancel')}
                            </button>
                            <button
                                type="button"
                                onClick={() => handleCreateFeishuGroup()}
                                className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-medium transition-colors shadow-sm"
                            >
                                {t('common.confirm')}
                            </button>
                        </div>
                    </div>
                </div>,
                document.body
            )}

            {/* Delete Confirmation Dialog */}
            {isDeleteConfirmOpen && createPortal(
                <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/30 backdrop-blur-sm animate-fade-in">
                    <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-6 transform transition-all scale-100">
                        <div className="flex items-center gap-3 text-red-600 mb-4">
                            <div className="p-2 bg-red-100 rounded-full">
                                <AlertTriangle size={24} />
                            </div>
                            <h3 className="text-xl font-bold">{t('ticket.confirm.delete.title')}</h3>
                        </div>
                        <p className="text-gray-600 mb-2">{t('ticket.confirm.delete.typeToConfirm')}</p>
                        <p className="text-sm font-semibold text-gray-800 bg-gray-100 px-3 py-2 rounded-lg mb-4 break-words select-all">
                            {ticket?.title}
                        </p>
                        <input
                            type="text"
                            value={deleteConfirmInput}
                            onChange={(e) => setDeleteConfirmInput(e.target.value)}
                            placeholder={t('ticket.confirm.delete.inputPlaceholder')}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500 outline-none transition-all mb-6"
                            autoFocus
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' && deleteConfirmInput === ticket?.title) {
                                    handleDeleteConfirm();
                                }
                            }}
                        />
                        <div className="flex justify-end gap-3">
                            <button
                                type="button"
                                onClick={() => { setIsDeleteConfirmOpen(false); setDeleteConfirmInput(''); }}
                                className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg font-medium transition-colors"
                            >
                                {t('common.cancel')}
                            </button>
                            <button
                                type="button"
                                onClick={handleDeleteConfirm}
                                disabled={deleteConfirmInput !== ticket?.title}
                                className={`px-4 py-2 text-white rounded-lg font-medium transition-colors shadow-sm ${
                                    deleteConfirmInput === ticket?.title
                                        ? 'bg-red-600 hover:bg-red-700'
                                        : 'bg-red-300 cursor-not-allowed'
                                }`}
                            >
                                {t('common.delete')}
                            </button>
                        </div>
                    </div>
                </div>,
                document.body
            )}

            {/* Image/PDF Preview Modal */}
            {
                previewFile && (
                    <>
                        <div
                            className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[60]"
                            onClick={() => setPreviewFile(null)}
                        />
                        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
                            <div className="bg-white rounded-xl shadow-2xl w-full max-w-6xl h-[90vh] flex flex-col">
                                {/* Preview Header */}
                                <div className="px-6 py-4 border-b border-gray-200 flex justify-between items-center bg-gray-50 rounded-t-xl">
                                    <h3 className="text-lg font-semibold text-gray-800 truncate flex items-center gap-2">
                                        <FileText size={20} className="text-blue-600" />
                                        {previewFile.name}
                                    </h3>
                                    <button
                                        onClick={() => setPreviewFile(null)}
                                        className="p-2 rounded-full hover:bg-gray-200 text-gray-500 hover:text-gray-700 transition-colors"
                                    >
                                        <X size={20} />
                                    </button>
                                </div>

                                {/* Preview Content */}
                                <div className="flex-1 overflow-hidden bg-gray-100 rounded-b-xl">
                                    {previewFile.type?.includes('pdf') ? (
                                        <iframe
                                            src={previewFile.url}
                                            className="w-full h-full border-0"
                                            title={previewFile.name}
                                        />
                                    ) : previewFile.type?.startsWith('video/') ? (
                                        <div className="w-full h-full flex items-center justify-center p-4">
                                            <video
                                                src={previewFile.url}
                                                controls
                                                className="max-w-full max-h-full object-contain"
                                                title={previewFile.name}
                                            >
                                                {t('ticket.attachment.videoNotSupported') || 'Your browser does not support video playback.'}
                                            </video>
                                        </div>
                                    ) : (
                                        <div className="w-full h-full flex items-center justify-center p-4">
                                            <img
                                                src={previewFile.url}
                                                alt={previewFile.name}
                                                className="max-w-full max-h-full object-contain"
                                            />
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    </>
                )
            }
        </>
    );
};

export default TicketDrawer;
