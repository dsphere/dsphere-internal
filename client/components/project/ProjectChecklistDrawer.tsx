import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Save, ClipboardList, ChevronDown, Check, Download, X } from 'lucide-react';
import { ProductLine, ProductLineFeature } from '../../types';
import { useLanguage } from '../../contexts/useLanguage';
import { api } from '../../services/api';
import RichTextEditor from '../uicontrols/RichTextEditor';
import ProductLineMultiSelect from '../uicontrols/ProductLineMultiSelect';
import DatePicker from '../uicontrols/DatePicker';
import StandardDrawer from '../uicontrols/StandardDrawer';

interface ProjectChecklistDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    projectId: string;
    productLines: ProductLine[];
}

interface ProjectChecklistForm {
    requirementsDescription: string;
    productLineIds: string[];
    productFeatureIds: number[];
    deploymentMode: '' | 'SaaS' | 'Semi-SaaS' | 'On-Premises';
    userQuantity: string;
    expectedDeliveryDate: string;
}

const ProjectChecklistDrawer: React.FC<ProjectChecklistDrawerProps> = ({
    isOpen,
    onClose,
    projectId,
    productLines
}) => {
    const { t } = useLanguage();
    const [isSaving, setIsSaving] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [isFeatureDropdownOpen, setIsFeatureDropdownOpen] = useState(false);
    const [allFeatures, setAllFeatures] = useState<ProductLineFeature[]>([]);
    const featureDropdownRef = useRef<HTMLDivElement>(null);
    const [formData, setFormData] = useState<ProjectChecklistForm>({
        requirementsDescription: '',
        productLineIds: [],
        productFeatureIds: [],
        deploymentMode: '',
        userQuantity: '',
        expectedDeliveryDate: ''
    });

    const featureOptions = useMemo(() => {
        const selectedLineSet = new Set(formData.productLineIds);
        return allFeatures.filter((f) => selectedLineSet.has(f.product_line_id));
    }, [allFeatures, formData.productLineIds]);

    const selectedFeatures = useMemo(
        () => featureOptions.filter((f) => formData.productFeatureIds.includes(f.id)),
        [featureOptions, formData.productFeatureIds]
    );

    useEffect(() => {
        if (!isOpen) return;
        const loadChecklist = async () => {
            setIsLoading(true);
            try {
                const checklist = await api.getProjectChecklist(projectId);
                setFormData({
                    requirementsDescription: checklist?.requirementsDescription || '',
                    productLineIds: checklist?.productLineIds || [],
                    productFeatureIds: (checklist?.productFeatureIds || []).map((x: number | string) => Number(x)).filter((x: number) => Number.isFinite(x)),
                    deploymentMode: checklist?.deploymentMode || '',
                    userQuantity: checklist?.userQuantity === null || checklist?.userQuantity === undefined ? '' : String(checklist.userQuantity),
                    expectedDeliveryDate: checklist?.expectedDeliveryDate || ''
                });
            } catch (error) {
                console.error('Failed to load project checklist', error);
            } finally {
                setIsLoading(false);
            }
        };
        loadChecklist();
    }, [isOpen, projectId]);

    useEffect(() => {
        if (!isOpen) return;
        const loadFeatures = async () => {
            if (!formData.productLineIds.length) {
                setAllFeatures([]);
                return;
            }
            try {
                const results = await Promise.all(
                    formData.productLineIds.map((lineId) => api.getProductLineFeatures(lineId))
                );
                const flat = results.flat();
                const dedupMap = new Map<number, ProductLineFeature>();
                flat.forEach((f) => dedupMap.set(f.id, f));
                setAllFeatures(Array.from(dedupMap.values()));
            } catch (error) {
                console.error('Failed to load product line features', error);
                setAllFeatures([]);
            }
        };
        loadFeatures();
    }, [isOpen, formData.productLineIds]);

    useEffect(() => {
        // Drop selected feature IDs that are no longer under selected product lines
        const validIds = new Set(featureOptions.map((f) => f.id));
        setFormData((prev) => {
            const next = prev.productFeatureIds.filter((id) => validIds.has(id));
            if (next.length === prev.productFeatureIds.length) return prev;
            return { ...prev, productFeatureIds: next };
        });
    }, [featureOptions]);

    useEffect(() => {
        const onClickOutside = (event: MouseEvent) => {
            if (featureDropdownRef.current && !featureDropdownRef.current.contains(event.target as Node)) {
                setIsFeatureDropdownOpen(false);
            }
        };
        if (isFeatureDropdownOpen) {
            document.addEventListener('mousedown', onClickOutside);
        }
        return () => {
            document.removeEventListener('mousedown', onClickOutside);
        };
    }, [isFeatureDropdownOpen]);

    const toggleFeature = (featureId: number) => {
        setFormData((prev) => ({
            ...prev,
            productFeatureIds: prev.productFeatureIds.includes(featureId)
                ? prev.productFeatureIds.filter((id) => id !== featureId)
                : [...prev.productFeatureIds, featureId]
        }));
    };

    const groupedFeatures = useMemo(() => {
        const map = new Map<string, ProductLineFeature[]>();
        featureOptions.forEach((feature) => {
            const lineId = feature.product_line_id;
            const arr = map.get(lineId) || [];
            arr.push(feature);
            map.set(lineId, arr);
        });
        return map;
    }, [featureOptions]);

    const handleSave = async () => {
        setIsSaving(true);
        try {
            await api.saveProjectChecklist(projectId, {
                requirementsDescription: formData.requirementsDescription,
                productLineIds: formData.productLineIds,
                productFeatureIds: formData.productFeatureIds,
                deploymentMode: formData.deploymentMode,
                userQuantity: formData.userQuantity === '' ? null : Number(formData.userQuantity),
                expectedDeliveryDate: formData.expectedDeliveryDate || null
            });
            onClose();
        } catch (error) {
            console.error('Failed to save checklist', error);
        } finally {
            setIsSaving(false);
        }
    };

    const handleExportPdf = async () => {
        try {
            await api.exportProjectChecklistPdf(projectId);
        } catch (error) {
            console.error('Failed to export checklist PDF', error);
        }
    };

    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={onClose}
            title={t('project.checklist.title') || 'Project Checklist'}
            headerIcon={<ClipboardList size={22} />}
            headerGradientClass="bg-gradient-to-r from-indigo-600 to-blue-700"
            footerLeftActions={[
                {
                    id: 'export-pdf',
                    label: t('project.checklist.exportPdf') || 'Export PDF',
                    onClick: () => void handleExportPdf(),
                    variant: 'secondary',
                    icon: <Download size={16} />,
                    className: '!border-indigo-200 !text-indigo-700 hover:!bg-indigo-50'
                }
            ]}
            footerRightActions={[
                {
                    id: 'cancel',
                    label: t('common.cancel'),
                    onClick: onClose,
                    variant: 'secondary'
                },
                {
                    id: 'save',
                    label: isSaving ? t('common.saving') : t('common.save'),
                    onClick: handleSave,
                    variant: 'primary',
                    disabled: isSaving,
                    icon: <Save size={16} />,
                    className: '!bg-indigo-600 hover:!bg-indigo-700'
                }
            ]}
        >
            <div className="space-y-6">
                {isLoading ? (
                    <div className="py-12 text-center text-gray-500">{t('project.schedule.loading')}</div>
                ) : (
                    <>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">
                                {t('project.checklist.requirementsDescription') || 'Customer Requirements Description'}
                            </label>
                            <RichTextEditor
                                value={formData.requirementsDescription}
                                onChange={(value) => setFormData((prev) => ({ ...prev, requirementsDescription: value }))}
                                className="min-h-[220px]"
                            />
                        </div>

                        <ProductLineMultiSelect
                            productLines={productLines}
                            selectedIds={formData.productLineIds}
                            onChange={(ids) => setFormData((prev) => ({ ...prev, productLineIds: ids }))}
                            label={t('project.checklist.productLines') || 'Product Lines'}
                        />

                        <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm">
                            <label className="block text-sm font-medium text-gray-700 mb-3">
                                {t('project.checklist.productFeatures') || 'Product Features'}
                            </label>
                            {formData.productLineIds.length === 0 ? (
                                <p className="text-sm text-gray-400">{t('project.checklist.selectProductLinesFirst') || 'Select product lines first'}</p>
                            ) : featureOptions.length === 0 ? (
                                <p className="text-sm text-gray-400">{t('project.checklist.noPredefinedFeatures') || 'No predefined features found for selected product lines'}</p>
                            ) : (
                                <div className="relative" ref={featureDropdownRef}>
                                    <button
                                        type="button"
                                        onClick={() => setIsFeatureDropdownOpen((v) => !v)}
                                        className="w-full px-3 py-2 border border-gray-300 rounded-lg bg-white hover:border-gray-400 focus:ring-2 focus:ring-blue-500 transition-colors text-left min-h-[42px] flex items-center justify-between"
                                    >
                                        <div className="flex-1 min-w-0">
                                            {selectedFeatures.length === 0 ? (
                                                <span className="text-sm text-gray-400">{t('project.checklist.selectProductFeatures') || 'Select product features...'}</span>
                                            ) : (
                                                <div className="flex flex-wrap gap-1.5">
                                                    {selectedFeatures.map((feature) => (
                                                        <span
                                                            key={feature.id}
                                                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-blue-50 text-blue-700 text-xs font-medium max-w-[220px]"
                                                        >
                                                            <span className="truncate">{feature.feature_name}</span>
                                                            <button
                                                                type="button"
                                                                className="hover:bg-blue-100 rounded p-0.5"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    toggleFeature(feature.id);
                                                                }}
                                                            >
                                                                <X size={12} />
                                                            </button>
                                                        </span>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                        <ChevronDown size={16} className={`text-gray-400 ml-2 transition-transform ${isFeatureDropdownOpen ? 'rotate-180' : ''}`} />
                                    </button>

                                    {isFeatureDropdownOpen && (
                                        <div className="absolute z-40 w-full mt-1 bg-white border border-gray-200 rounded-lg shadow-xl max-h-80 overflow-y-auto">
                                            <div className="py-1">
                                                {formData.productLineIds.map((lineId) => {
                                                    const line = productLines.find((p) => p.id === lineId);
                                                    const features = groupedFeatures.get(lineId) || [];
                                                    if (!features.length) return null;
                                                    return (
                                                        <div key={lineId} className="border-b last:border-b-0 border-gray-100">
                                                            <div className="px-3 py-2 text-xs font-semibold text-gray-500 bg-gray-50">
                                                                {line?.name || lineId}
                                                            </div>
                                                            {features.map((feature) => {
                                                                const checked = formData.productFeatureIds.includes(feature.id);
                                                                return (
                                                                    <button
                                                                        key={feature.id}
                                                                        type="button"
                                                                        onClick={() => toggleFeature(feature.id)}
                                                                        className={`w-full text-left px-3 py-2.5 flex items-start gap-2 transition-colors ${
                                                                            checked ? 'bg-blue-50 text-blue-700' : 'hover:bg-gray-50 text-gray-700'
                                                                        }`}
                                                                    >
                                                                        <span className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center ${checked ? 'border-blue-600 bg-blue-600' : 'border-gray-300 bg-white'}`}>
                                                                            {checked && <Check size={12} className="text-white" />}
                                                                        </span>
                                                                        <div className="min-w-0">
                                                                            <div className="text-sm font-medium truncate">{feature.feature_name}</div>
                                                                            {feature.page_menu && (
                                                                                <div className="text-xs text-gray-500 truncate">{feature.page_menu}</div>
                                                                            )}
                                                                        </div>
                                                                    </button>
                                                                );
                                                            })}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">
                                    {t('project.checklist.deploymentMode') || 'Deployment Mode'}
                                </label>
                                <select
                                    value={formData.deploymentMode}
                                    onChange={(e) => setFormData((prev) => ({ ...prev, deploymentMode: e.target.value as ProjectChecklistForm['deploymentMode'] }))}
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white"
                                >
                                    <option value="">{t('common.select') || 'Select'}</option>
                                    <option value="SaaS">{t('project.checklist.deploymentMode.saas') || 'SaaS'}</option>
                                    <option value="Semi-SaaS">{t('project.checklist.deploymentMode.semiSaas') || 'Semi-SaaS'}</option>
                                    <option value="On-Premises">{t('project.checklist.deploymentMode.onPremises') || 'On-Premises'}</option>
                                </select>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">
                                    {t('project.checklist.userQuantity') || 'User Quantity'}
                                </label>
                                <input
                                    type="number"
                                    min={0}
                                    value={formData.userQuantity}
                                    onChange={(e) => setFormData((prev) => ({ ...prev, userQuantity: e.target.value }))}
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                                />
                            </div>
                        </div>

                        <DatePicker
                            label={t('project.checklist.expectedDeliveryDate') || 'Expected Delivery Date'}
                            value={formData.expectedDeliveryDate}
                            onChange={(date) => setFormData((prev) => ({ ...prev, expectedDeliveryDate: date }))}
                        />
                    </>
                )}
            </div>
        </StandardDrawer>
    );
};

export default ProjectChecklistDrawer;
