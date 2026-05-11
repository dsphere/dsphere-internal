
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Link, useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { Project, Customer, SalesMember, Order, ProductLine, CustomerDirectoryMember, ProjectEventTag, Ticket } from '../../types';
import { Calendar, Building2, FileText, Plus, Code, FolderOpen, Loader2, ListTodo, Users, Mic, Package, Tag, Search, MoreHorizontal, ChevronDown, MessageSquare, Columns2, GripVertical, RotateCcw } from 'lucide-react';
import { api } from '../../services/api';
import { reportUsage } from '../../utils/reportUsage';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { useAuth } from '../../contexts/useAuth';
import ProjectDrawer from './ProjectDrawer';
import ProjectDrawerHistory from './ProjectDrawerHistory';
import ProjectDrawerRDTasks from './ProjectDrawerRDTasks';
import {
    PROJECT_RDTASK_COLUMNS, DEFAULT_PROJECT_RDTASK_COLUMN_ORDER,
    DEFAULT_PROJECT_RDTASK_VISIBLE_COLUMNS,
    mergeProjectRdTaskColumnOrder,
    parseProjectRdTaskGroupByUrlParam,
    PROJECT_RDTASK_VISIBLE_COLS_KEY, PROJECT_RDTASK_COL_ORDER_KEY,
    type ProjectRDTaskColumnId, type ProjectRDTaskGroupBy,
} from './ProjectDrawerRDTasks/constants';
import ProjectDrawerSchedule from './ProjectDrawerSchedule';
import ProjectDrawerDocuments from './ProjectDrawerDocuments';
import ProjectDrawerMeetingMinutes from './ProjectDrawerMeetingMinutes';
import ProjectDrawerTasks from './ProjectDrawerTasks';
import ProjectDrawerDeliveryPhase from './ProjectDrawerDeliveryPhase';
import ProjectChecklistDrawer from './ProjectChecklistDrawer';
import ProjectDetailSalesModules from './ProjectDetailSalesModules';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import StatusBadge from '../uicontrols/StatusBadge';
import FeishuHeaderActions from '../feishu/FeishuHeaderActions';
import { useFeishuBinding } from '../feishu/useFeishuBinding';
import StandardSubPage from '../uicontrols/StandardSubPage';
import DatePicker from '../uicontrols/DatePicker';
import { LOGGED_IN_USER_ROLE_NAME } from '../../constants/permissions';
// import ProjectDetailOrders from './ProjectDetailOrders'; // We might need to create this or reuse something

// Placeholder for now if we don't have dedicated sub-components
const ProjectDetailOrdersPlaceholder = ({ projectId }: { projectId: string }) => {
    return <div className="p-4 text-gray-500">Orders for project {projectId} will be displayed here.</div>;
};

