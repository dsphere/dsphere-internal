
import React from 'react';
import { Order, Quote, PaymentScheduleItem } from '../../types';
import { Building2, Settings, Calendar, Clock, Receipt, CreditCard, Server, Cloud, Database, Zap, Layers, User, FileText } from 'lucide-react';
import { formatCurrency, digitToChinese } from '../../utils/formatters';

interface CustomerDir {
    id: string;
    companyName: string;
    shortName?: string;
    logo?: string;
}

interface OrderDetailReadonlyProps {
    order: Order;
    customer?: CustomerDir | null;
    quote?: Quote | null;
    t: (key: string) => string;
}

const ReadOnlyField: React.FC<{ label: string; value?: React.ReactNode }> = ({ label, value }) => (
    <div>
        <label className="text-xs font-medium text-gray-500 mb-1 block">{label}</label>
        <div className="text-sm text-gray-900">{value || '-'}</div>
    </div>
);

const getDeploymentLabel = (type: string | undefined, t: (k: string) => string) => {
    switch (type) {
        case 'SaaS': return t('order.form.deployment.saas');
        case 'Semi-SaaS': return t('order.form.deployment.semisaas');
        case 'On-Premises': return t('order.form.deployment.onprem');
        default: return type || '-';
    }
};

const getPayModeLabel = (mode: string | undefined, t: (k: string) => string) => {
    switch (mode) {
        case 'Annual': return t('order.form.payMode.annual');
        case 'OneTime': return t('order.form.payMode.onetime');
        case 'Installment': return t('order.form.payMode.installment');
        default: return mode || '-';
    }
};

const getOrderTypeLabel = (type: string | undefined, t: (k: string) => string) => {
    switch (type) {
        case 'New': return t('order.type.new');
        case 'Renew': return t('order.type.renew');
        case 'Upgrade': return t('order.type.upgrade');
        default: return type || '-';
    }
};

const getDeploymentIcon = (type?: string) => {
    if (type === 'On-Premises') return <Server size={14} className="text-gray-400 inline mr-1" />;
    if (type === 'Semi-SaaS') return <Database size={14} className="text-purple-400 inline mr-1" />;
    return <Cloud size={14} className="text-blue-400 inline mr-1" />;
};

const calculateDuration = (start?: string, end?: string): number => {
    if (!start || !end) return 0;
    const startDate = new Date(start);
    const endDate = new Date(end);
    if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) return 0;
    return Math.ceil(Math.abs(endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)) + 1;
};

const getQuoteStatusColor = (status: string) => {
    switch (status) {
        case 'Accepted': return 'text-green-600 bg-green-50 border-green-200';
        case 'Sent': return 'text-blue-600 bg-blue-50 border-blue-200';
        case 'Draft': return 'text-gray-600 bg-gray-50 border-gray-200';
        default: return 'text-gray-600 bg-gray-50 border-gray-200';
    }
};

export const ReadonlyBasicInfo: React.FC<OrderDetailReadonlyProps> = ({ order, customer, t }) => (
    <div className="space-y-6 animate-fade-in">
        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
            <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
                <Building2 size={16} /> {t('order.form.project')}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4">
                <ReadOnlyField
                    label={t('order.form.company')}
                    value={
                        customer ? (
                            <span className="flex items-center gap-2">
                                {customer.logo && (
                                    <img src={customer.logo} alt="" className="h-5 w-5 object-contain rounded" />
                                )}
                                <span>{customer.shortName || customer.companyName}</span>
                            </span>
                        ) : (order.companyName || '-')
                    }
                />
                <ReadOnlyField label={t('order.form.project')} value={order.projectName} />
            </div>
            <ReadOnlyField
                label={t('order.form.requirement')}
                value={order.requirement ? (
                    <div className="text-sm text-gray-900 whitespace-pre-wrap">{order.requirement}</div>
                ) : undefined}
            />
        </div>
    </div>
);

