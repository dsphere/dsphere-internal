import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { Search, Plus, Edit2, Trash2, Loader2, Circle, CheckCircle, Clock, XCircle, Calendar, User, Package, Rocket, ListTodo, ChevronRight, ChevronDown } from 'lucide-react';
import { format } from 'date-fns';
import CustomerRequirementDrawer from './CustomerRequirementDrawer';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import StatusBadge from '../uicontrols/StatusBadge';
import { useDialog } from '../../hooks/useDialog';
import { normalizeIterationStatus } from '../../utils/iterationStatus';
import { ProductLine, Customer, CustomerStatus, ProductRequirement, ProductIteration, RDTask } from '../../types';

interface CustomerRequirement {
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

const CustomerRequirementsList: React.FC = () => {
    const { t } = useLanguage();
    const { showNotification, showApiError } = useNotification();
    const { dialogConfig, showDialog, closeDialog } = useDialog();
    const [searchParams, setSearchParams] = useSearchParams();

    const [requirements, setRequirements] = useState<CustomerRequirement[]>([]);
    const [productLines, setProductLines] = useState<ProductLine[]>([]);
    const [customers, setCustomers] = useState<Customer[]>([]);
    const [loading, setLoading] = useState(true);

    const [productReqMap, setProductReqMap] = useState<Map<string, ProductRequirement>>(new Map());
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
            setExpandedReqIds(new Set());
            setChainCache(new Map());
            setChainLoading(new Set());
            const requirementsData = await api.getAllCustomerRequirements();
            const customerIds = Array.from(
                new Set(
                    (Array.isArray(requirementsData) ? requirementsData : [])
                        .flatMap((req: any) => (Array.isArray(req.customerIds) ? req.customerIds : []))
                        .map((id: any) => String(id || '').trim())
                        .filter(Boolean)
                )
            );
            const customersData = await api.getCustomerDirectory(customerIds);
            const customerById = new Map(
                (Array.isArray(customersData) ? customersData : []).map((customer) => [String(customer.id), customer])
            );

            // Enrich requirements with customer and product line names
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

            const productReqIds = new Set<string>();
            enrichedReqs.forEach((req: any) => {
                if (req.productRequirementIds && Array.isArray(req.productRequirementIds)) {
                    req.productRequirementIds.forEach((id: string) => productReqIds.add(id));
                }
            });

            const productReqMapData = new Map<string, ProductRequirement>();
            if (productReqIds.size > 0) {
                const batch = await api.getProductRequirements({ ids: Array.from(productReqIds) });
                (Array.isArray(batch) ? batch : []).forEach((pr: ProductRequirement) => {
                    if (productReqIds.has(pr.id)) productReqMapData.set(pr.id, pr);
                });
            }
            setProductReqMap(productReqMapData);
        } catch (error) {
            console.error('Failed to load data:', error);
            showApiError(error, t('error.load.generic') || 'Failed to load');
        } finally {
            setLoading(false);
        }
    };

    const loadChainData = useCallback(async (reqId: string) => {
        const requirement = requirements.find((r) => r.id === reqId);
        if (!requirement?.productRequirementIds?.length) return;
        if (chainCache.has(reqId)) return;

        setChainLoading((prev) => new Set(prev).add(reqId));
        try {
            const iterationIds = new Set<string>();
            requirement.productRequirementIds.forEach((prId: string) => {
                const pr = productReqMap.get(prId);
                if (pr?.iterationIds) pr.iterationIds.forEach((id: string) => iterationIds.add(id));
            });

            if (iterationIds.size === 0) {
                setChainCache((prev) => new Map(prev).set(reqId, { iterations: new Map(), rdTasks: new Map() }));
                return;
            }

            const iterationArr = Array.from(iterationIds);
            const [iterResults, tasksResult] = await Promise.all([
                Promise.all(iterationArr.map((id) => api.getIterationById(id).catch(() => null))),
                api.getRDTasksList(undefined, 1, 100, {
                    iterationId: iterationArr,
                    compact: true
                }).catch(() => ({ data: [], pagination: {} }))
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

            setChainCache((prev) => new Map(prev).set(reqId, { iterations: iterationMap, rdTasks: taskMap }));
        } catch (error) {
            console.error(`Failed to load chain data for requirement ${reqId}:`, error);
        } finally {
            setChainLoading((prev) => {
                const n = new Set(prev);
                n.delete(reqId);
                return n;
            });
        }
    }, [requirements, productReqMap, chainCache]);

    const toggleExpand = useCallback((e: React.MouseEvent, reqId: string) => {
        e.stopPropagation();
        setExpandedReqIds((prev) => {
            const next = new Set(prev);
            if (next.has(reqId)) next.delete(reqId);
            else {
                next.add(reqId);
                if (!chainCache.has(reqId)) void loadChainData(reqId);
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

    const handleEdit = (requirement: CustomerRequirement) => {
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

    if (loading) {
        return (
            <div className="flex items-center justify-center h-64">
                <Loader2 className="animate-spin text-blue-600" size={48} />
            </div>
        );
    }

    return (
        <>
            <div className="space-y-4">
                {/* Search and Add Button */}
                <div className="flex items-center gap-3">
                    <div className="relative flex-1">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={20} />
                        <input
                            type="text"
                            placeholder={t('requirement.search.placeholder') || 'Search requirements...'}
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                        />
                    </div>
                    <button
                        onClick={() => updateParams({ requirementId: 'new' })}
                        className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-sm whitespace-nowrap"
                    >
                        <Plus size={20} />
                        {t('requirement.add') || 'Add Requirement'}
                    </button>
                </div>

                {/* Requirements List */}
                {filteredRequirements.length === 0 ? (
                    <div className="text-center py-12 bg-white rounded-lg border border-gray-200">
                        <p className="text-gray-500">{t('requirement.list.empty') || 'No customer requirements found'}</p>
                        <button
                            onClick={() => updateParams({ requirementId: 'new' })}
                            className="mt-4 text-blue-600 hover:text-blue-700 font-medium"
                        >
                            {t('requirement.add.first') || 'Add your first requirement'}
                        </button>
                    </div>
                ) : (
                    <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                        <div className="overflow-x-auto">
                            <table className="w-full">
                                <thead className="bg-gray-50 border-b border-gray-200">
                                    <tr>
                                        <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">
                                            {t('requirement.table.title') || 'Title'}
                                        </th>
                                        <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">
                                            {t('requirement.table.customers') || 'Customers'}
                                        </th>
                                        <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">
                                            {t('requirement.table.priority') || 'Priority'}
                                        </th>
                                        <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">
                                            {t('requirement.table.status') || 'Status'}
                                        </th>
                                        <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">
                                            {t('requirement.table.deliveryDate') || 'Expected Delivery'}
                                        </th>
                                        <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">
                                            {t('requirement.table.createdBy') || 'Created By'}
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-200">
                                    {filteredRequirements.map((requirement) => {
                                        const hasChain = Boolean(requirement.productRequirementIds && requirement.productRequirementIds.length > 0);
                                        const isExpanded = expandedReqIds.has(requirement.id);
                                        const isChainLoading = chainLoading.has(requirement.id);
                                        const cached = chainCache.get(requirement.id);
                                        return (
                                        <React.Fragment key={requirement.id}>
                                            <tr
                                                onClick={() => handleEdit(requirement)}
                                                className="hover:bg-gray-50 transition-colors cursor-pointer"
                                            >
                                                <td className="px-6 py-4">
                                                    <div className="flex items-start gap-3">
                                                        <div className="mt-0.5 flex items-center gap-1 shrink-0">
                                                            {hasChain ? (
                                                                <button
                                                                    type="button"
                                                                    className="p-0.5 rounded hover:bg-gray-200 text-gray-500"
                                                                    aria-expanded={isExpanded}
                                                                    aria-label={isExpanded ? 'Collapse' : 'Expand'}
                                                                    onClick={(e) => toggleExpand(e, requirement.id)}
                                                                >
                                                                    {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                                                                </button>
                                                            ) : (
                                                                <span className="inline-block w-5" />
                                                            )}
                                                            {getStatusIcon(requirement.status)}
                                                        </div>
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
                                                <td className="px-6 py-4">
                                                    <div className="text-sm text-gray-900">
                                                        {requirement.customerNames && requirement.customerNames.length > 0
                                                            ? requirement.customerNames.join(', ')
                                                            : '-'}
                                                    </div>
                                                </td>
                                                <td className="px-6 py-4">
                                                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${getPriorityColor(requirement.priority)}`}>
                                                        {t(`requirement.priority.${requirement.priority.toLowerCase()}`) || requirement.priority}
                                                    </span>
                                                </td>
                                                <td className="px-6 py-4">
                                                    <span className="text-sm text-gray-900">
                                                        {t(`requirement.status.${requirement.status.toLowerCase().replace(' ', '')}`) || requirement.status}
                                                    </span>
                                                </td>
                                                <td className="px-6 py-4">
                                                    <span className="text-sm text-gray-500">
                                                        {requirement.expectedDeliveryDate ? (() => {
                                                            try {
                                                                const date = new Date(requirement.expectedDeliveryDate);
                                                                return isNaN(date.getTime()) ? requirement.expectedDeliveryDate : format(date, 'MMM dd, yyyy');
                                                            } catch {
                                                                return requirement.expectedDeliveryDate;
                                                            }
                                                        })() : '-'}
                                                    </span>
                                                </td>
                                                <td className="px-6 py-4">
                                                    <div className="flex items-center gap-2">
                                                        <User size={14} className="text-gray-400" />
                                                        <span className="text-sm text-gray-500">{requirement.createdByName || '-'}</span>
                                                    </div>
                                                </td>
                                            </tr>
                                            {hasChain && isExpanded && (
                                                <tr className="bg-gray-50">
                                                    <td colSpan={6} className="px-6 py-3">
                                                        {isChainLoading && !cached ? (
                                                            <div className="flex items-center gap-2 text-sm text-gray-500">
                                                                <Loader2 className="animate-spin" size={18} />
                                                                {t('common.loading') || 'Loading…'}
                                                            </div>
                                                        ) : null}
                                                        {cached && (
                                                        <div className="space-y-2">
                                                            {requirement.productRequirementIds!.map((prId: string) => {
                                                                const productReq = productReqMap.get(prId);
                                                                if (!productReq) return null;

                                                                const reqIterations = productReq.iterationIds
                                                                    ? productReq.iterationIds.map((id) => cached.iterations.get(id)).filter(Boolean)
                                                                    : [];

                                                                const reqTasks = Array.from(cached.rdTasks.values()).filter((task) =>
                                                                    productReq.iterationIds?.includes(task.iterationId || '')
                                                                );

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
                    </div>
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

export default CustomerRequirementsList;
