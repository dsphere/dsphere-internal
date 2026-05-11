import React, { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import RichTextEditor from '../uicontrols/RichTextEditor';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import { useDialog } from '../../hooks/useDialog';
import { CustomerFollowUp } from '../../types';
import StandardDrawer from '../uicontrols/StandardDrawer';

interface CustomerFollowUpDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    initialData: CustomerFollowUp | null;
    onSave: (data: { type: string; description: string }) => Promise<void>;
}

const FOLLOW_UP_TYPES = ['Update', 'Milestone', 'Issue'];

const CustomerFollowUpDrawer: React.FC<CustomerFollowUpDrawerProps> = ({
    isOpen,
    onClose,
    initialData,
    onSave
}) => {
    const { t } = useLanguage();
    const { dialogConfig, showError, showWarning, closeDialog } = useDialog();
    const [isSaving, setIsSaving] = useState(false);
    const [formData, setFormData] = useState({
        type: 'Update',
        description: ''
    });

    useEffect(() => {
        if (!isOpen) return;
        if (initialData) {
            setFormData({
                type: initialData.type || 'Update',
                description: initialData.description || ''
            });
            return;
        }
        setFormData({ type: 'Update', description: '' });
    }, [isOpen, initialData]);

    const handleSubmit = async () => {
        const textContent = formData.description.replace(/<[^>]*>?/gm, '').trim();
        const hasMedia = formData.description.includes('<img') || formData.description.includes('<iframe');
        if (!textContent && !hasMedia) {
            showWarning(t('customer.followups.alert.required'));
            return;
        }

        setIsSaving(true);
        try {
            await onSave(formData);
            onClose();
        } catch (error) {
            console.error('Failed to save customer follow-up:', error);
            showError(t('customer.followups.alert.saveFailed'));
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <>
            <StandardDrawer
                isOpen={isOpen}
                onClose={onClose}
                title={initialData?.id ? t('customer.followups.edit') : t('customer.followups.new')}
                subtitle={t('customer.followups.description')}
                widthClass="w-full md:w-[600px]"
                headerGradientClass="bg-gradient-to-r from-indigo-600 to-indigo-700"
                footerRightActions={[
                    {
                        id: 'cancel',
                        label: t('common.cancel'),
                        onClick: onClose,
                        disabled: isSaving,
                        variant: 'secondary',
                    },
                    {
                        id: 'save',
                        label: isSaving ? t('common.saving') : t('customer.followups.save'),
                        onClick: handleSubmit,
                        disabled: isSaving,
                        icon: <Save size={16} />,
                        variant: 'primary',
                    },
                ]}
            >
                <div className="space-y-6">
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                            {t('customer.followups.form.type')} <span className="text-red-500">*</span>
                        </label>
                        <div className="flex gap-2">
                            {FOLLOW_UP_TYPES.map(type => (
                                <button
                                    key={type}
                                    onClick={() => setFormData(prev => ({ ...prev, type }))}
                                    className={`flex-1 px-4 py-2.5 text-sm font-medium rounded-lg border-2 transition-all ${formData.type === type
                                        ? 'bg-indigo-50 border-indigo-500 text-indigo-700 shadow-sm'
                                        : 'bg-white border-gray-200 text-gray-600 hover:border-indigo-300 hover:bg-indigo-50/30'
                                        }`}
                                >
                                    {t(`customer.followups.type.${type}`)}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                            {t('customer.followups.form.description')} <span className="text-red-500">*</span>
                        </label>
                        <RichTextEditor
                            value={formData.description}
                            onChange={(html) => setFormData(prev => ({ ...prev, description: html }))}
                            placeholder={t('customer.followups.placeholder.description')}
                            className="min-h-[300px]"
                        />
                    </div>
                </div>
            </StandardDrawer>

            <ConfirmDialog {...dialogConfig} onCancel={closeDialog} />
        </>
    );
};

export default CustomerFollowUpDrawer;
