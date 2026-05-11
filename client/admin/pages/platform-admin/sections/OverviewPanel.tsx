import React from 'react';
import { BarChart3, Building2, CheckCircle2, Loader2, Users } from 'lucide-react';
import { NumberCard } from '../NumberCard';
import { useLanguage } from '../../../i18n/useLanguage';

type Stats = {
  total_tenants: number;
  active_tenants: number;
  trial_tenants: number;
  total_users: number;
} | null;

type Props = {
  statsLoading: boolean;
  stats: Stats;
};

export default function OverviewPanel({ statsLoading, stats }: Props) {
  const { t } = useLanguage();
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      {statsLoading ? (
        <div className="col-span-full flex justify-center items-center py-16 text-gray-400">
          <Loader2 size={24} className="animate-spin" />
        </div>
      ) : (
        <>
          <NumberCard icon={<Building2 size={20} />} label={t('overview.totalTenants')} value={stats?.total_tenants || 0} />
          <NumberCard icon={<CheckCircle2 size={20} />} label={t('overview.activeTenants')} value={stats?.active_tenants || 0} />
          <NumberCard icon={<BarChart3 size={20} />} label={t('overview.trialTenants')} value={stats?.trial_tenants || 0} />
          <NumberCard icon={<Users size={20} />} label={t('overview.totalUsers')} value={stats?.total_users || 0} />
        </>
      )}
    </div>
  );
}
