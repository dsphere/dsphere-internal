
import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { api } from '../../services/api';
import { Plus, Edit2, Trash2, CheckCircle, Circle, Calendar, User, Clock, Package, ListTodo, Rocket } from 'lucide-react';
import { format } from 'date-fns';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import StatusBadge from '../uicontrols/StatusBadge';
import RequirementDrawer from './RequirementDrawer';
import { normalizeIterationStatus } from '../../utils/iterationStatus';
import { Customer, Project, ProductLine, ProductRequirement, ProductIteration, RDTask } from '../../types';

interface Requirement {
    id: string;
    projectId: string;
    title: string;
    description: string;
    priority: 'High' | 'Medium' | 'Low';
    status: string;
    customerIds?: string[];
    expectedDeliveryDate?: string;
    productLineIds?: string[];
    productRequirementIds?: string[];
    createdBy?: number;
    createdByName?: string;
    createdAt: string;
    updatedAt?: string;
}

interface ProjectDrawerRequirementsProps {
    projectId: string;
    project?: Project;
    customers?: Customer[];
    productLines?: ProductLine[];
}

const ProjectDrawerRequirements: React.FC<ProjectDrawerRequirementsProps> = ({
    projectId,
    project: propProject,
    customers = [],
    productLines = []
}) => {
    const { t } = useLanguage();
    const { showNotification, showApiError } = useNotification();
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const [requirements, setRequirements] = useState<Requirement[]>([]);
    const [loading, setLoading] = useState(true);

    // We still might need project state if not passed as prop, but let's assume it is or we fetch it if needed?
    // Current ProjectDetail passes it. If used standalone, we might need to fetch.
    // For now, let's use propProject. If we really need to support standalone, we can add effect.
    // But let's assume we use propProject.

    const [allProductRequirements, setAllProductRequirements] = useState<ProductRequirement[]>([]);
    // Map for list view display
    const [productRequirements, setProductRequirements] = useState<Map<string, ProductRequirement>>(new Map());
    const [iterations, setIterations] = useState<Map<string, ProductIteration>>(new Map());
    const [rdTasks, setRdTasks] = useState<Map<string, RDTask>>(new Map());

    const requirementId = searchParams.get('requirementId');
    const isCalendarReadonly = searchParams.get('calendarReadonly') === '1';
    const isDrawerOpen = requirementId !== null;

    const editingRequirement = useMemo(() =>
        requirementId && requirementId !== 'new'
            ? requirements.find(r => r.id === requirementId) || null
            : null
        , [requirements, requirementId]);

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

    const action = searchParams.get('action');
    const deleteRequirementId = searchParams.get('deleteRequirementId');
    const showDeleteDialog = action === 'delete-requirement';

    useEffect(() => {
        loadRequirements();
        loadAllProductRequirements();
    }, [projectId]);

    const loadAllProductRequirements = async () => {
        try {
            const reqs = await api.getProductRequirements({ view: 'sales_project_detail' });
            setAllProductRequirements(reqs);
        } catch (error) {
            console.error('Failed to load product requirements', error);
        }
    };

    const loadRequirements = async () => {
        try {
            setLoading(true);
            const data = await api.getProjectRequirements(projectId);
            setRequirements(data);

            // Collect all product requirement IDs from project requirements
            const productReqIds = new Set<string>();
            data.forEach(req => {
                if (req.productRequirementIds && Array.isArray(req.productRequirementIds)) {
                    req.productRequirementIds.forEach(id => productReqIds.add(id));
                }
            });

            if (productReqIds.size > 0) {
                // Fetch all product requirements
                const allProductReqs = await api.getProductRequirements({
                    view: 'sales_project_detail',
                    ids: Array.from(productReqIds)
                });
                const productReqMap = new Map<string, ProductRequirement>();
                const iterationIds = new Set<string>();

                allProductReqs.forEach(pr => {
                    if (productReqIds.has(pr.id)) {
                        productReqMap.set(pr.id, pr);
                        // Collect iteration IDs
                        if (pr.iterationIds && Array.isArray(pr.iterationIds)) {
                            pr.iterationIds.forEach(id => iterationIds.add(id));
                        }
                    }
                });
                setProductRequirements(productReqMap);

                // Fetch iterations
                const iterationMap = new Map<string, ProductIteration>();
                for (const iterationId of iterationIds) {
                    try {
                        const iteration = await api.getIterationById(iterationId);
                        iterationMap.set(iterationId, iteration);
                    } catch (error) {
                        console.error(`Failed to load iteration ${iterationId}:`, error);
                    }
                }
                setIterations(iterationMap);

                // Fetch RD tasks linked to these iterations
                try {
                    const allTasks = await api.getRDTasks({
                        view: 'sales_project_detail',
                        customerId: String(propProject?.customerId || ''),
                        iterationIds: Array.from(iterationIds)
                    });
                    const taskMap = new Map<string, RDTask>();
                    if (Array.isArray(allTasks)) {
                        allTasks.forEach(task => {
                            if (task.iterationId && iterationIds.has(task.iterationId)) {
                                taskMap.set(task.id, task);
                            }
                        });
                    }
                    setRdTasks(taskMap);
                    console.log(`Loaded ${taskMap.size} RD tasks for ${iterationIds.size} iterations`);
                } catch (error) {
                    console.error('Failed to load RD tasks:', error);
                    setRdTasks(new Map());
                }
            }
        } catch (error) {
            console.error('Failed to load requirements', error);
            showApiError(error, t('error.load.generic') || 'Failed to load');
        } finally {
            setLoading(false);
        }
    };

    const handleEdit = (requirement: Requirement) => {
        updateParams({ requirementId: requirement.id, calendarReadonly: null });
    };

    const handleSave = async (formData: any) => {
        if (!formData.title.trim()) {
            showNotification('Title is required', 'error');
            return;
        }

        try {
            if (editingRequirement) {
                const updated = await api.updateProjectRequirement({
                    ...formData,
                    id: editingRequirement.id,
                    projectId
                });
                setRequirements(prev => prev.map(r => r.id === updated.id ? updated : r));
                showNotification('Requirement updated successfully', 'success');
            } else {
                // Prepend "CUSREQ - " to the title before saving
                const fullTitle = `CUSREQ - ${formData.title.trim()}`;

                const created = await api.createProjectRequirement({
                    ...formData,
                    title: fullTitle,
                    projectId
                });
                setRequirements(prev => [created, ...prev]);
                showNotification('Requirement created successfully', 'success');
            }
            updateParams({ requirementId: null, calendarReadonly: null });
        } catch (error) {
            console.error('Failed to save requirement', error);
            showNotification('Failed to save requirement', 'error');
        }
    };

    const handleDelete = async () => {
        if (!deleteRequirementId) return;

        try {
            await api.deleteProjectRequirement(deleteRequirementId);
            setRequirements(prev => prev.filter(r => r.id !== deleteRequirementId));
            showNotification('Requirement deleted successfully', 'success');
            updateParams({ action: null, deleteRequirementId: null });
        } catch (error) {
            console.error('Failed to delete requirement', error);
            showNotification('Failed to delete requirement', 'error');
        }
    };

    const getPriorityColor = (priority: string) => {
        switch (priority) {
            case 'High': return 'text-red-600 bg-red-50 border-red-200';
            case 'Medium': return 'text-amber-600 bg-amber-50 border-amber-200';
            case 'Low': return 'text-green-600 bg-green-50 border-green-200';
            default: return 'text-gray-600 bg-gray-50 border-gray-200';
        }
    };

    const getStatusIcon = (status: string) => {
        switch (status) {
            case 'Completed': return <CheckCircle size={16} className="text-green-600" />;
            default: return <Circle size={16} className="text-gray-400" />;
        }
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center py-12">
                <div className="w-8 h-8 border-4 border-blue-200 border-t-blue-600 rounded-full animate-spin"></div>
            </div>
        );
    }

    return (
        <>
            <div className="space-y-4">
                {requirements.length === 0 ? (
                    <div className="text-center py-12 bg-white rounded-lg border border-gray-200">
                        <div className="text-gray-400 mb-2">
                            <Circle size={48} className="mx-auto" />
                        </div>
                        <p className="text-gray-500 mb-4">{t('requirement.empty')}</p>
                        <button
                            onClick={() => updateParams({ requirementId: 'new', calendarReadonly: null })}
                            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                        >
                            <Plus size={16} className="inline mr-2" />
                            {t('requirement.addFirst')}
                        </button>
                    </div>
                ) : (
                    <div className="space-y-3">
                        {requirements.map(requirement => (
                            <div key={requirement.id} className="group bg-white rounded-lg border border-gray-200 p-4 hover:shadow-md transition-shadow">
                                <div className="flex items-start justify-between gap-4">
                                    <div className="flex items-start gap-3 flex-1">
                                        <div className="mt-1">
                                            {getStatusIcon(requirement.status)}
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <h3 className="font-semibold text-gray-900 mb-1">{requirement.title}</h3>
                                            {requirement.description && (
                                                <div
                                                    className="text-sm text-gray-600 mb-2 prose prose-sm max-w-none"
                                                    dangerouslySetInnerHTML={{ __html: requirement.description }}
                                                />
                                            )}
                                            <div className="flex flex-wrap items-center gap-3 text-xs text-gray-500">
                                                <span className={`px-2 py-0.5 rounded border font-medium ${getPriorityColor(requirement.priority)}`}>
                                                    {requirement.priority}
                                                </span>
                                                <span className="px-2 py-0.5 rounded bg-gray-100 text-gray-700">
                                                    {requirement.status}
                                                </span>
                                                {requirement.createdByName && (
                                                    <span className="flex items-center gap-1">
                                                        <User size={12} />
                                                        {requirement.createdByName}
                                                    </span>
                                                )}
                                                <span className="flex items-center gap-1">
                                                    <Calendar size={12} />
                                                    {format(new Date(requirement.createdAt), 'MMM dd, yyyy')}
                                                </span>
                                                {requirement.expectedDeliveryDate && (
                                                    <span className="flex items-center gap-1 text-blue-600">
                                                        <Clock size={12} />
                                                        {t('requirement.due')}: {format(new Date(requirement.expectedDeliveryDate), 'MMM dd, yyyy')}
                                                    </span>
                                                )}
                                            </div>

                                            {/* Relationship Chain: Product Requirements → Iterations → RD Tasks */}
                                            {requirement.productRequirementIds && requirement.productRequirementIds.length > 0 ? (
                                                <div className="mt-3 pt-3 border-t border-gray-100">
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
                                                            const hasIterations = reqIterations.length > 0;
                                                            const hasTasks = reqTasks.length > 0;

                                                            return (
                                                                <div key={prId} className="text-xs">
                                                                    {/* Product Requirement */}
                                                                    <div className="flex items-center gap-2 mb-1">
                                                                        <Package size={14} className="text-purple-600" />
                                                                        <button
                                                                            type="button"
                                                                            onClick={(e) => {
                                                                                e.stopPropagation();
                                                                                navigate(`/product/requirements/${encodeURIComponent(productReq.id)}?tab=PRODUCT_REQUIREMENTS&reqTab=REQUIREMENTS`);
                                                                            }}
                                                                            className="font-medium text-purple-600 hover:text-purple-800 hover:underline text-left"
                                                                        >
                                                                            {productReq.title}
                                                                        </button>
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
                                                                                            <button
                                                                                                type="button"
                                                                                                onClick={(e) => {
                                                                                                    e.stopPropagation();
                                                                                                    navigate(`/rdprojects?iteration=${encodeURIComponent(iteration.id)}`);
                                                                                                }}
                                                                                                className="text-blue-600 hover:text-blue-800 hover:underline text-left"
                                                                                            >
                                                                                                {iteration.name}
                                                                                            </button>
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
                                                                                                        <button
                                                                                                            type="button"
                                                                                                            onClick={(e) => {
                                                                                                                e.stopPropagation();
                                                                                                                navigate(`/rdprojects/tasks/${task.id}`);
                                                                                                            }}
                                                                                                            className="truncate text-gray-600 hover:text-blue-700 hover:underline text-left"
                                                                                                        >
                                                                                                            {task.title}
                                                                                                        </button>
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

                                                                    {reqIterations.length === 0 && (
                                                                        <div className="ml-5 text-gray-400 italic">
                                                                            No iterations linked
                                                                        </div>
                                                                    )}
                                                                    {hasIterations && !hasTasks && (
                                                                        <div className="ml-5 mt-1">
                                                                            <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium bg-rose-100 text-rose-700 border border-rose-200">
                                                                                {t('project.link.warning.missing_rdtask_link')}
                                                                            </span>
                                                                        </div>
                                                                    )}
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                </div>
                                            ) : (
                                                <div className="mt-3 pt-3 border-t border-gray-100">
                                                    <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-rose-100 text-rose-700 border border-rose-200">
                                                        {t('project.link.missingProductRequirement')}
                                                    </span>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                    <div className="flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                        <button
                                            onClick={() => handleEdit(requirement)}
                                            className="px-2.5 py-1 text-xs font-medium text-blue-600 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100 transition-colors flex items-center gap-1"
                                        >
                                            <Edit2 size={12} />
                                            <span>{t('requirement.edit')}</span>
                                        </button>
                                        <button
                                            onClick={() => updateParams({ action: 'delete-requirement', deleteRequirementId: requirement.id })}
                                            className="px-2.5 py-1 text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded hover:bg-red-100 transition-colors flex items-center gap-1"
                                        >
                                            <Trash2 size={12} />
                                            <span>{t('requirement.delete')}</span>
                                        </button>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* Requirement Drawer */}
            <RequirementDrawer
                isOpen={isDrawerOpen}
                onClose={() => updateParams({ requirementId: null, calendarReadonly: null })}
                initialData={editingRequirement}
                onSave={handleSave}
                customers={customers}
                productLines={productLines}
                productRequirements={allProductRequirements}
                defaultCustomerIds={propProject?.customerId ? [String(propProject.customerId)] : []}
                defaultProductLineIds={Array.isArray(propProject?.productLineIds) ? propProject.productLineIds : []}
                readOnly={isCalendarReadonly}
            />

            {/* Delete Confirmation */}
            <ConfirmDialog
                isOpen={showDeleteDialog}
                title={t('requirement.delete.title')}
                message={t('requirement.delete.message')}
                onConfirm={handleDelete}
                onCancel={() => updateParams({ action: null, deleteRequirementId: null })}
            />
        </>
    );
};

export default ProjectDrawerRequirements;
