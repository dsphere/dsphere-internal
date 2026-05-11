
import React, { useState, useEffect } from 'react';
import { Save, Hash, Box, Trash2, X, FileText, FolderTree } from 'lucide-react';
import PriceInput from '../uicontrols/PriceInput';
import StandardDrawer from '../uicontrols/StandardDrawer';
import StandardCombox from '../uicontrols/StandardCombox';
import ResourceMenuCascadeSelect from '../uicontrols/ResourceMenuCascadeSelect';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import { ProductFeature, ProductLine, QATestCaseResourceMenuRefV1 } from '../../types';
import { useLanguage } from '../../contexts/useLanguage';
import { api } from '../../services/api';

type FeatureTab = 'detail' | 'resource';

interface FeatureFormDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    initialFeature: Partial<ProductFeature>;
    priceRules: Record<string, number>;
    onSave: (feature: Partial<ProductFeature>) => Promise<void>;
    onDelete?: (id: string) => void;
    isSaving: boolean;
    readOnly?: boolean;
}

const DEPLOYMENT_OPTIONS = ['SaaS', 'On-Premises', 'Semi-SaaS'];
const UNIT_CATEGORIES = ['Product User', 'Storage Capacity', 'Bandwidth', 'Concurrency', 'Instance'];
const FEATURE_CATEGORIES: ProductFeature['category'][] = ['Functionality', 'Service', 'Storage'];
const DRAWER_CARD_CLASS = 'bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4';
const DRAWER_CARD_TITLE_CLASS = 'text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2';
const DRAWER_CARD_ICON_CLASS = 'w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0';

