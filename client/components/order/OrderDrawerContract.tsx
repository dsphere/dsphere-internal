
import React from 'react';
import { Order, Quote } from '../../types';
import { Calendar, Clock, Receipt, CheckCircle2, AlertCircle, Layers, User, FileText } from 'lucide-react';
import DatePicker from '../uicontrols/DatePicker';
import { formatCurrency, digitToChinese } from '../../utils/formatters';
import StandardCombox from '../uicontrols/StandardCombox';

interface OrderDrawerContractProps {
    formData: Partial<Order>;
    setFormData: React.Dispatch<React.SetStateAction<Partial<Order>>>;
    handleChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => void;
    calculateDuration: (start?: string, end?: string) => number;
    readOnly?: boolean;
    quotes: Quote[];
    t: (key: string) => string;
}

const OrderDrawerContract: React.FC<OrderDrawerContractProps> = ({
    formData,
    setFormData,
    handleChange,
    calculateDuration,
    readOnly,
    quotes,
    t
}) => {
    const isDisabled = readOnly;

    // Helper to adapt DatePicker string change to Event format expected by parent
    const handleDateChange = (name: string, value: string) => {
        handleChange({
            target: { name, value }
        } as React.ChangeEvent<HTMLInputElement>);
    };

    const handleQuoteChange = (quoteId: string) => {
        const quote = quotes.find(q => q.id === quoteId);

        if (quote) {
            setFormData(prev => ({
                ...prev,
                totalPrice: quote.totalAmount,
                quoteId: quoteId,
                // Auto-fill dates if not set? Maybe not, order dates might differ from quote validity.
            }));
        }
    };

    const duration = calculateDuration(formData.startDate, formData.endDate);

    // Filter quotes for the current customer
    const customerQuotes = quotes.filter(q => q.customerId === formData.customerId);
    const quoteOptions = customerQuotes.map((q) => ({
        value: q.id,
        label: q.title || q.quoteNumber,
        description: `${q.quoteNumber} (¥${formatCurrency(q.totalAmount)})`
    }));

    // Find selected quote: prioritize ID, fallback to price matching
    let selectedQuote = quotes.find(q => q.id === formData.quoteId);
    if (!selectedQuote && formData.totalPrice) {
        selectedQuote = customerQuotes.find(q => q.totalAmount === formData.totalPrice);
    }

    const getStatusColor = (status: string) => {
        switch (status) {
            case 'Accepted': return 'text-green-600 bg-green-50 border-green-200';
            case 'Sent': return 'text-blue-600 bg-blue-50 border-blue-200';
            case 'Draft': return 'text-gray-600 bg-gray-50 border-gray-200';
            default: return 'text-gray-600 bg-gray-50 border-gray-200';
        }
    };

    return (
        <div className="space-y-6 animate-fade-in">

            {/* Dates Duration */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
                    <Calendar size={16} /> {t('table.dates')}
                </h3>
                <div className="grid grid-cols-2 gap-4">
                    <div>
                        <DatePicker
                            label={t('order.form.startDate')}
                            value={formData.startDate || ''}
                            onChange={(val) => handleDateChange('startDate', val)}
                            disabled={isDisabled}
                        />
                    </div>
                    <div>
                        <DatePicker
                            label={t('order.form.endDate')}
                            value={formData.endDate || ''}
                            onChange={(val) => handleDateChange('endDate', val)}
                            disabled={isDisabled}
                        />
                    </div>

                    {/* Auto-calculated Days */}
                    <div className="col-span-2">
                        <label className="text-sm font-medium text-gray-700">{t('order.form.days')}</label>
                        <div className="relative">
                            <Clock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                            <input
                                disabled
                                value={duration}
                                className="w-full pl-9 pr-3 py-2 border border-gray-200 bg-gray-50 text-gray-600 rounded-lg outline-none cursor-not-allowed font-medium"
                            />
                        </div>
                    </div>
                </div>
            </div>

            {/* Quote Selection & Financials */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
                    <Receipt size={16} /> {t('order.contract.quoteSelection')}
                </h3>

                <div className="space-y-4">
                    <div>
                        <label className="text-sm font-medium text-gray-700 mb-1.5 block">{t('order.contract.selectQuote')}</label>
                        <StandardCombox
                            options={quoteOptions}
                            value={selectedQuote?.id || ''}
                            onChange={(value) => handleQuoteChange(String(value || ''))}
                            disabled={isDisabled || customerQuotes.length === 0}
                            placeholder={t('order.contract.selectQuotePlaceholder')}
                            searchPlaceholder={t('order.contract.selectQuotePlaceholder')}
                        />
                        {customerQuotes.length === 0 && (
                            <p className="text-xs text-orange-500 mt-1">{t('order.contract.noQuotesForCustomer')}</p>
                        )}
                    </div>

                    {/* Selected Quote Details Summary */}
                    {selectedQuote && (
                        <div className="bg-gray-50 rounded-xl p-4 border border-gray-200 space-y-3 relative overflow-hidden">
                            {/* Decorative background icon */}
                            <FileText className="absolute -right-4 -bottom-4 text-gray-100 transform rotate-12" size={80} />

                            <div className="flex justify-between items-start relative z-10">
                                <div>
                                    <div className="flex items-center gap-2">
                                        <span className="font-bold text-gray-800 text-sm">{selectedQuote.quoteNumber}</span>
                                        <span className={`text-[10px] px-2 py-0.5 rounded-full border font-medium ${getStatusColor(selectedQuote.status)}`}>
                                            {selectedQuote.status}
                                        </span>
                                    </div>
                                    <p className="text-xs text-gray-500 mt-0.5 font-medium">{selectedQuote.title}</p>
                                </div>
                                {selectedQuote.recipient === 'Agent' && (
                                    <span className="text-[10px] bg-purple-100 text-purple-700 px-2 py-1 rounded border border-purple-200 font-medium">
                                        {selectedQuote.agentLevel} Agent
                                    </span>
                                )}
                            </div>

                            <div className="grid grid-cols-2 gap-2 text-xs text-gray-600 relative z-10">
                                <div className="flex items-center gap-1.5">
                                    <Layers size={12} className="text-gray-400" />
                                    <span>{selectedQuote.items?.length || 0} {t('order.contract.items')}</span>
                                </div>
                                <div className="flex items-center gap-1.5">
                                    <User size={12} className="text-gray-400" />
                                    <span>
                                        {t('order.contract.toRecipient').replace('{recipient}', String(selectedQuote.recipient || ''))}
                                    </span>
                                </div>
                                <div className="flex items-center gap-1.5 col-span-2">
                                    <Clock size={12} className="text-gray-400" />
                                    <span>
                                        {t('order.contract.validUntil').replace('{date}', String(selectedQuote.validUntil || t('order.detail.na')))}
                                    </span>
                                </div>
                            </div>

                            {/* Expanded Items List */}
                            {selectedQuote.items && selectedQuote.items.length > 0 && (
                                <div className="mt-3 pt-3 border-t border-gray-200 relative z-10">
                                    <p className="text-[10px] font-semibold text-gray-500 mb-1.5 uppercase tracking-wider">{t('order.contract.includedFeatures')}</p>
                                    <div className="space-y-1.5 max-h-32 overflow-y-auto pr-1 custom-scrollbar">
                                        {selectedQuote.items.map((item, idx) => (
                                            <div key={idx} className="flex justify-between items-start text-xs group">
                                                <span className="text-gray-700 truncate flex-1 pr-2" title={item.description}>
                                                    {item.description}
                                                    {item.quantity > 1 && <span className="text-blue-600 font-medium ml-1">x{item.quantity}</span>}
                                                </span>
                                                <span className="font-mono text-gray-500 whitespace-nowrap">¥{formatCurrency(item.amount)}</span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    <div className="p-4 bg-blue-50/50 rounded-xl border border-blue-100 flex flex-col items-end">
                        <span className="text-sm text-gray-500 font-medium mb-1">{t('order.contract.totalOrderAmount')}</span>
                        <span className="text-2xl font-bold text-gray-800 font-mono">
                            ¥{formatCurrency(formData.totalPrice || 0)}
                        </span>
                        <span className="text-xs text-blue-600 font-medium bg-blue-50 px-2 py-0.5 rounded mt-1 border border-blue-100">
                            {digitToChinese(formData.totalPrice || 0)}
                        </span>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default OrderDrawerContract;
