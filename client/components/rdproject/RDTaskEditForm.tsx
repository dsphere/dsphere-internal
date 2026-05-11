import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Package, Rocket, Search, X } from 'lucide-react';
import { Customer, ProductIteration, ProductLine, ProductLineFeature, QAModule, RDProject, RDTask, SalesMember, VibeCodeAgentConfig, VibeCodingIdeType } from '../../types';
import { useLanguage } from '../../contexts/useLanguage';
import RichTextEditor from '../uicontrols/RichTextEditor';
import CustomerSelect from '../uicontrols/CustomerSelect';
import MemberSingleSelect from '../uicontrols/MemberSingleSelect';
import MemberMultiSelect from '../uicontrols/MemberMultiSelect';
import DatePicker from '../uicontrols/DatePicker';
import ResourceMenuCascadeSelect from '../uicontrols/ResourceMenuCascadeSelect';
import { getVibeAgentDisplayName, getVibeAgentLogoUrl } from '../uicontrols/VibeAgentBrand';
import { ALL_TASK_STATUSES, stripTaskTitlePrefix } from './RDTaskDrawer.constants';
import { isIterationTerminalForTaskDropdown } from '../../utils/iterationStatus';

interface RDTaskEditFormProps {
    isDetailDrawer: boolean;
    isEditing: boolean;
    formData: Partial<RDTask>;
    handleInputChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => void;
    setFormDataByUser: React.Dispatch<React.SetStateAction<Partial<RDTask>>>;
    customers: Customer[];
    productLineDropdownRef: React.RefObject<HTMLDivElement>;
    productLines: ProductLine[];
    loadingProductLines: boolean;
    isProductLineDropdownOpen: boolean;
    setIsProductLineDropdownOpen: React.Dispatch<React.SetStateAction<boolean>>;
    productFeatures: ProductLineFeature[];
    qaModules: QAModule[];
    loadingQaModules: boolean;
    initialTask: RDTask | null;
    markProductLinePickedByUser: () => void;
    clearProductLineSelection: () => void;
    loadingIterations: boolean;
    /** Full directory rows (resolve labels). */
    iterations: ProductIteration[];
    /** Filtered list for dropdown (customer + merge current selection). */
    iterationsForPicker: ProductIteration[];
    markIterationPickedByUser: () => void;
    currentStatus: RDTask['status'];
    members: SalesMember[];
    project: RDProject;
    allTasks: RDTask[];
    /** Rows from 产研「需求」类任务: value = 该任务已关联的 product_requirement_id. */
    productRequirementsForPicker: Array<{ id: string; title: string }>;
    loadingProductRequirements: boolean;
    showProductRequirementPicker: boolean;
    assigneeAgents: VibeCodeAgentConfig[];
    assigneeSource: 'member' | 'agent';
    setAssigneeSource: (source: 'member' | 'agent') => void;
}

