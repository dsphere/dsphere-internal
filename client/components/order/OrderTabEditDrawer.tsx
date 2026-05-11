
import React, { useState, useEffect, useCallback } from 'react';
import { Order, Quote, PaymentScheduleItem } from '../../types';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { Save } from 'lucide-react';
import StandardDrawer, { type StandardDrawerFooterAction } from '../uicontrols/StandardDrawer';
import OrderDrawerContract from './OrderDrawerContract';
import OrderDrawerInvoice from './OrderDrawerInvoice';
import { Settings, Server, Zap, ChevronDown } from 'lucide-react';

type EditTab = 'MODE' | 'QUOTATION' | 'PAYMENT';

interface OrderTabEditDrawerProps {
    isOpen: boolean;
    tab: EditTab;
    order: Order;
    onClose: () => void;
    onSave: (data: Partial<Order>) => Promise<void>;
}

const OrderTabEditDrawer: React.FC<OrderTabEditDrawerProps> = ({
    isOpen,
    tab,
    order,
    onClose,
    onSave,
}) => {
    const { t } = useLanguage();
    const [formData, setFormData] = useState<Partial<Order>>({});
    const [isSaving, setIsSaving] = useState(false);
    const [isDirty, setIsDirty] = useState(false);
    const [quotes, setQuotes] = useState<Quote[]>([]);

    useEffect(() => {
        if (isOpen) {
            setFormData({ ...order });
            setIsDirty(false);
        }
    }, [isOpen, order]);

    useEffect(() => {
        if (isOpen && tab === 'QUOTATION') {
            api.getQuotes(order.customerId).then(setQuotes).catch(() => {});
        }
    }, [isOpen, tab, order.customerId]);

    const handleChange = useCallback((e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
        setIsDirty(true);
        const { name, value } = e.target;
        setFormData(prev => {
            let val: string | number | undefined = value;
            if (['userCount', 'totalPrice', 'receivedPayment', 'agreedUnitPrice'].includes(name)) {
                val = value === '' ? undefined : parseFloat(value);
            }
            return { ...prev, [name]: val };
        });
    }, []);

    const handleScheduleUpdate = useCallback((newSchedule: PaymentScheduleItem[]) => {
        setFormData(prev => ({ ...prev, paymentSchedule: newSchedule }));
        setIsDirty(true);
    }, []);

    const calculateDuration = (start?: string, end?: string) => {
        if (!start || !end) return 0;
        const startDate = new Date(start);
        const endDate = new Date(end);
        if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) return 0;
        return Math.ceil(Math.abs(endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)) + 1;
    };

    const handleSubmit = async () => {
        setIsSaving(true);
        try {
            await onSave(formData);
            setIsDirty(false);
        } finally {
            setIsSaving(false);
        }
    };

    const titleMap: Record<EditTab, string> = {
        MODE: t('order.detail.editMode'),
        QUOTATION: t('order.detail.editQuotation'),
        PAYMENT: t('order.detail.editPayment'),
    };

    const footerRightActions: StandardDrawerFooterAction[] = [
        {
            label: isSaving ? '...' : t('order.form.save'),
            icon: isSaving ? undefined : <Save size={16} />,
            onClick: handleSubmit,
            variant: 'primary',
            disabled: isSaving || !isDirty,
        },
    ];

    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={onClose}
            title={titleMap[tab]}
            widthClass="w-full md:w-[750px]"
            footerRightActions={footerRightActions}
        >
            <form className="space-y-6">
                {tab === 'MODE' && (
                    <ModeEditForm formData={formData} handleChange={handleChange} t={t} />
                )}
                {tab === 'QUOTATION' && (
                    <OrderDrawerContract
                        formData={formData}
                        setFormData={setFormData}
                        handleChange={handleChange}
                        calculateDuration={calculateDuration}
                        readOnly={false}
                        quotes={quotes}
                        t={t}
                    />
                )}
                {tab === 'PAYMENT' && (
                    <OrderDrawerInvoice
                        formData={formData}
                        handleChange={handleChange}
                        handleScheduleUpdate={handleScheduleUpdate}
                        readOnly={false}
                        t={t}
                    />
                )}
            </form>
        </StandardDrawer>
    );
};

const ModeEditForm: React.FC<{
    formData: Partial<Order>;
    handleChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => void;
    t: (key: string) => string;
}> = ({ formData, handleChange, t }) => (
    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
            <Settings size={16} /> {t('order.step.mode')}
        </h3>
        <div className="grid grid-cols-2 gap-4">
            <div>
                <label className="text-sm font-medium text-gray-700">{t('order.form.deploymentType')}</label>
                <div className="relative">
                    <Server size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 z-10" />
                    <select
                        name="deploymentType"
                        value={formData.deploymentType}
                        onChange={handleChange}
                        className="w-full pl-9 pr-10 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white appearance-none"
                    >
                        <option value="SaaS">{t('order.form.deployment.saas')}</option>
                        <option value="Semi-SaaS">{t('order.form.deployment.semisaas')}</option>
                        <option value="On-Premises">{t('order.form.deployment.onprem')}</option>
                    </select>
                    <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={16} />
                </div>
            </div>
            <div>
                <label className="text-sm font-medium text-gray-700">{t('order.form.payMode')}</label>
                <div className="relative">
                    <select
                        name="payMode"
                        value={formData.payMode}
                        onChange={handleChange}
                        className="w-full px-3 py-2 pr-10 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white appearance-none"
                    >
                        <option value="Annual">{t('order.form.payMode.annual')}</option>
                        <option value="OneTime">{t('order.form.payMode.onetime')}</option>
                        <option value="Installment">{t('order.form.payMode.installment')}</option>
                    </select>
                    <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={16} />
                </div>
            </div>
            <div className="col-span-2">
                <label className="text-sm font-medium text-gray-700">{t('order.form.orderType')}</label>
                <div className="relative">
                    <Zap size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 z-10" />
                    <select
                        name="orderType"
                        value={formData.orderType || 'New'}
                        onChange={handleChange}
                        className="w-full pl-9 pr-10 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white appearance-none"
                    >
                        <option value="New">{t('order.type.new')}</option>
                        <option value="Renew">{t('order.type.renew')}</option>
                        <option value="Upgrade">{t('order.type.upgrade')}</option>
                    </select>
                    <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={16} />
                </div>
            </div>
        </div>
    </div>
);

export default OrderTabEditDrawer;
