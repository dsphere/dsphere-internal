
import React, { useEffect, useState } from 'react';
import { Order } from '../../types';
import { Zap, Cloud, Server, Database, Calendar } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { formatCurrency } from '../../utils/formatters';
import { api } from '../../services/api';
import CardListFooterPager from '../uicontrols/CardListFooterPager';

interface CustomerDetailOrdersProps {
  customerId: string;
}

const CustomerDetailOrders: React.FC<CustomerDetailOrdersProps> = ({ customerId }) => {
  const { t } = useLanguage();
  const safeT = (key: string, fallback: string) => {
    const value = t(key);
    return value === key ? fallback : value;
  };
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });

  useEffect(() => {
    setPage(1);
  }, [customerId]);

  useEffect(() => {
    const loadOrders = async () => {
      try {
        setLoading(true);
        const result = await api.getCustomerOrdersPage(customerId, page, limit);
        setOrders(result?.data || []);
        setPagination(result?.pagination || { page: 1, limit: 20, total: 0, totalPages: 1 });
      } catch (error) {
        console.error('Failed to load customer orders:', error);
        setOrders([]);
        setPagination({ page: 1, limit: 20, total: 0, totalPages: 1 });
      } finally {
        setLoading(false);
      }
    };
    loadOrders();
  }, [customerId, page, limit]);

  const getOrderTypeColor = (type?: string) => {
    switch(type) {
        case 'Renew': return 'bg-green-100 text-green-700';
        case 'Upgrade': return 'bg-blue-100 text-blue-700';
        default: return 'bg-gray-100 text-gray-700';
    }
  };

  const getOrderTypeLabel = (type?: string) => {
    const normalized = String(type || 'New').toLowerCase();
    return t(`order.type.${normalized}`) || type || t('order.type.new');
  };

  const getOrderStatus = (endDate?: string) => {
    if (!endDate) return null;
    const today = new Date().toISOString().split('T')[0];
    return endDate < today ? 'expired' : 'inService';
  };

  const getDeploymentIcon = (type: string) => {
      if (type === 'On-Premises') return <Server size={14} className="text-gray-400"/>;
      if (type === 'Semi-SaaS') return <Database size={14} className="text-purple-400"/>;
      return <Cloud size={14} className="text-blue-400"/>;
  };

  const getDeploymentLabel = (type?: string) => {
      const normalized = String(type || '').toLowerCase();
      if (normalized === 'on-premises') return t('order.form.deployment.onprem');
      if (normalized === 'semi-saas') return t('order.form.deployment.semisaas');
      return t('order.form.deployment.saas');
  };

  const getPayModeStyle = (mode: string) => {
      if (mode === 'Annual') return 'bg-purple-100 text-purple-700';
      if (mode === 'OneTime') return 'bg-orange-100 text-orange-700';
      if (mode === 'Installment') return 'bg-teal-100 text-teal-700';
      return 'bg-gray-100 text-gray-700';
  };

  const getPayModeLabel = (mode: string) => {
      if (mode === 'Annual') return t('order.form.payMode.annual');
      if (mode === 'OneTime') return t('order.form.payMode.onetime');
      if (mode === 'Installment') return t('order.form.payMode.installment');
      return mode;
  };

  if (loading) {
    return (
      <div className="bg-white border border-gray-200 p-10 text-center text-gray-500">
        {t('common.loading')}
      </div>
    );
  }

  return (
    <div className="bg-white border border-gray-200 overflow-hidden">
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="bg-gray-50 text-gray-500 text-xs uppercase tracking-wider border-b border-gray-200">
            <th className="px-6 py-4 font-medium">{t('table.project')}</th>
            <th className="px-6 py-4 font-medium">{t('table.orderType')}</th>
            <th className="px-6 py-4 font-medium">{t('table.deployment')}</th>
            <th className="px-6 py-4 font-medium">{t('table.payMode')}</th>
            <th className="px-6 py-4 font-medium">{t('table.dates')}</th>
            <th className="px-6 py-4 font-medium text-right">{t('table.payment')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {orders.map(order => {
            const status = getOrderStatus(order.endDate);
            return (
              <tr key={order.id} className="hover:bg-blue-50/20 transition-colors">
                <td className="px-6 py-4">
                  <div className="font-semibold text-gray-800 text-sm">{order.projectName}</div>
                </td>
                <td className="px-6 py-4">
                  <div className="flex items-center gap-2">
                    <Zap size={14} className="text-gray-400" />
                    <span className={`px-2 py-0.5 rounded text-xs font-medium ${getOrderTypeColor(order.orderType)}`}>
                      {getOrderTypeLabel(order.orderType)}
                    </span>
                  </div>
                </td>
                <td className="px-6 py-4">
                  <div className="flex items-center gap-1.5 text-xs text-gray-700">
                    {getDeploymentIcon(order.deploymentType)}
                    {getDeploymentLabel(order.deploymentType)}
                  </div>
                </td>
                <td className="px-6 py-4">
                  <span className={`px-2 py-1 rounded text-xs font-medium ${getPayModeStyle(order.payMode)}`}>
                    {getPayModeLabel(order.payMode)}
                  </span>
                </td>
                <td className="px-6 py-4">
                  <div className="flex flex-col gap-1 text-xs text-gray-600">
                    <div className="flex items-center gap-2">
                      <Calendar size={14} className="text-gray-400" />
                      <span>{order.startDate} - {order.endDate}</span>
                    </div>
                    {status && (
                      <span className={`w-fit px-1.5 py-0.5 rounded text-[10px] font-medium ${status === 'inService' ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-500'}`}>
                        {t(`order.status.${status}`)}
                      </span>
                    )}
                  </div>
                </td>
                <td className="px-6 py-4 text-right">
                  <div className="flex items-center justify-end gap-1 font-mono text-sm font-medium text-gray-800">
                    ¥{formatCurrency(order.receivedPayment)} / ¥{formatCurrency(order.totalPrice)}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {orders.length === 0 && (
        <div className="p-12 text-center text-gray-500">
          {t('drawer.orders.empty')}
        </div>
      )}
      {pagination.total > 0 && (
        <CardListFooterPager
          className="flex items-center justify-between px-6 py-3 border-t border-gray-200 bg-gray-50"
          totalItems={pagination.total}
          currentPage={pagination.page}
          pageSize={limit}
          leftSummary={
            <div className="text-xs text-gray-500">
              {safeT('common.page', 'Page')} {pagination.page} / {pagination.totalPages}
            </div>
          }
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setLimit(size);
            setPage(1);
          }}
          labels={{
            showing: safeT('common.showing', 'Showing'),
            to: safeT('common.to', 'to'),
            of: safeT('common.of', 'of'),
            results: safeT('common.results', 'results'),
            page: safeT('common.page', 'Page'),
            go: safeT('customerList.pagination.go', 'Go'),
          }}
        />
      )}
    </div>
  );
};

export default CustomerDetailOrders;
