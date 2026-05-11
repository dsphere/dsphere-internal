
import React, { useState, useEffect } from 'react';
import { useLanguage } from '../../contexts/useLanguage';
import { Customer, ProductLine, ProductRequirement } from '../../types';
import RichTextEditor from '../uicontrols/RichTextEditor';
import CustomerSelect from '../uicontrols/CustomerSelect';
import DatePicker from '../uicontrols/DatePicker';
import ProductLineMultiSelect from '../uicontrols/ProductLineMultiSelect';
import ProductRequirementMultiSelect from '../uicontrols/ProductRequirementMultiSelect';
import StandardDrawer from '../uicontrols/StandardDrawer';

interface RequirementFormData {
    title: string;
    description: string;
    priority: 'High' | 'Medium' | 'Low';
    status: 'Pending' | 'In Progress' | 'Completed' | 'Cancelled';
    customerIds: string[];
    expectedDeliveryDate: string;
    productLineIds: string[];
    productRequirementIds: string[];
}

interface RequirementDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    initialData: any; // Requirement | null
    onSave: (data: RequirementFormData) => Promise<void>;
    customers: Customer[];
    productLines: ProductLine[];
    productRequirements: ProductRequirement[];
    defaultCustomerIds?: string[];
    defaultProductLineIds?: string[];
    isSaving?: boolean;
    readOnly?: boolean;
}

const RequirementDrawer: React.FC<RequirementDrawerProps> = ({
    isOpen,
    onClose,
    initialData,
    onSave,
    customers,
    productLines,
    productRequirements,
    defaultCustomerIds = [],
    defaultProductLineIds = [],
    isSaving = false,
    readOnly = false
}) => {
    const { t } = useLanguage();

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
        if (isOpen && initialData) {
            // Edit mode
            const titleWithoutPrefix = initialData.title?.replace(/^CUSREQ\s*-\s*/i, '') || '';
            setFormData({
                title: titleWithoutPrefix,
                description: initialData.description || '',
                priority: initialData.priority || 'Medium',
                status: initialData.status || 'Pending',
                customerIds: initialData.customerIds || [],
                expectedDeliveryDate: initialData.expectedDeliveryDate || '',
                productLineIds: initialData.productLineIds || [],
                productRequirementIds: initialData.productRequirementIds || []
            });
        } else if (isOpen) {
            // Add mode - reset
            // Note: Parent might want to pass initial values (like project defaults)
            // But for now we reset to empty or what was passed in initialData if it's a "new" template?
            // Assuming initialData is null for pure new.
            // If we want to preserve project defaults, we should pass them as initialData even for new.

            // For now, hard reset to defaults
            setFormData({
                title: '',
                description: '',
                priority: 'Medium',
                status: 'Pending',
                customerIds: defaultCustomerIds || [],
                expectedDeliveryDate: '',
                productLineIds: defaultProductLineIds || [],
                productRequirementIds: []
            });
        }
    }, [isOpen, initialData, defaultCustomerIds, defaultProductLineIds]);

    const handleSave = async () => {
        if (readOnly) return;
        await onSave(formData);
    };

    const title = initialData ? t('requirement.editRequirement') : t('requirement.newRequirement');

    const footerRightActions = readOnly
        ? [
              {
                  id: 'close',
                  label: t('requirement.cancel'),
                  onClick: onClose,
                  variant: 'secondary' as const
              }
          ]
        : [
              {
                  id: 'cancel',
                  label: t('requirement.cancel'),
                  onClick: onClose,
                  variant: 'secondary' as const
              },
              {
                  id: 'save',
                  label: isSaving ? 'Saving...' : (initialData ? t('requirement.update') : t('requirement.create')),
                  onClick: handleSave,
                  variant: 'primary' as const,
                  disabled: isSaving
              }
          ];

    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={onClose}
            title={title}
            widthClass="w-full md:w-[600px]"
            footerRightActions={footerRightActions}
        >
            <div className="space-y-5">
                <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                        {t('requirement.form.title')} <span className="text-red-500">*</span>
                    </label>
                    <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 font-medium pointer-events-none">
                            CUSREQ -
                        </span>
                        <input
                            type="text"
                            value={formData.title}
                            onChange={(e) => {
                                if (readOnly) return;
                                setFormData({ ...formData, title: e.target.value });
                            }}
                            className="w-full pl-24 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
                            placeholder={t('requirement.form.title.placeholder')}
                            disabled={readOnly}
                        />
                    </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">{t('requirement.form.priority')}</label>
                        <select
                            value={formData.priority}
                            onChange={(e) => {
                                if (readOnly) return;
                                setFormData({ ...formData, priority: e.target.value as any });
                            }}
                            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
                            disabled={readOnly}
                        >
                            <option value="High">{t('requirement.priority.high')}</option>
                            <option value="Medium">{t('requirement.priority.medium')}</option>
                            <option value="Low">{t('requirement.priority.low')}</option>
                        </select>
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">{t('requirement.form.status')}</label>
                        <select
                            value={formData.status}
                            onChange={(e) => {
                                if (readOnly) return;
                                setFormData({ ...formData, status: e.target.value as any });
                            }}
                            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
                            disabled={readOnly}
                        >
                            <option value="Pending">{t('requirement.status.pending')}</option>
                            <option value="In Progress">{t('requirement.status.inProgress')}</option>
                            <option value="Completed">{t('requirement.status.completed')}</option>
                            <option value="Cancelled">{t('requirement.status.cancelled')}</option>
                        </select>
                    </div>
                </div>

                <div>
                    <CustomerSelect
                        value={formData.customerIds}
                        onChange={(ids) => {
                            if (readOnly) return;
                            setFormData({ ...formData, customerIds: Array.isArray(ids) ? ids : [ids] });
                        }}
                        customers={customers}
                        multiple
                    />
                </div>

                <div>
                    <ProductLineMultiSelect
                        selectedIds={formData.productLineIds}
                        onChange={(ids) => {
                            if (readOnly) return;
                            setFormData({ ...formData, productLineIds: ids });
                        }}
                        productLines={productLines}
                    />
                </div>

                <div>
                    <ProductRequirementMultiSelect
                        selectedIds={formData.productRequirementIds}
                        onChange={(ids) => {
                            if (readOnly) return;
                            setFormData({ ...formData, productRequirementIds: ids });
                        }}
                        requirements={productRequirements}
                    />
                </div>

                <div>
                    <DatePicker
                        label={t('requirement.form.deliveryDate')}
                        value={formData.expectedDeliveryDate}
                        onChange={(date) => {
                            if (readOnly) return;
                            setFormData({ ...formData, expectedDeliveryDate: date });
                        }}
                        placeholder={t('requirement.form.deliveryDate.placeholder')}
                    />
                </div>

                <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">{t('requirement.form.description')}</label>
                    <RichTextEditor
                        value={formData.description}
                        onChange={(val) => {
                            if (readOnly) return;
                            setFormData({ ...formData, description: val });
                        }}
                        className="h-[200px]"
                    />
                </div>
            </div>
        </StandardDrawer>
    );
};

export default RequirementDrawer;
