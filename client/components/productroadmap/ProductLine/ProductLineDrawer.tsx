import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLanguage } from '../../../contexts/useLanguage';
import { ProductLine, ProductLineFeature } from '../../../types';
import { Save, Loader2, Package, Link as LinkIcon, Image, Plus, Trash2, GripVertical, Edit2, FileText, LayoutGrid, Settings, ImageIcon, ScrollText } from 'lucide-react';
import RichTextEditor from '../../uicontrols/RichTextEditor';
import StandardCombox from '../../uicontrols/StandardCombox';
import { api } from '../../../services/api';
import ConfirmDialog from '../../uicontrols/ConfirmDialog';
import StorageQuotaConfirmDialog from '../../uicontrols/StorageQuotaConfirmDialog';
import { useDialog } from '../../../hooks/useDialog';
import { useStorageQuotaUpload } from '../../../hooks/useStorageQuotaUpload';
import StandardDrawer from '../../uicontrols/StandardDrawer';

interface ProductLineDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    productLine: ProductLine | null;
    onSave: (data: Partial<ProductLine>) => Promise<void>;
}

const ProductLineDrawer: React.FC<ProductLineDrawerProps> = ({ isOpen, onClose, productLine, onSave }) => {
    const { t } = useLanguage();
    const tt = (key: string, fallback: string) => {
        const translated = t(key);
        return translated && translated !== key ? translated : fallback;
    };
    const { dialogConfig, showDialog, showError, showWarning, closeDialog } = useDialog();
    const {
        quotaDialogOpen,
        closeQuotaDialog,
        preflightFiles,
        handleUploadErrorBody,
    } = useStorageQuotaUpload();
    const [searchParams, setSearchParams] = useSearchParams();
    
    // activeTab derived from URL
    const tabParam = searchParams.get('plTab') as 'basic' | 'features' | null;
    const activeTab = tabParam || 'basic';

    const setActiveTab = (tab: 'basic' | 'features') => {
        setSearchParams(prev => {
            const newParams = new URLSearchParams(prev);
            newParams.set('plTab', tab);
            return newParams;
        }, { replace: true });
    };

    const lastSyncedProductLineIdRef = useRef<string | null>(null);
    const [formData, setFormData] = useState<Partial<ProductLine>>({
        name: '',
        description: '',
        logo_url: '',
        website: ''
    });
    const [features, setFeatures] = useState<ProductLineFeature[]>([]);
    const [featureDrawerOpen, setFeatureDrawerOpen] = useState(false);
    const [editingFeature, setEditingFeature] = useState<ProductLineFeature | null>(null);
    const [featureFormData, setFeatureFormData] = useState({
        pageMenu: '',
        featureName: '',
        featureDescription: ''
    });
    const [isSaving, setIsSaving] = useState(false);
    const [isSavingFeature, setIsSavingFeature] = useState(false);
    const [isLoadingFeatures, setIsLoadingFeatures] = useState(false);
    const [isUploadingLogo, setIsUploadingLogo] = useState(false);
    const [draggedFeature, setDraggedFeature] = useState<ProductLineFeature | null>(null);
    const fileInputRef = React.useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (!isOpen) {
            lastSyncedProductLineIdRef.current = null;
            return;
        }
        const incomingId = productLine?.id ?? null;
        if (lastSyncedProductLineIdRef.current === incomingId) return;

        if (productLine) {
            setFormData({
                name: productLine.name || '',
                description: productLine.description || '',
                logo_url: productLine.logo_url || '',
                website: productLine.website || ''
            });
            lastSyncedProductLineIdRef.current = productLine.id;
            loadFeatures(productLine.id);
        } else {
            setFormData({
                name: '',
                description: '',
                logo_url: '',
                website: ''
            });
            setFeatures([]);
            lastSyncedProductLineIdRef.current = null;
        }
    }, [isOpen, productLine]);

    const loadFeatures = async (productLineId: string) => {
        if (!productLineId) return;
        setIsLoadingFeatures(true);
        try {
            const data = await api.getProductLineFeatures(productLineId);
            setFeatures(data);
        } catch (error) {
            console.error('Failed to load features:', error);
        } finally {
            setIsLoadingFeatures(false);
        }
    };

    const handleSave = async () => {
        if (!formData.name?.trim()) {
            return;
        }

        setIsSaving(true);
        try {
            await onSave(formData);
            onClose();
        } catch (error) {
            console.error('Failed to save product line', error);
        } finally {
            setIsSaving(false);
        }
    };

    const handleOpenFeatureDrawer = (feature?: ProductLineFeature) => {
        if (feature) {
            setEditingFeature(feature);
            setFeatureFormData({
                pageMenu: feature.page_menu || '',
                featureName: feature.feature_name || '',
                featureDescription: feature.feature_description || ''
            });
        } else {
            setEditingFeature(null);
            setFeatureFormData({ pageMenu: '', featureName: '', featureDescription: '' });
        }
        setFeatureDrawerOpen(true);
    };

    const handleCloseFeatureDrawer = () => {
        setFeatureDrawerOpen(false);
        setEditingFeature(null);
        setFeatureFormData({ pageMenu: '', featureName: '', featureDescription: '' });
    };

    const handleSaveFeature = async () => {
        if (!productLine?.id || !featureFormData.pageMenu || !featureFormData.featureName) {
            return;
        }

        setIsSavingFeature(true);
        try {
            if (editingFeature) {
                // Update existing feature
                const updated = await api.updateProductLineFeature(editingFeature.id, {
                    page_menu: featureFormData.pageMenu,
                    feature_name: featureFormData.featureName,
                    feature_description: featureFormData.featureDescription
                });
                setFeatures(features.map(f => f.id === editingFeature.id ? updated : f));
            } else {
                // Create new feature
                const created = await api.createProductLineFeature({
                    product_line_id: productLine.id,
                    page_menu: featureFormData.pageMenu,
                    feature_name: featureFormData.featureName,
                    feature_description: featureFormData.featureDescription,
                    sort_order: features.length
                });
                setFeatures([...features, created]);
            }
            handleCloseFeatureDrawer();
        } catch (error) {
            console.error('Failed to save feature:', error);
        } finally {
            setIsSavingFeature(false);
        }
    };

    const confirmDeleteFeature = async (id: number) => {
        try {
            await api.deleteProductLineFeature(id);
            setFeatures(features.filter(f => f.id !== id));
        } catch (error) {
            console.error('Failed to delete feature:', error);
            showError(t('roadmap.settings.deleteFailed'));
        }
    };

    const handleDeleteFeature = (id: number) => {
        showDialog(
            t('roadmap.settings.deleteTitle'),
            t('roadmap.settings.deleteConfirm'),
            'warning',
            () => confirmDeleteFeature(id),
            t('common.confirm')
        );
    };

    const handleDragStart = (feature: ProductLineFeature) => {
        setDraggedFeature(feature);
    };

    const handleDragOver = (e: React.DragEvent) => {
        e.preventDefault(); // Allow drop
    };

    const handleDrop = async (targetFeature: ProductLineFeature) => {
        if (!draggedFeature || !productLine) return;

        // Only allow reordering within the same page
        if (draggedFeature.page_menu !== targetFeature.page_menu) {
            setDraggedFeature(null);
            return;
        }

        // Don't do anything if dropping on itself
        if (draggedFeature.id === targetFeature.id) {
            setDraggedFeature(null);
            return;
        }

        try {
            // Get all features for this page
            const pageFeatures = features.filter(f => f.page_menu === draggedFeature.page_menu);
            const draggedIndex = pageFeatures.findIndex(f => f.id === draggedFeature.id);
            const targetIndex = pageFeatures.findIndex(f => f.id === targetFeature.id);

            // Reorder the features
            const reordered = [...pageFeatures];
            reordered.splice(draggedIndex, 1);
            reordered.splice(targetIndex, 0, draggedFeature);

            // Update sort_order for all features in this page
            const updates = reordered.map((feature, index) => ({
                id: feature.id,
                sortOrder: index
            }));

            // Update backend with batch reorder
            await api.reorderProductLineFeatures(updates);

            // Update local state
            const updatedFeatures = reordered.map((feature, index) => ({
                ...feature,
                sort_order: index
            }));
            const otherFeatures = features.filter(f => f.page_menu !== draggedFeature.page_menu);
            setFeatures([...otherFeatures, ...updatedFeatures].sort((a, b) => {
                if (a.page_menu !== b.page_menu) return a.page_menu.localeCompare(b.page_menu);
                return (a.sort_order || 0) - (b.sort_order || 0);
            }));
        } catch (error) {
            console.error('Failed to reorder features:', error);
        } finally {
            setDraggedFeature(null);
        }
    };

    const handleLogoUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) return;

        // Validate file type
        if (!file.type.startsWith('image/')) {
            showWarning(t('roadmap.settings.alert.imageOnly'));
            return;
        }

        // Validate file size (max 5MB)
        if (file.size > 5 * 1024 * 1024) {
            showWarning(t('roadmap.settings.alert.imageTooLarge'));
            return;
        }

        setIsUploadingLogo(true);
        try {
            const allowed = await preflightFiles([file]);
            if (!allowed) return;

            const formData = new FormData();
            formData.append('file', file);
            formData.append('folder', 'product-logos');

            const response = await fetch('/api/upload', {
                method: 'POST',
                body: formData,
                credentials: 'include'
            });

            const rawText = await response.text();
            let data: { filePath?: string } = {};
            try {
                data = rawText ? (JSON.parse(rawText) as typeof data) : {};
            } catch {
                data = {};
            }

            if (!response.ok) {
                if (handleUploadErrorBody(data)) return;
                throw new Error(t('common.uploadFailed'));
            }

            // The upload API returns filePath which is the OSS key
            // We need to construct the full URL or use the proxy URL
            const logoUrl = `/api/oss/proxy?key=${encodeURIComponent(data.filePath)}`;
            setFormData(prev => ({ ...prev, logo_url: logoUrl }));
        } catch (error) {
            console.error('Failed to upload logo:', error);
            showError(t('roadmap.settings.alert.logoUploadFailed'));
        } finally {
            setIsUploadingLogo(false);
            // Reset file input
            if (fileInputRef.current) {
                fileInputRef.current.value = '';
            }
        }
    };



    const handleClose = () => {
        setFormData({ name: '', description: '', logo_url: '', website: '' });
        setFeatures([]);
        setFeatureFormData({ pageMenu: '', featureName: '', featureDescription: '' });
        setFeatureDrawerOpen(false);
        onClose();
    };

    if (!isOpen) return null;

    return (
        <>
            <StandardDrawer
                isOpen={isOpen}
                onClose={handleClose}
                title={productLine ? t('roadmap.settings.editProductLine') : t('roadmap.settings.addProductLine')}
                subtitle={t('roadmap.settings.subtitle')}
                widthClass="w-full md:w-[750px]"
                headerIcon={<Package size={24} />}
                headerGradientClass="bg-gradient-to-r from-blue-600 to-blue-700"
                footer={
                    <>
                        <button
                            onClick={handleClose}
                            className="px-5 py-2.5 text-gray-600 hover:bg-white hover:shadow-sm rounded-lg transition-all font-medium"
                        >
                            {t('roadmap.common.cancel')}
                        </button>
                        {activeTab === 'basic' && (
                            <button
                                onClick={handleSave}
                                disabled={isSaving || !formData.name?.trim()}
                                className="px-6 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-sm flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed font-medium"
                            >
                                {isSaving ? (
                                    <>
                                        <Loader2 size={18} className="animate-spin" />
                                        {t('roadmap.drawer.saving')}
                                    </>
                                ) : (
                                    <>
                                        <Save size={18} />
                                        {t('roadmap.common.save')}
                                    </>
                                )}
                            </button>
                        )}
                    </>
                }
            >

                {/* Tabs */}
                <div className="flex items-center justify-between border-b border-gray-200 bg-white px-6">
                    <div className="flex">
                        <button
                            onClick={() => setActiveTab('basic')}
                            className={`px-4 py-3 font-medium text-sm transition-colors relative flex items-center gap-2 ${activeTab === 'basic'
                                ? 'text-blue-600 border-b-2 border-blue-600'
                                : 'text-gray-600 hover:text-gray-900'
                                }`}
                        >
                            <FileText size={16} />
                            {t('roadmap.settings.basicInfo')}
                        </button>
                        {productLine && (
                            <button
                                onClick={() => setActiveTab('features')}
                                className={`px-4 py-3 font-medium text-sm transition-colors relative flex items-center gap-2 ${activeTab === 'features'
                                    ? 'text-blue-600 border-b-2 border-blue-600'
                                    : 'text-gray-600 hover:text-gray-900'
                                    }`}
                            >
                                <LayoutGrid size={16} />
                                {t('roadmap.settings.productFeatures')}
                                {features.length > 0 && (
                                    <span className="ml-2 px-2 py-0.5 bg-blue-100 text-blue-600 text-xs rounded-full">
                                        {features.length}
                                    </span>
                                )}
                            </button>
                        )}
                    </div>

                    {/* Add Feature Button - Only show on features tab */}
                    {productLine && activeTab === 'features' && (
                        <button
                            onClick={() => handleOpenFeatureDrawer()}
                            className="px-3 py-1.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors flex items-center gap-1.5 text-sm font-medium"
                        >
                            <Plus size={16} />
                            {t('roadmap.settings.addNewFeature')}
                        </button>
                    )}
                </div>

                {/* Content */}
                <div>
                    {activeTab === 'basic' ? (
                        <div className="p-6 space-y-5">
                            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-5">
                                <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                                    <span className="inline-flex items-center gap-2">
                                        <span className="w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0">
                                            <Settings size={14} />
                                        </span>
                                        <span>{tt('roadmap.settings.basicInfo', 'Basic Info')}</span>
                                    </span>
                                </h3>
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-2">
                                        {t('roadmap.settings.name')} <span className="text-red-500">*</span>
                                    </label>
                                    <input
                                        type="text"
                                        value={formData.name || ''}
                                        onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
                                        className="w-full px-4 py-2.5 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none transition-all"
                                        placeholder={t('roadmap.settings.namePlaceholder')}
                                    />
                                </div>
                            </div>

                            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-5">
                                <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                                    <span className="inline-flex items-center gap-2">
                                        <span className="w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0">
                                            <ImageIcon size={14} />
                                        </span>
                                        <span>{tt('roadmap.settings.logoUrl', 'Logo')}</span>
                                    </span>
                                </h3>
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-2">
                                        <div className="flex items-center gap-2">
                                            <Image size={16} />
                                            {t('roadmap.settings.logoUrl')}
                                        </div>
                                    </label>
                                    <div className="space-y-3">
                                        <div className="flex gap-2">
                                            <input
                                                type="text"
                                                value={formData.logo_url || ''}
                                                onChange={(e) => setFormData(prev => ({ ...prev, logo_url: e.target.value }))}
                                                className="flex-1 px-4 py-2.5 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none transition-all"
                                                placeholder={t('roadmap.settings.logoUrlPlaceholder')}
                                            />
                                            <button
                                                type="button"
                                                onClick={() => fileInputRef.current?.click()}
                                                disabled={isUploadingLogo}
                                                className="px-4 py-2.5 bg-blue-50 text-blue-600 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 whitespace-nowrap"
                                            >
                                                {isUploadingLogo ? (
                                                    <>
                                                        <Loader2 size={18} className="animate-spin" />
                                                        {t('common.uploading')}
                                                    </>
                                                ) : (
                                                    <>
                                                        <Image size={18} />
                                                        {t('common.upload')}
                                                    </>
                                                )}
                                            </button>
                                            <input
                                                ref={fileInputRef}
                                                type="file"
                                                accept="image/*"
                                                onChange={handleLogoUpload}
                                                className="hidden"
                                            />
                                        </div>
                                        {formData.logo_url && (
                                            <div className="relative inline-block">
                                                <img
                                                    src={formData.logo_url}
                                                    alt={t('roadmap.settings.logoPreviewAlt')}
                                                    className="h-20 max-w-[200px] object-contain border border-gray-200 rounded-lg p-2 bg-white"
                                                    onError={(e) => {
                                                        e.currentTarget.style.display = 'none';
                                                        e.currentTarget.nextElementSibling?.classList.remove('hidden');
                                                    }}
                                                />
                                                <div className="hidden text-sm text-red-500 mt-1">
                                                    {t('common.imageLoadError')}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-2">
                                        <div className="flex items-center gap-2">
                                            <LinkIcon size={16} />
                                            {t('roadmap.settings.website')}
                                        </div>
                                    </label>
                                    <input
                                        type="text"
                                        value={formData.website || ''}
                                        onChange={(e) => setFormData(prev => ({ ...prev, website: e.target.value }))}
                                        className="w-full px-4 py-2.5 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none transition-all"
                                        placeholder={t('roadmap.settings.websitePlaceholder')}
                                    />
                                </div>
                            </div>

                            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                                <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                                    <span className="inline-flex items-center gap-2">
                                        <span className="w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0">
                                            <ScrollText size={14} />
                                        </span>
                                        <span>{tt('roadmap.settings.description', 'Description')}</span>
                                    </span>
                                </h3>
                                <div>
                                    <RichTextEditor
                                        value={formData.description || ''}
                                        onChange={(val) => setFormData(prev => ({ ...prev, description: val }))}
                                        className="h-[300px]"
                                        placeholder={t('roadmap.settings.descriptionPlaceholder')}
                                    />
                                </div>
                            </div>
                        </div>
                    ) : (
                        <div className="p-6 space-y-5">
                            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-5">
                                <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                                    <span className="inline-flex items-center gap-2">
                                        <span className="w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0">
                                            <LayoutGrid size={14} />
                                        </span>
                                        <span>{tt('roadmap.settings.existingFeatures', 'Existing Features')} ({features.length})</span>
                                    </span>
                                </h3>
                                {isLoadingFeatures ? (
                                    <div className="text-center py-8 text-gray-500">
                                        <Loader2 size={24} className="animate-spin mx-auto mb-2" />
                                        {t('common.loading')}
                                    </div>
                                ) : features.length === 0 ? (
                                    <div className="rounded-lg border border-dashed border-gray-300 bg-gray-50 p-6 text-center text-gray-500">
                                        {t('roadmap.settings.noFeatures')}
                                    </div>
                                ) : (
                                    <div className="space-y-4">
                                        {Object.entries(
                                            features.reduce((groups, feature) => {
                                                const page = feature.page_menu;
                                                if (!groups[page]) groups[page] = [];
                                                groups[page].push(feature);
                                                return groups;
                                            }, {} as Record<string, typeof features>)
                                        ).map(([pageName, pageFeatures]) => (
                                            <div key={pageName} className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
                                                <div className="bg-gradient-to-r from-blue-50 to-blue-100 px-4 py-2.5 border-b border-blue-200">
                                                    <div className="flex items-center gap-2">
                                                        <Package size={16} className="text-blue-600" />
                                                        <span className="font-semibold text-blue-900">{pageName}</span>
                                                        <span className="text-xs text-blue-600 bg-blue-200 px-2 py-0.5 rounded-full">
                                                            {t('roadmap.settings.featureCount').replace('{count}', String(pageFeatures.length))}
                                                        </span>
                                                    </div>
                                                </div>

                                                <table className="w-full">
                                                    <thead className="bg-gray-50 border-b border-gray-200">
                                                        <tr>
                                                            <th className="px-4 py-3 text-left text-xs font-medium text-gray-600 uppercase tracking-wider">
                                                                {t('roadmap.settings.featureName')}
                                                            </th>
                                                            <th className="px-4 py-3 text-left text-xs font-medium text-gray-600 uppercase tracking-wider">
                                                                {t('roadmap.settings.featureDescription')}
                                                            </th>
                                                        </tr>
                                                    </thead>
                                                    <tbody className="bg-white divide-y divide-gray-200">
                                                        {pageFeatures.map((feature) => (
                                                            <tr
                                                                key={feature.id}
                                                                className={`group hover:bg-gray-50 transition-colors relative ${draggedFeature?.id === feature.id ? 'opacity-50' : ''}`}
                                                                draggable
                                                                onDragStart={() => handleDragStart(feature)}
                                                                onDragOver={handleDragOver}
                                                                onDrop={() => handleDrop(feature)}
                                                            >
                                                                <td className="px-4 py-3 w-1/3">
                                                                    <div className="flex items-center gap-2">
                                                                        <div className="cursor-move opacity-0 group-hover:opacity-100 transition-opacity">
                                                                            <GripVertical size={16} className="text-gray-400" />
                                                                        </div>
                                                                        <span className="font-medium text-gray-900">{feature.feature_name}</span>
                                                                    </div>
                                                                </td>
                                                                <td className="px-4 py-3 relative">
                                                                    <span className="text-sm text-gray-600">
                                                                        {feature.feature_description || t('roadmap.common.emptyValue')}
                                                                    </span>
                                                                    <div className="absolute right-4 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-2">
                                                                        <button
                                                                            onClick={(e) => {
                                                                                e.stopPropagation();
                                                                                handleOpenFeatureDrawer(feature);
                                                                            }}
                                                                            className="px-3 py-1.5 text-xs font-medium text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors flex items-center gap-1.5"
                                                                        >
                                                                            <Edit2 size={14} />
                                                                            {t('roadmap.common.edit')}
                                                                        </button>
                                                                        <button
                                                                            onClick={(e) => {
                                                                                e.stopPropagation();
                                                                                handleDeleteFeature(feature.id);
                                                                            }}
                                                                            className="px-3 py-1.5 text-xs font-medium text-red-600 bg-red-50 hover:bg-red-100 rounded-md transition-colors flex items-center gap-1.5"
                                                                        >
                                                                            <Trash2 size={14} />
                                                                            {t('roadmap.common.delete')}
                                                                        </button>
                                                                    </div>
                                                                </td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </div>
            </StandardDrawer>

            {/* Feature Sub-Drawer */}
            {
                featureDrawerOpen && (
                    <StandardDrawer
                        isOpen={featureDrawerOpen}
                        onClose={handleCloseFeatureDrawer}
                        title={editingFeature ? t('roadmap.settings.editFeature') : t('roadmap.settings.addNewFeature')}
                        widthClass="w-full md:w-[750px]"
                        zIndexClass="z-[60]"
                        headerIcon={<Package size={20} />}
                        headerGradientClass="bg-gradient-to-r from-blue-600 to-blue-700"
                        footer={
                            <>
                                <button
                                    onClick={handleCloseFeatureDrawer}
                                    className="px-4 py-2 text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
                                >
                                    {t('roadmap.common.cancel')}
                                </button>
                                <button
                                    onClick={handleSaveFeature}
                                    disabled={isSavingFeature || !featureFormData.pageMenu || !featureFormData.featureName}
                                    className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                                >
                                    {isSavingFeature ? (
                                        <>
                                            <Loader2 size={18} className="animate-spin" />
                                            {t('roadmap.drawer.saving')}
                                        </>
                                    ) : (
                                        <>
                                            <Save size={18} />
                                            {t('roadmap.common.save')}
                                        </>
                                    )}
                                </button>
                            </>
                        }
                    >
                            <div className="space-y-4">
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-2">
                                        {t('roadmap.settings.productPage')} <span className="text-red-500">*</span>
                                    </label>
                                    <StandardCombox
                                        value={featureFormData.pageMenu}
                                        onChange={(value) => setFeatureFormData(prev => ({ ...prev, pageMenu: String(value || '') }))}
                                        options={Array.from(new Set([
                                            ...features.map((f) => f.page_menu),
                                            featureFormData.pageMenu || ''
                                        ].filter(Boolean)))
                                            .sort()
                                            .map((page) => ({
                                                value: page,
                                                label: page
                                            }))}
                                        placeholder={t('roadmap.settings.productPagePlaceholder')}
                                        noResultsLabel={t('roadmap.settings.noMatchingPages')}
                                    />
                                </div>

                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-2">
                                        {t('roadmap.settings.featureName')} <span className="text-red-500">*</span>
                                    </label>
                                    <input
                                        type="text"
                                        value={featureFormData.featureName}
                                        onChange={(e) => setFeatureFormData(prev => ({ ...prev, featureName: e.target.value }))}
                                        className="w-full px-4 py-2.5 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none transition-all"
                                        placeholder={t('roadmap.settings.featureNamePlaceholder')}
                                    />
                                </div>

                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-2">
                                        {t('roadmap.settings.featureDescription')}
                                    </label>
                                    <textarea
                                        value={featureFormData.featureDescription}
                                        onChange={(e) => setFeatureFormData(prev => ({ ...prev, featureDescription: e.target.value }))}
                                        className="w-full px-4 py-2.5 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none resize-none transition-all"
                                        rows={4}
                                        placeholder={t('roadmap.settings.featureDescriptionPlaceholder')}
                                    />
                                </div>
                            </div>
                    </StandardDrawer>
                )
            }
            <ConfirmDialog {...dialogConfig} onCancel={closeDialog} />
            <StorageQuotaConfirmDialog isOpen={quotaDialogOpen} onClose={closeQuotaDialog} />
        </>
    );
};

export default ProductLineDrawer;
