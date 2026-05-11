
import React, { useState } from 'react';
import { Order, PaymentScheduleItem } from '../../types';
import { Plus, Calendar, Trash2 } from 'lucide-react';
import { formatCurrency } from '../../utils/formatters';
import DatePicker from '../uicontrols/DatePicker';
import PriceInput from '../uicontrols/PriceInput';
import { useDialog } from '../../hooks/useDialog';
import ConfirmDialog from '../uicontrols/ConfirmDialog';

interface OrderDrawerInvoiceProps {
    formData: Partial<Order>;
    handleChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
    handleScheduleUpdate: (schedule: PaymentScheduleItem[]) => void;
    readOnly?: boolean;
    t: (key: string) => string;
}

const OrderDrawerInvoice: React.FC<OrderDrawerInvoiceProps> = ({
    formData,
    handleChange,
    handleScheduleUpdate,
    readOnly,
    t
}) => {
    const { dialogConfig, showWarning, closeDialog } = useDialog();
    const [newDate, setNewDate] = useState('');
    const [newAmount, setNewAmount] = useState<string>('');

    const schedule = formData.paymentSchedule || [];
    const totalPrice = formData.totalPrice || 0;
    const scheduledTotal = schedule.reduce((sum, item) => sum + item.amount, 0);
    const remaining = Math.max(0, totalPrice - scheduledTotal);

    const handleAddSchedule = () => {
        const amountVal = parseFloat(newAmount);
        if (!newDate || !amountVal || amountVal <= 0) return;

        if (amountVal > remaining) {
            showWarning(`Amount exceeds remaining balance of ¥${formatCurrency(remaining)}`);
            return;
        }

        const newItem: PaymentScheduleItem = {
            id: Date.now().toString(),
            date: newDate,
            amount: amountVal,
            status: 'Pending'
        };

        handleScheduleUpdate([...schedule, newItem]);
        setNewDate('');
        setNewAmount('');
    };

    const handleRemoveSchedule = (id: string) => {
        handleScheduleUpdate(schedule.filter(item => item.id !== id));
    };

    return (
        <div className="space-y-6 animate-fade-in">

            {/* Payment Schedule Section */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                <div className="flex justify-between items-center">
                    <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                        <Calendar size={16} /> {t('order.schedule.title')}
                    </h3>
                    <div className="text-xs text-gray-500">
                        <span className={remaining === 0 ? 'text-green-600 font-bold' : ''}>
                            {remaining === 0 ? t('order.schedule.complete') : `${t('order.schedule.remaining')}: ¥${formatCurrency(remaining)}`}
                        </span>
                    </div>
                </div>

                {/* Schedule Table */}
                <div className="border rounded-lg overflow-hidden">
                    <table className="w-full text-sm text-left">
                        <thead className="bg-gray-50 text-gray-500">
                            <tr>
                                <th className="px-3 py-2 font-medium">{t('order.schedule.date')}</th>
                                <th className="px-3 py-2 font-medium text-right">{t('order.schedule.amount')}</th>
                                {!readOnly && <th className="w-10"></th>}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {schedule.map(item => (
                                <tr key={item.id}>
                                    <td className="px-3 py-2 text-gray-700">{item.date}</td>
                                    <td className="px-3 py-2 text-gray-700 text-right font-mono">¥{formatCurrency(item.amount)}</td>
                                    {!readOnly && (
                                        <td className="px-3 py-2 text-center">
                                            <button
                                                type="button"
                                                onClick={() => handleRemoveSchedule(item.id)}
                                                className="text-gray-400 hover:text-red-500 transition-colors"
                                            >
                                                <Trash2 size={14} />
                                            </button>
                                        </td>
                                    )}
                                </tr>
                            ))}
                            {schedule.length === 0 && (
                                <tr>
                                    <td colSpan={readOnly ? 2 : 3} className="px-3 py-4 text-center text-gray-400 italic">
                                        {t('order.invoice.noPaymentsScheduled')}
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>

                {/* Add New Schedule Input */}
                {remaining > 0 && !readOnly && (
                    <div className="flex gap-4 items-end">
                        <div className="flex-1">
                            <DatePicker
                                label={t('order.schedule.date')}
                                value={newDate}
                                onChange={setNewDate}
                                placeholder={t('order.invoice.selectDate')}
                            />
                        </div>
                        <div className="flex-1">
                            <PriceInput
                                label={t('order.schedule.amount')}
                                value={newAmount}
                                onChange={(e) => setNewAmount(e.target.value)}
                                placeholder={remaining.toFixed(2)}
                                showChinese={false}
                            />
                        </div>
                        <button
                            type="button"
                            onClick={handleAddSchedule}
                            className="px-4 py-2.5 bg-blue-50 text-blue-600 border border-blue-200 rounded-xl text-sm hover:bg-blue-100 transition-colors mb-[1px] flex items-center justify-center h-[46px]"
                        >
                            <Plus size={20} />
                        </button>
                    </div>
                )}
            </div>

            {/* Received Payment */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
                    {t('order.form.receivedPayment')}
                </h3>
                <div>
                    <PriceInput
                        label={t('order.form.receivedPayment')}
                        name="receivedPayment"
                        value={formData.receivedPayment}
                        onChange={handleChange}
                        showChinese={true}
                        readOnly={readOnly}
                    />
                    <div className="mt-2 text-xs text-gray-500 text-right">
                        {t('order.invoice.totalOrderValue')} <span className="font-semibold text-gray-800">¥{formatCurrency(formData.totalPrice || 0)}</span>
                    </div>
                </div>
            </div>

            {/* Validation Dialog */}
            <ConfirmDialog {...dialogConfig} onCancel={closeDialog} />
        </div>
    );
};

export default OrderDrawerInvoice;
