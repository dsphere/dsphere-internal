
import React, { useState, useEffect } from 'react';
import { Order, Customer, Quote, Project } from '../../types';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useAuth } from '../../contexts/useAuth';
import { hasApiPermission } from '../../utils/accessControl';
import { Save, Trash2, Building2 } from 'lucide-react';
import OrderDrawerBasicInfo from './OrderDrawerBasicInfo';
import { useDialog } from '../../hooks/useDialog';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import StandardDrawer, { type StandardDrawerFooterAction } from '../uicontrols/StandardDrawer';

interface OrderDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    initialOrder: Partial<Order>;
    customers: Customer[];
    onSave: (order: Partial<Order>) => Promise<void>;
    onDelete: (orderId: string) => Promise<void>;
    onPreviewInvoice?: (url: string) => void;
}

const OrderDrawer: React.FC<OrderDrawerProps> = ({
    isOpen,
    onClose,
    initialOrder,
    customers,
    onSave,
    onDelete,
}) => {
    const { t } = useLanguage();
    const { user } = useAuth();
    const { dialogConfig, showError, closeDialog } = useDialog();
    const [formData, setFormData] = useState<Partial<Order>>({});
    const [isSaving, setIsSaving] = useState(false);
    const [projects, setProjects] = useState<Project[]>([]);

    const [showValidationWarning, setShowValidationWarning] = useState(false);
    const [validationMessage, setValidationMessage] = useState('');
    const [isDirty, setIsDirty] = useState(false);
    const [showCloseDialog, setShowCloseDialog] = useState(false);

    const isExistingOrder = !!initialOrder?.id;

    useEffect(() => {
        const loadData = async () => {
            try {
                const fetchedProjects = await api.getProjects();
                setProjects(fetchedProjects);
            } catch (e) {
                console.error("Failed to load drawer data", e);
            }
        };
        if (isOpen) loadData();
    }, [isOpen]);

    useEffect(() => {
        if (isOpen) {
            setFormData(initialOrder || {
                customerId: '',
                projectName: '',
                requirement: '',
                startDate: '',
                endDate: '',
                deploymentType: 'SaaS',
                payMode: 'Annual',
                orderType: 'New',
                productFeatures: [],
                contractUrl: '',
                licenseUrl: '',
                userCount: undefined,
                totalPrice: undefined,
                agreedUnitPrice: undefined,
                receivedPayment: undefined,
                invoiceUrl: '',
                paymentSchedule: [],
                quoteId: ''
            });
            setIsDirty(false);
        }
    }, [isOpen, initialOrder]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
        setIsDirty(true);
        const { name, value } = e.target;
        setFormData(prev => {
            let val: string | number | undefined = value;
            if (['userCount', 'totalPrice', 'receivedPayment', 'agreedUnitPrice'].includes(name)) {
                val = value === '' ? undefined : parseFloat(value);
            }
            return { ...prev, [name]: val };
        });
    };

    const handleSubmit = async (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        const isProjectRequired = !hasApiPermission(user, 'SETTINGS', 'READ');
        if (!formData.customerId || (isProjectRequired && !formData.projectName)) {
            setValidationMessage(t('order.error.required'));
            setShowValidationWarning(true);
            return;
        }
        setIsSaving(true);
        try {
            await onSave(formData);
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

    const handleForceClose = () => {
        setShowCloseDialog(false);
        onClose();
    };

    const footerDeleteAction: StandardDrawerFooterAction | undefined =
        isExistingOrder
            ? { label: t('common.delete'), icon: <Trash2 size={16} />, onClick: () => onDelete(formData.id!), variant: 'danger' }
            : undefined;

    const footerRightActions: StandardDrawerFooterAction[] = [
        {
            label: isSaving ? '...' : t('order.form.save'),
            icon: isSaving ? undefined : <Save size={16} />,
            onClick: () => handleSubmit(),
            variant: 'primary',
            disabled: isSaving,
        },
    ];

    return (
        <>
            <StandardDrawer
                isOpen={isOpen}
                onClose={handleAttemptClose}
                title={isExistingOrder ? t('order.form.title.edit') : t('order.form.title.new')}
                headerIcon={<Building2 size={22} />}
                widthClass="w-full md:w-[750px]"
                footerDeleteAction={footerDeleteAction}
                footerRightActions={footerRightActions}
            >
                <form id="order-form" className="space-y-6">
                    <OrderDrawerBasicInfo
                        formData={formData}
                        customers={customers}
                        projects={projects}
                        handleChange={handleChange}
                        readOnly={false}
                        t={t}
                        isProjectOptional={hasApiPermission(user, 'SETTINGS', 'READ')}
                    />
                </form>
            </StandardDrawer>

            <ConfirmDialog
                isOpen={showValidationWarning}
                title={t('dialog.warning.title')}
                message={validationMessage}
                variant="warning"
                onConfirm={() => setShowValidationWarning(false)}
            />

            <ConfirmDialog
                isOpen={showCloseDialog}
                title={t('dialog.discard.title')}
                message={t('dialog.discard.message')}
                confirmText={t('dialog.discard.confirm')}
                onConfirm={handleForceClose}
                onCancel={() => setShowCloseDialog(false)}
                variant="warning"
            />

            <ConfirmDialog {...dialogConfig} onCancel={closeDialog} />
        </>
    );
};

export default OrderDrawer;
