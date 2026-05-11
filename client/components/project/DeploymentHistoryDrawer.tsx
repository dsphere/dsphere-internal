import React, { useEffect, useState } from 'react';
import { X, Save, Server, Plus, FileDown } from 'lucide-react';
import { Customer, ProductLine, SalesMember, DeploymentHistory, DeploymentResource, Project } from '../../types';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { api } from '../../services/api';
import DatePicker from '../uicontrols/DatePicker';
import MemberMultiSelect from '../uicontrols/MemberMultiSelect';
import RichTextEditor from '../uicontrols/RichTextEditor';
import CustomerSelect from '../uicontrols/CustomerSelect';
import StandardDrawer from '../uicontrols/StandardDrawer';
import ProductLineMultiSelect from '../uicontrols/ProductLineMultiSelect';

interface DeploymentHistoryDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    onSave: (payload: Partial<DeploymentHistory>) => Promise<void>;
    initialData?: Partial<DeploymentHistory> | null;
    customers: Customer[];
    projects: Project[];
    productLines: ProductLine[];
    members: SalesMember[];
    resourceOptions: DeploymentResource[];
}

const DeploymentHistoryDrawer: React.FC<DeploymentHistoryDrawerProps> = ({
    isOpen,
    onClose,
    onSave,
    initialData,
    customers,
    projects,
    productLines,
    members,
    resourceOptions
}) => {
    type SelectedResourceItem = { id: string; quantity: string };
    const { t } = useLanguage();
    const { showNotification } = useNotification();
    const [isSaving, setIsSaving] = useState(false);
    const [isExportingPdf, setIsExportingPdf] = useState(false);
    const [formData, setFormData] = useState({
        date: '',
        customerId: '',
        salesProjectId: '',
        environment: 'Customer_IDC' as 'Customer_IDC' | 'Dsphere_Cloud',
        status: 'In Progress' as 'In Progress' | 'Canceled' | 'Completed',
        productLineId: '',
        members: [] as (number | string)[],
        description: '',
        credentials: ''
    });
    const [selectedResourceItems, setSelectedResourceItems] = useState<SelectedResourceItem[]>([]);
    const [activeTab, setActiveTab] = useState<'DETAILS' | 'RESOURCES' | 'CREDENTIALS'>('DETAILS');
    const [isResourcePickerOpen, setIsResourcePickerOpen] = useState(false);
    const [pickerSelectedIds, setPickerSelectedIds] = useState<string[]>([]);

    const parseResourceItems = (value?: string): SelectedResourceItem[] => {
        if (!value) return [];
        try {
            const parsed = JSON.parse(value);
            if (Array.isArray(parsed)) {
                return parsed
                    .map((item) => {
                        if (item && typeof item === 'object' && 'id' in item) {
                            return {
                                id: String(item.id),
                                quantity: item.quantity ? String(item.quantity) : ''
                            };
                        }
                        if (item === null || item === undefined) return null;
                        return { id: String(item), quantity: '' };
                    })
                    .filter(Boolean) as SelectedResourceItem[];
            }
        } catch {
            return [];
        }
        return [];
    };

    useEffect(() => {
        if (!isOpen) return;
        setActiveTab('DETAILS');
        setFormData({
            date: initialData?.date || '',
            customerId: initialData?.customerId || '',
            salesProjectId: initialData?.salesProjectId || '',
            environment: (initialData?.environment as 'Customer_IDC' | 'Dsphere_Cloud') || 'Customer_IDC',
            status: (initialData?.status as 'In Progress' | 'Canceled' | 'Completed') || 'In Progress',
            productLineId: initialData?.productLineId || '',
            members: initialData?.members || [],
            description: initialData?.description || '',
            credentials: initialData?.credentials || ''
        });
        setSelectedResourceItems(parseResourceItems(initialData?.resources));
    }, [isOpen, initialData]);

    const handleSubmit = async () => {
        if (!formData.date || !formData.customerId || !formData.productLineId) return;
        setIsSaving(true);
        try {
            await onSave({
                ...formData,
                resources: JSON.stringify(selectedResourceItems)
            });
            onClose();
        } finally {
            setIsSaving(false);
        }
    };

    const selectedResourceIds = selectedResourceItems.map((item) => item.id);
    const customerProjects = projects.filter((project) => project.customerId === formData.customerId);
    const selectedResources = selectedResourceItems
        .map((item) => {
            const resource = resourceOptions.find((r) => r.id === item.id);
            if (!resource) return null;
            return {
                ...resource,
                selectedQuantity: item.quantity || resource.quantity || ''
            };
        })
        .filter((resource): resource is DeploymentResource & { selectedQuantity: string } => !!resource);

    const toggleResource = (id: string) => {
        setSelectedResourceItems((prev) => {
            const exists = prev.some((item) => item.id === id);
            if (exists) return prev.filter((item) => item.id !== id);
            const resource = resourceOptions.find((r) => r.id === id);
            return [...prev, { id, quantity: resource?.quantity || '' }];
        });
    };

    const updateSelectedResourceQuantity = (id: string, quantity: string) => {
        setSelectedResourceItems((prev) =>
            prev.map((item) => (item.id === id ? { ...item, quantity } : item))
        );
    };

    const openResourcePicker = () => {
        setPickerSelectedIds(selectedResourceItems.map((item) => item.id));
        setIsResourcePickerOpen(true);
    };

    const togglePickerSelect = (id: string) => {
        setPickerSelectedIds((prev) =>
            prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
        );
    };

    const applyPickerSelection = () => {
        setSelectedResourceItems((prev) => {
            const prevMap = new Map(prev.map((item) => [item.id, item]));
            return pickerSelectedIds.map((id) => {
                const existing = prevMap.get(id);
                if (existing) return existing;
                const resource = resourceOptions.find((r) => r.id === id);
                return { id, quantity: resource?.quantity || '' };
            });
        });
        setIsResourcePickerOpen(false);
    };

    const handleExportOfficialPdf = async () => {
        if (!initialData?.id) return;
        setIsExportingPdf(true);
        try {
            await api.exportOfficialDeploymentPdf(initialData.id);
            showNotification(t('project.deployment.officialExportDownloaded') || 'Official deployment PDF downloaded', 'success');
        } catch (error) {
            console.error('Failed to export official deployment PDF', error);
            showNotification(t('project.deployment.officialExportFailed') || 'Failed to export official deployment PDF', 'error');
        } finally {
            setIsExportingPdf(false);
        }
    };

    if (!isOpen) return null;

    return (
        <>
            <StandardDrawer
                isOpen={isOpen}
                onClose={onClose}
                title={`${initialData?.id ? (t('common.edit') || 'Edit') : (t('common.new') || 'New')} Deployment`}
                subtitle={t('project.deployment.subtitle') || 'Track deployment details, resources, and credentials'}
                widthClass="w-full max-w-2xl"
                headerIcon={<Server size={18} />}
                headerTabs={
                    <>
                        <button
                            type="button"
                            onClick={() => setActiveTab('DETAILS')}
                            className={`py-3 border-b-2 transition-colors whitespace-nowrap ${activeTab === 'DETAILS'
                                ? 'border-white text-white'
                                : 'border-transparent text-blue-100 hover:text-white'
                                }`}
                        >
                            {t('common.details') || 'Details'}
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab('RESOURCES')}
                            className={`py-3 border-b-2 transition-colors whitespace-nowrap ${activeTab === 'RESOURCES'
                                ? 'border-white text-white'
                                : 'border-transparent text-blue-100 hover:text-white'
                                }`}
                        >
                            {t('project.deployment.resources') || 'Resources'}
                            <span className="ml-2 px-1.5 py-0.5 bg-white/20 text-white text-xs rounded-full">
                                {selectedResourceItems.length}
                            </span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveTab('CREDENTIALS')}
                            className={`py-3 border-b-2 transition-colors whitespace-nowrap ${activeTab === 'CREDENTIALS'
                                ? 'border-white text-white'
                                : 'border-transparent text-blue-100 hover:text-white'
                                }`}
                        >
                            {t('project.deployment.credentials') || 'Credentials'}
                        </button>
                    </>
                }
                footer={
                    <>
                        <button
                            type="button"
                            onClick={handleExportOfficialPdf}
                            disabled={!initialData?.id || isExportingPdf}
                            title={!initialData?.id ? (t('project.deployment.saveBeforeExport') || 'Save deployment first to enable official export.') : (t('project.deployment.exportOfficialPdf') || 'Export official deployment PDF')}
                            className="px-4 py-2 text-sm font-medium text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 transition-colors disabled:opacity-60 disabled:cursor-not-allowed inline-flex items-center gap-2"
                        >
                            <FileDown size={16} />
                            {isExportingPdf ? (t('common.exporting') || 'Exporting...') : (t('project.deployment.officialExport') || 'Official Export')}
                        </button>
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
                        >
                            {t('common.cancel')}
                        </button>
                        <button
                            type="button"
                            onClick={handleSubmit}
                            disabled={isSaving || !formData.date || !formData.customerId || !formData.productLineId}
                            className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50"
                        >
                            <span className="inline-flex items-center gap-2">
                                <Save size={16} />
                                {isSaving ? t('common.saving') : t('common.save')}
                            </span>
                        </button>
                    </>
                }
            >
                <div className="space-y-5">
                    {activeTab === 'DETAILS' && (
                    <>
                    <DatePicker
                        label={`${t('table.date') || 'Date'} *`}
                        value={formData.date}
                        onChange={(date) => setFormData((prev) => ({ ...prev, date }))}
                    />

                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('table.company') || 'Customer'} *</label>
                            <CustomerSelect
                                value={formData.customerId}
                                onChange={(value) => setFormData((prev) => ({ ...prev, customerId: String(value || ''), salesProjectId: '' }))}
                                customers={customers}
                                placeholder={t('project.drawer.selectCustomer')}
                            />
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('project.checklist.productLines') || 'Product Line'} *</label>
                            <ProductLineMultiSelect
                                productLines={productLines}
                                selectedIds={formData.productLineId ? [String(formData.productLineId)] : []}
                                onChange={(ids) => setFormData((prev) => ({ ...prev, productLineId: ids[0] || '' }))}
                                selectionMode="single"
                                showLabel={false}
                                placeholder={t('common.select') || 'Select'}
                            />
                        </div>
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('table.projects') || 'Sales Project'}</label>
                        <select
                            value={formData.salesProjectId}
                            onChange={(e) => setFormData((prev) => ({ ...prev, salesProjectId: e.target.value }))}
                            disabled={!formData.customerId}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white disabled:bg-gray-100 disabled:text-gray-400"
                        >
                            <option value="">{t('common.select') || 'Select'}</option>
                            {customerProjects.map((project) => (
                                <option key={project.id} value={project.id}>
                                    {project.name}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('project.deployment.environment') || 'Environment'} *</label>
                        <select
                            value={formData.environment}
                            onChange={(e) => setFormData((prev) => ({ ...prev, environment: e.target.value as 'Customer_IDC' | 'Dsphere_Cloud' }))}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white"
                        >
                            <option value="Customer_IDC">{t('project.deployment.environment.customerIdc') || 'Customer IDC'}</option>
                            <option value="Dsphere_Cloud">{t('project.deployment.environment.dsphereCloud') || 'Dsphere Cloud'}</option>
                        </select>
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('table.status') || 'Status'} *</label>
                        <select
                            value={formData.status}
                            onChange={(e) => setFormData((prev) => ({ ...prev, status: e.target.value as 'In Progress' | 'Canceled' | 'Completed' }))}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white"
                        >
                            <option value="In Progress">{t('status.InProgress') || 'In Progress'}</option>
                            <option value="Canceled">{t('status.Canceled') || 'Canceled'}</option>
                            <option value="Completed">{t('status.Completed') || 'Completed'}</option>
                        </select>
                    </div>

                    <MemberMultiSelect
                        members={members}
                        selectedIds={formData.members}
                        onChange={(ids) => setFormData((prev) => ({ ...prev, members: ids }))}
                        label={t('table.members')}
                        placeholder={t('project.drawer.selectMembers')}
                    />

                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">{t('table.description') || 'Description'}</label>
                        <RichTextEditor
                            value={formData.description}
                            onChange={(value) => setFormData((prev) => ({ ...prev, description: value }))}
                            className="min-h-[180px]"
                        />
                    </div>

                    </>
                    )}
                    {activeTab === 'RESOURCES' && (
                        <div className="space-y-4">
                            <div className="flex justify-end gap-2">
                                <button
                                    type="button"
                                    onClick={openResourcePicker}
                                    className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors"
                                >
                                    <Plus size={16} />
                                    {t('project.deployment.addResource') || 'Add Resource'}
                                </button>
                            </div>
                            <div className="bg-white border border-gray-200 rounded-lg divide-y divide-gray-100">
                                {selectedResources.length === 0 ? (
                                    <div className="px-4 py-4 text-sm text-gray-400">{t('project.deployment.noResourcesSelected') || 'No resources selected.'}</div>
                                ) : (
                                    <div className="overflow-x-auto">
                                        <table className="w-full text-left border-collapse">
                                            <thead>
                                                <tr className="bg-gray-50 text-gray-600 text-xs uppercase tracking-wider">
                                                    <th className="px-4 py-2 font-medium">{t('project.deployment.category') || 'Category'}</th>
                                                    <th className="px-4 py-2 font-medium">{t('project.deployment.type') || 'Type'}</th>
                                                    <th className="px-4 py-2 font-medium">{t('project.deployment.quantity') || 'Quantity'}</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-gray-100">
                                                {selectedResources.map((resource) => (
                                                    <tr key={resource.id} className="group">
                                                        <td className="px-4 py-2 text-sm text-gray-700">{resource.resourceCategory || '-'}</td>
                                                        <td className="px-4 py-2 text-sm text-gray-700">{resource.resourceType || '-'}</td>
                                                        <td className="px-4 py-2 relative pr-24">
                                                            <input
                                                                value={resource.selectedQuantity}
                                                                onChange={(e) => updateSelectedResourceQuantity(resource.id, e.target.value)}
                                                                className="w-28 px-2 py-1 text-sm border border-gray-300 rounded focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                                                            />
                                                            <button
                                                                type="button"
                                                                onClick={() => toggleResource(resource.id)}
                                                                className="absolute right-3 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 text-xs font-medium text-red-600 bg-red-50 border border-red-200 px-2 py-1 rounded hover:bg-red-100 transition-all"
                                                            >
                                                                {t('common.remove') || 'Remove'}
                                                            </button>
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                    {activeTab === 'CREDENTIALS' && (
                        <div className="space-y-3">
                            <div className="flex items-center gap-2">
                                <label className="block text-sm font-medium text-gray-700">{t('project.deployment.credentials') || 'Credentials'}</label>
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-700 border border-amber-200">
                                    {t('project.deployment.encrypted') || 'Encrypted'}
                                </span>
                            </div>
                            <textarea
                                rows={14}
                                value={formData.credentials}
                                onChange={(e) => setFormData((prev) => ({ ...prev, credentials: e.target.value }))}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                                placeholder={t('project.deployment.credentialsPlaceholder') || 'Enter all deployment credentials here...'}
                            />
                        </div>
                    )}
                </div>
            </StandardDrawer>
            {isResourcePickerOpen && (
                <>
                    <div className="fixed inset-0 bg-black/30 backdrop-blur-sm z-50" onClick={() => setIsResourcePickerOpen(false)} />
                    <div className="fixed inset-y-0 right-0 w-full max-w-3xl bg-white shadow-2xl z-[60] flex flex-col animate-slide-in">
                        <div className="px-6 py-4 border-b border-gray-100 bg-gradient-to-r from-blue-600 to-blue-700 flex items-center justify-between">
                            <h3 className="text-lg font-bold text-white">{t('project.deployment.selectResources') || 'Select Resources'}</h3>
                            <button
                                type="button"
                                onClick={() => setIsResourcePickerOpen(false)}
                                className="p-2 text-white hover:bg-white/20 rounded-full"
                            >
                                <X size={18} />
                            </button>
                        </div>
                        <div className="flex-1 overflow-auto p-4 bg-gray-50/40">
                            <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
                                <table className="w-full text-left border-collapse">
                                    <thead>
                                        <tr className="bg-gray-50 text-gray-600 text-xs uppercase tracking-wider">
                                            <th className="px-4 py-3 font-medium w-12">{t('project.deployment.sel') || 'Sel'}</th>
                                            <th className="px-4 py-3 font-medium">{t('project.deployment.category') || 'Category'}</th>
                                            <th className="px-4 py-3 font-medium">{t('project.deployment.type') || 'Type'}</th>
                                            <th className="px-4 py-3 font-medium">{t('project.deployment.quantity') || 'Quantity'}</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-100">
                                        {resourceOptions.length === 0 ? (
                                            <tr>
                                                <td colSpan={4} className="px-4 py-8 text-center text-sm text-gray-400">{t('project.deployment.noResourcesAvailable') || 'No resources available'}</td>
                                            </tr>
                                        ) : (
                                            resourceOptions.map((resource) => (
                                                <tr
                                                    key={resource.id}
                                                    className="hover:bg-blue-50/30 cursor-pointer"
                                                    onClick={() => togglePickerSelect(resource.id)}
                                                >
                                                    <td className="px-4 py-3">
                                                        <input
                                                            type="checkbox"
                                                            checked={pickerSelectedIds.includes(resource.id)}
                                                            onChange={() => togglePickerSelect(resource.id)}
                                                            onClick={(e) => e.stopPropagation()}
                                                        />
                                                    </td>
                                                    <td className="px-4 py-3 text-sm text-gray-700">{resource.resourceCategory || '-'}</td>
                                                    <td className="px-4 py-3 text-sm text-gray-700">{resource.resourceType || '-'}</td>
                                                    <td className="px-4 py-3 text-sm text-gray-700">{resource.quantity || '-'}</td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                        <div className="px-6 py-4 border-t border-gray-100 bg-gray-50 flex justify-end gap-3">
                            <button
                                type="button"
                                onClick={() => setIsResourcePickerOpen(false)}
                                className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
                            >
                                {t('common.cancel')}
                            </button>
                            <button
                                type="button"
                                onClick={applyPickerSelection}
                                className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700"
                            >
                                {t('common.apply') || 'Apply'}
                            </button>
                        </div>
                    </div>
                </>
            )}
        </>
    );
};

export default DeploymentHistoryDrawer;
