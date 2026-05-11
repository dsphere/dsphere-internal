
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { Ticket, Customer, CustomerDirectoryMember, CustomerStatus, ProductLine, SalesMember, TicketDashboardStats, TicketListQuery } from '../../types';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { Search, Plus, AlertCircle, Clock, CheckCircle2, XCircle, Loader2, ChevronDown, Sparkles, Building2, MessageSquarePlus, ArrowRight, ArrowDown, ArrowUp, ArrowUpDown, Star, Ticket as TicketIcon, Settings, CheckSquare, Square, Trash2 } from 'lucide-react';
import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';
import { createPortal } from 'react-dom';
import AiTicketModal from './AiTicketModal';
import { useDialog } from '../../hooks/useDialog';
import { useAuth } from '../../contexts/useAuth';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import UiButton from '../uicontrols/UiButton';
import ListColumnFilter from '../uicontrols/ListColumnFilter';
import CardListSearhBox from '../uicontrols/CardListSearhBox';
import CrewScheduling from './CrewScheduling';
import TicketRequirementsList from './TicketRequirementsList';
import TicketDrawer from './TicketDrawer';
import { getPrivateAvatarProxyUrl } from '../../utils/avatar';
import { reportUsage } from '../../utils/reportUsage';
import { canAccessTicketAutomationSettingsPage, canViewPageTab } from '../../utils/accessControl';
import { LOGGED_IN_USER_ROLE_NAME, TICKETS_TAB_KEY, type TicketsTabId } from '../../constants/permissions';
import TicketAutomationSettingsDrawer from './TicketAutomationSettingsDrawer';
import { parseTicketAutomationTabParam, type TicketAutomationTabId } from './ticketAutomationConstants';
import SavedViewBar from '../uicontrols/SavedViewBar';
import CardListFooterPager from '../uicontrols/CardListFooterPager';

/** Default: hide 已完成/已解决 (Closed, Resolved); user can include them via status filter. */
const TICKET_OPEN_STATUSES = ['Open', 'In Progress', 'Pending Customer'];
const TICKET_ALL_STATUSES = ['Open', 'In Progress', 'Pending Customer', 'Paused', 'Resolved', 'Closed'];

/** Debounce applied to API + list filtering so IME / backspace does not refetch on every keystroke. */
const TICKET_LIST_SEARCH_DEBOUNCE_MS = 400;

/** Mirrors `server/modules/tickets/ticket.service.js` TICKET_TRANSITIONS; `canTransition` allows same status. */
const TICKET_STATUS_TRANSITIONS: Record<string, string[]> = {
    Open: ['In Progress', 'Pending Customer', 'Paused', 'Resolved'],
    'In Progress': ['Pending Customer', 'Paused', 'Resolved', 'Open'],
    'Pending Customer': ['In Progress', 'Paused', 'Resolved', 'Closed'],
    Paused: ['In Progress', 'Open'],
    Resolved: ['Closed', 'In Progress'],
    Closed: ['In Progress'],
};

const allowedTargetStatusesForCurrent = (current: string): Set<string> => {
    const s = current || 'Open';
    const next = TICKET_STATUS_TRANSITIONS[s] || [];
    return new Set([s, ...next]);
};

