
import React, { useState, useEffect } from 'react';
import { Order } from '../../types';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { ShoppingBag, Calendar, FileText, Zap, DollarSign, Cloud, Server, Layers, ScrollText } from 'lucide-react';

interface CustomerDrawerOrdersProps {
  customerId?: string;
}

const CustomerDrawerOrders: React.FC<CustomerDrawerOrdersProps> = ({ customerId }) => {
  const { t } = useLanguage();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (customerId) {
      loadOrders();
    }
  }, [customerId]);

  const loadOrders = async () => {
    setLoading(true);
    try {
      const customerOrders = await api.getOrders(customerId);
      setOrders(customerOrders);
    } catch (e) {
      console.error(t('customer.log.loadOrdersFailed'), e);
    } finally {
      setLoading(false);
    }
  };

  const getOrderTypeColor = (type?: string) => {
    switch(type) {
        case 'Renew': return 'bg-green-50 text-green-700 border-green-100';
        case 'Upgrade': return 'bg-blue-50 text-blue-700 border-blue-100';
        default: return 'bg-gray-50 text-gray-700 border-gray-100';
    }
  };

  const getOrderTypeLabel = (type?: string) => {
    const normalized = String(type || 'New').toLowerCase();
    return t(`order.type.${normalized}`) || type || t('order.type.new');
  };

  const getDeploymentLabel = (type?: string) => {
    const normalized = String(type || '').toLowerCase();
    if (normalized === 'on-premises') return t('order.form.deployment.onprem');
    if (normalized === 'semi-saas') return t('order.form.deployment.semisaas');
    return t('order.form.deployment.saas');
  };

  const getStatus = (endDate?: string) => {
    if (!endDate) return null;
    const today = new Date().toISOString().split('T')[0];
    return endDate < today ? 'expired' : 'inService';
  };

  if (loading) {
    return <div className="p-6 text-center text-gray-400">{t('common.loading')}</div>;
  }

  if (orders.length === 0) {
    return (
      <div className="p-10 text-center flex flex-col items-center justify-center text-gray-400">
        <ShoppingBag size={32} className="mb-2 opacity-50" />
        <p>{t('drawer.orders.empty')}</p>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-4">
      {orders.map((order) => {
        const status = getStatus(order.endDate);
        return (
        <div key={order.id} className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm hover:shadow-md transition-shadow">
          <div className="flex justify-between items-start mb-3">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <h4 className="font-bold text-gray-800">{order.projectName}</h4>
                <span className={`text-[10px] px-2 py-0.5 rounded-full border ${getOrderTypeColor(order.orderType)} uppercase font-semibold`}>
                  {getOrderTypeLabel(order.orderType)}
                </span>
              </div>
              <div className="flex items-center gap-2 text-xs text-gray-500 mb-1">
                <Calendar size={12} />
                <span>{order.startDate} - {order.endDate}</span>
                {status && (
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${status === 'inService' ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-500'}`}>
                        {t(`order.status.${status}`)}
                    </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 text-xs text-gray-700">
                    {order.deploymentType === 'On-Premises' ? <Server size={12} className="text-gray-400"/> : <Cloud size={12} className="text-blue-400"/>}
                    {getDeploymentLabel(order.deploymentType)}
              </div>
            </div>
            <div className="text-right">
              <div className="flex items-center justify-end gap-0.5 text-gray-800 font-bold font-mono">
                <span>¥{order.receivedPayment?.toLocaleString()} / ¥{order.totalPrice?.toLocaleString()}</span>
              </div>
              <div className="text-xs text-gray-500">
                {order.payMode === 'Annual' ? t('order.form.payMode.annual') : t('order.form.payMode.onetime')} • {order.userCount} {t('table.users')}
              </div>
            </div>
          </div>
          
          {(order.productFeatures && order.productFeatures.length > 0) && (
              <div className="mb-3">
                  <div className="flex items-center gap-1 text-xs text-gray-500 mb-1.5">
                      <Layers size={12} /> {t('order.form.features')}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                      {order.productFeatures.map(feature => (
                          <span key={feature} className="px-2 py-0.5 bg-indigo-50 text-indigo-700 border border-indigo-100 rounded text-[10px] font-medium">
                              {feature}
                          </span>
                      ))}
                  </div>
              </div>
          )}
          
          {(order.requirement || order.invoiceUrl || order.contractUrl) && (
            <div className="pt-3 border-t border-gray-100 flex flex-col gap-2">
              {order.requirement && (
                <p className="text-xs text-gray-600 line-clamp-2">
                  <span className="font-semibold">{t('order.form.requirement')}:</span> {order.requirement}
                </p>
              )}
              <div className="flex gap-4">
                  {order.invoiceUrl && (
                    <a 
                      href={order.invoiceUrl} 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="flex items-center gap-1 px-2 py-1 text-xs font-medium bg-white text-blue-600 border border-gray-200 rounded hover:bg-blue-50 hover:border-blue-200 transition-colors shadow-sm w-fit"
                    >
                      <FileText size={12} /> {t('drawer.orders.viewInvoice')}
                    </a>
                  )}
                  {order.contractUrl && (
                    <a 
                      href={order.contractUrl} 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="flex items-center gap-1 px-2 py-1 text-xs font-medium bg-white text-orange-700 border border-gray-200 rounded hover:bg-orange-50 hover:border-orange-200 transition-colors shadow-sm w-fit"
                    >
                      <ScrollText size={12} /> {t('order.contract.view')}
                    </a>
                  )}
              </div>
            </div>
          )}
        </div>
      )})}
    </div>
  );
};

export default CustomerDrawerOrders;