export const ReadonlyMode: React.FC<OrderDetailReadonlyProps> = ({ order, t }) => (
    <div className="space-y-6 animate-fade-in">
        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
            <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
                <Settings size={16} /> {t('order.step.mode') || 'Configuration'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4">
                <ReadOnlyField
                    label={t('order.form.deploymentType')}
                    value={
                        <span className="flex items-center">
                            {getDeploymentIcon(order.deploymentType)}
                            {getDeploymentLabel(order.deploymentType, t)}
                        </span>
                    }
                />
                <ReadOnlyField
                    label={t('order.form.payMode')}
                    value={getPayModeLabel(order.payMode, t)}
                />
                <ReadOnlyField
                    label={t('order.form.orderType')}
                    value={
                        <span className="flex items-center gap-1">
                            <Zap size={14} className="text-gray-400" />
                            {getOrderTypeLabel(order.orderType, t)}
                        </span>
                    }
                />
            </div>
        </div>
    </div>
);

export const ReadonlyQuotation: React.FC<OrderDetailReadonlyProps> = ({ order, quote, t }) => {
    const duration = calculateDuration(order.startDate, order.endDate);

    return (
        <div className="space-y-6 animate-fade-in">
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
                    <Calendar size={16} /> {t('table.dates')}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4">
                    <ReadOnlyField label={t('order.form.startDate')} value={order.startDate} />
                    <ReadOnlyField label={t('order.form.endDate')} value={order.endDate} />
                </div>
                <ReadOnlyField
                    label={t('order.form.days')}
                    value={
                        <span className="flex items-center gap-1.5">
                            <Clock size={14} className="text-gray-400" />
                            <span className="font-medium">{duration}</span>
                        </span>
                    }
                />
            </div>

            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
                    <Receipt size={16} /> {t('order.step.quotation')}
                </h3>

                {quote ? (
                    <div className="bg-gray-50 rounded-xl p-4 border border-gray-200 space-y-3 relative overflow-hidden">
                        <FileText className="absolute -right-4 -bottom-4 text-gray-100 transform rotate-12" size={80} />

                        <div className="flex justify-between items-start relative z-10">
                            <div>
                                <div className="flex items-center gap-2">
                                    <span className="font-bold text-gray-800 text-sm">{quote.quoteNumber}</span>
                                    <span className={`text-[10px] px-2 py-0.5 rounded-full border font-medium ${getQuoteStatusColor(quote.status)}`}>
                                        {quote.status}
                                    </span>
                                </div>
                                <p className="text-xs text-gray-500 mt-0.5 font-medium">{quote.title}</p>
                            </div>
                            {quote.recipient === 'Agent' && (
                                <span className="text-[10px] bg-purple-100 text-purple-700 px-2 py-1 rounded border border-purple-200 font-medium">
                                    {quote.agentLevel} Agent
                                </span>
                            )}
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-xs text-gray-600 relative z-10">
                            <div className="flex items-center gap-1.5">
                                <Layers size={12} className="text-gray-400" />
                                <span>{quote.items?.length || 0} {t('order.detail.items')}</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                                <User size={12} className="text-gray-400" />
                                <span>{t('order.detail.recipient')}: {quote.recipient}</span>
                            </div>
                            <div className="flex items-center gap-1.5 col-span-2">
                                <Clock size={12} className="text-gray-400" />
                                <span>{t('order.detail.validUntil')}: {quote.validUntil || t('order.detail.na')}</span>
                            </div>
                        </div>

                        {quote.items && quote.items.length > 0 && (
                            <div className="mt-3 pt-3 border-t border-gray-200 relative z-10">
                                <p className="text-[10px] font-semibold text-gray-500 mb-1.5 uppercase tracking-wider">{t('order.detail.includedFeatures')}</p>
                                <div className="space-y-1.5 max-h-32 overflow-y-auto pr-1 custom-scrollbar">
                                    {quote.items.map((item, idx) => (
                                        <div key={idx} className="flex justify-between items-start text-xs group">
                                            <span className="text-gray-700 truncate flex-1 pr-2" title={item.description}>
                                                {item.description}
                                                {item.quantity > 1 && <span className="text-blue-600 font-medium ml-1">x{item.quantity}</span>}
                                            </span>
                                            <span className="font-mono text-gray-500 whitespace-nowrap">&yen;{formatCurrency(item.amount)}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                ) : (
                    <div className="text-sm text-gray-400 italic">-</div>
                )}

                <div className="p-4 bg-blue-50/50 rounded-xl border border-blue-100 flex flex-col items-end">
                    <span className="text-sm text-gray-500 font-medium mb-1">{t('order.detail.totalOrderAmount')}</span>
                    <span className="text-2xl font-bold text-gray-800 font-mono">
                        &yen;{formatCurrency(order.totalPrice || 0)}
                    </span>
                    <span className="text-xs text-blue-600 font-medium bg-blue-50 px-2 py-0.5 rounded mt-1 border border-blue-100">
                        {digitToChinese(order.totalPrice || 0)}
                    </span>
                </div>
            </div>
        </div>
    );
};

export const ReadonlyPayment: React.FC<OrderDetailReadonlyProps> = ({ order, t }) => {
    const schedule: PaymentScheduleItem[] = order.paymentSchedule || [];
    const totalPrice = order.totalPrice || 0;
    const scheduledTotal = schedule.reduce((sum, item) => sum + item.amount, 0);
    const remaining = Math.max(0, totalPrice - scheduledTotal);

    return (
        <div className="space-y-6 animate-fade-in">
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

                <div className="border rounded-lg overflow-hidden">
                    <table className="w-full text-sm text-left">
                        <thead className="bg-gray-50 text-gray-500">
                            <tr>
                                <th className="px-3 py-2 font-medium">{t('order.schedule.date')}</th>
                                <th className="px-3 py-2 font-medium text-right">{t('order.schedule.amount')}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {schedule.map(item => (
                                <tr key={item.id}>
                                    <td className="px-3 py-2 text-gray-700">{item.date}</td>
                                    <td className="px-3 py-2 text-gray-700 text-right font-mono">&yen;{formatCurrency(item.amount)}</td>
                                </tr>
                            ))}
                            {schedule.length === 0 && (
                                <tr>
                                    <td colSpan={2} className="px-3 py-4 text-center text-gray-400 italic">
                                        {t('order.detail.noPayments')}
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
                    <CreditCard size={16} /> {t('order.form.receivedPayment')}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4">
                    <ReadOnlyField
                        label={t('order.form.receivedPayment')}
                        value={
                            <span className="text-lg font-bold text-gray-800 font-mono">
                                &yen;{formatCurrency(order.receivedPayment || 0)}
                            </span>
                        }
                    />
                    <ReadOnlyField
                        label={t('order.detail.totalOrderValue')}
                        value={
                            <span className="text-lg font-bold text-gray-800 font-mono">
                                &yen;{formatCurrency(order.totalPrice || 0)}
                            </span>
                        }
                    />
                </div>
            </div>
        </div>
    );
};
