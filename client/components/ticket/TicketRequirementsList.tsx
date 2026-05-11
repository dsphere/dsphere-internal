import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { Search, Plus, Edit2, Trash2, Loader2, Circle, CheckCircle, Clock, XCircle, Calendar, User, Ticket as TicketIcon, Package, Rocket, ListTodo, ChevronRight, ChevronDown } from 'lucide-react';
import { format } from 'date-fns';
import CustomerRequirementDrawer from './CustomerRequirementDrawer';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import StatusBadge from '../uicontrols/StatusBadge';
import { useDialog } from '../../hooks/useDialog';
import { normalizeIterationStatus } from '../../utils/iterationStatus';
import { ProductLine, Customer, CustomerDirectoryMember, CustomerStatus, ProductRequirement, ProductIteration, RDTask, SalesMember } from '../../types';
import { getPrivateAvatarProxyUrl } from '../../utils/avatar';
import { LOGGED_IN_USER_ROLE_NAME } from '../../constants/permissions';

interface TicketRequirement {
    id: string;
    title: string;
    description?: string;
    priority: 'High' | 'Medium' | 'Low';
    status: string;
    customerIds?: string[];
    customerNames?: string[];
    expectedDeliveryDate?: string;
    productLineIds?: string[];
    productLineNames?: string[];
    productRequirementIds?: string[];
    createdBy?: string;
    createdByName?: string;
    createdAt: string;
    updatedAt?: string;
}