const mapDirectoryMembersToSalesMembers = (members: CustomerDirectoryMember[]): SalesMember[] =>
    members.map((member) => ({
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

interface ProjectDetailProps {
    project?: Project;
    onBack?: () => void;
    onUpdateProject?: (updated: Project) => void;
    onDeleteProject?: (id: string) => void;
}

const ProjectDetail: React.FC<ProjectDetailProps> = ({
    project: initialProject,
    onBack,
    onUpdateProject,
    onDeleteProject
}) => {
    const { t } = useLanguage();
    const { showNotification } = useNotification();
    const { user } = useAuth();
    const { projectId: paramProjectId, id: paramId } = useParams<{ projectId: string, id: string }>();
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();

    const targetId = paramProjectId || paramId || initialProject?.id;

    const [project, setProject] = useState<Project | null>(initialProject || null);
    const [customer, setCustomer] = useState<Customer | null>(null);
    const [members, setMembers] = useState<SalesMember[]>([]);
    const [productLines, setProductLines] = useState<ProductLine[]>([]);
    const [allCustomers, setAllCustomers] = useState<Customer[]>([]);
    const [historyQuickTags, setHistoryQuickTags] = useState<ProjectEventTag[]>([]);
    const [historyQuickCreators, setHistoryQuickCreators] = useState<string[]>([]);
    const [deliveryPrerequisiteSet, setDeliveryPrerequisiteSet] = useState(false);
    const [projectTickets, setProjectTickets] = useState<Ticket[]>([]);
    const [projectTicketsLoading, setProjectTicketsLoading] = useState(false);

    const [urgentRDTaskCount, setUrgentRDTaskCount] = useState(0);
    const handleUrgentCountUpdate = useCallback((count: number) => { setUrgentRDTaskCount(count); }, []);

    const fetchUrgentRDTaskCount = useCallback(async (custId: string) => {
        try {
            const count = await api.getRDTaskUrgentCount(custId);
            setUrgentRDTaskCount(count);
        } catch (e) {
            console.error('Failed to fetch urgent RD task count', e);
        }
    }, []);

    const rdTaskSearch = String(searchParams.get('rdTaskSearch') || '');
    const [rdTaskSearchInput, setRdTaskSearchInput] = useState(rdTaskSearch);
    const [isRDTaskSearchComposing, setIsRDTaskSearchComposing] = useState(false);

    const rdTaskGroupBy = parseProjectRdTaskGroupByUrlParam(searchParams.get('rdTaskGroupBy'));

    const [showRDTaskColumnsDropdown, setShowRDTaskColumnsDropdown] = useState(false);
    const [rdTaskColumnsDropdownPos, setRdTaskColumnsDropdownPos] = useState<{ top: number; left: number } | null>(null);
    const rdTaskColumnsRef = useRef<HTMLDivElement>(null);
    const [rdTaskDraggedCol, setRdTaskDraggedCol] = useState<ProjectRDTaskColumnId | null>(null);

    const [rdTaskVisibleColumns, setRdTaskVisibleColumns] = useState<Record<ProjectRDTaskColumnId, boolean>>(() => {
        try {
            const raw = localStorage.getItem(PROJECT_RDTASK_VISIBLE_COLS_KEY);
            if (raw) {
                const parsed = JSON.parse(raw) as Record<string, boolean>;
                const out = {} as Record<ProjectRDTaskColumnId, boolean>;
                DEFAULT_PROJECT_RDTASK_COLUMN_ORDER.forEach(id => {
                    out[id] = parsed[id] === undefined ? DEFAULT_PROJECT_RDTASK_VISIBLE_COLUMNS[id] : parsed[id] !== false;
                });
                return out;
            }
        } catch { /* ignore */ }
        return { ...DEFAULT_PROJECT_RDTASK_VISIBLE_COLUMNS };
    });

    const [rdTaskColumnOrder, setRdTaskColumnOrder] = useState<ProjectRDTaskColumnId[]>(() => {
        try {
            const raw = localStorage.getItem(PROJECT_RDTASK_COL_ORDER_KEY);
            if (raw) {
                const parsed = JSON.parse(raw) as string[];
                const valid = parsed.filter((id): id is ProjectRDTaskColumnId => DEFAULT_PROJECT_RDTASK_COLUMN_ORDER.includes(id as ProjectRDTaskColumnId));
                if (valid.length > 0) return mergeProjectRdTaskColumnOrder(valid);
            }
        } catch { /* ignore */ }
        return [...DEFAULT_PROJECT_RDTASK_COLUMN_ORDER];
    });

    const setRdTaskColumnVisible = useCallback((id: ProjectRDTaskColumnId, visible: boolean) => {
        setRdTaskVisibleColumns(prev => {
            const next = { ...prev, [id]: visible };
            try { localStorage.setItem(PROJECT_RDTASK_VISIBLE_COLS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
            return next;
        });
    }, []);

    const resetRdTaskColumnSettings = useCallback(() => {
        const defaults = { ...DEFAULT_PROJECT_RDTASK_VISIBLE_COLUMNS };
        setRdTaskVisibleColumns(defaults);
        setRdTaskColumnOrder([...DEFAULT_PROJECT_RDTASK_COLUMN_ORDER]);
        try {
            localStorage.setItem(PROJECT_RDTASK_VISIBLE_COLS_KEY, JSON.stringify(defaults));
            localStorage.setItem(PROJECT_RDTASK_COL_ORDER_KEY, JSON.stringify(DEFAULT_PROJECT_RDTASK_COLUMN_ORDER));
        } catch { /* ignore */ }
        setShowRDTaskColumnsDropdown(false);
    }, []);

    const rdTaskAllColumnsVisible = PROJECT_RDTASK_COLUMNS.every(c => rdTaskVisibleColumns[c.id as ProjectRDTaskColumnId] !== false);

    const feishu = useFeishuBinding({
        entityType: 'project',
        entityId: project?.id || targetId || '',
        entityName: project?.name || '',
        memberUserIds: project?.members?.map(Number).filter(Number.isFinite),
    });

    // Helper to update URL params
    const updateParams = (newParams: Record<string, string | null>) => {
        setSearchParams(prev => {
            const next = new URLSearchParams(prev);
            Object.entries(newParams).forEach(([key, value]) => {
                if (value === null) {
                    next.delete(key);
                } else {
                    next.set(key, value);
                }
            });
            return next;
        }, { replace: true });
    };

    // Tab State
    const activeTab = (searchParams.get('tab') as 'REQUIREMENTS' | 'HISTORY' | 'ORDERS' | 'QUOTES' | 'RDTASKS' | 'TASKS' | 'TICKETS' | 'SCHEDULE' | 'MEETING_MINUTES' | 'DOCUMENTS' | 'DELIVERY_PHASE' | 'SALES_MODULES') || 'HISTORY';
    const setActiveTab = (tab: string) => {
        updateParams({ tab });
    };

    useEffect(() => {
        if (searchParams.get('tab') !== 'DEPLOYMENT') return;
        updateParams({ tab: 'HISTORY' });
    }, [searchParams]);
    const historyTagFilterIds = (searchParams.get('historyTags') || '')
        .split(',')
        .map((id) => Number.parseInt(String(id).trim(), 10))
        .filter((id) => Number.isFinite(id));
    const historyCreatorFilters = (searchParams.get('historyCreators') || '')
        .split(',')
        .map((name) => String(name || '').trim())
        .filter(Boolean);
    const historyStartDate = String(searchParams.get('historyStartDate') || '');
    const historyEndDate = String(searchParams.get('historyEndDate') || '');
    const historySearch = String(searchParams.get('historySearch') || '');
    const [historySearchInput, setHistorySearchInput] = useState(historySearch);
    const [isHistorySearchComposing, setIsHistorySearchComposing] = useState(false);
    const [moreMenuOpen, setMoreMenuOpen] = useState(false);
    const moreMenuRef = useRef<HTMLDivElement>(null);

    // Drawer State
    const isDrawerOpen = searchParams.get('editProject') === 'true';
    const [isSaving, setIsSaving] = useState(false);

    // Load full details
    useEffect(() => {
        let mounted = true;
        const loadDetails = async () => {
            if (!targetId) return;

            try {
                // Refresh project data to ensure latest
                const allProjects = await api.getProjects();
                const freshProject = allProjects.find(p => p.id === targetId);

                if (!mounted) return;

                if (freshProject) {
                    setProject(freshProject);

                    if (freshProject.customerId) {
                        const cust = await api.getCustomerById(freshProject.customerId, { view: 'sales_project_detail' });
                        if (mounted && cust) setCustomer(cust);

                        if (mounted) void fetchUrgentRDTaskCount(freshProject.customerId);
                    }
                }

                // Load members to resolve names
                const directoryMembers = await api.getCustomerDirectoryMembers();
                if (mounted) setMembers(mapDirectoryMembersToSalesMembers(directoryMembers || []));

                // Load product lines
                const allProductLines = await api.getProductLines();
                if (mounted) setProductLines(allProductLines);

                // Load all customers
                const customersData = await api.getCustomers();
                if (mounted) setAllCustomers(customersData);

            } catch (e) {
                console.error("Failed to load project detail data", e);
            }
        };
        loadDetails();
        return () => { mounted = false; };
    }, [targetId]);

    useEffect(() => {
        let mounted = true;
        if (activeTab !== 'HISTORY') return () => { mounted = false; };
        const loadHistoryQuickFilters = async () => {
            try {
                const [tags, events] = await Promise.all([
                    api.getProjectEventTags(),
                    targetId ? api.getProjectEvents(targetId) : Promise.resolve([])
                ]);
                if (mounted) setHistoryQuickTags(Array.isArray(tags) ? tags : []);
                if (mounted) {
                    const creatorSet = new Set(
                        (Array.isArray(events) ? events : [])
                            .map((event: any) => String(event?.createdBy || '').trim())
                            .filter(Boolean)
                    );
                    setHistoryQuickCreators(Array.from(creatorSet).sort((a, b) => a.localeCompare(b)));
                }
            } catch (error) {
                console.error('Failed to load project event tags for quick filter', error);
                if (mounted) {
                    setHistoryQuickTags([]);
                    setHistoryQuickCreators([]);
                }
            }
        };
        void loadHistoryQuickFilters();
        return () => { mounted = false; };
    }, [activeTab, targetId]);

    useEffect(() => {
        if (activeTab !== 'TICKETS' || !project?.id || !project?.customerId) return;
        let cancelled = false;
        (async () => {
            setProjectTicketsLoading(true);
            try {
                const res = await api.getTicketsV2({
                    customerId: project.customerId,
                    projectId: project.id,
                    pageSize: 200,
                    page: 1,
                    sortBy: 'updatedAt',
                    sortDir: 'desc'
                });
                if (!cancelled) setProjectTickets(Array.isArray(res?.data) ? res.data : []);
            } catch (e) {
                console.error('Failed to load project tickets', e);
                if (!cancelled) setProjectTickets([]);
            } finally {
                if (!cancelled) setProjectTicketsLoading(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [activeTab, project?.id, project?.customerId]);

    useEffect(() => {
        if (!moreMenuOpen) return;
        const onDoc = (e: MouseEvent) => {
            if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
                setMoreMenuOpen(false);
            }
        };
        document.addEventListener('mousedown', onDoc);
        return () => document.removeEventListener('mousedown', onDoc);
    }, [moreMenuOpen]);

    useEffect(() => {
        setHistorySearchInput(historySearch);
    }, [historySearch]);

    useEffect(() => {
        if (isHistorySearchComposing) return;
        if (historySearchInput === historySearch) return;
        const timer = setTimeout(() => {
            updateParams({ historySearch: historySearchInput.trim() ? historySearchInput : null });
        }, 300);
        return () => clearTimeout(timer);
    }, [historySearchInput, isHistorySearchComposing, historySearch]);

    useEffect(() => { setRdTaskSearchInput(rdTaskSearch); }, [rdTaskSearch]);

    useEffect(() => {
        if (isRDTaskSearchComposing) return;
        if (rdTaskSearchInput === rdTaskSearch) return;
        const timer = setTimeout(() => {
            updateParams({ rdTaskSearch: rdTaskSearchInput.trim() ? rdTaskSearchInput : null });
        }, 300);
        return () => clearTimeout(timer);
    }, [rdTaskSearchInput, isRDTaskSearchComposing, rdTaskSearch]);

    useEffect(() => {
        if (!showRDTaskColumnsDropdown) return;
        const handler = (e: MouseEvent) => {
            const target = e.target as HTMLElement;
            if (rdTaskColumnsRef.current?.contains(target)) return;
            if (target.closest('.columns-dropdown')) return;
            setShowRDTaskColumnsDropdown(false);
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [showRDTaskColumnsDropdown]);

    const handleSave = async (projectData: Partial<Project>) => {
        setIsSaving(true);
        try {
            const updated = await api.updateProject(projectData as Project);
            setProject(updated);
            reportUsage('PROJECTS', 'edit');
            if (onUpdateProject) onUpdateProject(updated);
            updateParams({ editProject: null });
            showNotification('Project updated successfully', 'success');
        } catch (e) {
            console.error(e);
            showNotification('Failed to update project', 'error');
        } finally {
            setIsSaving(false);
        }
    };

    const handleBack = () => {
        if (onBack) {
            onBack();
        } else {
            navigate('/salesprojects');
        }
    };

    const handleDeleteProject = async (id: string) => {
        if (onDeleteProject) {
            onDeleteProject(id);
        } else {
            try {
                await api.deleteProject(id);
                showNotification('Project deleted successfully', 'success');
                navigate('/salesprojects');
            } catch (e) {
                console.error(e);
                showNotification('Failed to delete project', 'error');
            }
        }
    };

    // Memoize the task update callback to prevent infinite loops
    const handleTaskUpdate = useCallback((pid: string, count: number) => {
        setProject(prev => prev ? ({ ...prev, unfinishedTaskCount: count }) : null);
    }, []);

    const formatStageGateMissing = (missingFields?: string[]) => {
        if (!missingFields || missingFields.length === 0) return '-';
        return missingFields
            .map((field) => t(`project.stageGate.field.${field}`) || field)
            .join(', ');
    };

    // Helper to get member names
    const getMemberNames = () => {
        if (!project?.members || project.members.length === 0) return '-';
        return project.members.map(id => members.find(m => m.id === id)?.name || 'Unknown').join(', ');
    };

    if (!project) return <div className="p-8 flex justify-center"><Loader2 className="animate-spin text-blue-600" /></div>;

    return (
        <>
            <StandardSubPage
                onBack={handleBack}
                title={(
                    <>
                        {project.name}
                        <span className="text-gray-400 font-normal">/ {t('project.drawer.tab.overview')}</span>
                    </>
                )}
                headerMeta={(
                    <>
                        <div className="flex flex-wrap items-center gap-4 mt-1 text-sm text-gray-500">
                            {customer && (
                                <div className="flex items-center gap-1.5">
                                    {customer.logo ? (
                                        <img
                                            src={customer.logo}
                                            alt={customer.companyName || 'Customer'}
                                            className="h-4 w-4 rounded object-cover border border-gray-200"
                                            loading="lazy"
                                            decoding="async"
                                        />
                                    ) : (
                                        <Building2 size={14} />
                                    )}
                                    <span className="font-medium text-gray-700">{customer.companyName}</span>
                                </div>
                            )}
                            <StatusBadge status={project.salesPhase} />
                            <StatusBadge status={project.deliveryStatus} />
                            {project.stageChecklistWarning ? (
                                <button
                                    type="button"
                                    onClick={() => updateParams({ checklist: 'true', tab: 'HISTORY' })}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-orange-100 text-orange-700 hover:bg-orange-200 transition-colors"
                                >
                                    {t('project.list.signal.checklistWarning')}
                                </button>
                            ) : null}
                            {project.productLineIds && project.productLineIds.length > 0 && (
                                <>
                                    {project.productLineIds.map(lineId => {
                                        const line = productLines.find(pl => pl.id === lineId);
                                        if (!line) return null;
                                        return (
                                            <div key={lineId} className="inline-flex items-center gap-1 px-2 py-0.5 bg-blue-50 text-blue-700 rounded text-xs font-medium border border-blue-100">
                                                {line.logo_url && (
                                                    <img
                                                        src={line.logo_url}
                                                        alt=""
                                                        className="w-3 h-3 object-contain rounded"
                                                    />
                                                )}
                                                <span>{line.name}</span>
                                            </div>
                                        );
                                    })}
                                </>
                            )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 mt-2">
                            <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-orange-100 text-orange-700">
                                {t('project.p1.blockers')}: {project.blockerCount ?? 0}
                            </span>
                            {(project.oldestBlockerDays ?? 0) > 0 && (
                                <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-700">
                                    {t('project.p1.blockerAging')}: {project.oldestBlockerDays}d
                                </span>
                            )}
                        </div>
                        {project.stageChecklistWarning && (
                            <div className={`mt-2 inline-flex items-center px-2.5 py-1 rounded-md text-xs font-medium border ${project.stageGateMode === 'hard_stop'
                                ? 'bg-rose-100 text-rose-800 border-rose-200'
                                : 'bg-amber-100 text-amber-800 border-amber-200'
                                }`}>
                                {(project.stageGateMode === 'hard_stop'
                                    ? t('project.stageGate.blocked.inline')
                                    : t('project.stageGate.warning.inline'))
                                    .replace('{score}', String(project.stageGateScore ?? '-'))
                                    .replace('{threshold}', String(project.stageGateThreshold ?? '-'))
                                    .replace('{missing}', formatStageGateMissing(project.stageGateMissingFields))}
                            </div>
                        )}
                    </>
                )}
                headerActions={(
                    <>
                        {activeTab === 'TASKS' && (
                            <button
                                onClick={() => updateParams({ taskId: 'new', calendarReadonly: null, taskTab: null, taskEdit: null })}
                                className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-sm font-medium"
                            >
                                <Plus size={18} /> <span className="hidden sm:inline">{t('project.tasks.add') || 'Add Task'}</span>
                            </button>
                        )}
                        {activeTab === 'HISTORY' && (
                            <>
                                <div className="relative mr-1">
                                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" size={13} />
                                    <input
                                        type="text"
                                        value={historySearchInput}
                                        onChange={(e) => setHistorySearchInput(e.target.value)}
                                        onCompositionStart={() => setIsHistorySearchComposing(true)}
                                        onCompositionEnd={(e) => {
                                            setIsHistorySearchComposing(false);
                                            setHistorySearchInput(e.currentTarget.value);
                                        }}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter' && !isHistorySearchComposing) {
                                                updateParams({ historySearch: historySearchInput.trim() ? historySearchInput : null });
                                            }
                                        }}
                                        onBlur={() => {
                                            if (!isHistorySearchComposing) {
                                                updateParams({ historySearch: historySearchInput.trim() ? historySearchInput : null });
                                            }
                                        }}
                                        placeholder="Search event history"
                                        className="w-56 pl-8 pr-3 py-2 border border-gray-200 rounded-lg text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
                                    />
                                </div>
                                <button
                                    onClick={() => updateParams({ historyId: 'new', calendarReadonly: null })}
                                    className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-sm font-medium whitespace-nowrap"
                                >
                                    <Plus size={18} /> <span className="hidden sm:inline">{t('project.history.add') || 'Add Event'}</span>
                                </button>
                            </>
                        )}
                        {activeTab === 'SCHEDULE' && (
                            <button
                                onClick={() => updateParams({ scheduleEventId: 'new', calendarReadonly: null })}
                                className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-sm font-medium"
                            >
                                <Plus size={18} /> <span className="hidden sm:inline">{t('project.schedule.add') || 'Add Event'}</span>
                            </button>
                        )}
                        {activeTab === 'MEETING_MINUTES' && (
                            <>
                                <button
                                    onClick={() => updateParams({ recordMeeting: '1', scheduleEventId: null, newEventDate: null, calendarReadonly: null })}
                                    className="flex items-center gap-2 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors shadow-sm font-medium whitespace-nowrap"
                                >
                                    <Mic size={18} /> <span className="hidden sm:inline">{t('project.meetingMinutes.action.record')}</span>
                                </button>
                                <button
                                    onClick={() => updateParams({ scheduleEventId: 'new', newEventDate: new Date().toISOString(), recordMeeting: null, calendarReadonly: null })}
                                    className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-sm font-medium whitespace-nowrap"
                                >
                                    <Plus size={18} /> <span className="hidden sm:inline">{t('project.meetingMinutes.action.addRecord')}</span>
                                </button>
                            </>
                        )}
                        {activeTab === 'DOCUMENTS' && (
                            <button
                                onClick={() => updateParams({ documentId: 'new', calendarReadonly: null })}
                                className="flex items-center gap-2 px-4 py-2 bg-teal-600 text-white rounded-lg hover:bg-teal-700 transition-colors shadow-sm font-medium"
                            >
                                <Plus size={18} /> <span className="hidden sm:inline">{t('project.documents.add')}</span>
                            </button>
                        )}
                        {activeTab === 'DELIVERY_PHASE' && (
                            <button
                                onClick={() => updateParams({ deliveryPhaseAction: 'addPrerequisite', calendarReadonly: null })}
                                className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors shadow-sm font-medium"
                            >
                                <Plus size={18} /> <span className="hidden sm:inline">{deliveryPrerequisiteSet ? (t('project.deliveryPhase.prerequisite.modifyButton') || 'Modify Prerequisite') : (t('project.deliveryPhase.prerequisite.addButton') || 'Add Prerequisite')}</span>
                            </button>
                        )}
                        {activeTab === 'RDTASKS' && (
                            <>
                                <div className="relative mr-1">
                                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" size={13} />
                                    <input
                                        data-up-to-date="4/10" 
                                        type="text"
                                        value={rdTaskSearchInput}
                                        onChange={(e) => setRdTaskSearchInput(e.target.value)}
                                        onCompositionStart={() => setIsRDTaskSearchComposing(true)}
                                        onCompositionEnd={(e) => {
                                            setIsRDTaskSearchComposing(false);
                                            setRdTaskSearchInput(e.currentTarget.value);
                                        }}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter' && !isRDTaskSearchComposing) {
                                                updateParams({ rdTaskSearch: rdTaskSearchInput.trim() ? rdTaskSearchInput : null });
                                            }
                                        }}
                                        onBlur={() => {
                                            if (!isRDTaskSearchComposing) {
                                                updateParams({ rdTaskSearch: rdTaskSearchInput.trim() ? rdTaskSearchInput : null });
                                            }
                                        }}
                                        placeholder={t('rdtask.page.search')}
                                        className="w-48 pl-8 pr-3 py-2 border border-gray-200 rounded-lg text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
                                    />
                                </div>
                                <button
                                    onClick={() => updateParams({ rdTaskId: 'new', calendarReadonly: null })}
                                    className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-sm font-medium"
                                >
                                    <Plus size={18} /> <span className="hidden sm:inline">{t('rdtask.page.addTask') || 'Add Task'}</span>
                                </button>
                            </>
                        )}
                        <div className="relative" ref={moreMenuRef}>
                            <button
                                type="button"
                                onClick={() => setMoreMenuOpen((o) => !o)}
                                className="flex items-center gap-2 px-4 py-2 border border-gray-200 rounded-lg text-gray-700 hover:bg-gray-50 font-medium transition-colors shadow-sm"
                                aria-expanded={moreMenuOpen}
                                aria-haspopup="menu"
                            >
                                <MoreHorizontal size={18} className="shrink-0 text-gray-600" />
                                <span className="hidden sm:inline">{t('project.header.more')}</span>
                                <ChevronDown
                                    size={16}
                                    className={`shrink-0 text-gray-500 transition-transform ${moreMenuOpen ? 'rotate-180' : ''}`}
                                    aria-hidden
                                />
                            </button>
                            {moreMenuOpen ? (
                                <div
                                    className="absolute right-0 mt-2 w-72 max-w-[min(18rem,calc(100vw-2rem))] rounded-xl border border-gray-200 bg-white shadow-lg z-[60] py-2"
                                    role="menu"
                                >
                                    <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => {
                                            setMoreMenuOpen(false);
                                            updateParams({ editProject: 'true' });
                                        }}
                                        className="w-full text-left px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50 flex items-center gap-2"
                                    >
                                        <FileText size={16} className="text-gray-400 shrink-0" />
                                        {t('common.detail')}
                                    </button>
                                    {project ? (
                                        <div className="border-t border-gray-100 mt-1 pt-2 px-2 pb-1">
                                            <FeishuHeaderActions
                                                entityType="project"
                                                binding={feishu.binding}
                                                loading={feishu.loading}
                                                creating={feishu.creating}
                                                pushing={feishu.pushing}
                                                sendingNotice={feishu.sendingNotice}
                                                sendingStartCard={feishu.sendingStartCard}
                                                onCreateGroup={() => {
                                                    setMoreMenuOpen(false);
                                                    feishu.handleCreate();
                                                }}
                                                onPush={() => {
                                                    setMoreMenuOpen(false);
                                                    feishu.handlePush();
                                                }}
                                                onSendStartCard={() => {
                                                    setMoreMenuOpen(false);
                                                    feishu.handleSendStartCard();
                                                }}
                                                onDelete={() => {
                                                    setMoreMenuOpen(false);
                                                    feishu.handleDelete();
                                                }}
                                                menuVariant
                                            />
                                        </div>
                                    ) : null}
                                </div>
                            ) : null}
                        </div>
                    </>
                )}
                postTabsContent={activeTab === 'HISTORY' ? (
                    <div className="px-6 py-3 border-b border-gray-100 bg-white flex flex-wrap items-center gap-2">
                        {historyQuickTags.map((tag) => {
                            const isActive = historyTagFilterIds.includes(tag.id);
                            const nextIds = isActive
                                ? historyTagFilterIds.filter((id) => id !== tag.id)
                                : [...historyTagFilterIds, tag.id];
                            return (
                                <button
                                    key={tag.id}
                                    type="button"
                                    onClick={() => updateParams({ historyTags: nextIds.length > 0 ? nextIds.join(',') : null })}
                                    className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${isActive
                                        ? 'bg-blue-50 text-blue-700 border-blue-200'
                                        : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'
                                        }`}
                                >
                                    <Tag size={10} />
                                    {tag.name}
                                </button>
                            );
                        })}
                        {historyQuickCreators.map((creator) => {
                            const isActive = historyCreatorFilters.includes(creator);
                            const nextCreators = isActive
                                ? historyCreatorFilters.filter((item) => item !== creator)
                                : [...historyCreatorFilters, creator];
                            return (
                                <button
                                    key={creator}
                                    type="button"
                                    onClick={() => updateParams({ historyCreators: nextCreators.length > 0 ? nextCreators.join(',') : null })}
                                    className={`inline-flex items-center px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${isActive
                                        ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                        : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'
                                        }`}
                                >
                                    {creator}
                                </button>
                            );
                        })}
                        <DatePicker
                            className="ml-auto w-[140px]"
                            value={historyStartDate}
                            onChange={(value) => updateParams({ historyStartDate: value || null })}
                            placeholder={t('project.history.dateRange')}
                        />
                        <span className="text-gray-400 text-xs">-</span>
                        <DatePicker
                            className="w-[140px]"
                            value={historyEndDate}
                            onChange={(value) => updateParams({ historyEndDate: value || null })}
                            placeholder={t('project.history.dateRange')}
                        />
                        {(historyTagFilterIds.length > 0 || historyCreatorFilters.length > 0 || historyStartDate || historyEndDate) && (
                            <button
                                type="button"
                                onClick={() => updateParams({ historyTags: null, historyCreators: null, historyStartDate: null, historyEndDate: null, historySearch: null })}
                                className="text-xs text-blue-600 hover:text-blue-700 font-medium"
                            >
                                {t('project.history.clearFilters')}
                            </button>
                        )}
                    </div>
                ) : null}
                tabs={(
                    <>
                        <button
                            onClick={() => setActiveTab('HISTORY')}
                            className={`px-6 py-4 font-medium text-sm transition-colors border-b-2 whitespace-nowrap flex items-center gap-2 ${activeTab === 'HISTORY' ? 'border-blue-500 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
                        >
                            <FileText size={16} /> {t('project.drawer.tab.history')}
                        </button>
                        <button
                            onClick={() => setActiveTab('SALES_MODULES')}
                            className={`px-6 py-4 font-medium text-sm transition-colors border-b-2 whitespace-nowrap flex items-center gap-2 ${activeTab === 'SALES_MODULES' ? 'border-blue-500 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
                        >
                            <Package size={16} /> {t('project.drawer.tab.salesModules') || 'Sales Modules'}
                        </button>
                        <button
                            onClick={() => setActiveTab('TICKETS')}
                            className={`px-6 py-4 font-medium text-sm transition-colors border-b-2 whitespace-nowrap flex items-center gap-2 ${activeTab === 'TICKETS' ? 'border-blue-500 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
                        >
                            <MessageSquare size={16} /> {t('project.drawer.tab.tickets')}
                        </button>
                        <button
                            onClick={() => setActiveTab('TASKS')}
                            className={`px-6 py-4 font-medium text-sm transition-colors border-b-2 whitespace-nowrap flex items-center gap-2 ${activeTab === 'TASKS' ? 'border-blue-500 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
                        >
                            <ListTodo size={16} /> {t('project.drawer.tab.tasks')}
                            {project.unfinishedTaskCount != null && project.unfinishedTaskCount > 0 && (
                                <span className="flex items-center justify-center min-w-[18px] h-4.5 px-1 text-[10px] font-bold text-white bg-red-500 rounded-full">
                                    {project.unfinishedTaskCount}
                                </span>
                            )}
                        </button>
                        <button
                            onClick={() => setActiveTab('RDTASKS')}
                            className={`px-6 py-4 font-medium text-sm transition-colors border-b-2 whitespace-nowrap flex items-center gap-2 ${activeTab === 'RDTASKS'
                                    ? 'border-blue-500 text-blue-600'
                                    : 'border-transparent text-gray-500 hover:text-gray-700'
                                }`}
                        >
                            <Code size={16} /> {t('project.drawer.tab.rdTasks') || 'Tasks'}
                            {urgentRDTaskCount > 0 && (
                                <span className="flex items-center justify-center min-w-[18px] h-4.5 px-1 text-[10px] font-bold text-white bg-red-500 rounded-full">
                                    {urgentRDTaskCount}
                                </span>
                            )}
                        </button>
                        <button
                            onClick={() => setActiveTab('MEETING_MINUTES')}
                            className={`px-6 py-4 font-medium text-sm transition-colors border-b-2 whitespace-nowrap flex items-center gap-2 ${activeTab === 'MEETING_MINUTES' ? 'border-blue-500 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
                        >
                            <Users size={16} /> {t('project.drawer.tab.meetingMinutes')}
                        </button>
                        <button
                            onClick={() => setActiveTab('SCHEDULE')}
                            className={`px-6 py-4 font-medium text-sm transition-colors border-b-2 whitespace-nowrap flex items-center gap-2 ${activeTab === 'SCHEDULE' ? 'border-blue-500 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
                        >
                            <Calendar size={16} /> {t('project.drawer.tab.schedule') || 'Schedule'}
                        </button>
                        <button
                            onClick={() => setActiveTab('DOCUMENTS')}
                            className={`px-6 py-4 font-medium text-sm transition-colors border-b-2 whitespace-nowrap flex items-center gap-2 ${activeTab === 'DOCUMENTS' ? 'border-blue-500 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
                        >
                            <FolderOpen size={16} /> {t('project.drawer.tab.documents') || 'Documents'}
                        </button>
                        <button
                            onClick={() => setActiveTab('DELIVERY_PHASE')}
                            className={`px-6 py-4 font-medium text-sm transition-colors border-b-2 whitespace-nowrap flex items-center gap-2 ${activeTab === 'DELIVERY_PHASE' ? 'border-blue-500 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}
                        >
                            <Package size={16} /> {t('project.drawer.tab.deliveryPhase') || 'Delivery Process'}
                        </button>
                        {activeTab === 'RDTASKS' && (
                            <>
                                <div className="flex-1" />
                                <div className="flex items-center pr-2" ref={rdTaskColumnsRef}>
                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            if (showRDTaskColumnsDropdown) {
                                                setShowRDTaskColumnsDropdown(false);
                                            } else {
                                                const rect = e.currentTarget.getBoundingClientRect();
                                                setRdTaskColumnsDropdownPos({ top: rect.bottom + 4, left: rect.right - 240 });
                                                setShowRDTaskColumnsDropdown(true);
                                            }
                                        }}
                                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${showRDTaskColumnsDropdown ? 'bg-indigo-50 border-indigo-200 text-indigo-700' : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50'}`}
                                        title={t('requirement.table.chooseColumns') || 'Choose Columns'}
                                    >
                                        <Columns2 size={14} />
                                        <span className="hidden sm:inline">{t('requirement.table.columns') || 'Columns'}</span>
                                    </button>
                                </div>
                            </>
                        )}
                    </>
                )}
            >
                {activeTab === 'TICKETS' && (
                    <div className="w-full max-w-5xl">
                        {projectTicketsLoading ? (
                            <div className="flex justify-center py-12">
                                <Loader2 className="animate-spin text-blue-600" size={28} />
                            </div>
                        ) : projectTickets.length === 0 ? (
                            <p className="text-sm text-gray-500 py-6">{t('project.tab.ticketsEmpty')}</p>
                        ) : (
                            <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm">
                                <table className="min-w-full text-sm">
                                    <thead className="bg-gray-50 text-gray-600 border-b border-gray-200">
                                        <tr>
                                            <th className="text-left px-4 py-3 font-medium">{t('ticket.table.title')}</th>
                                            <th className="text-left px-4 py-3 font-medium whitespace-nowrap">{t('ticket.table.status')}</th>
                                            <th className="text-left px-4 py-3 font-medium whitespace-nowrap">{t('ticket.table.priority')}</th>
                                            <th className="text-left px-4 py-3 font-medium whitespace-nowrap">{t('ticket.table.updatedAt')}</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {projectTickets.map((tk) => (
                                            <tr key={tk.id} className="border-b border-gray-100 last:border-0 hover:bg-gray-50">
                                                <td className="px-4 py-3">
                                                    <Link
                                                        to={`/tickets/${tk.id}`}
                                                        className="text-blue-600 hover:text-blue-800 font-medium"
                                                    >
                                                        {tk.title}
                                                    </Link>
                                                </td>
                                                <td className="px-4 py-3 text-gray-700">{tk.status}</td>
                                                <td className="px-4 py-3 text-gray-700">
                                                    {tk.priority
                                                        ? t(`ticket.priority.${tk.priority}` as 'ticket.priority.Low') || tk.priority
                                                        : '-'}
                                                </td>
                                                <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                                                    {tk.updatedAt
                                                        ? new Date(tk.updatedAt).toLocaleString()
                                                        : '-'}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                )}
                {activeTab === 'TASKS' && (
                    <div className="max-w-4xl">
                        <ProjectDrawerTasks
                            projectId={project.id}
                            projectName={project.name}
                            projectProductLineIds={Array.isArray(project.productLineIds) ? project.productLineIds : []}
                            customerId={project.customerId}
                            members={members}
                            projectMemberIds={project.members}
                            onTaskUpdate={handleTaskUpdate}
                        />
                    </div>
                )}
                {activeTab === 'RDTASKS' && (
                    <div className="w-full">
                        <ProjectDrawerRDTasks
                            projectId={project.id}
                            projectName={project.name}
                            customerId={project.customerId}
                            members={members}
                            projectProductLineIds={Array.isArray(project.productLineIds) ? project.productLineIds : []}
                            searchQuery={rdTaskSearch}
                            groupBy={rdTaskGroupBy}
                            visibleColumns={rdTaskVisibleColumns}
                            columnOrder={rdTaskColumnOrder}
                            onUrgentCountUpdate={handleUrgentCountUpdate}
                            onColumnVisibleChange={setRdTaskColumnVisible}
                            onColumnOrderChange={(order) => {
                                setRdTaskColumnOrder(order);
                                try { localStorage.setItem(PROJECT_RDTASK_COL_ORDER_KEY, JSON.stringify(order)); } catch { /* ignore */ }
                            }}
                            onGroupByChange={(gb) => updateParams({ rdTaskGroupBy: gb === 'none' ? null : gb })}
                        />
                    </div>
                )}
                {activeTab === 'HISTORY' && (
                    <div className="max-w-4xl">
                        <ProjectDrawerHistory projectId={project.id} />
                    </div>
                )}
                {activeTab === 'SCHEDULE' && (
                    <div className="w-full h-full">
                        <ProjectDrawerSchedule projectId={project.id} customerId={project.customerId} />
                    </div>
                )}
                {activeTab === 'MEETING_MINUTES' && (
                    <div className="w-full h-full">
                        <ProjectDrawerMeetingMinutes
                            projectId={project.id}
                            members={members}
                            contacts={customer?.contacts || []}
                        />
                    </div>
                )}
                {activeTab === 'DOCUMENTS' && (
                    <div className="w-full h-full">
                        <ProjectDrawerDocuments projectId={project.id} />
                    </div>
                )}
                {activeTab === 'DELIVERY_PHASE' && (
                    <div className="w-full">
                        <ProjectDrawerDeliveryPhase
                            projectId={project.id}
                            action={searchParams.get('deliveryPhaseAction')}
                            onActionHandled={() => updateParams({ deliveryPhaseAction: null })}
                            onPrerequisiteSetChange={setDeliveryPrerequisiteSet}
                        />
                    </div>
                )}
                {activeTab === 'SALES_MODULES' && (
                    <div className="w-full">
                        <ProjectDetailSalesModules
                            selectedIds={customer?.salesModuleIds || []}
                            productLines={productLines}
                        />
                    </div>
                )}
                {activeTab === 'ORDERS' && (
                    <ProjectDetailOrdersPlaceholder projectId={project.id} />
                )}

            </StandardSubPage>

            <ProjectDrawer
                isOpen={isDrawerOpen}
                onClose={() => updateParams({ editProject: null })}
                initialProject={project}
                onSave={handleSave}
                onDelete={handleDeleteProject}
                isSaving={isSaving}
                initialTab="OVERVIEW"
            />

            <ProjectChecklistDrawer
                isOpen={searchParams.get('checklist') === 'true'}
                onClose={() => updateParams({ checklist: null })}
                projectId={project.id}
                productLines={productLines}
            />

            {showRDTaskColumnsDropdown && rdTaskColumnsDropdownPos && createPortal(
                <div
                    className="columns-dropdown bg-white border border-gray-200 rounded-lg shadow-lg min-w-[240px] z-[9999]"
                    style={{ position: 'fixed', top: rdTaskColumnsDropdownPos.top, left: Math.max(8, rdTaskColumnsDropdownPos.left) }}
                >
                    <div className="px-4 py-2 border-b border-gray-100">
                        <label className="flex items-center gap-2 cursor-pointer text-sm font-medium text-gray-700">
                            <input
                                type="checkbox"
                                checked={rdTaskAllColumnsVisible}
                                onChange={(e) => {
                                    const next = DEFAULT_PROJECT_RDTASK_COLUMN_ORDER.reduce((acc, id) => ({ ...acc, [id]: e.target.checked }), {} as Record<ProjectRDTaskColumnId, boolean>);
                                    setRdTaskVisibleColumns(next);
                                    try { localStorage.setItem(PROJECT_RDTASK_VISIBLE_COLS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
                                }}
                                className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                            />
                            <span>{t('requirement.table.selectAll') || 'Select All'}</span>
                        </label>
                    </div>
                    <div className="py-1 flex flex-col max-h-72 overflow-y-auto">
                        {rdTaskColumnOrder.map(colId => {
                            const col = PROJECT_RDTASK_COLUMNS.find(c => c.id === colId);
                            if (!col) return null;
                            const isTitle = colId === 'title';
                            return (
                                <div
                                    key={colId}
                                    className={`flex items-center gap-2 px-4 py-2 hover:bg-gray-100 text-sm text-gray-700 ${rdTaskDraggedCol === colId ? 'opacity-50 bg-indigo-50' : ''}`}
                                    draggable
                                    onDragStart={() => setRdTaskDraggedCol(colId)}
                                    onDragOver={(e) => e.preventDefault()}
                                    onDrop={() => {
                                        if (!rdTaskDraggedCol || rdTaskDraggedCol === colId) { setRdTaskDraggedCol(null); return; }
                                        const fromIdx = rdTaskColumnOrder.indexOf(rdTaskDraggedCol);
                                        const toIdx = rdTaskColumnOrder.indexOf(colId);
                                        if (fromIdx < 0 || toIdx < 0) { setRdTaskDraggedCol(null); return; }
                                        const next = [...rdTaskColumnOrder];
                                        next.splice(fromIdx, 1);
                                        next.splice(toIdx, 0, rdTaskDraggedCol);
                                        setRdTaskColumnOrder(next);
                                        try { localStorage.setItem(PROJECT_RDTASK_COL_ORDER_KEY, JSON.stringify(next)); } catch { /* ignore */ }
                                        setRdTaskDraggedCol(null);
                                    }}
                                    onDragEnd={() => setRdTaskDraggedCol(null)}
                                >
                                    <label className="flex items-center gap-2 cursor-pointer flex-1 min-w-0">
                                        <input
                                            type="checkbox"
                                            checked={rdTaskVisibleColumns[colId] !== false}
                                            onChange={() => setRdTaskColumnVisible(colId, !(rdTaskVisibleColumns[colId] !== false))}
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
                            onClick={resetRdTaskColumnSettings}
                            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs text-gray-500 hover:text-indigo-600 hover:bg-indigo-50 rounded transition-colors"
                        >
                            <RotateCcw size={12} />
                            {t('requirement.table.resetColumnsToDefault') || 'Reset to Default'}
                        </button>
                    </div>
                </div>,
                document.body
            )}
        </>
    );
};

export default ProjectDetail;
