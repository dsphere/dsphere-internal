
import React from 'react';
import { Customer } from '../../types';
import { Link } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { formatCurrency } from '../../utils/formatters';

interface CustomerDetailDetailsProps {
    customer: Customer;
}

const CustomerDetailDetails: React.FC<CustomerDetailDetailsProps> = ({ customer }) => {
    const { t } = useLanguage();

    return (
        <div className="bg-white p-6 rounded-xl border border-gray-200">
            <h3 className="text-gray-700 font-semibold text-sm uppercase tracking-wider mb-4">
                {t('detail.accountDetails')}
            </h3>
            <div className="space-y-3">
                <div className="flex justify-between py-2 border-b border-gray-100">
                    <span className="text-gray-600 text-sm">{t('table.status')}</span>
                    <span className={`px-2 py-0.5 rounded text-sm font-medium ${customer.status === 'New' ? 'bg-blue-100 text-blue-700' :
                        customer.status === 'Active' ? 'bg-green-100 text-green-700' :
                            customer.status === 'Prospect' ? 'bg-orange-100 text-orange-700' :
                                customer.status === 'Churned' ? 'bg-red-100 text-red-700' : 'bg-gray-100 text-gray-700'
                        }`}>
                        {t(`status.${customer.status}`)}
                    </span>
                </div>
                <div className="flex justify-between py-2 border-b border-gray-100">
                    <span className="text-gray-600 text-sm">{t('table.salesChannel')}</span>
                    <span className="text-gray-800 font-medium text-sm">
                        {customer.salesChannel === 'Agency Factor' ? t('salesChannel.agency') : t('salesChannel.direct')}
                    </span>
                </div>
                <div className="flex justify-between py-2 border-b border-gray-100">
                    <span className="text-gray-600 text-sm">{t('table.industry')}</span>
                    <span className="text-gray-800 font-medium text-sm">{customer.industry}</span>
                </div>
                <div className="flex justify-between py-2 border-b border-gray-100">
                    <span className="text-gray-600 text-sm">{t('table.revenue')}</span>
                    <span className="text-gray-800 font-medium text-sm">¥{formatCurrency(customer.annualRevenue)}</span>
                </div>
                <div className="flex justify-between py-2 border-b border-gray-100">
                    <span className="text-gray-600 text-sm">{t('drawer.profile.followingSales') || 'Following Sales'}</span>
                    <span className="text-gray-800 font-medium text-sm">{customer.followingSalesMember || '-'}</span>
                </div>
                {customer.supplierPlatform && (
                    <div className="flex justify-between py-2 border-b border-gray-100 items-center">
                        <span className="text-gray-600 text-sm">{t('drawer.profile.supplierPlatform')}</span>
                        <a
                            href={customer.supplierPlatform.startsWith('http') ? customer.supplierPlatform : `https://${customer.supplierPlatform}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-600 hover:text-blue-800 font-medium text-sm flex items-center gap-1 max-w-[200px] truncate"
                            title={customer.supplierPlatform}
                        >
                            <Link size={12} /> {customer.supplierPlatform}
                        </a>
                    </div>
                )}
                <div className="flex justify-between py-2 items-start">
                    <span className="text-gray-600 text-sm">{t('detail.tags')}</span>
                    <div className="flex flex-wrap gap-1.5 justify-end max-w-[70%]">
                        {customer.tags && Array.isArray(customer.tags) && customer.tags.length > 0 ? (
                            customer.tags.map(tag => (
                                <span key={tag} className="px-2.5 py-1 bg-gray-100 text-gray-700 rounded-full text-xs font-medium">
                                    {tag}
                                </span>
                            ))
                        ) : customer.tags && !Array.isArray(customer.tags) ? (
                            <span className="px-2.5 py-1 bg-gray-100 text-gray-700 rounded-full text-xs font-medium">
                                {typeof customer.tags === 'object' ? JSON.stringify(customer.tags) : String(customer.tags)}
                            </span>
                        ) : (
                            <span className="text-gray-400 text-sm italic">{t('detail.noTags')}</span>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default CustomerDetailDetails;