const TicketList: React.FC = () => {
    const { t } = useLanguage();
    const navigate = useNavigate();
    const location = useLocation();
    const [searchParams, setSearchParams] = useSearchParams();
    const SafeBuildingIcon = (Building2 as any) || (() => null);
    const SafeMessageSquarePlusIcon = (MessageSquarePlus as any) || (() => null);
    const { dialogConfig, showError, showApiError, showDialog, closeDialog, showSuccess, showWarning } = useDialog();
    const { user } = useAuth();
    const currentUserId = user?.id != null ? String(user.id) : '';
    const allowedTicketTabs = useMemo(() => {
        const all: TicketsTabId[] = ['dashboard', 'tickets'];
        return all.filter((id) => canViewPageTab(user, TICKETS_TAB_KEY, id));
    }, [user]);
    const [tickets, setTickets] = useState<Ticket[]>([]);
    const [customers, setCustomers] = useState<Array<{ id: string; companyName: string; shortName?: string; logo?: string }>>([]);
    const [ticketMembers, setTicketMembers] = useState<SalesMember[]>([]);
    const [schedulingMembers, setSchedulingMembers] = useState<SalesMember[]>([]);
    const [loading, setLoading] = useState(true);
    const [serverDashboardStats, setServerDashboardStats] = useState<TicketDashboardStats | null>(null);
    const [starredTicketIds, setStarredTicketIds] = useState<Set<string>>(new Set());
    const [selectedTicketIds, setSelectedTicketIds] = useState<string[]>([]);
    const [batchStatus, setBatchStatus] = useState('');
    const [batchAssignee, setBatchAssignee] = useState('');
    const [batchPriority, setBatchPriority] = useState('');
    const [isBatchApplying, setIsBatchApplying] = useState(false);
    const [isBatchDeleting, setIsBatchDeleting] = useState(false);
    const [isCreateDrawerOpen, setIsCreateDrawerOpen] = useState(false);
    const [createDrawerCustomers, setCreateDrawerCustomers] = useState<Customer[]>([]);
    const [createDrawerMembers, setCreateDrawerMembers] = useState<SalesMember[]>([]);
    const [createDrawerProductLines, setCreateDrawerProductLines] = useState<ProductLine[]>([]);
    const [isCreateDrawerLoading, setIsCreateDrawerLoading] = useState(false);
    const [automationSettingsDrawerOpen, setAutomationSettingsDrawerOpen] = useState(false);
    const [automationSettingsInitialTab, setAutomationSettingsInitialTab] = useState<TicketAutomationTabId>('BASIC');
    const [ticketListPage, setTicketListPage] = useState(1);
    const [ticketListPageSize, setTicketListPageSize] = useState(20);
    const [ticketListTotal, setTicketListTotal] = useState(0);

    // URL State
    const tabParam = (searchParams.get('tab') as 'dashboard' | 'tickets' | 'scheduling' | 'requirements') || 'tickets';
    const urlSearchQuery = searchParams.get('q') || '';
    const [searchTerm, setSearchTerm] = useState(urlSearchQuery);
    const [debouncedSearchTerm, setDebouncedSearchTerm] = useState(urlSearchQuery);

    useEffect(() => {
        const timer = window.setTimeout(() => setDebouncedSearchTerm(searchTerm), TICKET_LIST_SEARCH_DEBOUNCE_MS);
        return () => window.clearTimeout(timer);
    }, [searchTerm]);

    useEffect(() => {
        setSearchTerm(urlSearchQuery);
        setDebouncedSearchTerm(urlSearchQuery);
    }, [urlSearchQuery]);

    const statusFilter = searchParams.get('status') ? searchParams.get('status')!.split(',') : [];
    /** When no status in URL, default to open-only (display + logic); keeps filter checkboxes in sync. */
    const effectiveStatusFilter = statusFilter.length > 0 ? statusFilter : TICKET_OPEN_STATUSES;
    const priorityFilter = searchParams.get('priority') ? searchParams.get('priority')!.split(',') : [];
    const customerFilter = searchParams.get('customer') ? searchParams.get('customer')!.split(',') : [];
    const assigneeFilter = searchParams.get('assignee') ? searchParams.get('assignee')!.split(',') : [];
    const createdByFilter = searchParams.get('createdBy') ? searchParams.get('createdBy')!.split(',') : [];
    const slaFilter = searchParams.get('sla') || '';
    const globalTicketFilter = searchParams.get('globalTicket') === 'true';
    const prioritySort = searchParams.get('prioritySort') as 'asc' | 'desc' | null;
    const createdSort = searchParams.get('createdSort') as 'asc' | 'desc' | null;
    const creatorSort = searchParams.get('creatorSort') as 'asc' | 'desc' | null;
    const assigneeSort = searchParams.get('assigneeSort') as 'asc' | 'desc' | null;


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

    const setActiveTab = (tab: 'dashboard' | 'tickets' | 'scheduling' | 'requirements') => {
        updateParams({ tab });
    };

    type TicketListTabId = 'dashboard' | 'tickets' | 'scheduling' | 'requirements';

    const activeTab = useMemo((): TicketListTabId => {
        if (tabParam === 'scheduling' || tabParam === 'requirements') return tabParam;
        if (allowedTicketTabs.length === 0) {
            if (tabParam === 'dashboard' || tabParam === 'tickets') return 'requirements';
            return tabParam;
        }
        if (allowedTicketTabs.includes(tabParam as TicketsTabId)) return tabParam;
        return allowedTicketTabs[0];
    }, [tabParam, allowedTicketTabs]);

    useEffect(() => {
        if (activeTab === tabParam) return;
        setSearchParams((prev) => {
            const next = new URLSearchParams(prev);
            next.set('tab', activeTab);
            return next;
        }, { replace: true });
    }, [activeTab, tabParam, setSearchParams]);

    useEffect(() => {
        const raw = searchParams.get('openAutomation');
        if (raw !== '1' && raw !== 'true') return;
        const autoTab = parseTicketAutomationTabParam(searchParams.get('autoTab'));
        setSearchParams((prev) => {
            const next = new URLSearchParams(prev);
            next.delete('openAutomation');
            next.delete('autoTab');
            return next;
        }, { replace: true });
        if (!canAccessTicketAutomationSettingsPage(user)) return;
        setAutomationSettingsInitialTab(autoTab ?? 'BASIC');
        setAutomationSettingsDrawerOpen(true);
    }, [searchParams, user, setSearchParams]);

    const setStatusFilter = (statuses: string[]) => {
        updateParams({ status: statuses.length > 0 ? statuses.join(',') : null });
    };

    const setPriorityFilter = (priorities: string[]) => {
        updateParams({ priority: priorities.length > 0 ? priorities.join(',') : null });
    };

    const setCustomerFilter = (customers: string[]) => {
        updateParams({ customer: customers.length > 0 ? customers.join(',') : null });
    };

    const setCreatedByFilter = (creators: string[]) => {
        updateParams({ createdBy: creators.length > 0 ? creators.join(',') : null });
    };

    const setAssigneeFilter = (assignees: string[]) => {
        updateParams({ assignee: assignees.length > 0 ? assignees.join(',') : null });
    };

    const setSlaFilter = (sla: '' | 'due_today' | 'at_risk' | 'breached') => {
        updateParams({ sla: sla || null });
    };

    const setGlobalTicketFilter = (enabled: boolean) => {
        updateParams({ globalTicket: enabled ? 'true' : null });
    };

    useEffect(() => {
        setTicketListPage(1);
    }, [
        activeTab,
        debouncedSearchTerm,
        statusFilter.join(','),
        priorityFilter.join(','),
        customerFilter.join(','),
        assigneeFilter.join(','),
        createdByFilter.join(','),
        prioritySort,
        createdSort,
        creatorSort,
        assigneeSort,
        slaFilter,
        globalTicketFilter
    ]);

    const handlePrioritySort = () => {
        if (prioritySort === null) {
            updateParams({ prioritySort: 'desc', createdSort: null, creatorSort: null, assigneeSort: null });
        } else if (prioritySort === 'desc') {
            updateParams({ prioritySort: 'asc', createdSort: null, creatorSort: null, assigneeSort: null });
        } else {
            updateParams({ prioritySort: null });
        }
    };

    const handleCreatedSort = () => {
        if (createdSort === null) {
            updateParams({ createdSort: 'desc', prioritySort: null, creatorSort: null, assigneeSort: null });
        } else if (createdSort === 'desc') {
            updateParams({ createdSort: 'asc', prioritySort: null, creatorSort: null, assigneeSort: null });
        } else {
            updateParams({ createdSort: null });
        }
    };

    const handleCreatorSort = () => {
        if (creatorSort === null) {
            updateParams({ creatorSort: 'desc', prioritySort: null, createdSort: null, assigneeSort: null });
        } else if (creatorSort === 'desc') {
            updateParams({ creatorSort: 'asc', prioritySort: null, createdSort: null, assigneeSort: null });
        } else {
            updateParams({ creatorSort: null });
        }
    };

    const handleAssigneeSort = () => {
        if (assigneeSort === null) {
            updateParams({ assigneeSort: 'desc', prioritySort: null, createdSort: null, creatorSort: null });
        } else if (assigneeSort === 'desc') {
            updateParams({ assigneeSort: 'asc', prioritySort: null, createdSort: null, creatorSort: null });
        } else {
            updateParams({ assigneeSort: null });
        }
    };

    const isAiModalOpen = searchParams.get('modal') === 'ai';

    const setIsAiModalOpen = (open: boolean) => {
        updateParams({ modal: open ? 'ai' : null });
    };

    // Column filter dropdown state
    const [showCustomerFilter, setShowCustomerFilter] = useState(false);
    const [showPriorityFilter, setShowPriorityFilter] = useState(false);
    const [showStatusFilter, setShowStatusFilter] = useState(false);
    const [showAssigneeFilter, setShowAssigneeFilter] = useState(false);
    const [showCreatedByFilter, setShowCreatedByFilter] = useState(false);
    const ticketsV2Available = typeof (api as any).getTicketsV2 === 'function';

    const buildTicketsV2ListQuery = useCallback((): TicketListQuery => {
        const statuses = statusFilter.length > 0 ? statusFilter : TICKET_OPEN_STATUSES;
        return {
            q: debouncedSearchTerm || undefined,
            statuses,
            priorities: priorityFilter.length > 0 ? priorityFilter : undefined,
            assigneeIds: assigneeFilter.length > 0 ? assigneeFilter : undefined,
            createdByIds: createdByFilter.length > 0 ? createdByFilter : undefined,
            customerId: customerFilter.length === 1 ? customerFilter[0] : undefined,
            customerIds: customerFilter.length > 1 ? customerFilter : undefined
        };
    }, [
        debouncedSearchTerm,
        statusFilter.join(','),
        priorityFilter.join(','),
        assigneeFilter.join(','),
        createdByFilter.join(','),
        customerFilter.join(',')
    ]);

    const mapDirectoryMembersToSalesMembers = (rows: CustomerDirectoryMember[]): SalesMember[] =>
        (Array.isArray(rows) ? rows : []).map((member) => ({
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

    const mapDirectoryCustomersToCustomerType = (
        rows: Array<{ id: string; companyName: string; shortName?: string; logo?: string }>
    ): Customer[] =>
        (Array.isArray(rows) ? rows : []).map((customer) => ({
            id: String(customer.id),
            companyName: customer.companyName || customer.shortName || '-',
            shortName: customer.shortName || customer.companyName || '-',
            logo: customer.logo,
            industry: '',
            status: CustomerStatus.Active,
            addresses: [],
            website: '',
            contacts: [],
            interactions: [],
            tags: []
        }));

    useEffect(() => {
        if (activeTab !== 'scheduling') return;
        let mounted = true;
        (async () => {
            try {
                const fetchedMembers = await api.getCustomerDirectoryMembers();
                if (mounted) setSchedulingMembers(mapDirectoryMembersToSalesMembers(Array.isArray(fetchedMembers) ? fetchedMembers : []));
            } catch (error) {
                console.error('Error loading scheduling members:', error);
            }
        })();
        return () => { mounted = false; };
    }, [activeTab]);

    useEffect(() => {
        if (!['tickets', 'dashboard'].includes(activeTab)) return;
        if (!ticketsV2Available && tickets.length > 0) return;
        let mounted = true;
        loadTicketsData(mounted);
        return () => { mounted = false; };
    }, [
        activeTab,
        ticketsV2Available,
        ticketListPage,
        ticketListPageSize,
        debouncedSearchTerm,
        statusFilter.join(','),
        priorityFilter.join(','),
        customerFilter.join(','),
        assigneeFilter.join(','),
        createdByFilter.join(',')
    ]);

    useEffect(() => {
        if (!['tickets', 'dashboard'].includes(activeTab)) return;
        let mounted = true;
        (async () => {
            try {
                const ids = await api.getStarredTicketIds();
                if (mounted) setStarredTicketIds(new Set(ids));
            } catch (error) {
                console.error('Error loading starred tickets:', error);
                if (mounted) setStarredTicketIds(new Set());
            }
        })();
        return () => { mounted = false; };
    }, [activeTab]);

    useEffect(() => {
        if (activeTab !== 'dashboard') return;
        let mounted = true;
        const loadDashboardStats = async () => {
            try {
                const listQuery = buildTicketsV2ListQuery();
                if (
                    typeof (api as any).getTicketsDashboardStats === 'function'
                ) {
                    const stats: TicketDashboardStats = await (api as any).getTicketsDashboardStats(listQuery);
                    if (!mounted) return;
                    setServerDashboardStats(stats);
                    return;
                }

                if (!mounted) return;
                setServerDashboardStats(null);
            } catch (error) {
                console.error('Error loading ticket dashboard stats:', error);
            }
        };
        loadDashboardStats();
        return () => {
            mounted = false;
        };
    }, [activeTab, buildTicketsV2ListQuery]);

    useEffect(() => {
        if (activeTab !== 'tickets') return;
        const customerIds = Array.from(new Set(
            tickets
                .map((ticket) => String(ticket.customerId || '').trim())
                .filter(Boolean)
        ));
        const memberIds = Array.from(new Set(
            tickets
                .flatMap((ticket) => [ticket.createdBy, ticket.assignedTo])
                .map((id) => String(id || '').trim())
                .filter(Boolean)
        ));
        let mounted = true;
        (async () => {
            try {
                const [customerRows, memberRows] = await Promise.all([
                    api.getCustomerDirectory(customerIds),
                    api.getCustomerDirectoryMembers(memberIds)
                ]);
                if (!mounted) return;
                setCustomers(Array.isArray(customerRows) ? customerRows : []);
                setTicketMembers(mapDirectoryMembersToSalesMembers(Array.isArray(memberRows) ? memberRows : []));
            } catch (error) {
                console.error('Error loading ticket scoped directory data:', error);
            }
        })();
        return () => { mounted = false; };
    }, [activeTab, tickets]);

    // Handle URL deep linking - Removed as state is now derived from searchParams


    // Close filter dropdowns when clicking outside
    useEffect(() => {
        if (!showCustomerFilter && !showPriorityFilter && !showStatusFilter && !showAssigneeFilter && !showCreatedByFilter) return;

        const handleClickOutside = (event: MouseEvent) => {
            const target = event.target as HTMLElement;
            if (!target.closest('.filter-dropdown') && !target.closest('.filter-button')) {
                setShowCustomerFilter(false);
                setShowPriorityFilter(false);
                setShowStatusFilter(false);
                setShowAssigneeFilter(false);
                setShowCreatedByFilter(false);
            }
        };

        const timeoutId = setTimeout(() => {
            document.addEventListener('mousedown', handleClickOutside);
        }, 10);

        return () => {
            clearTimeout(timeoutId);
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, [showCustomerFilter, showPriorityFilter, showStatusFilter, showAssigneeFilter, showCreatedByFilter]);

    const loadTicketsData = async (mounted: boolean) => {
        try {
            if (mounted) setLoading(true);
            let fetchedTickets: Ticket[] = [];
            if (ticketsV2Available) {
                const v2Result = await api.getTicketsV2({
                    ...buildTicketsV2ListQuery(),
                    sortBy: 'updatedAt',
                    sortDir: 'desc',
                    page: ticketListPage,
                    pageSize: ticketListPageSize
                });
                fetchedTickets = Array.isArray(v2Result?.data) ? v2Result.data : [];
                if (mounted) {
                    const nextPage = Number(v2Result?.pagination?.page || ticketListPage);
                    const nextPageSize = Number(v2Result?.pagination?.pageSize || ticketListPageSize);
                    const nextTotal = Number(v2Result?.pagination?.total || 0);
                    setTicketListPage(nextPage > 0 ? nextPage : 1);
                    setTicketListPageSize(nextPageSize > 0 ? nextPageSize : 20);
                    setTicketListTotal(nextTotal >= 0 ? nextTotal : 0);
                }
            } else {
                fetchedTickets = await api.getTickets();
                if (mounted) {
                    setTicketListTotal(Array.isArray(fetchedTickets) ? fetchedTickets.length : 0);
                }
            }
            if (mounted) {
                setTickets(Array.isArray(fetchedTickets) ? fetchedTickets : []);
            }
        } catch (error) {
            console.error('Error loading tickets:', error);
        } finally {
            if (mounted) setLoading(false);
        }
    };

    const handleAddNew = async () => {
        setIsCreateDrawerOpen(true);
        setIsCreateDrawerLoading(true);
        try {
            const productLines = await api.getProductLines();
            setCreateDrawerCustomers([]);
            setCreateDrawerMembers([]);
            setCreateDrawerProductLines(Array.isArray(productLines) ? productLines : []);
        } catch (error) {
            console.error('Error loading ticket creation drawer data:', error);
            showApiError(error, t('error.load.generic') || 'Failed to load');
        } finally {
            setIsCreateDrawerLoading(false);
        }
    };

    const handleCreateFromDrawer = async (ticketData: Partial<Ticket>) => {
        try {
            const created = await api.createTicket(ticketData);
            setIsCreateDrawerOpen(false);
            reportUsage('TICKETS', 'create');
            await loadTicketsData(true);
            if (created?.id) {
                navigate(`/tickets/${created.id}`, {
                    state: { from: `${location.pathname}${location.search}` }
                });
            }
        } catch (error) {
            console.error('Error creating ticket from drawer:', error);
            showError('Failed to create ticket');
        }
    };

    const handleRowClick = (ticket: Ticket) => {
        navigate(`/tickets/${ticket.id}`, {
            state: { from: `${location.pathname}${location.search}` }
        });
    };

    const handleFollowUpClick = (ticket: Ticket, e: React.MouseEvent) => {
        e.stopPropagation();
        const params = new URLSearchParams(location.search);
        params.set('ticketTab', 'progress');
        params.set('autoOpenProgress', 'true');
        navigate(`/tickets/${ticket.id}?${params.toString()}`, {
            state: { from: `${location.pathname}${location.search}` }
        });
    };

    const goToSlaFilteredTickets = (filter: '' | 'due_today' | 'at_risk' | 'breached') => {
        updateParams({
            tab: 'tickets',
            sla: filter || null
        });
    };

    const getStatusBadge = (status: string) => {
        const statusMap: Record<string, { color: string; icon: React.ReactNode; label: string }> = {
            'Open': { color: 'bg-blue-100 text-blue-700', icon: <AlertCircle size={14} />, label: t('ticket.status.Open') },
            'In Progress': { color: 'bg-yellow-100 text-yellow-700', icon: <Clock size={14} />, label: t('ticket.status.InProgress') },
            'Pending Customer': { color: 'bg-purple-100 text-purple-700', icon: <Clock size={14} />, label: t('ticket.status.PendingCustomer') },
            'Paused': { color: 'bg-amber-100 text-amber-700', icon: <Clock size={14} />, label: t('ticket.status.Paused') },
            'Resolved': { color: 'bg-green-100 text-green-700', icon: <CheckCircle2 size={14} />, label: t('ticket.status.Resolved') },
            'Closed': { color: 'bg-gray-100 text-gray-700', icon: <XCircle size={14} />, label: t('ticket.status.Closed') }
        };
        const config = statusMap[status] || statusMap['Open'];
        return (
            <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium whitespace-nowrap ${config.color}`}>
                {config.icon}
                {config.label}
            </span>
        );
    };

    const getPriorityBadge = (priority: string) => {
        const priorityMap: Record<string, { color: string; label: string }> = {
            'Urgent': { color: 'bg-red-100 text-red-700 border border-red-300', label: t('ticket.priority.Urgent') },
            'High': { color: 'bg-orange-100 text-orange-700', label: t('ticket.priority.High') },
            'Medium': { color: 'bg-blue-100 text-blue-700', label: t('ticket.priority.Medium') },
            'Low': { color: 'bg-gray-100 text-gray-700', label: t('ticket.priority.Low') }
        };
        const config = priorityMap[priority] || priorityMap['Medium'];
        return (
            <span className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-semibold ${config.color}`}>
                {config.label}
            </span>
        );
    };

    const renderMember = (
        memberId: string | undefined,
        fallbackName: string | undefined,
        variant: 'creator' | 'assignee'
    ) => {
        const member = ticketMembers.find((m) => String(m.id) === String(memberId || ''));
        const name = member?.name || fallbackName;
        if (!name) {
            return (
                <span className={`text-sm ${variant === 'assignee' ? 'text-gray-400 italic' : 'text-gray-400'}`}>
                    {variant === 'assignee' ? t('common.none') : '-'}
                </span>
            );
        }

        const avatarUrl = getPrivateAvatarProxyUrl(member?.avatarUrl);
        const initials = name.slice(0, 2).toUpperCase();
        const tone = variant === 'creator'
            ? 'from-green-500 to-teal-600'
            : 'from-blue-500 to-indigo-600';

        return (
            <div className="flex items-center gap-2 min-w-0" title={name}>
                {avatarUrl && avatarUrl.length > 10 ? (
                    <img src={avatarUrl} alt={name} className="w-6 h-6 rounded-full object-cover shadow-sm border border-gray-100 shrink-0" />
                ) : (
                    <div className={`w-6 h-6 rounded-full bg-gradient-to-br ${tone} text-white flex items-center justify-center text-[9px] font-bold uppercase tracking-wide shadow-sm shrink-0`}>
                        {initials}
                    </div>
                )}
                <span className="truncate max-w-[84px] hidden xl:inline text-sm text-gray-900">{name}</span>
            </div>
        );
    };

    const getSlaState = (ticket: Ticket) => {
        const now = Date.now();
        const resolutionDue = ticket.resolutionDueAt ? new Date(ticket.resolutionDueAt).getTime() : null;
        const firstResponseDue = ticket.firstResponseDueAt ? new Date(ticket.firstResponseDueAt).getTime() : null;
        const targetDue = resolutionDue || firstResponseDue;
        if (!targetDue || Number.isNaN(targetDue)) {
            return { state: 'none' as const, dueAtMs: null };
        }

        const diffMs = targetDue - now;
        const isClosedLike = ticket.status === 'Closed' || ticket.status === 'Resolved';
        if (isClosedLike) {
            return { state: 'closed' as const, dueAtMs: targetDue };
        }
        if (diffMs < 0) {
            return { state: 'breached' as const, dueAtMs: targetDue };
        }
        const diffHours = Math.ceil(diffMs / (1000 * 60 * 60));
        if (diffHours <= 24) {
            return { state: 'at_risk' as const, dueAtMs: targetDue };
        }
        return { state: 'on_track' as const, dueAtMs: targetDue };
    };

    const isDueToday = (dueAtMs: number | null) => {
        if (!dueAtMs) return false;
        const dueDate = new Date(dueAtMs);
        const now = new Date();
        return (
            dueDate.getFullYear() === now.getFullYear() &&
            dueDate.getMonth() === now.getMonth() &&
            dueDate.getDate() === now.getDate() &&
            dueAtMs >= now.getTime()
        );
    };

    const getSlaBadge = (ticket: Ticket) => {
        const slaState = getSlaState(ticket);
        if (slaState.state === 'none') {
            return <span className="text-xs text-gray-400">-</span>;
        }
        if (slaState.state === 'closed') {
            return (
                <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-gray-100 text-gray-700">
                    {t('ticket.sla.state.closed')}
                </span>
            );
        }
        if (slaState.state === 'breached') {
            return (
                <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-red-100 text-red-700">
                    {t('ticket.sla.state.breached')}
                </span>
            );
        }
        if (slaState.state === 'at_risk') {
            return (
                <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-amber-100 text-amber-700">
                    {t('ticket.sla.state.atRisk')}
                </span>
            );
        }

        return (
            <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-emerald-100 text-emerald-700">
                {t('ticket.sla.state.onTrack')}
            </span>
        );
    };

    const baseFilteredTickets = useMemo(() => {
        if (ticketsV2Available) return tickets;
        return tickets.filter(ticket => {
        const searchLower = debouncedSearchTerm.toLowerCase();
        const matchesSearch = (
            ticket.title.toLowerCase().includes(searchLower) ||
            ticket.customerName?.toLowerCase().includes(searchLower) ||
            ticket.description?.toLowerCase().includes(searchLower) ||
            ticket.category?.toLowerCase().includes(searchLower)
        );

        const matchesStatus = effectiveStatusFilter.includes(ticket.status);
        const matchesPriority = priorityFilter.length === 0 || priorityFilter.includes(ticket.priority);
        const matchesCustomer = customerFilter.length === 0 || customerFilter.includes(ticket.customerId || '');
        const matchesAssignee = assigneeFilter.length === 0 || assigneeFilter.includes(String(ticket.assignedTo ?? ''));
        const matchesCreatedBy = createdByFilter.length === 0 || createdByFilter.includes(String(ticket.createdBy ?? ''));

        return matchesSearch && matchesStatus && matchesPriority && matchesCustomer && matchesAssignee && matchesCreatedBy;
        });
        /** Use join(',') not array refs: searchParams `.split` creates new arrays every render and would bust memo + selection sync effect. */
    }, [tickets, debouncedSearchTerm, statusFilter.join(','), priorityFilter.join(','), customerFilter.join(','), assigneeFilter.join(','), createdByFilter.join(','), ticketsV2Available]);

    const slaCounts = useMemo(() => {
        const counts = { dueToday: 0, atRisk: 0, breached: 0 };
        baseFilteredTickets.forEach((ticket) => {
            const slaState = getSlaState(ticket);
            if (slaState.state === 'breached') counts.breached += 1;
            if (slaState.state === 'at_risk') counts.atRisk += 1;
            if (isDueToday(slaState.dueAtMs) && slaState.state !== 'breached' && slaState.state !== 'closed') {
                counts.dueToday += 1;
            }
        });
        return counts;
    }, [baseFilteredTickets]);

    const ticketMemberNameById = useMemo(() => {
        const m = new Map<string, string>();
        ticketMembers.forEach((mem) => {
            m.set(String(mem.id), (mem.name || '').toLowerCase());
        });
        return m;
    }, [ticketMembers]);

    const filteredTickets = useMemo(() => {
        let result = !slaFilter ? [...baseFilteredTickets] : baseFilteredTickets.filter((ticket) => {
            const slaState = getSlaState(ticket);
            if (slaFilter === 'breached') return slaState.state === 'breached';
            if (slaFilter === 'at_risk') return slaState.state === 'at_risk';
            if (slaFilter === 'due_today') {
                return isDueToday(slaState.dueAtMs) && slaState.state !== 'breached' && slaState.state !== 'closed';
            }
            return true;
        });

        if (globalTicketFilter) {
            result = result.filter((ticket) => ticket.affectRange === 'ALL_CUSTOMERS');
        }

        if (prioritySort) {
            const priorityOrder: Record<string, number> = {
                Urgent: 4,
                High: 3,
                Medium: 2,
                Low: 1
            };
            result.sort((a, b) => {
                const aValue = priorityOrder[a.priority] || 0;
                const bValue = priorityOrder[b.priority] || 0;
                return prioritySort === 'desc' ? bValue - aValue : aValue - bValue;
            });
        } else if (createdSort) {
            result.sort((a, b) => {
                const aValue = a.createdAt ? new Date(a.createdAt).getTime() : 0;
                const bValue = b.createdAt ? new Date(b.createdAt).getTime() : 0;
                return createdSort === 'desc' ? bValue - aValue : aValue - bValue;
            });
        } else if (creatorSort) {
            result.sort((a, b) => {
                const creatorA = ticketMemberNameById.get(String(a.createdBy || '')) || (a.createdByName || '').toLowerCase();
                const creatorB = ticketMemberNameById.get(String(b.createdBy || '')) || (b.createdByName || '').toLowerCase();
                return creatorSort === 'desc'
                    ? creatorB.localeCompare(creatorA)
                    : creatorA.localeCompare(creatorB);
            });
        } else if (assigneeSort) {
            result.sort((a, b) => {
                const assigneeA = ticketMemberNameById.get(String(a.assignedTo || '')) || (a.assignedToName || '').toLowerCase();
                const assigneeB = ticketMemberNameById.get(String(b.assignedTo || '')) || (b.assignedToName || '').toLowerCase();
                return assigneeSort === 'desc'
                    ? assigneeB.localeCompare(assigneeA)
                    : assigneeA.localeCompare(assigneeB);
            });
        }

        // Always keep current user's starred tickets at the top.
        result.sort((a, b) => {
            const aStarred = starredTicketIds.has(String(a.id));
            const bStarred = starredTicketIds.has(String(b.id));
            if (aStarred === bStarred) return 0;
            return aStarred ? -1 : 1;
        });

        return result;
    }, [baseFilteredTickets, slaFilter, globalTicketFilter, prioritySort, createdSort, creatorSort, assigneeSort, ticketMemberNameById, starredTicketIds]);

    const paginatedTickets = useMemo(() => {
        if (ticketsV2Available) return filteredTickets;
        const start = (ticketListPage - 1) * ticketListPageSize;
        return filteredTickets.slice(start, start + ticketListPageSize);
    }, [ticketsV2Available, filteredTickets, ticketListPage, ticketListPageSize]);

    const listTotalForPagination = useMemo(() => {
        if (!ticketsV2Available || slaFilter || globalTicketFilter) {
            return filteredTickets.length;
        }
        return ticketListTotal;
    }, [ticketsV2Available, slaFilter, globalTicketFilter, filteredTickets.length, ticketListTotal]);

    const listTotalPagesForPagination = useMemo(
        () => Math.max(1, Math.ceil(Math.max(0, listTotalForPagination) / ticketListPageSize)),
        [listTotalForPagination, ticketListPageSize]
    );

    useEffect(() => {
        if (ticketListPage <= listTotalPagesForPagination) return;
        setTicketListPage(1);
    }, [ticketListPage, listTotalPagesForPagination]);

    useEffect(() => {
        if (activeTab !== 'tickets') setSelectedTicketIds([]);
    }, [activeTab]);

    useEffect(() => {
        setSelectedTicketIds((prev) => {
            const next = prev.filter((id) => paginatedTickets.some((t) => String(t.id) === id));
            if (next.length === prev.length && next.every((id, i) => id === prev[i])) {
                return prev;
            }
            return next;
        });
    }, [paginatedTickets]);

    const toggleSelectTicket = useCallback((ticketId: string) => {
        const id = String(ticketId);
        setSelectedTicketIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    }, []);

    const toggleSelectAllVisible = useCallback(() => {
        setSelectedTicketIds((prev) => {
            const ids = paginatedTickets.map((t) => String(t.id));
            const allSelected = ids.length > 0 && ids.every((i) => prev.includes(i));
            return allSelected ? [] : ids;
        });
    }, [paginatedTickets]);

    const handleApplyBatchChanges = useCallback(async () => {
        const hasOp = Boolean(batchStatus || batchAssignee || batchPriority);
        if (!hasOp || selectedTicketIds.length === 0) {
            showWarning(
                t('ticket.batch.noneSelected') || 'Choose at least one field.',
                t('ticket.list.title') || 'Tickets'
            );
            return;
        }
        const targets = paginatedTickets.filter((tk) => selectedTicketIds.includes(String(tk.id)));
        if (targets.length === 0) return;
        setIsBatchApplying(true);
        try {
            const results = await Promise.allSettled(
                targets.map(async (ticket) => {
                    const id = String(ticket.id);
                    if (batchAssignee) {
                        await api.updateTicketAssignment(id, {
                            assignedTo: batchAssignee === 'unassigned' ? null : batchAssignee
                        });
                    }
                    if (batchPriority) {
                        await api.updateTicketTriage(id, { priority: batchPriority as Ticket['priority'] });
                    }
                    if (batchStatus) {
                        await api.updateTicketStatus(id, { toStatus: batchStatus as Ticket['status'] });
                    }
                })
            );
            const failed = results.filter((r) => r.status === 'rejected').length;
            const ok = results.length - failed;
            await loadTicketsData(true);
            setSelectedTicketIds([]);
            setBatchStatus('');
            setBatchAssignee('');
            setBatchPriority('');
            reportUsage('TICKETS', 'batch_edit');
            if (failed > 0) {
                const msg = (t('ticket.batch.partialFailure') || 'Updated {ok}, failed {failed}.')
                    .replace('{ok}', String(ok))
                    .replace('{failed}', String(failed));
                showWarning(msg, t('ticket.list.title') || 'Tickets');
            } else {
                showSuccess(t('common.saved') || 'Saved', t('ticket.list.title') || 'Tickets');
            }
        } catch (e) {
            console.error('Batch ticket update failed', e);
            showApiError(e, t('ticket.batch.applyFailed') || 'Batch update failed');
        } finally {
            setIsBatchApplying(false);
        }
    }, [
        batchStatus,
        batchAssignee,
        batchPriority,
        selectedTicketIds,
        paginatedTickets,
        showWarning,
        showSuccess,
        showApiError,
        t
    ]);

    /** Aligns with server `canTransition` + `validateLifecycleTransition` to avoid 400 on PATCH .../status. */
    const batchStatusOptions = useMemo(() => {
        const selected = paginatedTickets.filter((tk) => selectedTicketIds.includes(String(tk.id)));
        if (selected.length === 0) return [];

        if (selected.some((tk) => tk.status === 'Closed')) {
            return [];
        }

        let acc: Set<string> | null = null;
        for (const tk of selected) {
            const set = allowedTargetStatusesForCurrent(tk.status);
            acc = acc == null ? set : new Set([...acc].filter((x) => set.has(x)));
        }
        let list = acc ? [...acc] : [];

        list = list.filter((s) => s !== 'Paused');

        const anyMissingResolution = selected.some((tk) => !String(tk.resolutionSummary || '').trim());
        if (anyMissingResolution) {
            list = list.filter((s) => s !== 'Resolved');
        }

        const willSetAssignee = Boolean(batchAssignee && batchAssignee !== 'unassigned');
        const anyUnassigned = selected.some((tk) => !String(tk.assignedTo || '').trim());
        if (anyUnassigned && !willSetAssignee) {
            list = list.filter((s) => s !== 'In Progress');
        }

        return TICKET_ALL_STATUSES.filter((s) => list.includes(s));
    }, [paginatedTickets, selectedTicketIds, batchAssignee]);

    useEffect(() => {
        if (batchStatus && !batchStatusOptions.includes(batchStatus)) {
            setBatchStatus('');
        }
    }, [batchStatus, batchStatusOptions]);

    const selectedTicketsInView = useMemo(
        () => paginatedTickets.filter((tk) => selectedTicketIds.includes(String(tk.id))),
        [paginatedTickets, selectedTicketIds]
    );
    const selectedOpenTickets = useMemo(
        () => selectedTicketsInView.filter((tk) => tk.status === 'Open'),
        [selectedTicketsInView]
    );
    const nonOpenSelectedCount = selectedTicketsInView.length - selectedOpenTickets.length;

    const executeBatchDelete = useCallback(
        async (ids: string[]) => {
            if (ids.length === 0) return;
            setIsBatchDeleting(true);
            try {
                const results = await Promise.allSettled(ids.map((id) => api.deleteTicket(id)));
                const failed = results.filter((r) => r.status === 'rejected').length;
                const ok = ids.length - failed;
                await loadTicketsData(true);
                setSelectedTicketIds([]);
                setBatchStatus('');
                setBatchAssignee('');
                setBatchPriority('');
                reportUsage('TICKETS', 'batch_delete');
                if (failed > 0) {
                    showWarning(
                        t('ticket.batch.deletePartial')
                            .replace('{ok}', String(ok))
                            .replace('{failed}', String(failed)),
                        t('ticket.batch.deleteTitle')
                    );
                } else {
                    showSuccess(t('ticket.batch.deleteSuccess') || 'Deleted.', t('ticket.batch.deleteTitle'));
                }
            } catch (e) {
                showApiError(e, t('ticket.batch.deleteFailed'));
            } finally {
                setIsBatchDeleting(false);
            }
        },
        [showWarning, showSuccess, showApiError, t]
    );

    const confirmBatchDelete = useCallback(() => {
        const ids = selectedOpenTickets.map((tk) => String(tk.id));
        if (ids.length === 0) {
            showWarning(t('ticket.batch.deleteNoneOpen'), t('ticket.batch.deleteTitle'));
            return;
        }
        let msg = t('ticket.batch.deleteMessage').replace('{count}', String(ids.length));
        if (nonOpenSelectedCount > 0) {
            msg += `\n\n${t('ticket.batch.deleteSkipped').replace('{skipped}', String(nonOpenSelectedCount))}`;
        }
        showDialog(
            t('ticket.batch.deleteTitle'),
            msg,
            'danger',
            () => {
                closeDialog();
                void executeBatchDelete(ids);
            },
            t('ticket.batch.deleteConfirm')
        );
    }, [
        selectedOpenTickets,
        nonOpenSelectedCount,
        showWarning,
        showDialog,
        closeDialog,
        executeBatchDelete,
        t
    ]);

    const globalTicketCount = useMemo(
        () => baseFilteredTickets.filter((ticket) => ticket.affectRange === 'ALL_CUSTOMERS').length,
        [baseFilteredTickets]
    );

    const toggleTicketStar = async (ticketId: string) => {
        const id = String(ticketId || '').trim();
        if (!id) return;
        const isCurrentlyStarred = starredTicketIds.has(id);
        const nextStarred = !isCurrentlyStarred;
        setStarredTicketIds((prev) => {
            const next = new Set(prev);
            if (nextStarred) next.add(id);
            else next.delete(id);
            return next;
        });
        try {
            await api.setTicketStarred(id, nextStarred);
        } catch (error) {
            console.error('Error updating ticket star:', error);
            // Revert optimistic update on failure.
            setStarredTicketIds((prev) => {
                const next = new Set(prev);
                if (isCurrentlyStarred) next.add(id);
                else next.delete(id);
                return next;
            });
        }
    };

    const dashboardStats = useMemo(() => {
        if (serverDashboardStats) {
            return serverDashboardStats;
        }

        const statusKeys = ['Open', 'In Progress', 'Pending Customer', 'Paused', 'Resolved', 'Closed'];
        const priorityKeys = ['Urgent', 'High', 'Medium', 'Low'];

        const statusCounts: Record<string, number> = Object.fromEntries(statusKeys.map(k => [k, 0]));
        const priorityCounts: Record<string, number> = Object.fromEntries(priorityKeys.map(k => [k, 0]));
        const customerCounts: Record<string, number> = {};
        const monthlyCounts: Record<string, number> = {};

        tickets.forEach((ticket) => {
            const status = ticket.status || 'Open';
            if (!(status in statusCounts)) statusCounts[status] = 0;
            statusCounts[status] += 1;

            const priority = ticket.priority || 'Medium';
            if (!(priority in priorityCounts)) priorityCounts[priority] = 0;
            priorityCounts[priority] += 1;

            const customerLabel = ticket.customerShortName || ticket.customerName || t('common.none');
            customerCounts[customerLabel] = (customerCounts[customerLabel] || 0) + 1;

            const date = ticket.createdAt ? new Date(ticket.createdAt) : null;
            if (date && !Number.isNaN(date.getTime())) {
                const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
                monthlyCounts[key] = (monthlyCounts[key] || 0) + 1;
            }
        });

        const totalTickets = tickets.length;
        const openTickets = (statusCounts['Open'] || 0) + (statusCounts['In Progress'] || 0) + (statusCounts['Pending Customer'] || 0) + (statusCounts['Paused'] || 0);
        const closedTickets = statusCounts['Closed'] || 0;
        const resolvedTickets = statusCounts['Resolved'] || 0;
        const resolutionRate = totalTickets > 0 ? Math.round(((resolvedTickets + closedTickets) / totalTickets) * 100) : 0;

        const topCustomers = Object.entries(customerCounts)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 6);

        const trendEntries = Object.entries(monthlyCounts).sort((a, b) => a[0].localeCompare(b[0]));

        return {
            totalTickets,
            openTickets,
            resolvedTickets,
            resolutionRate,
            statusCounts,
            priorityCounts,
            topCustomers,
            trendEntries,
            slaCounts
        };
    }, [serverDashboardStats, tickets, t, slaCounts]);

    const statusChartOption: EChartsOption = useMemo(() => ({
        tooltip: { trigger: 'item' },
        legend: { bottom: 0 },
        series: [
            {
                name: t('ticket.dashboard.statusDistribution'),
                type: 'pie',
                radius: ['38%', '65%'],
                data: [
                    { value: dashboardStats.statusCounts['Open'] || 0, name: t('ticket.status.Open') },
                    { value: dashboardStats.statusCounts['In Progress'] || 0, name: t('ticket.status.InProgress') },
                    { value: dashboardStats.statusCounts['Pending Customer'] || 0, name: t('ticket.status.PendingCustomer') },
                    { value: dashboardStats.statusCounts['Paused'] || 0, name: t('ticket.status.Paused') },
                    { value: dashboardStats.statusCounts['Resolved'] || 0, name: t('ticket.status.Resolved') },
                    { value: dashboardStats.statusCounts['Closed'] || 0, name: t('ticket.status.Closed') }
                ]
            }
        ]
    }), [dashboardStats.statusCounts, t]);

    const priorityChartOption: EChartsOption = useMemo(() => ({
        tooltip: { trigger: 'axis' },
        xAxis: {
            type: 'category',
            data: [t('ticket.priority.Urgent'), t('ticket.priority.High'), t('ticket.priority.Medium'), t('ticket.priority.Low')]
        },
        yAxis: { type: 'value', minInterval: 1 },
        series: [
            {
                type: 'bar',
                data: [
                    dashboardStats.priorityCounts['Urgent'] || 0,
                    dashboardStats.priorityCounts['High'] || 0,
                    dashboardStats.priorityCounts['Medium'] || 0,
                    dashboardStats.priorityCounts['Low'] || 0
                ],
                itemStyle: {
                    color: '#2563eb',
                    borderRadius: [6, 6, 0, 0]
                }
            }
        ],
        grid: { left: 36, right: 12, top: 16, bottom: 36 }
    }), [dashboardStats.priorityCounts, t]);

    const trendChartOption: EChartsOption = useMemo(() => ({
        tooltip: { trigger: 'axis' },
        xAxis: {
            type: 'category',
            data: dashboardStats.trendEntries.map(([month]) => month)
        },
        yAxis: { type: 'value', minInterval: 1 },
        series: [
            {
                type: 'line',
                smooth: true,
                data: dashboardStats.trendEntries.map(([, count]) => count),
                areaStyle: { color: 'rgba(37, 99, 235, 0.12)' },
                lineStyle: { color: '#2563eb', width: 3 },
                itemStyle: { color: '#2563eb' }
            }
        ],
        grid: { left: 36, right: 12, top: 16, bottom: 36 }
    }), [dashboardStats.trendEntries]);

    const customerChartOption: EChartsOption = useMemo(() => ({
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
        xAxis: { type: 'value', minInterval: 1 },
        yAxis: {
            type: 'category',
            data: dashboardStats.topCustomers.map(([name]) => name)
        },
        series: [
            {
                type: 'bar',
                data: dashboardStats.topCustomers.map(([, count]) => count),
                itemStyle: {
                    color: '#7c3aed',
                    borderRadius: [0, 6, 6, 0]
                }
            }
        ],
        grid: { left: 120, right: 16, top: 16, bottom: 16 }
    }), [dashboardStats.topCustomers]);

    if (loading && ['tickets', 'dashboard'].includes(activeTab)) {
        return (
            <div className="flex items-center justify-center h-64">
                <Loader2 className="animate-spin text-blue-600" size={48} />
            </div>
        );
    }

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-3xl font-bold text-gray-900 flex items-center gap-2">
                        <TicketIcon className="text-indigo-600" size={28} />
                        {t('ticket.list.title')}
                    </h1>
                    <p className="text-gray-500 mt-1">{t('ticket.list.subtitle')}</p>
                </div>
                <div className="flex bg-white p-1 rounded-xl border border-gray-200 shadow-sm">
                    {allowedTicketTabs.map((tabId) => (
                        <button
                            key={tabId}
                            type="button"
                            onClick={() => setActiveTab(tabId)}
                            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all whitespace-nowrap ${activeTab === tabId
                                ? 'bg-blue-600 text-white shadow-md'
                                : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                                }`}
                        >
                            {tabId === 'dashboard'
                                ? t('ticket.page.tab.dashboard')
                                : t('ticket.page.tab.tickets')}
                        </button>
                    ))}
                    <button
                        type="button"
                        onClick={() => setActiveTab('requirements')}
                        className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all whitespace-nowrap ${activeTab === 'requirements'
                            ? 'bg-blue-600 text-white shadow-md'
                            : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                            }`}
                    >
                        {t('ticket.tabs.requirements') || 'Requirements'}
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveTab('scheduling')}
                        className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all whitespace-nowrap ${activeTab === 'scheduling'
                            ? 'bg-blue-600 text-white shadow-md'
                            : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                            }`}
                    >
                        {t('ticket.page.tab.scheduling')}
                    </button>
                </div>
            </div>

            {activeTab === 'tickets' && (
                <div className="bg-white rounded-xl shadow-md overflow-hidden flex flex-col animate-fade-in">
                    <div className="p-5 border-b border-gray-100 bg-gradient-to-r from-indigo-50 to-blue-50">
                        <div className="flex flex-col md:flex-row gap-4 justify-between items-start md:items-center">
                            <div>
                                <h2 className="text-xl font-bold text-gray-800">{t('ticket.page.tab.tickets')}</h2>
                                <p className="text-sm text-gray-600 mt-1">{t('ticket.list.subtitle')}</p>
                            </div>
                            <div className="flex items-center gap-3 w-full md:w-auto">
                                <CardListSearhBox
                                    value={searchTerm}
                                    onChange={setSearchTerm}
                                    placeholder={t('ticket.list.search')}
                                    className="relative w-full md:w-80"
                                    inputClassName="w-full pl-10 pr-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                />
                                <button
                                    onClick={() => setIsAiModalOpen(true)}
                                    className="flex items-center gap-2 px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors font-medium whitespace-nowrap"
                                >
                                    <Sparkles size={18} />
                                    {t('ticket.ai.button')}
                                </button>
                                {canAccessTicketAutomationSettingsPage(user) && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setAutomationSettingsInitialTab('BASIC');
                                            setAutomationSettingsDrawerOpen(true);
                                        }}
                                        className="flex items-center gap-2 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors font-medium whitespace-nowrap"
                                        title={t('ticket.automation.settings.title') || 'Ticket Automation Settings'}
                                    >
                                        <Settings size={18} aria-hidden />
                                        {t('ticket.automation.settings.shortTitle') || 'Settings'}
                                    </button>
                                )}
                                <button
                                    onClick={handleAddNew}
                                    className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors font-medium whitespace-nowrap"
                                >
                                    <Plus size={18} />
                                    {t('ticket.list.create')}
                                </button>
                            </div>
                        </div>
                    </div>
                    <div className="border-b border-gray-200 bg-white px-5 py-3 flex flex-wrap items-center gap-2">
                        <SavedViewBar pageKey="tickets" excludeParams={['tab']} />
                        <div className="h-5 w-px bg-gray-200" />
                        <button
                            type="button"
                            onClick={() => setSlaFilter('')}
                            className={`px-3 py-1.5 rounded-full text-xs border ${!slaFilter ? 'bg-blue-50 text-blue-700 border-blue-200' : 'bg-white text-gray-600 border-gray-200'}`}
                        >
                            {t('ticket.sla.filter.all')} ({baseFilteredTickets.length})
                        </button>
                        <button
                            type="button"
                            onClick={() => setSlaFilter(slaFilter === 'due_today' ? '' : 'due_today')}
                            className={`px-3 py-1.5 rounded-full text-xs border ${slaFilter === 'due_today' ? 'bg-indigo-50 text-indigo-700 border-indigo-200' : 'bg-white text-gray-600 border-gray-200'}`}
                        >
                            {t('ticket.sla.filter.dueToday')} ({slaCounts.dueToday})
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                const isMyAssigned = currentUserId && assigneeFilter.length === 1 && assigneeFilter[0] === currentUserId;
                                if (isMyAssigned) {
                                    updateParams({ assignee: null });
                                } else if (currentUserId) {
                                    updateParams({ assignee: currentUserId, createdBy: null });
                                }
                            }}
                            className={`px-3 py-1.5 rounded-full text-xs border ${currentUserId && assigneeFilter.length === 1 && assigneeFilter[0] === currentUserId ? 'bg-blue-50 text-blue-700 border-blue-200' : 'bg-white text-gray-600 border-gray-200'}`}
                        >
                            {t('ticket.filter.myAssigned')}
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                const isMyCreated = currentUserId && createdByFilter.length === 1 && createdByFilter[0] === currentUserId;
                                if (isMyCreated) {
                                    updateParams({ createdBy: null });
                                } else if (currentUserId) {
                                    updateParams({ createdBy: currentUserId, assignee: null });
                                }
                            }}
                            className={`px-3 py-1.5 rounded-full text-xs border ${currentUserId && createdByFilter.length === 1 && createdByFilter[0] === currentUserId ? 'bg-blue-50 text-blue-700 border-blue-200' : 'bg-white text-gray-600 border-gray-200'}`}
                        >
                            {t('ticket.filter.myCreated')}
                        </button>
                        <button
                            type="button"
                            onClick={() => setSlaFilter(slaFilter === 'at_risk' ? '' : 'at_risk')}
                            className={`px-3 py-1.5 rounded-full text-xs border ${slaFilter === 'at_risk' ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-white text-gray-600 border-gray-200'}`}
                        >
                            {t('ticket.sla.filter.atRisk')} ({slaCounts.atRisk})
                        </button>
                        <button
                            type="button"
                            onClick={() => setSlaFilter(slaFilter === 'breached' ? '' : 'breached')}
                            className={`px-3 py-1.5 rounded-full text-xs border ${slaFilter === 'breached' ? 'bg-red-50 text-red-700 border-red-200' : 'bg-white text-gray-600 border-gray-200'}`}
                        >
                            {t('ticket.sla.filter.breached')} ({slaCounts.breached})
                        </button>
                        <button
                            type="button"
                            onClick={() => setGlobalTicketFilter(!globalTicketFilter)}
                            className={`px-3 py-1.5 rounded-full text-xs border ${globalTicketFilter ? 'bg-violet-50 text-violet-700 border-violet-200' : 'bg-white text-gray-600 border-gray-200'}`}
                        >
                            {t('ticket.filter.globalTicket')} ({globalTicketCount})
                        </button>
                    </div>
                    {selectedTicketIds.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2 px-5 py-2.5 bg-blue-50 border-b border-blue-100 sticky bottom-0 z-10 shadow-[0_-2px_8px_rgba(0,0,0,0.06)]">
                            <span className="text-sm text-blue-800 font-medium">
                                {selectedTicketIds.length} {t('ticket.batch.selected')}
                            </span>
                            <select
                                value={batchStatus}
                                onChange={(e) => setBatchStatus(e.target.value)}
                                className="px-2.5 py-1.5 text-sm border border-blue-200 rounded bg-white text-gray-800 min-w-[140px]"
                            >
                                <option value="">{t('ticket.batch.status')}</option>
                                {batchStatusOptions.map((s) => (
                                    <option key={s} value={s}>
                                        {t(`ticket.status.${s.replace(/\s+/g, '')}`) || s}
                                    </option>
                                ))}
                            </select>
                            {(() => {
                                const selTk = paginatedTickets.filter((tk) =>
                                    selectedTicketIds.includes(String(tk.id))
                                );
                                if (selTk.length === 0) return null;
                                if (selTk.some((tk) => tk.status === 'Closed')) {
                                    return (
                                        <span className="text-xs text-amber-800 max-w-md leading-snug">
                                            {t('ticket.batch.statusNeedReopen')}
                                        </span>
                                    );
                                }
                                if (batchStatusOptions.length === 0) {
                                    return (
                                        <span className="text-xs text-amber-800 max-w-md leading-snug">
                                            {t('ticket.batch.statusNoCommon')}
                                        </span>
                                    );
                                }
                                return null;
                            })()}
                            <select
                                value={batchAssignee}
                                onChange={(e) => setBatchAssignee(e.target.value)}
                                className="px-2.5 py-1.5 text-sm border border-blue-200 rounded bg-white text-gray-800 min-w-[160px]"
                            >
                                <option value="">{t('ticket.batch.assignee')}</option>
                                <option value="unassigned">{t('ticket.batch.unassigned')}</option>
                                {ticketMembers.map((m) => (
                                    <option key={m.id} value={String(m.id)}>
                                        {m.name}
                                    </option>
                                ))}
                            </select>
                            <select
                                value={batchPriority}
                                onChange={(e) => setBatchPriority(e.target.value)}
                                className="px-2.5 py-1.5 text-sm border border-blue-200 rounded bg-white text-gray-800 min-w-[120px]"
                            >
                                <option value="">{t('ticket.batch.priority')}</option>
                                {(['Urgent', 'High', 'Medium', 'Low'] as const).map((p) => (
                                    <option key={p} value={p}>
                                        {t(`ticket.priority.${p}`) || p}
                                    </option>
                                ))}
                            </select>
                            <UiButton
                                type="button"
                                onClick={() => void handleApplyBatchChanges()}
                                disabled={isBatchApplying || isBatchDeleting}
                                className="px-3 py-1.5 text-xs font-medium rounded border border-blue-300 text-blue-800 bg-white hover:bg-blue-100 disabled:opacity-50"
                            >
                                {isBatchApplying ? (t('common.saving') || 'Saving...') : t('ticket.batch.apply')}
                            </UiButton>
                            <UiButton
                                type="button"
                                onClick={() => confirmBatchDelete()}
                                disabled={
                                    isBatchApplying ||
                                    isBatchDeleting ||
                                    selectedOpenTickets.length === 0
                                }
                                className="px-3 py-1.5 text-xs font-medium rounded border border-red-300 text-red-800 bg-white hover:bg-red-50 disabled:opacity-50 inline-flex items-center gap-1"
                                title={
                                    selectedOpenTickets.length === 0
                                        ? t('ticket.batch.deleteNoneOpen')
                                        : undefined
                                }
                            >
                                <Trash2 size={14} aria-hidden />
                                {isBatchDeleting ? (t('common.saving') || 'Saving...') : t('ticket.batch.delete')}
                            </UiButton>
                            <UiButton
                                type="button"
                                onClick={() => {
                                    setSelectedTicketIds([]);
                                    setBatchStatus('');
                                    setBatchAssignee('');
                                    setBatchPriority('');
                                }}
                                disabled={isBatchDeleting}
                                className="px-3 py-1.5 text-xs font-medium rounded border border-gray-300 text-gray-600 bg-white hover:bg-gray-100 disabled:opacity-50"
                            >
                                {t('ticket.batch.clear')}
                            </UiButton>
                        </div>
                    )}
                    <div className="overflow-x-auto flex-1">
                        <table className="w-full">
                            <thead className="bg-gray-50 border-b border-gray-200">
                                <tr>
                                    <th className="w-12 pl-4 pr-1 py-3 text-left align-middle">
                                        <UiButton
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                toggleSelectAllVisible();
                                            }}
                                            className="text-gray-500 hover:text-blue-600 p-0.5 rounded bg-transparent border-0 shadow-none"
                                            title={t('ticket.batch.apply') || 'Select'}
                                        >
                                            {paginatedTickets.length > 0 &&
                                            paginatedTickets.every((tk) => selectedTicketIds.includes(String(tk.id))) ? (
                                                <CheckSquare size={18} />
                                            ) : (
                                                <Square size={18} />
                                            )}
                                        </UiButton>
                                    </th>
                                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider w-[400px]">
                                        {t('ticket.table.title')}
                                    </th>
                                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider relative overflow-visible">
                                        <div className="flex items-center gap-1">
                                            <span>{t('ticket.table.customer')}</span>
                                            <ListColumnFilter
                                                title="Filter by customer"
                                                onToggle={(e) => {
                                                    e.stopPropagation();
                                                    setShowCustomerFilter(!showCustomerFilter);
                                                    setShowPriorityFilter(false);
                                                    setShowStatusFilter(false);
                                                    setShowAssigneeFilter(false);
                                                    setShowCreatedByFilter(false);
                                                }}
                                                isOpen={showCustomerFilter}
                                                activeCount={customerFilter.length}
                                                allLabel={t('ticket.customer.all') || t('common.all')}
                                                isAllSelected={customerFilter.length === 0}
                                                onClear={() => setCustomerFilter([])}
                                                options={customers.map((c) => ({ key: c.id, label: c.shortName || c.companyName }))}
                                                selectedKeys={customerFilter}
                                                onToggleOption={(key) => {
                                                    const next = customerFilter.includes(key)
                                                        ? customerFilter.filter((id) => id !== key)
                                                        : [...customerFilter, key];
                                                    setCustomerFilter(next);
                                                }}
                                            />
                                        </div>
                                    </th>
                                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider relative overflow-visible">
                                        <div className="flex items-center gap-1">
                                            <span>{t('ticket.table.priority')}</span>
                                            <button
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    handlePrioritySort();
                                                }}
                                                className={`p-1 rounded hover:bg-gray-200 transition-colors ${prioritySort ? 'text-blue-600' : ''}`}
                                                title="Sort by priority"
                                            >
                                                {prioritySort === 'desc' ? (
                                                    <ArrowDown size={14} />
                                                ) : prioritySort === 'asc' ? (
                                                    <ArrowUp size={14} />
                                                ) : (
                                                    <ArrowUpDown size={14} />
                                                )}
                                            </button>
                                            <ListColumnFilter
                                                title="Filter by priority"
                                                onToggle={(e) => {
                                                    e.stopPropagation();
                                                    setShowPriorityFilter(!showPriorityFilter);
                                                    setShowCustomerFilter(false);
                                                    setShowStatusFilter(false);
                                                    setShowAssigneeFilter(false);
                                                    setShowCreatedByFilter(false);
                                                }}
                                                isOpen={showPriorityFilter}
                                                activeCount={priorityFilter.length}
                                                allLabel={t('ticket.priority.all') || t('common.all')}
                                                isAllSelected={priorityFilter.length === 0}
                                                onClear={() => setPriorityFilter([])}
                                                options={['Urgent', 'High', 'Medium', 'Low'].map((p) => ({ key: p, label: t(`ticket.priority.${p}`) || p }))}
                                                selectedKeys={priorityFilter}
                                                onToggleOption={(key) => {
                                                    const next = priorityFilter.includes(key)
                                                        ? priorityFilter.filter((x) => x !== key)
                                                        : [...priorityFilter, key];
                                                    setPriorityFilter(next);
                                                }}
                                                dropdownClassName="min-w-[160px] max-h-none overflow-visible"
                                            />
                                        </div>
                                    </th>
                                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider relative overflow-visible">
                                        <div className="flex items-center gap-1">
                                            <span>{t('ticket.table.status')}</span>
                                            <ListColumnFilter
                                                title="Filter by status"
                                                onToggle={(e) => {
                                                    e.stopPropagation();
                                                    setShowStatusFilter(!showStatusFilter);
                                                    setShowCustomerFilter(false);
                                                    setShowPriorityFilter(false);
                                                    setShowAssigneeFilter(false);
                                                    setShowCreatedByFilter(false);
                                                }}
                                                isOpen={showStatusFilter}
                                                activeCount={effectiveStatusFilter.length}
                                                allLabel={t('ticket.status.all') || t('common.all')}
                                                isAllSelected={effectiveStatusFilter.length === 6}
                                                onClear={() => setStatusFilter(effectiveStatusFilter.length === 5 ? TICKET_OPEN_STATUSES : TICKET_ALL_STATUSES)}
                                                showAllOption={false}
                                                options={TICKET_ALL_STATUSES.map((s) => ({
                                                    key: s,
                                                    label: t(`ticket.status.${s.replace(/\s+/g, '')}`) || s
                                                }))}
                                                selectedKeys={effectiveStatusFilter}
                                                onToggleOption={(key) => {
                                                    const next = effectiveStatusFilter.includes(key)
                                                        ? effectiveStatusFilter.filter((x) => x !== key)
                                                        : [...effectiveStatusFilter, key];
                                                    setStatusFilter(next);
                                                }}
                                                dropdownClassName="min-w-[180px] max-h-none overflow-visible"
                                            />
                                        </div>
                                    </th>
                                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">
                                        {t('ticket.table.sla')}
                                    </th>
                                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider relative overflow-visible">
                                        <div className="flex items-center gap-1">
                                            <span>{t('ticket.table.createdAndAssignee')}</span>
                                            <button
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleCreatorSort();
                                                }}
                                                className={`p-1 rounded hover:bg-gray-200 transition-colors ${creatorSort ? 'text-blue-600' : ''}`}
                                                title="Sort by creator"
                                            >
                                                {creatorSort === 'desc' ? (
                                                    <ArrowDown size={14} />
                                                ) : creatorSort === 'asc' ? (
                                                    <ArrowUp size={14} />
                                                ) : (
                                                    <ArrowUpDown size={14} />
                                                )}
                                            </button>
                                            <button
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleAssigneeSort();
                                                }}
                                                className={`p-1 rounded hover:bg-gray-200 transition-colors ${assigneeSort ? 'text-blue-600' : ''}`}
                                                title="Sort by assignee"
                                            >
                                                {assigneeSort === 'desc' ? (
                                                    <ArrowDown size={14} />
                                                ) : assigneeSort === 'asc' ? (
                                                    <ArrowUp size={14} />
                                                ) : (
                                                    <ArrowUpDown size={14} />
                                                )}
                                            </button>
                                            <ListColumnFilter
                                                title="Filter by assignee"
                                                onToggle={(e) => {
                                                    e.stopPropagation();
                                                    setShowAssigneeFilter(!showAssigneeFilter);
                                                    setShowCreatedByFilter(false);
                                                    setShowCustomerFilter(false);
                                                    setShowPriorityFilter(false);
                                                    setShowStatusFilter(false);
                                                }}
                                                isOpen={showAssigneeFilter}
                                                activeCount={assigneeFilter.length}
                                                allLabel={t('common.all') || 'All'}
                                                isAllSelected={assigneeFilter.length === 0}
                                                onClear={() => setAssigneeFilter([])}
                                                options={ticketMembers.map((m) => ({ key: String(m.id), label: m.name }))}
                                                selectedKeys={assigneeFilter}
                                                onToggleOption={(key) => {
                                                    const next = assigneeFilter.includes(key)
                                                        ? assigneeFilter.filter((id) => id !== key)
                                                        : [...assigneeFilter, key];
                                                    setAssigneeFilter(next);
                                                }}
                                            />
                                            <ListColumnFilter
                                                title="Filter by creator"
                                                onToggle={(e) => {
                                                    e.stopPropagation();
                                                    setShowCreatedByFilter(!showCreatedByFilter);
                                                    setShowAssigneeFilter(false);
                                                    setShowCustomerFilter(false);
                                                    setShowPriorityFilter(false);
                                                    setShowStatusFilter(false);
                                                }}
                                                isOpen={showCreatedByFilter}
                                                activeCount={createdByFilter.length}
                                                allLabel={t('common.all') || 'All'}
                                                isAllSelected={createdByFilter.length === 0}
                                                onClear={() => setCreatedByFilter([])}
                                                options={ticketMembers.map((m) => ({ key: String(m.id), label: m.name }))}
                                                selectedKeys={createdByFilter}
                                                onToggleOption={(key) => {
                                                    const next = createdByFilter.includes(key)
                                                        ? createdByFilter.filter((id) => id !== key)
                                                        : [...createdByFilter, key];
                                                    setCreatedByFilter(next);
                                                }}
                                            />
                                        </div>
                                    </th>
                                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">
                                        <div className="flex items-center gap-1">
                                            <span>{t('ticket.table.createdAt')}</span>
                                            <button
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleCreatedSort();
                                                }}
                                                className={`p-1 rounded hover:bg-gray-200 transition-colors ${createdSort ? 'text-blue-600' : ''}`}
                                                title="Sort by created time"
                                            >
                                                {createdSort === 'desc' ? (
                                                    <ArrowDown size={14} />
                                                ) : createdSort === 'asc' ? (
                                                    <ArrowUp size={14} />
                                                ) : (
                                                    <ArrowUpDown size={14} />
                                                )}
                                            </button>
                                        </div>
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-200">
                                {paginatedTickets.length === 0 ? (
                                    <tr>
                                        <td colSpan={8} className="px-6 py-12 text-center text-gray-500">
                                            {t('ticket.list.noTickets')}
                                        </td>
                                    </tr>
                                ) : (
                                    paginatedTickets.map((ticket) => (
                                        <tr
                                            key={ticket.id}
                                            onClick={() => handleRowClick(ticket)}
                                            className={`cursor-pointer transition-colors group ${
                                                selectedTicketIds.includes(String(ticket.id))
                                                    ? 'bg-blue-50/90 hover:bg-blue-50'
                                                    : starredTicketIds.has(String(ticket.id))
                                                        ? 'bg-amber-50/60 hover:bg-amber-50'
                                                        : 'hover:bg-gray-50'
                                            }`}
                                        >
                                            <td
                                                className="pl-4 pr-1 py-4 w-12 align-top"
                                                onClick={(e) => e.stopPropagation()}
                                            >
                                                <UiButton
                                                    type="button"
                                                    onClick={() => toggleSelectTicket(String(ticket.id))}
                                                    className="text-gray-500 hover:text-blue-600 mt-0.5 bg-transparent border-0 shadow-none p-0.5"
                                                >
                                                    {selectedTicketIds.includes(String(ticket.id)) ? (
                                                        <CheckSquare size={18} />
                                                    ) : (
                                                        <Square size={18} />
                                                    )}
                                                </UiButton>
                                            </td>
                                            <td className="px-6 py-4 max-w-[400px]">
                                                <div className="flex items-start gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={(event) => {
                                                            event.stopPropagation();
                                                            toggleTicketStar(ticket.id);
                                                        }}
                                                        className={`mt-0.5 p-1 rounded transition-colors ${starredTicketIds.has(String(ticket.id)) ? 'text-amber-500 hover:text-amber-600 hover:bg-amber-100' : 'text-gray-300 hover:text-amber-500 hover:bg-amber-50'}`}
                                                        title={starredTicketIds.has(String(ticket.id)) ? (t('common.unstar') || 'Unstar') : (t('common.star') || 'Star')}
                                                    >
                                                        <Star size={14} fill={starredTicketIds.has(String(ticket.id)) ? 'currentColor' : 'none'} />
                                                    </button>
                                                    <div className="font-medium text-gray-900">{ticket.title}</div>
                                                </div>
                                                {ticket.category && (
                                                    <div className="text-xs text-gray-500 mt-1">{ticket.category}</div>
                                                )}
                                            </td>
                                            <td className="px-6 py-4">
                                                <div className="flex items-center gap-3">
                                                    {(() => {
                                                        const customer = customers.find(c => c.id === ticket.customerId);
                                                        return (
                                                            <div className="w-8 h-8 rounded bg-gray-50 border border-gray-100 flex items-center justify-center shrink-0 overflow-hidden">
                                                                {customer?.logo ? (
                                                                    <img src={customer.logo} alt={customer.shortName} className="w-full h-full object-contain p-0.5" />
                                                                ) : (
                                                                    <SafeBuildingIcon size={16} className="text-gray-300" />
                                                                )}
                                                            </div>
                                                        );
                                                    })()}
                                                    <div className="text-sm text-gray-900 font-medium whitespace-nowrap">
                                                        {ticket.customerShortName || ticket.customerName}
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="px-6 py-4">
                                                {getPriorityBadge(ticket.priority)}
                                            </td>
                                            <td className="px-6 py-4">
                                                {getStatusBadge(ticket.status)}
                                            </td>
                                            <td className="px-6 py-4">
                                                {getSlaBadge(ticket)}
                                            </td>
                                            <td className="px-6 py-4">
                                                <div className="flex items-center gap-2 text-sm">
                                                    {renderMember(ticket.createdBy, ticket.createdByName, 'creator')}
                                                    <ArrowRight size={12} className="text-gray-300 shrink-0" />
                                                    {renderMember(ticket.assignedTo, ticket.assignedToName, 'assignee')}
                                                </div>
                                            </td>
                                            <td className="px-6 py-4 relative">
                                                <div className="text-sm text-gray-500">
                                                    {ticket.createdAt ? new Date(ticket.createdAt).toLocaleDateString() : '-'}
                                                </div>
                                                {/* Floating Action Button Overlay */}
                                                <div className="absolute inset-y-0 right-6 flex items-center justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity bg-gradient-to-l from-gray-50 via-gray-50 to-transparent pl-12">
                                                    <button
                                                        onClick={(e) => handleFollowUpClick(ticket, e)}
                                                        className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-blue-600 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100 transition-colors shadow-sm whitespace-nowrap"
                                                        title={t('ticket.table.followUp')}
                                                    >
                                                        <SafeMessageSquarePlusIcon size={14} /> {t('ticket.table.followUp')}
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                    <div className="px-6 py-4 border-t border-gray-100 bg-gray-50">
                        <CardListFooterPager
                            className="px-0 py-0 border-0 bg-transparent flex items-center justify-between gap-4"
                            totalItems={listTotalForPagination}
                            currentPage={ticketListPage}
                            pageSize={ticketListPageSize}
                            onPageChange={setTicketListPage}
                            onPageSizeChange={(size) => {
                                setTicketListPageSize(size);
                                setTicketListPage(1);
                            }}
                            labels={{
                                showing: t('customerList.pagination.showing') || 'Showing',
                                to: t('customerList.pagination.to') || 'to',
                                of: t('customerList.pagination.of') || 'of',
                                results: t('customerList.pagination.results') || 'results',
                                page: t('common.page') || 'Page',
                                go: t('customerList.pagination.go') || 'Go'
                            }}
                        />
                        <div className="mt-1 text-xs text-gray-500">
                            {t('common.page') || 'Page'} {ticketListPage} / {listTotalPagesForPagination}
                        </div>
                    </div>
                </div>
            )}

            {/* Dashboard Tab */}
            {activeTab === 'dashboard' && (
                <div className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
                            <div className="text-sm text-gray-500">{t('ticket.dashboard.card.total')}</div>
                            <div className="text-3xl font-bold text-gray-900 mt-1">{dashboardStats.totalTickets}</div>
                        </div>
                        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
                            <div className="text-sm text-gray-500">{t('ticket.dashboard.card.open')}</div>
                            <div className="text-3xl font-bold text-blue-600 mt-1">{dashboardStats.openTickets}</div>
                        </div>
                        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
                            <div className="text-sm text-gray-500">{t('ticket.dashboard.card.resolved')}</div>
                            <div className="text-3xl font-bold text-green-600 mt-1">{dashboardStats.resolvedTickets}</div>
                        </div>
                        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
                            <div className="text-sm text-gray-500">{t('ticket.dashboard.card.resolutionRate')}</div>
                            <div className="text-3xl font-bold text-purple-600 mt-1">{dashboardStats.resolutionRate}%</div>
                        </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <button
                            type="button"
                            onClick={() => goToSlaFilteredTickets('at_risk')}
                            className="bg-white rounded-xl border border-amber-200 shadow-sm p-4 text-left hover:bg-amber-50 transition-colors"
                        >
                            <div className="text-sm text-gray-500">{t('ticket.dashboard.card.slaAtRisk')}</div>
                            <div className="text-3xl font-bold text-amber-600 mt-1">{dashboardStats.slaCounts.atRisk}</div>
                        </button>
                        <button
                            type="button"
                            onClick={() => goToSlaFilteredTickets('breached')}
                            className="bg-white rounded-xl border border-red-200 shadow-sm p-4 text-left hover:bg-red-50 transition-colors"
                        >
                            <div className="text-sm text-gray-500">{t('ticket.dashboard.card.slaBreached')}</div>
                            <div className="text-3xl font-bold text-red-600 mt-1">{dashboardStats.slaCounts.breached}</div>
                        </button>
                        <button
                            type="button"
                            onClick={() => goToSlaFilteredTickets('due_today')}
                            className="bg-white rounded-xl border border-indigo-200 shadow-sm p-4 text-left hover:bg-indigo-50 transition-colors"
                        >
                            <div className="text-sm text-gray-500">{t('ticket.dashboard.card.slaDueToday')}</div>
                            <div className="text-3xl font-bold text-indigo-600 mt-1">{dashboardStats.slaCounts.dueToday}</div>
                        </button>
                    </div>
                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
                            <h3 className="text-sm font-semibold text-gray-700 mb-3">{t('ticket.dashboard.statusDistribution')}</h3>
                            <ReactECharts option={statusChartOption} style={{ height: 320 }} />
                        </div>
                        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
                            <h3 className="text-sm font-semibold text-gray-700 mb-3">{t('ticket.dashboard.priorityDistribution')}</h3>
                            <ReactECharts option={priorityChartOption} style={{ height: 320 }} />
                        </div>
                        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
                            <h3 className="text-sm font-semibold text-gray-700 mb-3">{t('ticket.dashboard.trend')}</h3>
                            <ReactECharts option={trendChartOption} style={{ height: 320 }} />
                        </div>
                        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
                            <h3 className="text-sm font-semibold text-gray-700 mb-3">{t('ticket.dashboard.topCustomers')}</h3>
                            <ReactECharts option={customerChartOption} style={{ height: 320 }} />
                        </div>
                    </div>
                </div>
            )}



            {/* Crew Scheduling Tab */}
            {activeTab === 'scheduling' && <CrewScheduling members={schedulingMembers} />}

            {/* Requirements Tab */}
            {activeTab === 'requirements' && (
                <TicketRequirementsList />
            )}

            <TicketAutomationSettingsDrawer
                isOpen={automationSettingsDrawerOpen}
                onClose={() => setAutomationSettingsDrawerOpen(false)}
                initialTab={automationSettingsInitialTab}
                canSave={canAccessTicketAutomationSettingsPage(user)}
            />

            {/* AI Modal */}
            <AiTicketModal
                isOpen={isAiModalOpen}
                onClose={() => setIsAiModalOpen(false)}
                onTicketCreated={async () => await loadTicketsData(true)}
            />

            {/* Styled Dialog */}
            <ConfirmDialog {...dialogConfig} onCancel={closeDialog} />

            {/* Create Ticket Drawer (stay on list page until creation succeeds) */}
            {isCreateDrawerOpen && typeof document !== 'undefined' && createPortal(
                isCreateDrawerLoading ? (
                    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/30 backdrop-blur-sm">
                        <Loader2 className="animate-spin text-blue-600" size={42} />
                    </div>
                ) : (
                    <TicketDrawer
                        mode="drawer"
                        ticket={null}
                        customers={createDrawerCustomers}
                        members={createDrawerMembers}
                        productLines={createDrawerProductLines}
                        onClose={() => setIsCreateDrawerOpen(false)}
                        onSave={handleCreateFromDrawer}
                    />
                ),
                document.body
            )}
        </div>
    );
};

export default TicketList;
