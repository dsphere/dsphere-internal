
import React, { useState, useEffect } from 'react';
import { Order, Customer } from '../../types';
import { useLanguage } from '../../contexts/useLanguage';
import { Save, Building2 } from 'lucide-react';
import CustomerSelect from '../uicontrols/CustomerSelect';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import StandardDrawer, { type StandardDrawerFooterAction } from '../uicontrols/StandardDrawer';

interface OrderCreateDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    customers: Customer[];
    onSave: (order: Partial<Order>) => Promise<void>;
    prefill?: Partial<Order>;
}

const OrderCreateDrawer: React.FC<OrderCreateDrawerProps> = ({
    isOpen,
    onClose,
    customers,
    onSave,
    prefill,
}) => {
    const { t } = useLanguage();
    const [customerId, setCustomerId] = useState('');
    const [requirement, setRequirement] = useState('');
    const [isSaving, setIsSaving] = useState(false);
    const [isDirty, setIsDirty] = useState(false);
    const [showCloseDialog, setShowCloseDialog] = useState(false);
    const [showValidation, setShowValidation] = useState(false);

    useEffect(() => {
        if (isOpen) {
            setCustomerId(prefill?.customerId || '');
            setRequirement(prefill?.requirement || '');
            setIsDirty(false);
        }
    }, [isOpen, prefill]);

    const handleSubmit = async () => {
        if (!customerId) {
            setShowValidation(true);
            return;
        }
        setIsSaving(true);
        try {
            await onSave({
                ...prefill,
                customerId,
                requirement,
                projectName: customers.find(c => c.id === customerId)?.companyName || '',
            });
            setIsDirty(false);
        } finally {
            setIsSaving(false);
        }
    };

    const handleAttemptClose = () => {
        if (isDirty) {
            setShowCloseDialog(true);
        } else {
            onClose();
        }
    };

    const footerRightActions: StandardDrawerFooterAction[] = [
        {
            label: isSaving ? '...' : t('order.form.save'),
            icon: isSaving ? undefined : <Save size={16} />,
            onClick: handleSubmit,
            variant: 'primary',
            disabled: isSaving,
        },
    ];

    return (
        <>
            <StandardDrawer
                isOpen={isOpen}
                onClose={handleAttemptClose}
                title={t('order.form.title.new')}
                widthClass="w-full md:w-[600px]"
                footerRightActions={footerRightActions}
            >
                <div className="space-y-5">
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                            <span className="w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0">
                                <Building2 size={14} />
                            </span>
                            <span>{t('order.form.project')}</span>
                        </h3>
                        <div>
                        <label className="text-sm font-medium text-gray-700 mb-1.5 block">
                            {t('order.form.company')} *
                        </label>
                        <CustomerSelect
                            value={customerId}
                            onChange={(val) => {
                                setCustomerId(val as string);
                                setIsDirty(true);
                            }}
                            customers={customers}
                            required
                            name="customerId"
                            placeholder={t('order.create.selectCustomer')}
                        />
                    </div>

                    <div>
                        <label className="text-sm font-medium text-gray-700 mb-1.5 block">
                            {t('order.form.requirement')}
                        </label>
                        <textarea
                            value={requirement}
                            onChange={(e) => {
                                setRequirement(e.target.value);
                                setIsDirty(true);
                            }}
                            rows={4}
                            placeholder={t('order.create.requirementPlaceholder')}
                            className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none resize-none text-sm"
                        />
                    </div>
                    </div>
                </div>
            </StandardDrawer>

            <ConfirmDialog
                isOpen={showValidation}
                title={t('dialog.warning.title')}
                message={t('order.create.customerRequired')}
                variant="warning"
                onConfirm={() => setShowValidation(false)}
            />

            <ConfirmDialog
                isOpen={showCloseDialog}
                title={t('dialog.discard.title')}
                message={t('dialog.discard.message')}
                confirmText={t('dialog.discard.confirm')}
                onConfirm={() => { setShowCloseDialog(false); onClose(); }}
                onCancel={() => setShowCloseDialog(false)}
                variant="warning"
            />
        </>
    );
};

export default OrderCreateDrawer;