const RDTaskEditForm: React.FC<RDTaskEditFormProps> = ({
    isDetailDrawer,
    isEditing,
    formData,
    handleInputChange,
    setFormDataByUser,
    customers,
    productLineDropdownRef,
    productLines,
    loadingProductLines,
    isProductLineDropdownOpen,
    setIsProductLineDropdownOpen,
    productFeatures,
    qaModules,
    loadingQaModules,
    initialTask,
    markProductLinePickedByUser,
    clearProductLineSelection,
    loadingIterations,
    iterations,
    iterationsForPicker,
    markIterationPickedByUser,
    currentStatus,
    members,
    project,
    allTasks,
    productRequirementsForPicker,
    loadingProductRequirements,
    showProductRequirementPicker,
    assigneeAgents,
    assigneeSource,
    setAssigneeSource
}) => {
    const { t } = useLanguage();
    const isIssueTask = String(formData.category || '').trim() === 'Issue';
    const [isProductFeatureDropdownOpen, setIsProductFeatureDropdownOpen] = useState(false);
    const productFeatureDropdownRef = useRef<HTMLDivElement>(null);
    const [activeProductFeaturePage, setActiveProductFeaturePage] = useState('');
    const [activeProductFeatureSubPage, setActiveProductFeatureSubPage] = useState('');
    const [isIterationDropdownOpen, setIsIterationDropdownOpen] = useState(false);
    const [iterationSearch, setIterationSearch] = useState('');
    const [showCompletedIterations, setShowCompletedIterations] = useState(false);
    const iterationDropdownRef = useRef<HTMLDivElement>(null);

    const selectedIterationLabel = useMemo(() => {
        if (!formData.iterationId) return '';
        const it = iterations.find((i) => String(i.id) === String(formData.iterationId));
        return it?.name || String(initialTask?.iterationName || '').trim() || t('rdtask.drawer.noIteration');
    }, [formData.iterationId, iterations, initialTask?.iterationName, t]);

    const { incompleteIterations, completedIterations } = useMemo(() => {
        const inc: ProductIteration[] = [];
        const comp: ProductIteration[] = [];
        for (const it of iterationsForPicker) {
            if (isIterationTerminalForTaskDropdown(it.status)) comp.push(it);
            else inc.push(it);
        }
        return { incompleteIterations: inc, completedIterations: comp };
    }, [iterationsForPicker]);

    const filteredIncompleteIterations = useMemo(() => {
        const q = iterationSearch.trim().toLowerCase();
        if (!q) return incompleteIterations;
        return incompleteIterations.filter(
            (it) => (it.name || '').toLowerCase().includes(q) || String(it.id).toLowerCase().includes(q)
        );
    }, [incompleteIterations, iterationSearch]);

    const filteredCompletedIterations = useMemo(() => {
        const q = iterationSearch.trim().toLowerCase();
        if (!q) return completedIterations;
        return completedIterations.filter(
            (it) => (it.name || '').toLowerCase().includes(q) || String(it.id).toLowerCase().includes(q)
        );
    }, [completedIterations, iterationSearch]);

    const parseProductFeaturePath = (value: string) => {
        const parts = String(value || '').split('->').map((part) => part.trim());
        return {
            page: parts[0] || '',
            subPage: parts[1] || '',
            feature: parts[2] || ''
        };
    };

    const productFeatureTree = useMemo(() => {
        const tree = new Map<string, Map<string, string[]>>();
        productFeatures.forEach((feature) => {
            const page = String(feature.page_menu || '').trim();
            const subPage = String(feature.sub_menu || '').trim();
            const featureName = String(feature.feature_name || '').trim();
            if (!page || !featureName) return;
            const normalizedSubPage = subPage || t('rdtask.drawer.productFeature.subPageUncategorized');
            if (!tree.has(page)) tree.set(page, new Map<string, string[]>());
            const subPageMap = tree.get(page)!;
            if (!subPageMap.has(normalizedSubPage)) subPageMap.set(normalizedSubPage, []);
            const names = subPageMap.get(normalizedSubPage)!;
            if (!names.includes(featureName)) names.push(featureName);
        });
        return Array.from(tree.entries())
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([page, subPageMap]) => ({
                page,
                subPages: Array.from(subPageMap.entries())
                    .sort(([a], [b]) => a.localeCompare(b))
                    .map(([subPage, featureNames]) => ({
                        subPage,
                        featureNames: [...featureNames].sort((a, b) => a.localeCompare(b))
                    }))
            }));
    }, [productFeatures, t]);

    const selectedProductFeaturePath = useMemo(
        () => parseProductFeaturePath(String(formData.productPage || '')),
        [formData.productPage]
    );
    const selectedProductFeatureDisplay = useMemo(() => {
        const { page, subPage, feature } = selectedProductFeaturePath;
        if (page && subPage && feature) return `${page}->${subPage}->${feature}`;
        return String(formData.productPage || '');
    }, [selectedProductFeaturePath, formData.productPage]);
    const activeProductFeaturePageData = productFeatureTree.find((node) => node.page === activeProductFeaturePage);
    const activeProductFeatureSubPages = activeProductFeaturePageData?.subPages || [];
    const activeProductFeatureSubPageData = activeProductFeatureSubPages.find((node) => node.subPage === activeProductFeatureSubPage)
        || activeProductFeatureSubPages[0];

    const assignableMembers = useMemo(() => {
        const allMembers = Array.isArray(members) ? members : [];
        const projectMemberIds = new Set((project?.members || []).map((id) => String(id)).filter(Boolean));
        const teamLeadId = String(project?.teamLeadId || '');
        const assignedToId = String(formData.assignedTo || '');
        const hasScopeFilter = projectMemberIds.size > 0 || !!teamLeadId;

        if (!hasScopeFilter) return allMembers;

        const filtered = allMembers.filter((member) => {
            const memberId = String(member.id || '');
            if (!memberId) return false;
            return projectMemberIds.has(memberId) || memberId === teamLeadId || memberId === assignedToId;
        });

        // Fallback to full list if project member scope is stale/mismatched.
        return filtered.length > 0 ? filtered : allMembers;
    }, [members, project?.members, project?.teamLeadId, formData.assignedTo]);

    const assigneeAgentMembers = useMemo(() => (
        (assigneeAgents || []).map((agent) => ({
            id: `agent:${String(agent.agentType || '').trim().toLowerCase()}`,
            name: String(agent.agentName || '').trim() || getVibeAgentDisplayName(String(agent.agentType || '').trim()),
            teamName: String(agent.agentType || '').trim() ? `[${getVibeAgentDisplayName(String(agent.agentType || '').trim())}]` : undefined,
            avatarUrl: getVibeAgentLogoUrl(String(agent.agentType || '').trim()) || undefined
        }))
    ), [assigneeAgents]);

    useEffect(() => {
        if (!isIterationDropdownOpen) return;
        setIterationSearch('');
        const sel = iterationsForPicker.find((i) => String(i.id) === String(formData.iterationId));
        setShowCompletedIterations(Boolean(sel && isIterationTerminalForTaskDropdown(sel.status)));
    }, [isIterationDropdownOpen, iterationsForPicker, formData.iterationId]);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (productFeatureDropdownRef.current && !productFeatureDropdownRef.current.contains(event.target as Node)) {
                setIsProductFeatureDropdownOpen(false);
            }
            if (iterationDropdownRef.current && !iterationDropdownRef.current.contains(event.target as Node)) {
                setIsIterationDropdownOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    useEffect(() => {
        if (!isProductFeatureDropdownOpen) return;
        const selectedPage = selectedProductFeaturePath.page;
        const fallbackPage = selectedPage && productFeatureTree.some((node) => node.page === selectedPage)
            ? selectedPage
            : (productFeatureTree[0]?.page || '');
        setActiveProductFeaturePage(fallbackPage);
        const selectedPageNode = productFeatureTree.find((node) => node.page === fallbackPage);
        const selectedSubPage = selectedProductFeaturePath.subPage;
        const fallbackSubPage = selectedSubPage && selectedPageNode?.subPages.some((node) => node.subPage === selectedSubPage)
            ? selectedSubPage
            : (selectedPageNode?.subPages[0]?.subPage || '');
        setActiveProductFeatureSubPage(fallbackSubPage);
    }, [isProductFeatureDropdownOpen, productFeatureTree, selectedProductFeaturePath.page, selectedProductFeaturePath.subPage]);

    const triggerProductFeatureChange = (value: string) => {
        handleInputChange({
            target: { name: 'productPage', value }
        } as React.ChangeEvent<HTMLSelectElement>);
    };

    const handleProductFeatureSelect = (page: string, subPage: string, feature: string) => {
        triggerProductFeatureChange(`${page}->${subPage}->${feature}`);
        setIsProductFeatureDropdownOpen(false);
    };

    const getCategorySelectClass = (category?: string) => {
        const c = String(category || '').trim();
        if (c === 'Issue') return 'border-red-300 text-red-700 bg-red-50';
        if (c === 'Dev Task') return 'border-blue-300 text-blue-700 bg-blue-50';
        if (c === 'Test Task') return 'border-green-300 text-green-700 bg-green-50';
        if (c === 'Product Task') return 'border-purple-300 text-purple-700 bg-purple-50';
        return 'border-blue-300 text-blue-700 bg-blue-50';
    };

    return (
        <>
            {isDetailDrawer ? (
                <div className="space-y-6">
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                            {t('rdtask.drawer.description')}
                            {isIssueTask ? <span className="text-red-500"> *</span> : null}
                        </label>
                        <RichTextEditor
                            value={formData.description || ''}
                            onChange={(html) => setFormDataByUser(prev => ({ ...prev, description: html }))}
                            placeholder={t('rdtask.drawer.descriptionPlaceholder')}
                            className="min-h-[130px]"
                            readOnly={!isEditing}
                        />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('rdtask.drawer.expectation')}</label>
                        <RichTextEditor
                            value={formData.expectation || ''}
                            onChange={(html) => setFormDataByUser(prev => ({ ...prev, expectation: html }))}
                            placeholder={t('rdtask.drawer.expectationPlaceholder')}
                            className="min-h-[130px]"
                            readOnly={!isEditing}
                        />
                    </div>
                </div>
            ) : (
                <div className="space-y-6">
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('rdtask.drawer.taskTitle')} <span className="text-red-500">*</span></label>
                        <div className="flex gap-2 items-center min-w-0">
                            <div className="relative shrink-0 w-auto min-w-[7.5rem]">
                                <select
                                    name="category"
                                    value={formData.category || 'Issue'}
                                    onChange={handleInputChange}
                                    disabled={!isEditing}
                                    className={`w-full h-10 min-h-[40px] box-border pl-2 pr-8 py-0 border rounded-lg focus:ring-2 focus:ring-blue-500 appearance-none text-sm font-medium ${!isEditing ? 'bg-gray-100 text-gray-500 border-gray-300' : getCategorySelectClass(formData.category)
                                        }`}
                                >
                                    <option value="Product Demand">{t('rdtask.drawer.category.productDemand')}</option>
                                    <option value="Issue">{t('rdtask.drawer.category.issue')}</option>
                                    <option value="Dev Task">{t('rdtask.drawer.category.devTask')}</option>
                                </select>
                                {!isEditing && <div className="absolute inset-0 bg-transparent cursor-default rounded-lg" />}
                                <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={16} />
                            </div>
                            <input
                                type="text"
                                name="title"
                                required
                                value={stripTaskTitlePrefix(String(formData.title || ''))}
                                onChange={handleInputChange}
                                disabled={!isEditing}
                                className={`flex-1 min-w-0 h-10 min-h-[40px] box-border px-3 py-0 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm ${!isEditing ? 'bg-gray-50 text-gray-500' : ''}`}
                                placeholder={t('rdtask.drawer.taskTitlePlaceholder')}
                            />
                        </div>
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                            {t('rdtask.drawer.description')}
                            {isIssueTask ? <span className="text-red-500"> *</span> : null}
                        </label>
                        <RichTextEditor
                            value={formData.description || ''}
                            onChange={(html) => setFormDataByUser(prev => ({ ...prev, description: html }))}
                            placeholder={t('rdtask.drawer.descriptionPlaceholder')}
                            className="min-h-[150px]"
                            readOnly={!isEditing}
                        />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('rdtask.drawer.expectation')}</label>
                        <RichTextEditor
                            value={formData.expectation || ''}
                            onChange={(html) => setFormDataByUser(prev => ({ ...prev, expectation: html }))}
                            placeholder={t('rdtask.drawer.expectationPlaceholder')}
                            className="min-h-[150px]"
                            readOnly={!isEditing}
                        />
                    </div>
                </div>
            )}

            <div className="space-y-6 mt-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-6">
                <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('rdtask.drawer.relatedCustomers')}</label>
                    <CustomerSelect
                        value={formData.customerIds || []}
                        onChange={(val) => {
                            const ids = val as string[];
                            const names = ids.map(id => customers.find((c) => String(c.id) === String(id))?.companyName || '');
                            setFormDataByUser(prev => ({
                                ...prev,
                                customerIds: ids,
                                customerNames: names
                            }));
                        }}
                        customers={customers}
                        multiple={true}
                        disabled={!isEditing}
                        placeholder={t('rdtask.drawer.noRelatedCustomer')}
                        triggerClassName="h-10 min-h-[40px] px-3 py-2 flex items-center"
                    />
                </div>

                <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                        <Package size={14} className="inline mr-1" />
                        {t('rdtask.drawer.belongProduct')}
                        {isIssueTask ? <span className="text-red-500"> *</span> : null}
                    </label>
                    <div className="relative min-w-0" ref={productLineDropdownRef}>
                        <div
                            className={`w-full h-10 min-h-[40px] box-border px-3 border border-gray-300 rounded-lg flex justify-between items-center gap-2 transition-colors cursor-pointer focus-within:ring-2 focus-within:ring-blue-500 overflow-hidden ${!isEditing || loadingProductLines ? 'bg-gray-50 text-gray-500 cursor-not-allowed' : 'bg-white hover:border-blue-400'}`}
                            onClick={() => {
                                if (isEditing && !loadingProductLines) {
                                    setIsProductLineDropdownOpen(!isProductLineDropdownOpen);
                                }
                            }}
                        >
                            <div className="flex-1 min-w-0 overflow-hidden flex items-center">
                                {formData.productLineId ? (() => {
                                    const pl = productLines.find((p) => String(p.id) === String(formData.productLineId));
                                    return (
                                        <span
                                            className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-indigo-50 text-indigo-700 rounded-md text-sm font-medium border border-indigo-100 min-w-0 max-w-full"
                                            onClick={(e) => e.stopPropagation()}
                                        >
                                            {pl?.logo_url ? (
                                                <img src={pl.logo_url} alt="" className="w-5 h-5 object-contain rounded shrink-0" />
                                            ) : null}
                                            <span className="truncate min-w-0" title={pl?.name || formData.productLineName}>
                                                {pl?.name || formData.productLineName || formData.productLineId}
                                            </span>
                                            {isEditing && (
                                                <button
                                                    type="button"
                                                    title={t('common.clearSelection')}
                                                    className="ml-0.5 hover:bg-indigo-100 rounded-full p-0.5 transition-colors text-indigo-400 hover:text-indigo-600 shrink-0"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        clearProductLineSelection();
                                                        setIsProductLineDropdownOpen(false);
                                                    }}
                                                >
                                                    <X size={12} />
                                                </button>
                                            )}
                                        </span>
                                    );
                                })() : (
                                    <span className="text-sm text-gray-400">
                                        {loadingProductLines ? t('common.loadingGeneric') : t('rdtask.drawer.productLine.select')}
                                    </span>
                                )}
                            </div>
                            <ChevronDown size={16} className={`text-gray-400 transition-transform shrink-0 ml-1 ${isProductLineDropdownOpen ? 'rotate-180' : ''}`} />
                        </div>

                        {isProductLineDropdownOpen && isEditing && (
                            <div className="absolute top-full left-0 w-full mt-1 bg-white border border-gray-200 rounded-lg shadow-xl z-20 max-h-60 overflow-y-auto">
                                {productLines.length === 0 ? (
                                    <div className="p-3 text-sm text-gray-400 text-center">{t('productLine.noAvailable')}</div>
                                ) : (
                                    productLines.map(line => (
                                        <div
                                            key={line.id}
                                            className={`px-3 py-2.5 flex items-center gap-3 border-b border-gray-50 last:border-0 cursor-pointer transition-colors ${String(formData.productLineId) === String(line.id) ? 'bg-blue-50' : 'hover:bg-gray-50'}`}
                                            onClick={() => {
                                                markProductLinePickedByUser();
                                                setFormDataByUser(prev => ({
                                                    ...prev,
                                                    productLineId: line.id,
                                                    productLineName: line.name,
                                                    productPage: '',
                                                    qaModuleId: undefined,
                                                    qaModuleName: undefined,
                                                    qaResourceMenuRef: null,
                                                }));
                                                setIsProductFeatureDropdownOpen(false);
                                                setIsProductLineDropdownOpen(false);
                                            }}
                                        >
                                            {line.logo_url && (
                                                <img
                                                    src={line.logo_url}
                                                    alt={line.name}
                                                    className="w-6 h-6 object-contain rounded flex-shrink-0"
                                                />
                                            )}
                                            <div className="flex-1 min-w-0">
                                                <p className={`text-sm font-medium truncate ${String(formData.productLineId) === String(line.id) ? 'text-blue-900' : 'text-gray-900'}`}>
                                                    {line.name}
                                                </p>
                                            </div>
                                            {String(formData.productLineId) === String(line.id) && (
                                                <Check size={16} className="text-blue-600 flex-shrink-0" />
                                            )}
                                        </div>
                                    ))
                                )}
                            </div>
                        )}
                    </div>
                </div>

                <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                        {t('rdtask.drawer.belongModule')}
                    </label>
                    <ResourceMenuCascadeSelect
                        productLineId={formData.productLineId || null}
                        value={formData.qaResourceMenuRef || null}
                        onChange={(ref) => {
                            if (!isEditing && ref === null) return;
                            setFormDataByUser((prev) => ({
                                ...prev,
                                qaResourceMenuRef: ref,
                                qaModuleId: ref ? undefined : prev.qaModuleId,
                                qaModuleName: ref ? undefined : prev.qaModuleName,
                            }));
                        }}
                        disabled={!isEditing}
                        t={t}
                    />
                    {!formData.productLineId && (
                        <p className="mt-1 text-xs text-gray-400">{t('rdtask.drawer.belongModule.hint')}</p>
                    )}
                </div>

                <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                        {t('rdtask.drawer.productModule')}
                    </label>
                    <div className="relative">
                        <select
                            name="productModule"
                            value={formData.productModule || ''}
                            onChange={handleInputChange}
                            disabled={!isEditing}
                            className={`w-full h-10 min-h-[40px] box-border px-3 py-0 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 appearance-none text-sm ${!isEditing ? 'bg-gray-50 text-gray-500' : 'bg-white'}`}
                        >
                            <option value="" disabled>{t('rdtask.drawer.selectModule')}</option>
                            <option value="Backend">{t('rdtask.drawer.module.backendServer')}</option>
                            <option value="Frontend">{t('rdtask.drawer.module.frontend')}</option>
                            <option value="Client">{t('rdtask.drawer.module.browserExtension')}</option>
                        </select>
                        {!isEditing && <div className="absolute inset-0 bg-transparent cursor-default" />}
                        <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={16} />
                    </div>
                </div>

                {showProductRequirementPicker && (
                    <div className="md:col-span-2">
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('rdtask.drawer.productRequirement')}</label>
                        <div className="relative">
                            <select
                                name="productRequirementId"
                                value={formData.productRequirementId || ''}
                                onChange={handleInputChange}
                                disabled={!isEditing || loadingProductRequirements}
                                className={`w-full h-10 min-h-[40px] box-border px-3 py-0 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 appearance-none text-sm ${!isEditing || loadingProductRequirements ? 'bg-gray-50 text-gray-500' : 'bg-white'}`}
                            >
                                <option value="">{t('rdtask.drawer.productRequirement.select')}</option>
                                {formData.productRequirementId
                                    && !productRequirementsForPicker.some((r) => r.id === formData.productRequirementId) && (
                                    <option value={formData.productRequirementId}>
                                        {t('rdtask.drawer.productRequirement.staleId').replace('{id}', String(formData.productRequirementId))}
                                    </option>
                                )}
                                {productRequirementsForPicker.map((r) => (
                                    <option key={r.id} value={r.id}>{r.title}</option>
                                ))}
                            </select>
                            {!isEditing && <div className="absolute inset-0 bg-transparent cursor-default rounded-lg" />}
                            <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={16} />
                        </div>
                        {loadingProductRequirements && (
                            <p className="mt-1 text-xs text-gray-400">{t('rdtask.drawer.productRequirement.loading')}</p>
                        )}
                        {!loadingProductRequirements && productRequirementsForPicker.length === 0 && (
                            <p className="mt-1 text-xs text-gray-400">{t('rdtask.drawer.productRequirement.emptyHint')}</p>
                        )}
                    </div>
                )}
            </div>

            <div className="relative" ref={iterationDropdownRef}>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                    <Rocket size={14} className="inline mr-1" />
                    {t('rdtask.drawer.iteration')}
                </label>
                <button
                    type="button"
                    disabled={!isEditing || loadingIterations || !formData.productLineId}
                    onClick={() => {
                        if (!isEditing || loadingIterations || !formData.productLineId) return;
                        setIsIterationDropdownOpen((prev) => !prev);
                    }}
                    className={`w-full h-10 min-h-[40px] box-border px-3 border border-gray-300 rounded-lg text-left text-sm flex items-center justify-between gap-2 transition-colors ${!isEditing || loadingIterations || !formData.productLineId ? 'bg-gray-50 text-gray-500 cursor-not-allowed' : 'bg-white hover:border-blue-400'}`}
                >
                    <span className={`truncate min-w-0 ${selectedIterationLabel ? 'text-gray-900' : 'text-gray-400'}`}>
                        {loadingIterations
                            ? t('common.loadingGeneric')
                            : (selectedIterationLabel || t('rdtask.drawer.noIteration'))}
                    </span>
                    <ChevronDown size={16} className={`text-gray-400 transition-transform shrink-0 ${isIterationDropdownOpen ? 'rotate-180' : ''}`} />
                </button>
                {isIterationDropdownOpen && isEditing && formData.productLineId && !loadingIterations && (
                    <div className="absolute top-full left-0 w-full mt-1 bg-white border border-gray-200 rounded-lg shadow-xl z-30">
                        <div className="p-2 border-b border-gray-100">
                            <div className="relative">
                                <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
                                <input
                                    type="text"
                                    value={iterationSearch}
                                    onChange={(e) => setIterationSearch(e.target.value)}
                                    placeholder={t('common.search')}
                                    className="w-full pl-8 pr-3 py-1.5 text-sm border border-gray-200 rounded focus:outline-none focus:ring-1 focus:ring-blue-500"
                                    autoFocus
                                />
                            </div>
                        </div>
                        <div className="max-h-64 overflow-y-auto py-1">
                            {formData.iterationId && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        markIterationPickedByUser();
                                        setFormDataByUser((prev) => ({ ...prev, iterationId: '' }));
                                        setIsIterationDropdownOpen(false);
                                    }}
                                    className="w-full text-left px-3 py-1.5 text-sm text-gray-400 hover:bg-gray-50"
                                >
                                    {t('common.clearSelection')}
                                </button>
                            )}
                            <div className="px-2 py-1 text-[11px] font-semibold text-gray-500 uppercase tracking-wide">
                                {t('rdtask.drawer.iteration.incomplete')}
                            </div>
                            {filteredIncompleteIterations.length === 0 ? (
                                <div className="px-3 py-2 text-sm text-gray-400 text-center">{t('common.noData')}</div>
                            ) : (
                                filteredIncompleteIterations.map((it) => (
                                    <button
                                        key={it.id}
                                        type="button"
                                        onClick={() => {
                                            markIterationPickedByUser();
                                            setFormDataByUser((prev) => ({ ...prev, iterationId: it.id }));
                                            setIsIterationDropdownOpen(false);
                                        }}
                                        className={`w-full text-left px-3 py-1.5 text-sm flex items-center justify-between gap-2 ${String(formData.iterationId) === String(it.id) ? 'bg-blue-50 text-blue-700 font-medium' : 'hover:bg-gray-50 text-gray-700'}`}
                                    >
                                        <span className="truncate">{it.name}</span>
                                        {String(formData.iterationId) === String(it.id) && <Check size={14} className="text-blue-600 shrink-0" />}
                                    </button>
                                ))
                            )}
                            {completedIterations.length > 0 && (
                                <>
                                    <button
                                        type="button"
                                        onClick={() => setShowCompletedIterations((v) => !v)}
                                        className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-xs font-semibold text-gray-600 hover:bg-gray-50 border-t border-gray-100"
                                    >
                                        <span>
                                            {showCompletedIterations
                                                ? t('rdtask.drawer.iteration.toggleHideCompleted')
                                                : t('rdtask.drawer.iteration.toggleShowCompleted').replace(
                                                    '{count}',
                                                    String(completedIterations.length)
                                                )}
                                        </span>
                                        <ChevronRight
                                            size={16}
                                            className={`text-gray-400 shrink-0 transition-transform ${showCompletedIterations ? 'rotate-90' : ''}`}
                                        />
                                    </button>
                                    {showCompletedIterations && (
                                        <>
                                            <div className="px-2 py-1 text-[11px] font-semibold text-gray-500 uppercase tracking-wide">
                                                {t('rdtask.drawer.iteration.completed')}
                                            </div>
                                            {filteredCompletedIterations.length === 0 ? (
                                                <div className="px-3 py-2 text-sm text-gray-400 text-center">{t('common.noData')}</div>
                                            ) : (
                                                filteredCompletedIterations.map((it) => (
                                                    <button
                                                        key={it.id}
                                                        type="button"
                                                        onClick={() => {
                                                            markIterationPickedByUser();
                                                            setFormDataByUser((prev) => ({ ...prev, iterationId: it.id }));
                                                            setIsIterationDropdownOpen(false);
                                                        }}
                                                        className={`w-full text-left px-3 py-1.5 text-sm flex items-center justify-between gap-2 ${String(formData.iterationId) === String(it.id) ? 'bg-blue-50 text-blue-700 font-medium' : 'hover:bg-gray-50 text-gray-700'}`}
                                                    >
                                                        <span className="truncate">{it.name}</span>
                                                        {String(formData.iterationId) === String(it.id) && (
                                                            <Check size={14} className="text-blue-600 shrink-0" />
                                                        )}
                                                    </button>
                                                ))
                                            )}
                                        </>
                                    )}
                                </>
                            )}
                        </div>
                    </div>
                )}
                <p className="mt-1 text-xs text-gray-400">{t('rdtask.drawer.iterationHint')}</p>
            </div>

            <div className="grid grid-cols-2 gap-x-4 gap-y-6">
                <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                        {t('rdtask.drawer.status')}
                        {isIssueTask ? <span className="text-red-500"> *</span> : null}
                    </label>
                    <div className="relative">
                        <select
                            name="status"
                            value={currentStatus}
                            onChange={handleInputChange}
                            disabled={!isEditing}
                            className={`w-full h-10 min-h-[40px] box-border px-3 py-0 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 appearance-none text-sm ${!isEditing ? 'bg-gray-50 text-gray-500' : 'bg-white'}`}
                        >
                            {ALL_TASK_STATUSES.map(status => (
                                <option key={status.val} value={status.val}>{t(`rdtask.drawer.status.${status.key}`)}</option>
                            ))}
                        </select>
                        <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={16} />
                    </div>
                </div>

                <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                        {t('rdtask.drawer.priority')}
                        {isIssueTask ? <span className="text-red-500"> *</span> : null}
                    </label>
                    <div className="relative">
                        <select
                            name="priority"
                            value={formData.priority || 'Medium'}
                            onChange={handleInputChange}
                            disabled={!isEditing}
                            className={`w-full h-10 min-h-[40px] box-border px-3 py-0 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 appearance-none text-sm ${!isEditing ? 'bg-gray-50 text-gray-500' : 'bg-white'}`}
                        >
                            <option value="Low">{t('rdtask.drawer.priority.low')}</option>
                            <option value="Medium">{t('rdtask.drawer.priority.medium')}</option>
                            <option value="High">{t('rdtask.drawer.priority.high')}</option>
                            <option value="Critical">{t('rdtask.drawer.priority.critical')}</option>
                        </select>
                        <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={16} />
                    </div>
                </div>

                <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                        {t('rdtask.drawer.assignedTo')}
                        {isIssueTask ? <span className="text-red-500"> *</span> : null}
                    </label>
                    <MemberSingleSelect
                        members={assigneeSource === 'agent' ? assigneeAgentMembers : assignableMembers}
                        selectedId={
                            assigneeSource === 'agent'
                                ? (() => {
                                    const tpe = String(formData.assigneeAgentType || '').trim();
                                    return tpe ? `agent:${tpe}` : null;
                                })()
                                : (members.find(m => String(m.id) === String(formData.assignedTo))?.id ?? formData.assignedTo ?? null)
                        }
                        onChange={(id) => {
                            const raw = String(id || '').trim();
                            if (assigneeSource === 'agent') {
                                const type = raw.startsWith('agent:') ? raw.slice('agent:'.length).trim() : '';
                                const matched = (assigneeAgents || []).find((agent) => String(agent.agentType || '').trim().toLowerCase() === type);
                                setFormDataByUser((prev) => ({
                                    ...prev,
                                    assignedTo: '',
                                    assigneeType: type ? 'agent' : prev.assigneeType,
                                    assigneeAgentType: (type || undefined) as VibeCodingIdeType | undefined,
                                    assigneeAgentName: matched?.agentName || type || ''
                                }));
                                return;
                            }
                            setFormDataByUser((prev) => ({
                                ...prev,
                                assignedTo: raw || '',
                                assigneeType: raw ? 'member' : prev.assigneeType,
                                assigneeAgentType: raw ? undefined : prev.assigneeAgentType,
                                assigneeAgentName: raw ? undefined : prev.assigneeAgentName
                            }));
                        }}
                        placeholder={t('rdtask.drawer.assignee.select')}
                        disabled={!isEditing}
                        allowClear={true}
                        triggerClassName="h-10 min-h-[40px] px-3 py-2 flex items-center"
                        sources={[
                            { id: 'member', label: 'Member', members: assignableMembers, emptyText: t('member.noMembersFound') },
                            { id: 'agent', label: 'Agent', members: assigneeAgentMembers, emptyText: 'No Agents Available' }
                        ]}
                        activeSourceId={assigneeSource}
                        onActiveSourceChange={(sourceId) => {
                            const next = sourceId === 'agent' ? 'agent' : 'member';
                            setAssigneeSource(next);
                        }}
                    />
                </div>

                <div>
                    <MemberMultiSelect
                        members={members}
                        selectedIds={(formData.followerIds || []).map((id) => String(id))}
                        onChange={(ids) => setFormDataByUser((prev) => ({ ...prev, followerIds: ids.map((id) => String(id)) }))}
                        label={t('rdtask.drawer.followers')}
                        placeholder={t('rdtask.drawer.followers.placeholder')}
                        disabled={!isEditing}
                        triggerClassName="h-10 min-h-[40px] px-3 py-2 flex items-center"
                    />
                </div>

                <DatePicker
                    label={t('rdtask.drawer.dueDate')}
                    value={formData.dueDate || ''}
                    onChange={(date) => setFormDataByUser(prev => ({ ...prev, dueDate: date }))}
                    disabled={!isEditing}
                    placeholder={t('rdtask.drawer.dueDatePlaceholder')}
                    triggerClassName="flex items-center gap-2 w-full h-10 min-h-[40px] px-3 text-sm"
                />

                <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('rdtask.drawer.parentTask')}</label>
                    <div className="relative">
                        <select
                            name="parentId"
                            value={formData.parentId || ''}
                            onChange={handleInputChange}
                            disabled={!isEditing}
                            className={`w-full h-10 min-h-[40px] box-border px-3 py-0 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 appearance-none text-sm ${!isEditing ? 'bg-gray-50 text-gray-500' : 'bg-white'}`}
                        >
                            <option value="">{t('rdtask.drawer.parentTask.none')}</option>
                            {formData.parentId && !allTasks.some(task => task.id === formData.parentId) && (
                                <option value={formData.parentId}>
                                    {formData.parentTaskTitle || formData.parentId}
                                </option>
                            )}
                            {(() => {
                                const selfId = initialTask?.id;
                                const descendantIds = new Set<string>();
                                const collectDescendants = (parentId: string) => {
                                    allTasks.filter(t => t.parentId === parentId).forEach(t => {
                                        descendantIds.add(t.id);
                                        collectDescendants(t.id);
                                    });
                                };
                                if (selfId) collectDescendants(selfId);
                                return allTasks
                                    .filter(task => task.id !== selfId && !descendantIds.has(task.id))
                                    .map(task => (
                                        <option key={task.id} value={task.id}>
                                            {task.title}
                                        </option>
                                    ));
                            })()}
                        </select>
                        <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={16} />
                    </div>
                </div>

                <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('rdtask.drawer.blockedByTask')}</label>
                    <div className="relative">
                        <select
                            name="blockedByTaskId"
                            value={formData.blockedByTaskId || ''}
                            onChange={handleInputChange}
                            disabled={!isEditing}
                            className={`w-full h-10 min-h-[40px] box-border px-3 py-0 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 appearance-none text-sm ${!isEditing ? 'bg-gray-50 text-gray-500' : 'bg-white'}`}
                        >
                            <option value="">{t('rdtask.drawer.blockedByTask.none')}</option>
                            {formData.blockedByTaskId && !allTasks.some(task => task.id === formData.blockedByTaskId) && (
                                <option value={formData.blockedByTaskId}>
                                    {formData.blockedByTaskTitle || formData.blockedByTaskId}
                                </option>
                            )}
                            {allTasks
                                .filter(task => task.id !== initialTask?.id)
                                .map(task => (
                                    <option key={task.id} value={task.id}>
                                        {task.title}
                                    </option>
                                ))}
                        </select>
                        <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={16} />
                    </div>
                </div>

                <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('rdtask.drawer.blockerReason')}</label>
                    <textarea
                        name="blockerReason"
                        value={formData.blockerReason || ''}
                        onChange={handleInputChange}
                        disabled={!isEditing}
                        rows={2}
                        className={`w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none ${!isEditing ? 'bg-gray-50 text-gray-500' : ''}`}
                        placeholder={t('rdtask.drawer.blockerReason.placeholder')}
                    />
                </div>
            </div>
            </div>

        </>
    );
};

export default RDTaskEditForm;