const FeatureFormDrawer: React.FC<FeatureFormDrawerProps> = ({
    isOpen,
    onClose,
    initialFeature,
    priceRules,
    onSave,
    onDelete,
    isSaving,
    readOnly = false,
}) => {
    const { t, language } = useLanguage();
    const [formData, setFormData] = useState<Partial<ProductFeature>>(initialFeature);
    const [activeTab, setActiveTab] = useState<FeatureTab>('detail');
    const [productLines, setProductLines] = useState<ProductLine[]>([]);
    const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

    useEffect(() => {
        if (isOpen) {
            setFormData(initialFeature);
            setActiveTab(initialFeature?.id ? 'detail' : 'resource');
        }
    }, [isOpen, initialFeature]);

    useEffect(() => {
        let cancelled = false;
        api.getProductLines().then((lines) => {
            if (!cancelled) setProductLines(lines);
        }).catch(() => {});
        return () => { cancelled = true; };
    }, []);

    const handleSubmit = async (e?: React.FormEvent) => {
        e?.preventDefault();
        if (readOnly) return;
        if (!formData.name) return;
        await onSave(formData);
    };

    const resourceList: QATestCaseResourceMenuRefV1[] = Array.isArray(formData.resourceMenuRef) ? formData.resourceMenuRef : [];

    const handleResourceAdd = (ref: QATestCaseResourceMenuRefV1) => {
        const newKey = ref.segments.map(s => s.uid).join('\0');
        if (resourceList.some(item => item.segments.map(s => s.uid).join('\0') === newKey)) return;
        setFormData(prev => ({
            ...prev,
            resourceMenuRef: [...(Array.isArray(prev.resourceMenuRef) ? prev.resourceMenuRef : []), ref],
        }));
    };

    const handleResourceRemove = (index: number) => {
        setFormData(prev => ({
            ...prev,
            resourceMenuRef: (Array.isArray(prev.resourceMenuRef) ? prev.resourceMenuRef : []).filter((_, i) => i !== index),
        }));
    };

    const handleResourceRemoveByRef = (ref: QATestCaseResourceMenuRefV1) => {
        const refKey = ref.segments.map(s => s.uid).join('\0');
        setFormData(prev => ({
            ...prev,
            resourceMenuRef: (Array.isArray(prev.resourceMenuRef) ? prev.resourceMenuRef : []).filter(
                item => item.segments.map(s => s.uid).join('\0') !== refKey
            ),
        }));
    };

    const getUnitSuffix = (category?: string) => {
        const cat = category || 'Product User';
        if (language === 'zh') {
            switch (cat) {
                case 'Storage Capacity': return '(/G/年)';
                case 'Bandwidth': return '(/Mbps/年)';
                case 'Concurrency': return '(/并发/年)';
                case 'Instance': return '(/实例/年)';
                case 'Product User':
                default: return '(/用户/年)';
            }
        }
        switch (cat) {
            case 'Storage Capacity': return '(/ GB / Year)';
            case 'Bandwidth': return '(/ Mbps / Year)';
            case 'Concurrency': return '(/ Concurrency / Year)';
            case 'Instance': return '(/ Instance / Year)';
            case 'Product User':
            default: return '(/ User / Year)';
        }
    };

    const getUnitCategoryLabel = (category: string) => {
        const keyMap: Record<string, string> = {
            'Product User': 'feature.form.unitCategory.productUser',
            'Storage Capacity': 'feature.form.unitCategory.storageCapacity',
            'Bandwidth': 'feature.form.unitCategory.bandwidth',
            'Concurrency': 'feature.form.unitCategory.concurrency',
            'Instance': 'feature.form.unitCategory.instance'
        };
        return t(keyMap[category] || 'feature.form.unitCategory.productUser');
    };

    const isEditing = !!formData.id;
    const hasProductLine = !!formData.productLineId;
    const displayText = (value: unknown) => {
        if (Array.isArray(value)) {
            const list = value.map((v) => String(v ?? '').trim()).filter(Boolean);
            return list.length > 0 ? list.join(', ') : '-';
        }
        const text = String(value ?? '').trim();
        return text || '-';
    };
    const ReadOnlyField: React.FC<{ label: string; value: unknown }> = ({ label, value }) => (
        <div className="space-y-1">
            <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{label}</div>
            <div className="text-sm text-gray-900 break-words">{displayText(value)}</div>
        </div>
    );
    const selectedProductLineName = productLines.find((line) => String(line.id) === String(formData.productLineId || ''))?.name || '-';
    const categoryOptions = FEATURE_CATEGORIES.map((category) => ({
        value: category,
        label: t(`feature.form.category.${String(category).toLowerCase()}`),
    }));
    const deploymentOptions = DEPLOYMENT_OPTIONS.map((option) => ({
        value: option,
        label: option,
    }));
    const unitCategoryOptions = UNIT_CATEGORIES.map((category) => ({
        value: category,
        label: getUnitCategoryLabel(category),
    }));
    const productLineOptions = productLines.map((line) => ({
        value: String(line.id),
        label: line.name,
    }));

    return (
        <>
            <StandardDrawer
                isOpen={isOpen}
                onClose={onClose}
                title={isEditing ? t('feature.drawer.title.edit') : t('feature.drawer.title.new')}
                widthClass="md:w-[750px]"
                headerIcon={<Box size={20} />}
                readOnly={readOnly}
                readOnlyStyleMode="overview-form"
                headerTabItems={[
                    {
                        id: 'detail',
                        label: t('feature.drawer.tab.detail'),
                        icon: <FileText size={16} />,
                        isActive: activeTab === 'detail',
                        onClick: () => setActiveTab('detail'),
                    },
                    {
                        id: 'resource',
                        label: t('feature.drawer.tab.resource'),
                        icon: <FolderTree size={16} />,
                        isActive: activeTab === 'resource',
                        onClick: () => setActiveTab('resource'),
                    },
                ]}
                footerDeleteAction={!readOnly && isEditing && onDelete ? {
                    label: t('common.delete'),
                    onClick: () => setDeleteConfirmOpen(true),
                    icon: <Trash2 size={16} />,
                    variant: 'danger',
                } : undefined}
                footerRightActions={readOnly ? undefined : [
                    {
                        label: t('common.cancel'),
                        onClick: onClose,
                        variant: 'secondary',
                    },
                    {
                        label: isSaving ? t('feature.form.saving') : t('feature.form.saveFeature'),
                        onClick: () => handleSubmit(),
                        icon: isSaving
                            ? <span className="animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent" />
                            : <Save size={16} />,
                        variant: 'primary',
                        disabled: !formData.name || isSaving,
                    },
                ]}
            >
                {activeTab === 'detail' && (
                    readOnly ? (
                        <div className="p-6 space-y-5">
                            <div className={DRAWER_CARD_CLASS}>
                                <h3 className={DRAWER_CARD_TITLE_CLASS}>
                                    <span className={DRAWER_CARD_ICON_CLASS}>
                                        <FileText size={14} />
                                    </span>
                                    <span>{t('feature.drawer.tab.detail')}</span>
                                </h3>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <ReadOnlyField label={t('feature.form.moduleName')} value={formData.name} />
                                    <ReadOnlyField label={t('feature.form.category')} value={formData.category} />
                                    <ReadOnlyField label={t('feature.form.deploymentMode')} value={formData.deploymentTypes} />
                                    <ReadOnlyField label={t('feature.form.unitCategory')} value={formData.unitCategory} />
                                    <ReadOnlyField label={t('feature.form.minUnitLimit')} value={formData.minUnitLimit} />
                                    <ReadOnlyField label={t('feature.form.optional')} value={formData.isOptional ? (t('common.yes') || 'Yes') : (t('common.no') || 'No')} />
                                </div>
                                <ReadOnlyField label={t('feature.form.description')} value={formData.description} />
                            </div>
                        </div>
                    ) : (
                        <form id="feature-form" onSubmit={handleSubmit} className="flex-1 overflow-y-auto space-y-4">
                            {/* Module Name */}
                            <div className={DRAWER_CARD_CLASS}>
                                <h3 className={DRAWER_CARD_TITLE_CLASS}>
                                    <span className={DRAWER_CARD_ICON_CLASS}>
                                        <FileText size={14} />
                                    </span>
                                    <span>{t('feature.drawer.tab.detail')}</span>
                                </h3>
                                <div>
                                    <label className="block text-xs font-medium text-gray-500 mb-1">{t('feature.form.moduleName')} *</label>
                                    <input
                                        value={formData.name || ''}
                                        onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
                                        className="w-full border border-gray-300 rounded px-3 py-2 text-sm text-gray-800 focus:ring-2 focus:ring-blue-500 outline-none"
                                        placeholder={t('feature.form.moduleNamePlaceholder')}
                                        required
                                    />
                                </div>
                            </div>

                            {/* Category, Deployment, Unit, Min Limit, Description */}
                            <div className={DRAWER_CARD_CLASS}>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-xs font-medium text-gray-500 mb-1">{t('feature.form.category')}</label>
                                        <StandardCombox
                                            options={categoryOptions}
                                            value={String(formData.category || 'Functionality')}
                                            onChange={(value) => setFormData((prev) => ({ ...prev, category: String(value || 'Functionality') as ProductFeature['category'] }))}
                                            placeholder={t('feature.form.category')}
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-medium text-gray-500 mb-1">{t('feature.form.deploymentMode')}</label>
                                        <StandardCombox
                                            options={deploymentOptions}
                                            value={String(formData.deploymentTypes?.[0] || DEPLOYMENT_OPTIONS[0])}
                                            onChange={(value) => setFormData((prev) => ({ ...prev, deploymentTypes: [String(value || DEPLOYMENT_OPTIONS[0])] }))}
                                            placeholder={t('feature.form.deploymentMode')}
                                        />
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-xs font-medium text-gray-500 mb-1">{t('feature.form.unitCategory')}</label>
                                        <StandardCombox
                                            options={unitCategoryOptions}
                                            value={String(formData.unitCategory || 'Product User')}
                                            onChange={(value) => setFormData((prev) => ({ ...prev, unitCategory: String(value || 'Product User') as ProductFeature['unitCategory'] }))}
                                            placeholder={t('feature.form.unitCategory')}
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-medium text-gray-500 mb-1">{t('feature.form.minUnitLimit')}</label>
                                        <div className="relative">
                                            <Hash size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                            <input
                                                type="number"
                                                min="1"
                                                value={formData.minUnitLimit || ''}
                                                onChange={(e) => setFormData(prev => ({ ...prev, minUnitLimit: parseInt(e.target.value) || 1 }))}
                                                className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded text-sm text-gray-800 focus:ring-2 focus:ring-blue-500 outline-none"
                                                placeholder="1"
                                            />
                                        </div>
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-xs font-medium text-gray-500 mb-1">{t('feature.form.description')}</label>
                                    <textarea
                                        value={formData.description || ''}
                                        onChange={(e) => setFormData(prev => ({ ...prev, description: e.target.value }))}
                                        className="w-full border border-gray-300 rounded px-3 py-2 text-sm text-gray-800 focus:ring-2 focus:ring-blue-500 outline-none resize-none"
                                        rows={3}
                                        placeholder={t('feature.form.descriptionPlaceholder')}
                                    />
                                </div>
                                <div className="pt-1">
                                    <label className="flex items-center cursor-pointer select-none">
                                        <input
                                            type="checkbox"
                                            checked={!!formData.isOptional}
                                            onChange={(e) => setFormData(prev => ({ ...prev, isOptional: e.target.checked }))}
                                            className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
                                        />
                                        <span className="ml-2 text-sm text-gray-700 font-medium">{t('feature.form.optional')}</span>
                                    </label>
                                </div>
                            </div>

                            {/* Price */}
                            <div className={DRAWER_CARD_CLASS}>
                                <PriceInput
                                    label={`${t('feature.form.unitPrice')} ${getUnitSuffix(formData.unitCategory)}`}
                                    value={formData.priceDsphere}
                                    onChange={(e) => setFormData(prev => ({ ...prev, priceDsphere: parseFloat(e.target.value) }))}
                                    showChinese={true}
                                />
                            </div>
                        </form>
                    )
                )}

                {activeTab === 'resource' && (
                    readOnly ? (
                        <div className="p-6 space-y-5">
                            <div className={DRAWER_CARD_CLASS}>
                                <h3 className={DRAWER_CARD_TITLE_CLASS}>
                                    <span className={DRAWER_CARD_ICON_CLASS}>
                                        <FolderTree size={14} />
                                    </span>
                                    <span>{t('feature.drawer.tab.resource')}</span>
                                </h3>
                                <ReadOnlyField label={t('feature.form.productLine')} value={selectedProductLineName} />
                                <div>
                                    <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
                                        {t('feature.resource.selectedResources')} ({resourceList.length})
                                    </div>
                                    {resourceList.length === 0 ? (
                                        <p className="text-sm text-gray-400 py-2">{t('feature.resource.noResources')}</p>
                                    ) : (
                                        <div className="space-y-1.5">
                                            {resourceList.map((item, idx) => (
                                                <div key={idx} className="flex items-center gap-2 px-3 py-2.5 bg-gray-50 rounded-lg border border-gray-200">
                                                    <div className="flex-1 min-w-0">
                                                        <p className="text-sm text-gray-800 truncate">
                                                            {item.segments.map(s => s.name).join(' / ')}
                                                        </p>
                                                        {item.versionLabel && (
                                                            <p className="text-xs text-gray-400 mt-0.5">v{item.versionLabel}</p>
                                                        )}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    ) : (
                        <div className="flex-1 overflow-y-auto space-y-4">
                            <div className={DRAWER_CARD_CLASS}>
                                <h3 className={DRAWER_CARD_TITLE_CLASS}>
                                    <span className={DRAWER_CARD_ICON_CLASS}>
                                        <FolderTree size={14} />
                                    </span>
                                    <span>{t('feature.drawer.tab.resource')}</span>
                                </h3>
                                <p className="text-xs text-gray-500">{t('feature.resource.description')}</p>
                                <div className="mb-4">
                                    <label className="block text-xs font-medium text-gray-500 mb-1">{t('feature.form.productLine')}</label>
                                    <StandardCombox
                                        options={productLineOptions}
                                        value={String(formData.productLineId || '')}
                                        onChange={(value) => {
                                            const nextProductLineId = String(value || '');
                                            setFormData((prev) => ({
                                                ...prev,
                                                productLineId: nextProductLineId || null,
                                                resourceMenuRef: nextProductLineId !== String(prev.productLineId || '') ? [] : prev.resourceMenuRef,
                                            }));
                                        }}
                                        placeholder={t('feature.form.productLinePlaceholder')}
                                    />
                                </div>
                                {hasProductLine ? (
                                    <>
                                        <ResourceMenuCascadeSelect
                                            productLineId={formData.productLineId}
                                            multiple
                                            selectedItems={resourceList}
                                            onAdd={handleResourceAdd}
                                            onRemove={handleResourceRemoveByRef}
                                            t={t}
                                        />

                                        <div className="mt-5">
                                            <h5 className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-2">
                                                {t('feature.resource.selectedResources')} ({resourceList.length})
                                            </h5>
                                            {resourceList.length === 0 ? (
                                                <p className="text-sm text-gray-400 py-3">{t('feature.resource.noResources')}</p>
                                            ) : (
                                                <div className="space-y-1.5">
                                                    {resourceList.map((item, idx) => (
                                                        <div key={idx} className="flex items-center gap-2 px-3 py-2.5 bg-gray-50 rounded-lg border border-gray-200 group">
                                                            <div className="flex-1 min-w-0">
                                                                <p className="text-sm text-gray-800 truncate">
                                                                    {item.segments.map(s => s.name).join(' / ')}
                                                                </p>
                                                                {item.versionLabel && (
                                                                    <p className="text-xs text-gray-400 mt-0.5">v{item.versionLabel}</p>
                                                                )}
                                                            </div>
                                                            <button
                                                                type="button"
                                                                className="shrink-0 p-1 text-gray-300 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
                                                                title={t('common.remove')}
                                                                onClick={() => handleResourceRemove(idx)}
                                                            >
                                                                <X size={14} />
                                                            </button>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    </>
                                ) : (
                                    <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3">
                                        {t('feature.resource.noProductLine')}
                                    </p>
                                )}
                            </div>
                        </div>
                    )
                )}
            </StandardDrawer>

            {isEditing && onDelete && (
                <ConfirmDialog
                    isOpen={deleteConfirmOpen}
                    title={t('dialog.confirmDelete.title')}
                    message={t('dialog.confirmDelete.message')}
                    onConfirm={() => {
                        setDeleteConfirmOpen(false);
                        onDelete(formData.id!);
                    }}
                    onCancel={() => setDeleteConfirmOpen(false)}
                />
            )}
        </>
    );
};

export default FeatureFormDrawer;
