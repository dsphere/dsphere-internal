
import React, { useState, useEffect } from 'react';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { api } from '../../services/api';
import { Customer, ProductLine, ProductRequirement } from '../../types';
import RichTextEditor from '../uicontrols/RichTextEditor';
import CustomerSelect from '../uicontrols/CustomerSelect';
import DatePicker from '../uicontrols/DatePicker';
import ProductLineMultiSelect from '../uicontrols/ProductLineMultiSelect';
import ProductRequirementMultiSelect from '../uicontrols/ProductRequirementMultiSelect';
import { Loader2 } from 'lucide-react';
import StandardDrawer from '../uicontrols/StandardDrawer';

interface CustomerRequirementDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    requirementId?: string;
    requirement?: any | null;
    onSaved: () => void;
    customers: Customer[];
    productLines: ProductLine[];
    productRequirements?: ProductRequirement[];
}

interface RequirementFormData {
    title: string;
    description: string;
    priority: 'High' | 'Medium' | 'Low';
    status: string;
    customerIds: string[];
    expectedDeliveryDate: string;
    productLineIds: string[];
    productRequirementIds: string[];
}

const CustomerRequirementDrawer: React.FC<CustomerRequirementDrawerProps> = ({
    isOpen,
    onClose,
    requirementId,
    requirement,
    onSaved,
    customers,
    productLines,
    productRequirements: passedProductRequirements
}) => {
    const { t } = useLanguage();
    const { showNotification, showApiError } = useNotification();

    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [productRequirements, setProductRequirements] = useState<ProductRequirement[]>([]);

    const [formData, setFormData] = useState<RequirementFormData>({
        title: '',
        description: '',
        priority: 'Medium',
        status: 'Pending',
        customerIds: [],
        expectedDeliveryDate: '',
        productLineIds: [],
        productRequirementIds: []
    });

    useEffect(() => {
        if (isOpen && !passedProductRequirements) {
            loadProductRequirements();
        } else if (passedProductRequirements) {
            setProductRequirements(passedProductRequirements);
        }
    }, [isOpen, passedProductRequirements]);

    useEffect(() => {
        if (isOpen && requirementId && requirementId !== 'new') {
            loadRequirement();
        } else if (isOpen && requirement) {
            // Edit mode with passed requirement
            const titleWithoutPrefix = requirement.title?.replace(/^CUSREQ\s*-\s*/i, '') || '';

            setFormData({
                title: titleWithoutPrefix,
                description: requirement.description || '',
                priority: requirement.priority || 'Medium',
                status: requirement.status || 'Pending',
                customerIds: requirement.customerIds || [],
                expectedDeliveryDate: requirement.expectedDeliveryDate || '',
                productLineIds: requirement.productLineIds || [],
                productRequirementIds: requirement.productRequirementIds || []
            });
        } else if (isOpen) {
            // Add mode - reset
            setFormData({
                title: '',
                description: '',
                priority: 'Medium',
                status: 'Pending',
                customerIds: [],
                expectedDeliveryDate: '',
                productLineIds: [],
                productRequirementIds: []
            });
        }
    }, [isOpen, requirementId, requirement]);

    const loadRequirement = async () => {
        if (!requirementId || requirementId === 'new') return;

        try {
            setLoading(true);
            const req = await api.getCustomerRequirement(requirementId);
            const titleWithoutPrefix = req.title?.replace(/^CUSREQ\s*-\s*/i, '') || '';

            setFormData({
                title: titleWithoutPrefix,
                description: req.description || '',
                priority: req.priority || 'Medium',
                status: req.status || 'Pending',
                customerIds: req.customerIds || [],
                expectedDeliveryDate: req.expectedDeliveryDate
                    ? new Date(req.expectedDeliveryDate).toISOString().split('T')[0]
                    : '',
                productLineIds: req.productLineIds || [],
                productRequirementIds: req.productRequirementIds || []
            });
        } catch (error) {
            console.error('Failed to load requirement:', error);
            showApiError(error, t('requirement.error.load') || 'Failed to load requirement');
        } finally {
            setLoading(false);
        }
    };

    const loadProductRequirements = async () => {
        try {
            const reqs = await api.getProductRequirements();
            setProductRequirements(reqs);
        } catch (error) {
            console.error('Failed to load product requirements', error);
        }
    };

    const handleSave = async () => {
        if (!formData.title.trim()) {
            showNotification(t('requirement.error.titleRequired') || 'Title is required', 'error');
            return;
        }

        try {
            setSaving(true);

            const dataToSave = {
                ...formData,
                title: `CUSREQ - ${formData.title.replace(/^CUSREQ\s*-\s*/i, '')}` // Enforce prefix
            };

            if (requirementId && requirementId !== 'new') {
                await api.updateCustomerRequirement(requirementId, dataToSave);
                showNotification(t('requirement.update.success') || 'Requirement updated successfully', 'success');
            } else {
                await api.createCustomerRequirement(dataToSave);
                showNotification(t('requirement.create.success') || 'Requirement created successfully', 'success');
            }

            onSaved();
            onClose();
        } catch (error) {
            console.error('Error saving customer requirement:', error);
            showNotification(t('requirement.error.save') || 'Failed to save requirement', 'error');
        } finally {
            setSaving(false);
        }
    };

    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={onClose}
            title={requirementId && requirementId !== 'new' ? t('requirement.editRequirement') : t('requirement.newRequirement')}
            widthClass="MiddleDrawerWidth"
            footerRightActions={[
                {
                    id: 'cancel',
                    label: t('requirement.cancel') || 'Cancel',
                    onClick: onClose,
                    variant: 'secondary',
                },
                {
                    id: 'save',
                    label: saving ? 'Saving...' : (requirementId && requirementId !== 'new' ? (t('requirement.update') || 'Update') : (t('requirement.create') || 'Create')),
                    onClick: handleSave,
                    disabled: saving,
                    icon: saving ? <Loader2 className="animate-spin" size={16} /> : undefined,
                    variant: 'primary',
                },
            ]}
        >
            {loading ? (
                <div className="flex items-center justify-center py-12">
                    <Loader2 className="animate-spin text-blue-600" size={48} />
                </div>
            ) : (
                <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-5">
                    <div>
                        <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
                            {t('requirement.form.title') || 'Title'} <span className="text-red-500">*</span>
                        </label>
                        <div className="relative">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 font-medium pointer-events-none">
                                CUSREQ -
                            </span>
                            <input
                                type="text"
                                value={formData.title}
                                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                                className="w-full pl-24 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                                placeholder={t('requirement.form.title.placeholder') || 'Enter requirement title'}
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{t('requirement.form.priority') || 'Priority'}</label>
                            <select
                                value={formData.priority}
                                onChange={(e) => setFormData({ ...formData, priority: e.target.value as any })}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                            >
                                <option value="High">{t('requirement.priority.high') || 'High'}</option>
                                <option value="Medium">{t('requirement.priority.medium') || 'Medium'}</option>
                                <option value="Low">{t('requirement.priority.low') || 'Low'}</option>
                            </select>
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{t('requirement.form.status') || 'Status'}</label>
                            <select
                                value={formData.status}
                                onChange={(e) => setFormData({ ...formData, status: e.target.value as any })}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                            >
                                <option value="Pending">{t('requirement.status.pending') || 'Pending'}</option>
                                <option value="In Progress">{t('requirement.status.inProgress') || 'In Progress'}</option>
                                <option value="Completed">{t('requirement.status.completed') || 'Completed'}</option>
                                <option value="Cancelled">{t('requirement.status.cancelled') || 'Cancelled'}</option>
                            </select>
                        </div>
                    </div>

                    <CustomerSelect
                        value={formData.customerIds}
                        onChange={(ids) => setFormData({ ...formData, customerIds: ids as string[] })}
                        customers={customers}
                        multiple
                    />

                    <div>
                        <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{t('requirement.form.productLines') || 'Product Lines'}</label>
                        <ProductLineMultiSelect
                            selectedIds={formData.productLineIds}
                            onChange={(ids) => setFormData({ ...formData, productLineIds: ids })}
                            productLines={productLines}
                        />
                    </div>

                    <ProductRequirementMultiSelect
                        selectedIds={formData.productRequirementIds}
                        onChange={(ids) => setFormData({ ...formData, productRequirementIds: ids })}
                        requirements={productRequirements}
                    />

                    <DatePicker
                        label={t('requirement.form.deliveryDate') || 'Expected Delivery Date'}
                        value={formData.expectedDeliveryDate}
                        onChange={(date) => setFormData({ ...formData, expectedDeliveryDate: date })}
                        placeholder={t('requirement.form.deliveryDate.placeholder') || 'Select date'}
                    />

                    <div>
                        <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{t('requirement.form.description') || 'Description'}</label>
                        <RichTextEditor
                            value={formData.description}
                            onChange={(val) => setFormData({ ...formData, description: val })}
                            className="h-[200px]"
                        />
                    </div>
                </div>
            )}
        </StandardDrawer>
    );
};

export default CustomerRequirementDrawer;
