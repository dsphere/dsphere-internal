import { useEffect, useState, useCallback } from 'react';
import { RefreshCw } from 'lucide-react';
import { deliveryCenterApi } from '../api/deliveryCenterApi';
import StatusCard from './StatusCard';
import TodoList from './TodoList';
import { useNotification } from '../../../contexts/useNotification';
import { useDeliveryCenter } from '../DeliveryCenterContext';
import { useLanguage } from '../../../contexts/useLanguage';

interface Stats {
  poc_in_progress: number;
  delivering: number;
  pending_count: number;
  completed: number;
  maintenance: number;
  license_expiring: number;
}

interface PendingItem {
  id: number;
  type: 'checklist' | 'license';
  title: string;
  customer?: string;
  dueDate?: string;
}

function formatDate(dateStr?: string): string {
  if (!dateStr) return '';
  try {
    const d = new Date(dateStr);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  } catch {
    return dateStr;
  }
}

export default function DashboardView() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [pendingItems, setPendingItems] = useState<PendingItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const { showNotification } = useNotification();
  const { selectedProductLineId } = useDeliveryCenter();
  const { t } = useLanguage();

  const loadData = useCallback(async () => {
    if (!selectedProductLineId) return;
    setLoading(true);
    try {
      const [statsData, pendingData] = await Promise.all([
        deliveryCenterApi.getDashboard(selectedProductLineId),
        deliveryCenterApi.getPendingItems(selectedProductLineId),
      ]);
      setStats(statsData || null);
      const data = pendingData || {};
      const items: PendingItem[] = [
        ...(data.pendingChecklists || []).map((c: any) => ({
          id: c.id, type: 'checklist' as const,
          title: c.title, customer: c.projects?.company_name
        })),
        ...(data.expiringLicenses || []).map((l: any) => ({
          id: l.id, type: 'license' as const,
          title: `${t('deliveryCenter.dashboard.licenseExpiring')}: ${l.contract_no || l.id}`,
          customer: l.customer_name,
          dueDate: formatDate(l.valid_until)
        })),
      ];
      setPendingItems(items);
    } catch (e) {
      console.error('Failed to load dashboard data', e);
      showNotification(t('deliveryCenter.loadFailed'), 'error');
    } finally {
      setLoading(false);
    }
  }, [selectedProductLineId, t, showNotification]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSync = async () => {
    setSyncing(true);
    try {
      await deliveryCenterApi.syncStats(selectedProductLineId);
      await loadData();
      showNotification(t('deliveryCenter.dashboard.syncSuccess'), 'success');
    } catch (e) {
      console.error('Failed to sync stats', e);
      showNotification(t('deliveryCenter.loadFailed'), 'error');
    } finally {
      setSyncing(false);
    }
  };

  if (loading) return <div className="text-gray-500">{t('deliveryCenter.loading')}</div>;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div className="text-xl font-semibold">{t('deliveryCenter.dashboard.title')}</div>
        <button
          onClick={handleSync}
          disabled={syncing}
          className="flex items-center gap-2 px-3 py-1.5 border border-gray-300 text-gray-600 rounded-lg hover:bg-gray-50 transition-colors text-sm disabled:opacity-50"
        >
          <RefreshCw size={14} className={syncing ? 'animate-spin' : ''} />
          {syncing ? t('common.saving') : t('common.refresh')}
        </button>
      </div>
      <div className="flex gap-4 mb-6 flex-wrap">
        <StatusCard title={t('deliveryCenter.dashboard.pocInProgress')} value={stats?.poc_in_progress || 0} type="info" />
        <StatusCard title={t('deliveryCenter.dashboard.delivering')} value={stats?.delivering || 0} type="info" />
        <StatusCard title={t('deliveryCenter.dashboard.pending')} value={stats?.pending_count || 0} type="warning" />
        <StatusCard title={t('deliveryCenter.dashboard.completed')} value={stats?.completed || 0} type="success" />
        <StatusCard title={t('deliveryCenter.dashboard.maintenance')} value={stats?.maintenance || 0} type="info" />
        <StatusCard title={t('deliveryCenter.dashboard.licenseExpiring')} value={stats?.license_expiring || 0} type="warning" />
      </div>
      <div className="space-y-4">
        <div className="font-semibold">{t('deliveryCenter.dashboard.customerOverview')}</div>
        <TodoList items={pendingItems.slice(0, 10)} />
      </div>
    </div>
  );
}
