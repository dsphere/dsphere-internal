
import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { api } from '../../services/api';
import { Plus, Edit2, Trash2, Search, Circle, CheckCircle, Loader2, Calendar, User, Package, Rocket, ListTodo } from 'lucide-react';
import { format } from 'date-fns';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import StatusBadge from '../uicontrols/StatusBadge';
import TicketRequirementDrawer from './TicketRequirementDrawer';
import { normalizeIterationStatus } from '../../utils/iterationStatus';
import { ProductLine, Customer, ProductRequirement, ProductIteration, RDTask, Ticket } from '../../types';

interface TicketRequirement {
    id: string;
    ticketId: string;
    title: string;
    description?: string;
    priority: 'High' | 'Medium' | 'Low';
    status: string;
    customerIds?: string[];
    expectedDeliveryDate?: string;
    productLineIds?: string[];
    productRequirementIds?: string[];
    createdBy?: string;
    createdByName?: string;
    createdAt: string;
    updatedAt?: string;
}

interface TicketProductRequirementsProps {
    ticketId: string;
    /** When provided, avoids a redundant getTicketById for defaults. */
    ticket?: Ticket | null;
    productLines?: ProductLine[];
    customers?: Customer[];
}

const TicketProductRequirements: React.FC<TicketProductRequirementsProps> = ({
    ticketId,
    ticket: ticketProp = null,
    productLines = [],
    customers = []
}) => {
    const { t } = useLanguage();
    const { showNotification } = useNotification();
    const [searchParams, setSearchParams] = useSearchParams();

    const [requirements, setRequirements] = useState<TicketRequirement[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [defaultCustomerIds, setDefaultCustomerIds] = useState<string[]>([]);
    const [defaultProductLineIds, setDefaultProductLineIds] = useState<string[]>([]);

    // Relationship chain data
    const [productRequirements, setProductRequirements] = useState<Map<string, ProductRequirement>>(new Map());
    const [iterations, setIterations] = useState<Map<string, ProductIteration>>(new Map());
    const [rdTasks, setRdTasks] = useState<Map<string, RDTask>>(new Map());

    const requirementId = searchParams.get('requirementId');
    const selectedRequirement = useMemo(() => {
        if (!requirementId || requirementId === 'new') return null;
        return requirements.find(r => r.id === requirementId) || null;
    }, [requirements, requirementId]);

    const isDrawerOpen = !!requirementId;

    const updateParams = (newParams: Record<string, string | null>) => {
        setSearchParams(prev => {
            const updated = new URLSearchParams(prev);
            Object.entries(newParams).forEach(([key, value]) => {
                if (value === null) {
                    updated.delete(key);
                } else {
                    updated.set(key, value);
                }
            });
            return updated;
        }, { replace: true });
    };

    const action = searchParams.get('action');
    const deleteRequirementId = searchParams.get('deleteRequirementId');
    const showDeleteDialog = action === 'delete-requirement';

    const loadTicketDefaults = async () => {
        try {
            const currentTicket = ticketProp ?? await api.getTicketById(ticketId);
            if (!currentTicket) {
                setDefaultCustomerIds([]);
                setDefaultProductLineIds([]);
                return;
            }

            const customerIds = currentTicket.customerId ? [String(currentTicket.customerId)] : [];
            let productLineIds: string[] = [];
            if (Array.isArray((currentTicket as any).productLineIds)) {
                productLineIds = (currentTicket as any).productLineIds.map((id: any) => String(id));
            } else if ((currentTicket as any).productLineId) {
                productLineIds = [String((currentTicket as any).productLineId)];
            }

            setDefaultCustomerIds(customerIds);
            setDefaultProductLineIds(productLineIds);
        } catch (error) {
            console.error('Failed to load ticket defaults:', error);
            setDefaultCustomerIds([]);
            setDefaultProductLineIds([]);
        }
    };

    const loadRequirements = async () => {
        try {
            setLoading(true);
            const data = await api.getTicketRequirements(ticketId);
            setRequirements(data);

            const productReqIds = new Set<string>();
            data.forEach((req) => {
                if (req.productRequirementIds && Array.isArray(req.productRequirementIds)) {
                    req.productRequirementIds.forEach((id) => productReqIds.add(id));
                }
            });

            if (productReqIds.size > 0) {
                const allProductReqs = await api.getProductRequirements({ ids: Array.from(productReqIds) });
                const productReqMap = new Map<string, ProductRequirement>();
                const iterationIds = new Set<string>();

                allProductReqs.forEach((pr) => {
                    if (productReqIds.has(pr.id)) {
                        productReqMap.set(pr.id, pr);
                        if (pr.iterationIds && Array.isArray(pr.iterationIds)) {
                            pr.iterationIds.forEach((id) => iterationIds.add(id));
                        }
                    }
                });
                setProductRequirements(productReqMap);

                const iterationArr = Array.from(iterationIds);
                const iterResults = await Promise.all(
                    iterationArr.map((iterationId) => api.getIterationById(iterationId).catch(() => null))
                );
                const iterationMap = new Map<string, ProductIteration>();
                iterResults.forEach((iteration, i) => {
                    if (iteration) iterationMap.set(iterationArr[i], iteration);
                });
                setIterations(iterationMap);

                try {
                    const listRes = await api.getRDTasksList(undefined, 1, 100, {
                        iterationId: iterationArr,
                        compact: true
                    });
                    const taskMap = new Map<string, RDTask>();
                    (Array.isArray(listRes.data) ? listRes.data : []).forEach((task) => {
                        if (task.iterationId && iterationIds.has(task.iterationId)) {
                            taskMap.set(task.id, task);
                        }
                    });
                    setRdTasks(taskMap);
                } catch (error) {
                    console.error('Failed to load RD tasks:', error);
                }
            } else {
                setProductRequirements(new Map());
                setIterations(new Map());
                setRdTasks(new Map());
            }
        } catch (error) {
            console.error('Error loading ticket requirements:', error);
            showNotification(t('requirement.error.load') || 'Failed to load requirements', 'error');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (!ticketId) return;
        void loadRequirements();
    }, [ticketId]);

    useEffect(() => {
        if (!ticketId) return;
        void loadTicketDefaults();
    }, [ticketId, ticketProp?.id, ticketProp?.customerId]);

    const handleEdit = (requirement: TicketRequirement) => {
        updateParams({ requirementId: requirement.id });
    };

    const handleDelete = (requirementId: string) => {
        updateParams({ action: 'delete-requirement', deleteRequirementId: requirementId });
    };

    const confirmDelete = async () => {
        if (!deleteRequirementId) return;

        try {
            await api.deleteTicketRequirement(deleteRequirementId);
            showNotification(t('requirement.delete.success') || 'Requirement deleted successfully', 'success');
            await loadRequirements();
            updateParams({ action: null, deleteRequirementId: null });
        } catch (error) {
            console.error('Error deleting requirement:', error);
            showNotification(t('requirement.error.delete') || 'Failed to delete requirement', 'error');
        }
    };

    const getPriorityColor = (priority: string) => {
        switch (priority) {
            case 'High': return 'text-red-600 bg-red-50 border-red-200';
            case 'Medium': return 'text-yellow-600 bg-yellow-50 border-yellow-200';
            case 'Low': return 'text-green-600 bg-green-50 border-green-200';
            default: return 'text-gray-600 bg-gray-50 border-gray-200';
        }
    };

    const getStatusIcon = (status: string) => {
        switch (status) {
            case 'Completed':
            case 'Done':
                return <CheckCircle size={16} className="text-green-600" />;
            default:
                return <Circle size={16} className="text-gray-400" />;
        }
    };

    const filteredRequirements = useMemo(() => {
        return requirements.filter(req => {
            const searchLower = searchTerm.toLowerCase();
            return (
                req.title.toLowerCase().includes(searchLower) ||
                req.description?.toLowerCase().includes(searchLower)
            );
        });
    }, [requirements, searchTerm]);

    if (loading) {
        return (
            <div className="flex items-center justify-center py-12">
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
                        <p className="font-medium text-lg">{t('requirement.list.empty') || 'No customer requirements found'}</p>
                        <button
                            onClick={() => updateParams({ requirementId: 'new' })}
                            className="mt-3 text-indigo-600 hover:text-indigo-700 font-medium"
                        >
                            {t('requirement.add.first') || 'Add your first requirement'}
                        </button>
                    </div>
                ) : (
                    <>
                        <div className="overflow-x-auto flex-1">
                            <table className="w-full text-left border-collapse">
                                <thead className="bg-gray-50 border-b border-gray-200">
                                    <tr>
                                        <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">
                                            {t('requirement.table.title') || 'Title'}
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
                                        <th className="px-6 py-3 text-right text-xs font-semibold text-gray-600 uppercase tracking-wider">
                                            {t('common.actions') || 'Actions'}
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-200">
                                    {filteredRequirements.map((requirement) => (
                                        <React.Fragment key={requirement.id}>
                                            <tr className="hover:bg-gray-50 transition-colors">
                                                <td className="px-6 py-4">
                                                    <div className="flex items-start gap-3">
                                                        <div className="mt-0.5">
                                                            {getStatusIcon(requirement.status)}
                                                        </div>
                                                        <div className="flex-1 min-w-0">
                                                            <div className="font-medium text-gray-900">{requirement.title}</div>
                                                            {requirement.description && (
                                                                <div className="text-sm text-gray-500 mt-1 line-clamp-2">
                                                                    {requirement.description}
                                                                </div>
                                                            )}
                                                        </div>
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
                                                        {requirement.expectedDeliveryDate
                                                            ? format(new Date(requirement.expectedDeliveryDate), 'MMM dd, yyyy')
                                                            : '-'}
                                                    </span>
                                                </td>
                                                <td className="px-6 py-4">
                                                    <span className="text-sm text-gray-900">
                                                        {requirement.createdByName || '-'}
                                                    </span>
                                                </td>
                                                <td className="px-6 py-4">
                                                    <div className="flex items-center justify-end gap-2">
                                                        <button
                                                            onClick={() => handleEdit(requirement)}
                                                            className="p-1.5 text-blue-600 hover:bg-blue-50 rounded transition-colors"
                                                            title={t('common.edit') || 'Edit'}
                                                        >
                                                            <Edit2 size={16} />
                                                        </button>
                                                        <button
                                                            onClick={() => handleDelete(requirement.id)}
                                                            className="p-1.5 text-red-600 hover:bg-red-50 rounded transition-colors"
                                                            title={t('common.delete') || 'Delete'}
                                                        >
                                                            <Trash2 size={16} />
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                            {/* Relationship Chain Row */}
                                            {
                                                requirement.productRequirementIds && requirement.productRequirementIds.length > 0 && (
                                                    <tr className="bg-gray-50">
                                                        <td colSpan={6} className="px-6 py-3">
                                                            <div className="space-y-2">
                                                                {requirement.productRequirementIds.map(prId => {
                                                                    const productReq = productRequirements.get(prId);
                                                                    if (!productReq) return null;

                                                                    // Get iterations for this product requirement
                                                                    const reqIterations = productReq.iterationIds
                                                                        ? productReq.iterationIds.map(id => iterations.get(id)).filter(Boolean)
                                                                        : [];

                                                                    // Get RD tasks for these iterations
                                                                    const reqTasks = Array.from(rdTasks.values()).filter(task =>
                                                                        productReq.iterationIds?.includes(task.iterationId || '')
                                                                    );

                                                                    return (
                                                                        <div key={prId} className="text-xs">
                                                                            {/* Product Requirement */}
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

                                                                            {/* Iterations */}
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

                                                                                                {/* RD Tasks */}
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
                                                        </td>
                                                    </tr>
                                                )}
                                        </React.Fragment>
                                    ))}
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

            {/* Drawer */}
            {isDrawerOpen && (
                <TicketRequirementDrawer
                    isOpen={isDrawerOpen}
                    ticketId={ticketId}
                    requirementId={requirementId === 'new' ? undefined : requirementId || undefined}
                    requirement={selectedRequirement}
                    productLines={productLines}
                    customers={customers}
                    defaultCustomerIds={defaultCustomerIds}
                    defaultProductLineIds={defaultProductLineIds}
                    onClose={() => updateParams({ requirementId: null })}
                    onSaved={async () => {
                        await loadRequirements();
                        updateParams({ requirementId: null });
                    }}
                />
            )}

            <ConfirmDialog
                isOpen={showDeleteDialog}
                title={t('requirement.delete.confirm.title') || 'Delete Requirement'}
                message={t('requirement.delete.confirm.message') || 'Are you sure you want to delete this requirement? This action cannot be undone.'}
                confirmText={t('common.delete') || 'Delete'}
                cancelText={t('common.cancel') || 'Cancel'}
                onConfirm={confirmDelete}
                onCancel={() => updateParams({ action: null, deleteRequirementId: null })}
                variant="danger"
            />
        </>
    );
};

export default TicketProductRequirements;