const TicketRequirementsList: React.FC = () => {
    const { t } = useLanguage();
    const { showNotification, showApiError } = useNotification();
    const { dialogConfig, showDialog, closeDialog } = useDialog();
    const [searchParams, setSearchParams] = useSearchParams();

    const [requirements, setRequirements] = useState<TicketRequirement[]>([]);
    const [productLines, setProductLines] = useState<ProductLine[]>([]);
    const [customers, setCustomers] = useState<Customer[]>([]);
    const [productRequirements, setProductRequirements] = useState<any[]>([]);
    const [members, setMembers] = useState<SalesMember[]>([]);
    const [loading, setLoading] = useState(true);

    const [productReqMap, setProductReqMap] = useState<Map<string, ProductRequirement>>(new Map());

    // Lazy-loaded chain data per expanded requirement
    const [expandedReqIds, setExpandedReqIds] = useState<Set<string>>(new Set());
    const [chainLoading, setChainLoading] = useState<Set<string>>(new Set());
    const [chainCache, setChainCache] = useState<Map<string, {
        iterations: Map<string, ProductIteration>;
        rdTasks: Map<string, RDTask>;
    }>>(new Map());

    const urlSearchQuery = searchParams.get('q') || '';
    const [searchTerm, setSearchTerm] = useState(urlSearchQuery);

    const requirementId = searchParams.get('requirementId');
    const deleteRequirementId = searchParams.get('deleteRequirementId');
    const action = searchParams.get('action');

    const isDrawerOpen = !!requirementId;
    const showDeleteDialog = action === 'delete-requirement';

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

    useEffect(() => {
        setSearchTerm(urlSearchQuery);
    }, [urlSearchQuery]);

    useEffect(() => {
        const timer = setTimeout(() => {
            if (searchTerm !== urlSearchQuery) {
                updateParams({ q: searchTerm || null });
            }
        }, 500);
        return () => clearTimeout(timer);
    }, [searchTerm, urlSearchQuery]);

    useEffect(() => {
        loadData();
    }, []);

    useEffect(() => {
        if (!isDrawerOpen) return;
        if (productLines.length > 0) return;
        let mounted = true;
        (async () => {
            try {
                const lines = await api.getProductLines();
                if (mounted) setProductLines(Array.isArray(lines) ? lines : []);
            } catch (error) {
                console.error('Failed to load product lines for requirement drawer:', error);
            }
        })();
        return () => { mounted = false; };
    }, [isDrawerOpen, productLines.length]);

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

    const loadData = async () => {
        try {
            setLoading(true);
            const requirementsData = await api.getAllCustomerRequirements();

            const customerIds = Array.from(
                new Set(
                    (Array.isArray(requirementsData) ? requirementsData : [])
                        .flatMap((req: any) => (Array.isArray(req.customerIds) ? req.customerIds : []))
                        .map((id: any) => String(id || '').trim())
                        .filter(Boolean)
                )
            );
            const memberIds = Array.from(
                new Set(
                    (Array.isArray(requirementsData) ? requirementsData : [])
                        .map((req: any) => String(req?.createdBy || '').trim())
                        .filter(Boolean)
                )
            );
            const productRequirementIds = Array.from(
                new Set(
                    (Array.isArray(requirementsData) ? requirementsData : [])
                        .flatMap((req: any) => (Array.isArray(req.productRequirementIds) ? req.productRequirementIds : []))
                        .map((id: any) => String(id || '').trim())
                        .filter(Boolean)
                )
            );

            const membersPromise = api.getCustomerDirectoryMembers(memberIds).catch(() => []);

            const [customersData, membersData, productReqsData] = await Promise.all([
                api.getCustomerDirectory(customerIds),
                membersPromise,
                productRequirementIds.length > 0
                    ? api.getProductRequirements({ ids: productRequirementIds })
                    : Promise.resolve([])
            ]);
            const customerById = new Map(
                (Array.isArray(customersData) ? customersData : []).map((customer) => [String(customer.id), customer])
            );

            const enrichedReqs = requirementsData.map((req: any) => ({
                ...req,
                customerNames: req.customerIds?.map((id: string) => {
                    const customer = customerById.get(String(id));
                    return customer?.shortName || customer?.companyName || id;
                }) || [],
                productLineNames: Array.isArray(req.productLineNames) && req.productLineNames.length > 0
                    ? req.productLineNames
                    : (req.productLineIds || [])
            }));

            setRequirements(enrichedReqs);
            setCustomers(mapDirectoryCustomersToCustomerType(Array.isArray(customersData) ? customersData : []));
            setProductRequirements(Array.isArray(productReqsData) ? productReqsData : []);
            setMembers(mapDirectoryMembersToSalesMembers(Array.isArray(membersData) ? membersData : []));

            const productReqMapData = new Map<string, ProductRequirement>();
            (Array.isArray(productReqsData) ? productReqsData : []).forEach((pr: any) => {
                productReqMapData.set(pr.id, pr);
            });
            setProductReqMap(productReqMapData);
        } catch (error) {
            console.error('Failed to load data:', error);
            showApiError(error, t('error.load.generic') || 'Failed to load');
        } finally {
            setLoading(false);
        }
    };

    const loadChainData = useCallback(async (reqId: string) => {
        const requirement = requirements.find(r => r.id === reqId);
        if (!requirement?.productRequirementIds?.length) return;
        if (chainCache.has(reqId)) return;

        setChainLoading(prev => new Set(prev).add(reqId));
        try {
            const iterationIds = new Set<string>();
            requirement.productRequirementIds.forEach((prId: string) => {
                const pr = productReqMap.get(prId);
                if (pr?.iterationIds) pr.iterationIds.forEach((id: string) => iterationIds.add(id));
            });

            if (iterationIds.size === 0) {
                setChainCache(prev => new Map(prev).set(reqId, {
                    iterations: new Map(),
                    rdTasks: new Map(),
                }));
                return;
            }

            const iterationArr = Array.from(iterationIds);
            const [iterResults, tasksResult] = await Promise.all([
                Promise.all(iterationArr.map(id => api.getIterationById(id).catch(() => null))),
                api.getRDTasksList(undefined, 1, 100, {
                    iterationId: iterationArr,
                    compact: true,
                }).catch(() => ({ data: [], pagination: {} })),
            ]);

            const iterationMap = new Map<string, ProductIteration>();
            iterResults.forEach((iter, i) => {
                if (iter) iterationMap.set(iterationArr[i], iter);
            });

            const taskMap = new Map<string, RDTask>();
            (Array.isArray(tasksResult.data) ? tasksResult.data : []).forEach((task: any) => {
                if (task.iterationId && iterationIds.has(task.iterationId)) {
                    taskMap.set(task.id, task);
                }
            });

            setChainCache(prev => new Map(prev).set(reqId, { iterations: iterationMap, rdTasks: taskMap }));
        } catch (error) {
            console.error(`Failed to load chain data for requirement ${reqId}:`, error);
        } finally {
            setChainLoading(prev => { const n = new Set(prev); n.delete(reqId); return n; });
        }
    }, [requirements, productReqMap, chainCache]);

    const toggleExpand = useCallback((reqId: string) => {
        setExpandedReqIds(prev => {
            const next = new Set(prev);
            if (next.has(reqId)) {
                next.delete(reqId);
            } else {
                next.add(reqId);
                if (!chainCache.has(reqId)) loadChainData(reqId);
            }
            return next;
        });
    }, [chainCache, loadChainData]);

    const filteredRequirements = useMemo(() => {
        let filtered = requirements;

        if (searchTerm.trim()) {
            const lowerSearch = searchTerm.toLowerCase();
            filtered = filtered.filter(req =>
                req.title.toLowerCase().includes(lowerSearch) ||
                req.description?.toLowerCase().includes(lowerSearch) ||
                req.customerNames?.some(name => name.toLowerCase().includes(lowerSearch)) ||
                req.productLineNames?.some(name => name.toLowerCase().includes(lowerSearch))
            );
        }

        return filtered;
    }, [requirements, searchTerm]);

    const handleEdit = (requirement: TicketRequirement) => {
        updateParams({ requirementId: requirement.id });
    };

    const handleDelete = (requirementId: string) => {
        updateParams({ action: 'delete-requirement', deleteRequirementId: requirementId });
    };

    const confirmDelete = async () => {
        if (!deleteRequirementId) return;

        try {
            await api.deleteCustomerRequirement(deleteRequirementId);
            showNotification(t('requirement.delete.success') || 'Requirement deleted successfully', 'success');
            loadData();
        } catch (error) {
            console.error('Error deleting requirement:', error);
            showNotification(t('requirement.error.delete') || 'Failed to delete requirement', 'error');
        } finally {
            updateParams({ action: null, deleteRequirementId: null });
        }
    };

    const getStatusIcon = (status: string) => {
        const iconMap: Record<string, React.ReactNode> = {
            'Pending': <Circle size={16} className="text-gray-400" />,
            'In Progress': <Clock size={16} className="text-blue-500" />,
            'Completed': <CheckCircle size={16} className="text-green-500" />,
            'Cancelled': <XCircle size={16} className="text-red-500" />
        };
        return iconMap[status] || iconMap['Pending'];
    };

    const getPriorityColor = (priority: string) => {
        const colorMap: Record<string, string> = {
            'High': 'bg-red-100 text-red-700 border-red-300',
            'Medium': 'bg-yellow-100 text-yellow-700 border-yellow-300',
            'Low': 'bg-blue-100 text-blue-700 border-blue-300'
        };
        return colorMap[priority] || colorMap['Medium'];
    };

    const stripHtmlTags = (html: string) => {
        const tmp = document.createElement('div');
        tmp.innerHTML = html;
        return tmp.textContent || tmp.innerText || '';
    };

    const renderCreatedBy = (requirement: TicketRequirement) => {
        const member = members.find((m) => String(m.id) === String(requirement.createdBy || ''));
        const displayName = requirement.createdByName || member?.name || '-';
        const createdUrl = getPrivateAvatarProxyUrl(member?.avatarUrl);
        const createdInitials = (displayName === '-' ? '?' : displayName).slice(0, 2).toUpperCase();
        return (
            <div className="flex items-center gap-2">
                {createdUrl && createdUrl.length > 10 ? (
                    <img src={createdUrl} alt={displayName} className="w-6 h-6 rounded-full object-cover border border-gray-100 shrink-0" />
                ) : (
                    <div className="w-6 h-6 rounded-full bg-gray-100 text-gray-600 flex items-center justify-center text-xs font-bold shrink-0">
                        {createdInitials}
                    </div>
                )}
                <span className="text-sm text-gray-500">{displayName}</span>
            </div>
        );
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center h-64">
                <Loader2 className="animate-spin text-blue-600" size={48} />
            </div>
        );
    }

    return (
        <>
            <div className="bg-white rounded-xl shadow-md overflow-hidden flex flex-col animate-fade-in">
                <div className="p-5 border-b border-gray-100 bg-gradient-to-r from-indigo-50 to-blue-50">
                    <div className="flex flex-col md:flex-row gap-4 justify-between items-start md:items-center">
                        <div>
                            <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2">
                                <TicketIcon className="text-indigo-600" size={22} />
                                {t('ticket.tabs.requirements') || 'Ticket Requirements'}
                            </h2>
                            <p className="text-sm text-gray-600 mt-1">{t('requirement.list.subtitle') || 'Manage requirement items linked to tickets'}</p>
                        </div>
                        <div className="flex items-center gap-3 w-full md:w-auto">
                            <div className="relative w-full md:w-80">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                                <input
                                    type="text"
                                    placeholder={t('requirement.search.placeholder') || 'Search requirements...'}
                                    value={searchTerm}
                                    onChange={(e) => setSearchTerm(e.target.value)}
                                    className="w-full pl-10 pr-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                />
                            </div>
                            <button
                                onClick={() => updateParams({ requirementId: 'new' })}
                                className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors font-medium whitespace-nowrap"
                            >
                                <Plus size={18} />
                                {t('requirement.add') || 'Add Requirement'}
                            </button>
                        </div>
                    </div>
                </div>

                {filteredRequirements.length === 0 ? (
                    <div className="px-6 py-16 text-center text-gray-500">
                        <div className="flex flex-col items-center gap-3">
                            <div className="w-16 h-16 bg-gray-50 rounded-full flex items-center justify-center mb-1">
                                <TicketIcon size={30} className="text-gray-300" />
                            </div>
                            <p className="font-medium text-lg">{t('requirement.list.empty') || 'No customer requirements found'}</p>
                            <button
                                onClick={() => updateParams({ requirementId: 'new' })}
                                className="mt-1 text-indigo-600 hover:text-indigo-700 font-medium"
                            >
                                {t('requirement.add.first') || 'Add your first requirement'}
                            </button>
                        </div>
                    </div>
                ) : (
                    <>
                        <div className="overflow-x-auto flex-1">
                            <table className="w-full text-left border-collapse">
                                <thead>
                                    <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10 border-b border-gray-200">
                                        <th className="px-6 py-4 font-medium">{t('requirement.table.title') || 'Title'}</th>
                                        <th className="px-6 py-4 font-medium">{t('requirement.table.customers') || 'Customers'}</th>
                                        <th className="px-6 py-4 font-medium">{t('requirement.table.priority') || 'Priority'}</th>
                                        <th className="px-6 py-4 font-medium">{t('requirement.table.status') || 'Status'}</th>
                                        <th className="px-6 py-4 font-medium">{t('requirement.table.deliveryDate') || 'Expected Delivery'}</th>
                                        <th className="px-6 py-4 font-medium">{t('requirement.table.createdBy') || 'Created By'}</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100">
                                    {filteredRequirements.map((requirement) => {
                                        const hasChain = requirement.productRequirementIds && requirement.productRequirementIds.length > 0;
                                        const isExpanded = expandedReqIds.has(requirement.id);
                                        const isChainLoading = chainLoading.has(requirement.id);
                                        const cached = chainCache.get(requirement.id);

                                        return (
                                        <React.Fragment key={requirement.id}>
                                            <tr
                                                onClick={() => handleEdit(requirement)}
                                                className="h-[76px] hover:bg-indigo-50/30 transition-colors cursor-pointer"
                                            >
                                                <td className="px-6 py-4">
                                                    <div className="flex items-start gap-3">
                                                        {hasChain ? (
                                                            <button
                                                                type="button"
                                                                onClick={(e) => { e.stopPropagation(); toggleExpand(requirement.id); }}
                                                                className="mt-0.5 p-0.5 rounded hover:bg-gray-200 text-gray-400 transition-colors shrink-0"
                                                            >
                                                                {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                                                            </button>
                                                        ) : (
                                                            <div className="mt-0.5">
                                                                {getStatusIcon(requirement.status)}
                                                            </div>
                                                        )}
                                                        <div className="flex-1 min-w-0">
                                                            <div className="font-medium text-gray-900">{requirement.title}</div>
                                                            {requirement.description && (
                                                                <div className="text-sm text-gray-500 mt-1 line-clamp-2">
                                                                    {stripHtmlTags(requirement.description)}
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                </td>
                                                <td className="px-6 py-4 text-sm text-gray-900">
                                                    {requirement.customerNames && requirement.customerNames.length > 0
                                                        ? requirement.customerNames.join(', ')
                                                        : '-'}
                                                </td>
                                                <td className="px-6 py-4">
                                                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${getPriorityColor(requirement.priority)}`}>
                                                        {t(`requirement.priority.${requirement.priority.toLowerCase()}`) || requirement.priority}
                                                    </span>
                                                </td>
                                                <td className="px-6 py-4 text-sm text-gray-900">
                                                    {t(`requirement.status.${requirement.status.toLowerCase().replace(' ', '')}`) || requirement.status}
                                                </td>
                                                <td className="px-6 py-4 text-sm text-gray-500">
                                                    {requirement.expectedDeliveryDate ? (() => {
                                                        try {
                                                            const date = new Date(requirement.expectedDeliveryDate);
                                                            return isNaN(date.getTime()) ? requirement.expectedDeliveryDate : format(date, 'MMM dd, yyyy');
                                                        } catch {
                                                            return requirement.expectedDeliveryDate;
                                                        }
                                                    })() : '-'}
                                                </td>
                                                <td className="px-6 py-4">
                                                    {renderCreatedBy(requirement)}
                                                </td>
                                            </tr>
                                            {hasChain && isExpanded && (
                                                <tr className="bg-gray-50">
                                                    <td colSpan={6} className="px-6 py-3">
                                                        {isChainLoading ? (
                                                            <div className="flex items-center gap-2 text-xs text-gray-400 py-1">
                                                                <Loader2 size={14} className="animate-spin" />
                                                                Loading linked data...
                                                            </div>
                                                        ) : (
                                                        <div className="space-y-2">
                                                            {requirement.productRequirementIds!.map((prId: string) => {
                                                                const productReq = productReqMap.get(prId);
                                                                if (!productReq) return null;

                                                                const reqIterations = cached && productReq.iterationIds
                                                                    ? productReq.iterationIds.map(id => cached.iterations.get(id)).filter(Boolean)
                                                                    : [];

                                                                const reqTasks = cached
                                                                    ? Array.from(cached.rdTasks.values()).filter(task =>
                                                                        productReq.iterationIds?.includes(task.iterationId || '')
                                                                    )
                                                                    : [];

                                                                return (
                                                                    <div key={prId} className="text-xs">
                                                                        <div className="flex items-center gap-2 mb-1">
                                                                            <Package size={14} className="text-purple-600" />
                                                                            <span className="font-medium text-purple-600">{productReq.title}</span>
                                                                            {productReq.status && (
                                                                                <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${productReq.status === 'Completed' ? 'bg-green-100 text-green-700' :
                                                                                    productReq.status === 'In Progress' ? 'bg-blue-100 text-blue-700' :
                                                                                        productReq.status === 'Pending' ? 'bg-gray-100 text-gray-700' :
                                                                                            'bg-yellow-100 text-yellow-700'
                                                                                    }`}>
                                                                                    {productReq.status}
                                                                                </span>
                                                                            )}
                                                                        </div>
                                                                        {reqIterations.length > 0 && (
                                                                            <div className="ml-5 space-y-1">
                                                                                {reqIterations.map(iteration => {
                                                                                    if (!iteration) return null;
                                                                                    const iterationTasks = reqTasks.filter(t => t.iterationId === iteration.id);

                                                                                    return (
                                                                                        <div key={iteration.id}>
                                                                                            <div className="flex items-center gap-2">
                                                                                                <Rocket size={12} className="text-blue-600" />
                                                                                                <span className="text-blue-600">{iteration.name}</span>
                                                                                                {iteration.status != null && iteration.status !== '' && (
                                                                                                    <StatusBadge status={normalizeIterationStatus(iteration.status)} size="xs" />
                                                                                                )}
                                                                                                {iterationTasks.length > 0 && (
                                                                                                    <span className="text-gray-500">
                                                                                                        ({iterationTasks.length} {iterationTasks.length === 1 ? 'task' : 'tasks'})
                                                                                                    </span>
                                                                                                )}
                                                                                            </div>
                                                                                            {iterationTasks.length > 0 && (
                                                                                                <div className="ml-5 mt-1 space-y-0.5">
                                                                                                    {iterationTasks.slice(0, 3).map(task => (
                                                                                                        <div key={task.id} className="flex items-center gap-1.5">
                                                                                                            <ListTodo size={10} className="text-gray-600" />
                                                                                                            <span className="truncate text-gray-600">{task.title}</span>
                                                                                                            {task.status && (
                                                                                                                <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${task.status === 'Closed' || task.status === 'Online' || task.status === 'Deployed' ? 'bg-green-100 text-green-700' :
                                                                                                                    task.status === 'Developing' || task.status === 'Testing' ? 'bg-blue-100 text-blue-700' :
                                                                                                                        task.status === 'New' || task.status === 'Under PRD' ? 'bg-gray-100 text-gray-700' :
                                                                                                                            task.status === 'Test Failed' || task.status === 'Rejected' ? 'bg-red-100 text-red-700' :
                                                                                                                                task.status === 'On Hold' ? 'bg-orange-100 text-orange-700' :
                                                                                                                                    'bg-yellow-100 text-yellow-700'
                                                                                                                    }`}>
                                                                                                                    {task.status}
                                                                                                                </span>
                                                                                                            )}
                                                                                                        </div>
                                                                                                    ))}
                                                                                                    {iterationTasks.length > 3 && (
                                                                                                        <div className="text-gray-400 ml-4">
                                                                                                            +{iterationTasks.length - 3} more tasks
                                                                                                        </div>
                                                                                                    )}
                                                                                                </div>
                                                                                            )}
                                                                                        </div>
                                                                                    );
                                                                                })}
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                );
                                                            })}
                                                        </div>
                                                        )}
                                                    </td>
                                                </tr>
                                            )}
                                        </React.Fragment>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                        <div className="px-6 py-4 border-t border-gray-100 bg-gray-50 text-xs text-gray-500 flex justify-between items-center">
                            <span>{t('common.showing')} {filteredRequirements.length}</span>
                            <span>{t('common.total')} {requirements.length}</span>
                        </div>
                    </>
                )}
            </div>

            {/* Requirement Drawer */}
            {isDrawerOpen && (
                <CustomerRequirementDrawer
                    isOpen={isDrawerOpen}
                    requirementId={requirementId === 'new' ? undefined : requirementId || undefined}
                    onClose={() => updateParams({ requirementId: null })}
                    onSaved={() => {
                        loadData();
                        updateParams({ requirementId: null });
                    }}
                    productLines={productLines}
                    customers={customers}
                    productRequirements={productRequirements}
                />
            )}

            {/* Delete Confirmation Dialog */}
            <ConfirmDialog
                isOpen={showDeleteDialog}
                title={t('confirm.delete.requirement') || 'Delete Requirement'}
                message={t('confirm.delete.requirementMessage') || 'Are you sure you want to delete this requirement? This action cannot be undone.'}
                onConfirm={confirmDelete}
                onCancel={() => updateParams({ action: null, deleteRequirementId: null })}
            />
        </>
    );
};

export default TicketRequirementsList;
