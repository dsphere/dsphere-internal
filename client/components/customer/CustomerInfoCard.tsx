
import React from 'react';
import { Customer } from '../../types';
import { Link } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { formatCurrency } from '../../utils/formatters';

interface CustomerInfoCardProps {
  customer: Customer;
}

const CustomerInfoCard: React.FC<CustomerInfoCardProps> = ({ customer }) => {
  const { t } = useLanguage();

  return (
    <div className="space-y-6">
      <div className="bg-white p-6 rounded-xl shadow-md">
        <h3 className="text-gray-500 font-medium uppercase text-xs tracking-wider mb-4">{t('detail.accountDetails')}</h3>
        <div className="space-y-4">
          <div className="flex justify-between py-2 border-b border-gray-100">
            <span className="text-gray-600">{t('table.status')}</span>
            <span className={`px-2 py-0.5 rounded text-sm font-medium ${customer.status === 'New' ? 'bg-blue-100 text-blue-700' :
                customer.status === 'Active' ? 'bg-green-100 text-green-700' :
                  customer.status === 'Prospect' ? 'bg-orange-100 text-orange-700' :
                    customer.status === 'Churned' ? 'bg-red-100 text-red-700' : 'bg-gray-100 text-gray-700'
              }`}>
              {t(`status.${customer.status}`)}
            </span>
          </div>
          <div className="flex justify-between py-2 border-b border-gray-100">
            <span className="text-gray-600">{t('table.salesChannel')}</span>
            <span className="text-gray-800 font-medium">
              {customer.salesChannel === 'Agency Factor' ? t('salesChannel.agency') : t('salesChannel.direct')}
            </span>
          </div>
          <div className="flex justify-between py-2 border-b border-gray-100">
            <span className="text-gray-600">{t('table.industry')}</span>
            <span className="text-gray-800 font-medium">{customer.industry}</span>
          </div>
          <div className="flex justify-between py-2 border-b border-gray-100">
            <span className="text-gray-600">{t('table.revenue')}</span>
            <span className="text-gray-800 font-medium">¥{formatCurrency(customer.annualRevenue)}</span>
          </div>
          <div className="flex justify-between py-2 border-b border-gray-100">
            <span className="text-gray-600">{t('drawer.profile.followingSales') || 'Following Sales'}</span>
            <span className="text-gray-800 font-medium">{customer.followingSalesMember || '-'}</span>
          </div>
          {customer.supplierPlatform && (
            <div className="flex justify-between py-2 border-b border-gray-100 items-center">
              <span className="text-gray-600 text-sm">{t('drawer.profile.supplierPlatform')}</span>
              <a
                href={customer.supplierPlatform.startsWith('http') ? customer.supplierPlatform : `https://${customer.supplierPlatform}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-600 hover:text-blue-800 font-medium text-sm flex items-center gap-1 max-w-[150px] truncate"
                title={customer.supplierPlatform}
              >
                <Link size={12} /> {customer.supplierPlatform}
              </a>
            </div>
          )}
        </div>

        <div className="mt-6">
          <h3 className="text-gray-500 font-medium uppercase text-xs tracking-wider mb-3">{t('detail.tags')}</h3>
          <div className="flex flex-wrap gap-2">
            {customer.tags && Array.isArray(customer.tags) && customer.tags.map(tag => (
              <span key={tag} className="px-3 py-1 bg-gray-100 text-gray-600 rounded-full text-xs font-medium">
                {tag}
              </span>
            ))}
            {customer.tags && !Array.isArray(customer.tags) && (
              <span className="px-3 py-1 bg-gray-100 text-gray-600 rounded-full text-xs font-medium">
                {typeof customer.tags === 'object' ? JSON.stringify(customer.tags) : String(customer.tags)}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default CustomerInfoCard;
