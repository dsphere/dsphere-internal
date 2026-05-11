import React, { useState, useEffect, useMemo } from 'react';
import { ProductRequirement, ProductIteration, RDTask } from '../../types';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { Calendar, CheckCircle2, Clock, AlertCircle, Package, ListTodo } from 'lucide-react';
import ProductRequirementDrawer from '../productroadmap/Requirement/ProductRequirementDrawer';
import CardListFooterPager from '../uicontrols/CardListFooterPager';

interface CustomerDetailRequirementsProps {
    customerId: string;
    quickFilter?: 'all' | 'open' | 'overdue' | 'high' | 'mine';
    currentUserId?: string;
}

const CustomerDetailRequirements: React.FC<CustomerDetailRequirementsProps> = ({ customerId, quickFilter = 'all', currentUserId }) => {
    const { t } = useLanguage();
    const safeT = (key: string, fallback: string) => {
        const value = t(key);
        return value === key ? fallback : value;
    };
    const [requirements, setRequirements] = useState<ProductRequirement[]>([]);
    const [iterations, setIterations] = useState<Map<string, ProductIteration>>(new Map());
    const [rdTasks, setRdTasks] = useState<Map<string, RDTask>>(new Map());
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [isDrawerOpen, setIsDrawerOpen] = useState(false);
    const [editingRequirementId, setEditingRequirementId] = useState<string | undefined>(undefined);
    const [page, setPage] = useState(1);
    const [limit, setLimit] = useState(20);
    const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });

    useEffect(() => {
        setPage(1);
    }, [customerId]);

    useEffect(() => {
        loadRequirements();
    }, [customerId, page, limit]);

    const loadRequirements = async () => {
        try {
            setLoading(true);
            const result = await api.getCustomerProductRequirementsPage(customerId, page, limit);
            const customerRequirements = result?.data || [];

            setRequirements(customerRequirements);
            setPagination(result?.pagination || { page: 1, limit: 20, total: 0, totalPages: 1 });

            // Collect all iteration IDs and RD task IDs from requirements
            const iterationIds = new Set<string>();
            const taskIds = new Set<string>();

            customerRequirements.forEach(req => {
                if (req.iterationIds) {
                    req.iterationIds.forEach(id => iterationIds.add(id));
                }
            });

            // Fetch iterations
            const iterationMap = new Map<string, ProductIteration>();
            for (const iterationId of iterationIds) {
                try {
                    const iteration = await api.getIterationById(iterationId);
                    iterationMap.set(iterationId, iteration);

                    // Collect task IDs from iterations if needed
                    // (iterations might have linked tasks)
                } catch (error) {
                    console.error(`Failed to load iteration ${iterationId}:`, error);
                }
            }
            setIterations(iterationMap);

            // Note: RD tasks are project-specific and can't be fetched globally
            // We would need to fetch tasks for each project that has iterations
            // For now, we'll skip task loading as it would require multiple API calls
            setRdTasks(new Map());


        } catch (error) {
            console.error('Failed to load requirements:', error);
            console.error('Error stack:', error.stack);
            setError(error.message || 'Failed to load requirements');
            setPagination({ page: 1, limit: 20, total: 0, totalPages: 1 });
        } finally {
            setLoading(false);
        }
    };

    const getStatusColor = (status: string) => {
        switch (status) {
            case 'Completed':
                return 'text-green-600 bg-green-50';
            case 'In Progress':
                return 'text-blue-600 bg-blue-50';
            case 'Pending':
                return 'text-gray-600 bg-gray-50';
            case 'Cancelled':
                return 'text-red-600 bg-red-50';
            default:
                return 'text-gray-600 bg-gray-50';
        }
    };

    const getPriorityColor = (priority: string) => {
        switch (priority) {
            case 'Critical':
                return 'text-red-600 bg-red-50';
            case 'High':
                return 'text-orange-600 bg-orange-50';
            case 'Medium':
                return 'text-yellow-600 bg-yellow-50';
            case 'Low':
                return 'text-green-600 bg-green-50';
            default:
                return 'text-gray-600 bg-gray-50';
        }
    };

    const getStatusIcon = (status: string) => {
        switch (status) {
            case 'Completed':
                return <CheckCircle2 size={16} />;
            case 'In Progress':
                return <Clock size={16} />;
            case 'Pending':
                return <AlertCircle size={16} />;
            default:
                return <AlertCircle size={16} />;
        }
    };

    const visibleRequirements = useMemo(() => {
        switch (quickFilter) {
            case 'open':
                return requirements.filter(req => req.status !== 'Completed' && req.status !== 'Cancelled');
            case 'overdue':
                return requirements.filter(req => req.expectedDeliveryDate && new Date(req.expectedDeliveryDate).getTime() < Date.now() && req.status !== 'Completed');
            case 'high':
                return requirements.filter(req => req.priority === 'High' || req.priority === 'Critical');
            case 'mine':
                return requirements.filter(req => currentUserId && String(req.createdBy || '') === String(currentUserId));
            default:
                return requirements;
        }
    }, [requirements, quickFilter, currentUserId]);

    if (loading) {
        return (
            <div className="flex items-center justify-center py-12">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
            </div>
        );
    }

    if (error) {
        return (
            <div className="text-center py-12">
                <div className="bg-red-50 border border-red-200 rounded-lg p-6 max-w-2xl mx-auto">
                    <h3 className="text-lg font-semibold text-red-800 mb-2">Error Loading Requirements</h3>
                    <p className="text-sm text-red-600">{error}</p>
                    <button
                        onClick={() => {
                            setError(null);
                            loadRequirements();
                        }}
                        className="mt-4 px-4 py-2 bg-red-600 text-white rounded-md hover:bg-red-700 transition-colors"
                    >
                        Retry
                    </button>
                </div>
            </div>
        );
    }

    if (visibleRequirements.length === 0) {
        return (
            <div className="text-center py-12">
                <Package className="mx-auto h-12 w-12 text-gray-400" />
                <h3 className="mt-2 text-sm font-medium text-gray-900">{t('requirements.noRequirements') || 'No Requirements'}</h3>
                <p className="mt-1 text-sm text-gray-500">{t('requirements.noRequirementsDesc') || 'No product requirements found for this customer.'}</p>
            </div>
        );
    }

    return (
        <>
            <div className="bg-white border border-gray-200 overflow-hidden">
                <table className="w-full text-left border-collapse">
                    <thead>
                        <tr className="bg-gray-50 text-gray-500 text-xs uppercase tracking-wider border-b border-gray-200">
                            <th className="px-6 py-4 font-medium">{t('requirement.table.title')}</th>
                            <th className="px-6 py-4 font-medium">{t('requirement.table.priority')}</th>
                            <th className="px-6 py-4 font-medium">{t('table.status')}</th>
                            <th className="px-6 py-4 font-medium">{t('requirement.form.source')}</th>
                            <th className="px-6 py-4 font-medium">{t('requirement.form.expectedDeliveryDate')}</th>
                            <th className="px-6 py-4 font-medium">{t('requirement.table.createdBy')}</th>
                            <th className="px-6 py-4 font-medium">{t('requirements.linkedIterations')}</th>
                            <th className="px-6 py-4 font-medium">{t('requirements.linkedTasks')}</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                        {visibleRequirements.map(requirement => {
                            const requirementIterations = requirement.iterationIds
                                ? requirement.iterationIds.map(id => iterations.get(id)).filter(Boolean) as ProductIteration[]
                                : [];
                            const requirementTasks = Array.from(rdTasks.values()).filter(task =>
                                task.iterationId && requirement.iterationIds?.includes(task.iterationId)
                            );

                            return (
                                <tr
                                    key={requirement.id}
                                    onClick={() => {
                                        setEditingRequirementId(requirement.id);
                                        setIsDrawerOpen(true);
                                    }}
                                    className="hover:bg-blue-50/20 transition-colors cursor-pointer"
                                >
                                    <td className="px-6 py-4">
                                        <div className="font-semibold text-gray-900 text-sm">{requirement.title}</div>
                                        {requirement.description && (
                                            <div className="text-xs text-gray-500 mt-1 line-clamp-2">{requirement.description}</div>
                                        )}
                                    </td>
                                    <td className="px-6 py-4">
                                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${getPriorityColor(requirement.priority)}`}>
                                            {requirement.priority}
                                        </span>
                                    </td>
                                    <td className="px-6 py-4">
                                        <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium ${getStatusColor(requirement.status)}`}>
                                            {getStatusIcon(requirement.status)}
                                            {requirement.status}
                                        </span>
                                    </td>
                                    <td className="px-6 py-4 text-sm text-gray-700">
                                        {requirement.source ? (
                                            <span className="flex items-center gap-1">
                                                <Package size={14} />
                                                {requirement.source}
                                            </span>
                                        ) : '-'}
                                    </td>
                                    <td className="px-6 py-4 text-sm text-gray-600">
                                        {requirement.expectedDeliveryDate
                                            ? (
                                                <span className="flex items-center gap-1">
                                                    <Calendar size={14} />
                                                    {new Date(requirement.expectedDeliveryDate).toLocaleDateString()}
                                                </span>
                                            )
                                            : '-'}
                                    </td>
                                    <td className="px-6 py-4 text-sm text-gray-700">{requirement.createdByName || '-'}</td>
                                    <td className="px-6 py-4 text-sm text-gray-700">
                                        <span className="inline-flex items-center gap-1">
                                            <Calendar size={14} className="text-blue-600" />
                                            {requirementIterations.length}
                                        </span>
                                    </td>
                                    <td className="px-6 py-4 text-sm text-gray-700">
                                        <span className="inline-flex items-center gap-1">
                                            <ListTodo size={14} className="text-purple-600" />
                                            {requirementTasks.length}
                                        </span>
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
            <ProductRequirementDrawer
                isOpen={isDrawerOpen}
                onClose={() => setIsDrawerOpen(false)}
                onSaved={loadRequirements}
                requirementId={editingRequirementId}
            />
            {pagination.total > 0 && (
                <CardListFooterPager
                    className="flex items-center justify-between px-6 py-3 border border-t-0 border-gray-200 bg-gray-50"
                    totalItems={pagination.total}
                    currentPage={pagination.page}
                    pageSize={limit}
                    leftSummary={
                        <div className="text-xs text-gray-500">
                            {safeT('common.page', 'Page')} {pagination.page} / {pagination.totalPages}
                        </div>
                    }
                    onPageChange={setPage}
                    onPageSizeChange={(size) => {
                        setLimit(size);
                        setPage(1);
                    }}
                    labels={{
                        showing: safeT('common.showing', 'Showing'),
                        to: safeT('common.to', 'to'),
                        of: safeT('common.of', 'of'),
                        results: safeT('common.results', 'results'),
                        page: safeT('common.page', 'Page'),
                        go: safeT('customerList.pagination.go', 'Go'),
                    }}
                />
            )}
        </>
    );
};

export default CustomerDetailRequirements;
