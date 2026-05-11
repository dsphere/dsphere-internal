
import React, { useState, useEffect } from 'react';
import { Order } from '../../types';
import { Save, Building2, Banknote, Calculator, BarChart3, WalletCards } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { formatCurrency, digitToChinese } from '../../utils/formatters';
import StandardDrawer from '../uicontrols/StandardDrawer';

interface PaymentCollectionDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    order: Partial<Order>;
    onSave: (order: Partial<Order>) => Promise<void>;
    defaultPaymentAmount?: number;
}

const PaymentCollectionDrawer: React.FC<PaymentCollectionDrawerProps> = ({
    isOpen,
    onClose,
    order,
    onSave,
    defaultPaymentAmount = 0
}) => {
    const { t } = useLanguage();
    const tt = (key: string, fallback: string) => {
        const translated = t(key);
        return translated && translated !== key ? translated : fallback;
    };
    const cardClass = 'bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4';
    const cardTitleClass = 'text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2';
    const cardTitleIconClass = 'w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0';
    const [baseReceived, setBaseReceived] = useState<number>(0);
    const [currentPayment, setCurrentPayment] = useState<number>(0);
    const [isSaving, setIsSaving] = useState(false);
    const [isEntryMode, setIsEntryMode] = useState(false);

    useEffect(() => {
        if (isOpen && order) {
            setBaseReceived(order.receivedPayment || 0);
            setCurrentPayment(defaultPaymentAmount);
            setIsEntryMode(false); // Reset to summary view
        }
    }, [isOpen, order, defaultPaymentAmount]);

    // Calculate new total
    const totalReceived = baseReceived + currentPayment;
    const total = order.totalPrice || 0;
    // Calculate potential outstanding (careful not to go negative in display if overpayment allowed)
    const outstanding = total - totalReceived;
    const percentagePaid = total > 0 ? (totalReceived / total) * 100 : 0;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsSaving(true);
        try {
            await onSave({ ...order, receivedPayment: totalReceived });
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={onClose}
            title={t('payment.drawer.title')}
            headerIcon={<Banknote size={24} />}
            widthClass="w-full md:w-[750px]"
            footer={
                <div className="flex justify-end gap-3 w-full">
                    {isEntryMode ? (
                        <>
                            <button
                                onClick={() => setIsEntryMode(false)}
                                className="px-6 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-100 transition-colors font-medium"
                            >
                                {t('common.cancel')}
                            </button>
                            <button
                                type="submit"
                                form="payment-form"
                                disabled={isSaving}
                                className="flex items-center gap-2 px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium shadow-sm disabled:opacity-70"
                            >
                                {isSaving ? <span className="animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent" /> : <Save size={18} />}
                                {t('payment.drawer.save')}
                            </button>
                        </>
                    ) : (
                        <button
                            onClick={onClose}
                            className="px-6 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-100 transition-colors font-medium"
                        >
                            {t('common.close')}
                        </button>
                    )}
                </div>
            }
        >
            <form id="payment-form" onSubmit={handleSubmit} className="space-y-6">
                <div className={cardClass}>
                    <h3 className={cardTitleClass}>
                        <span className={cardTitleIconClass}>
                            <Building2 size={14} />
                        </span>
                        <span>{tt('payment.drawer.summaryTitle', 'Order Summary')}</span>
                    </h3>
                    <div className="flex items-start justify-between">
                        <div>
                            <p className="text-xs text-gray-500 uppercase tracking-wider">{t('payment.drawer.company')}</p>
                            <h3 className="text-lg font-bold text-gray-800">{order.companyName}</h3>
                        </div>
                    </div>
                    <div>
                        <p className="text-xs text-gray-500 uppercase tracking-wider">{t('payment.drawer.project')}</p>
                        <p className="text-gray-700 font-medium">{order.projectName}</p>
                    </div>
                    <div className="pt-2 border-t border-gray-100 grid grid-cols-2 gap-4">
                        <div>
                            <p className="text-xs text-gray-500">{t('payment.drawer.total')}</p>
                            <p className="text-xl font-mono font-bold text-gray-800">¥{formatCurrency(total)}</p>
                        </div>
                        <div className="text-right">
                            <p className="text-xs text-gray-500">{t('payment.drawer.outstanding')} (New)</p>
                            <p className={`text-xl font-mono font-bold ${outstanding > 0 ? 'text-red-600' : 'text-green-600'}`}>
                                ¥{formatCurrency(Math.max(0, outstanding))}
                            </p>
                        </div>
                    </div>
                </div>

                <div className={cardClass}>
                    <h3 className={cardTitleClass}>
                        <span className={cardTitleIconClass}>
                            <BarChart3 size={14} />
                        </span>
                        <span>{tt('payment.drawer.progressTitle', tt('payment.drawer.progress', 'Progress'))}</span>
                    </h3>
                    <div className="flex justify-between text-sm mb-1">
                        <span className="text-gray-600">{t('payment.drawer.progress')}</span>
                        <span className="font-bold text-blue-600">{percentagePaid.toFixed(1)}%</span>
                    </div>
                    <div className="w-full h-3 bg-gray-100 rounded-full overflow-hidden">
                        <div
                            className={`h-full transition-all duration-500 ${percentagePaid >= 100 ? 'bg-green-500' : percentagePaid > 50 ? 'bg-yellow-500' : 'bg-red-500'}`}
                            style={{ width: `${Math.min(percentagePaid, 100)}%` }}
                        />
                    </div>
                </div>

                {isEntryMode ? (
                    <div className={`${cardClass} animate-fade-in`}>
                        <h3 className={cardTitleClass}>
                            <span className={cardTitleIconClass}>
                                <WalletCards size={14} />
                            </span>
                            <span>{tt('payment.drawer.entryTitle', 'Add New Transaction')}</span>
                        </h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-end">
                            <div className="space-y-2">
                                <label className="block text-sm font-medium text-gray-700">Current Payment Amount</label>
                                <div className="relative">
                                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-500 font-bold text-lg">¥</span>
                                    <input
                                        type="number"
                                        required
                                        min="0"
                                        step="0.01"
                                        value={currentPayment}
                                        onChange={(e) => setCurrentPayment(parseFloat(e.target.value) || 0)}
                                        className="w-full pl-10 pr-4 py-3 text-2xl font-mono font-bold text-gray-900 border border-gray-300 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none transition-all shadow-inner bg-blue-50/30"
                                    />
                                </div>
                                <div className="text-right text-xs text-gray-500">
                                    {digitToChinese(currentPayment)}
                                </div>
                            </div>
                            <div className="bg-gray-50 p-4 rounded-lg border border-gray-200">
                                <div className="flex justify-between items-center text-sm text-gray-500 mb-2">
                                    <span>Previously Received</span>
                                    <span className="font-mono">¥{formatCurrency(baseReceived)}</span>
                                </div>
                                <div className="flex justify-between items-center text-sm text-blue-600 mb-2 font-medium">
                                    <span>+ Current Payment</span>
                                    <span className="font-mono">+ ¥{formatCurrency(currentPayment)}</span>
                                </div>
                                <div className="h-px bg-gray-300 my-2" />
                                <div className="flex justify-between items-center text-base font-bold text-gray-900">
                                    <span>Total Received</span>
                                    <span className="font-mono text-lg">¥{formatCurrency(totalReceived)}</span>
                                </div>
                            </div>
                        </div>
                    </div>
                ) : (
                    <div className="text-center py-8">
                        <button
                            type="button"
                            onClick={() => setIsEntryMode(true)}
                            className="inline-flex items-center gap-2 px-6 py-3 bg-blue-600 text-white rounded-xl shadow-md hover:bg-blue-700 transition-colors font-medium text-lg"
                        >
                            <Calculator size={20} /> Update Payment Record
                        </button>
                        <p className="text-sm text-gray-500 mt-2">Click to record a new transaction</p>
                    </div>
                )}
            </form>
        </StandardDrawer>
    );
};

export default PaymentCollectionDrawer;
