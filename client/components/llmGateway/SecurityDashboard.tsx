import React, { useCallback, useEffect, useState } from 'react';
import { TrendingUp, TrendingDown, AlertTriangle, Shield, Activity, Users } from 'lucide-react';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';

interface DashboardStats {
  overview: {
    totalEvents: number;
    totalEventsChange: number;
    blockedCount: number;
    blockedCountChange: number;
    highRiskCount: number;
    highRiskCountChange: number;
    activePolicies: number;
  };
  byType: Array<{ type: string; count: number; percentage: number }>;
  bySeverity: Array<{ severity: string; count: number }>;
  bySource: Array<{ source: string; count: number }>;
  trend: Array<{ date: string; count: number; blocked: number }>;
  topPolicies: Array<{ id: number; name: string; count: number }>;
  topUsers: Array<{ userId: string; userName: string; avatarUrl?: string; count: number }>;
  recentHighRisk: Array<{
    id: number;
    event_type: string;
    severity: string;
    action_taken: string;
    sample_text?: string;
    user_name?: string;
    created_at: string;
  }>;
}

const SecurityDashboard: React.FC = () => {
  const { t } = useLanguage();
  const { showApiError } = useNotification();
  const [loading, setLoading] = useState(false);
  const [period, setPeriod] = useState<'7d' | '30d' | '90d'>('7d');
  const [stats, setStats] = useState<DashboardStats | null>(null);

  const tr = useCallback((key: string, fallback: string) => {
    const value = t(key);
    return value && value !== key ? value : fallback;
  }, [t]);

  const loadStats = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getSecurityDashboardStats(period);
      setStats(data);
    } catch (error) {
      showApiError(error, tr('dlp.dashboard.error.load', 'Failed to load dashboard'));
      setStats({
        overview: {
          totalEvents: 0,
          totalEventsChange: 0,
          blockedCount: 0,
          blockedCountChange: 0,
          highRiskCount: 0,
          highRiskCountChange: 0,
          activePolicies: 0,
        },
        byType: [],
        bySeverity: [],
        bySource: [],
        trend: [],
        topPolicies: [],
        topUsers: [],
        recentHighRisk: [],
      });
    } finally {
      setLoading(false);
    }
  }, [period, showApiError, tr]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  const formatChange = (change: number) => {
    if (change === 0) return null;
    const isPositive = change > 0;
    return (
      <span className={`flex items-center text-xs ${isPositive ? 'text-red-600' : 'text-green-600'}`}>
        {isPositive ? <TrendingUp size={12} className="mr-0.5" /> : <TrendingDown size={12} className="mr-0.5" />}
        {isPositive ? '+' : ''}{change.toFixed(1)}%
      </span>
    );
  };

  const severityColors: Record<string, string> = {
    HIGH: 'bg-red-500',
    MEDIUM: 'bg-orange-400',
    LOW: 'bg-yellow-400',
  };

  const sourceColors: Record<string, string> = {
    dlp: 'bg-blue-500',
    realtime: 'bg-indigo-500',
    ueba: 'bg-purple-500',
  };

  if (loading && !stats) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600" />
      </div>
    );
  }

  return (
    <div className="space-y-6 p-4">
      {/* Period Selector */}
      <div className="flex justify-between items-center">
        <h2 className="text-lg font-semibold text-gray-900">{tr('dlp.dashboard.title', 'Security Overview')}</h2>
        <select
          value={period}
          onChange={(e) => setPeriod(e.target.value as '7d' | '30d' | '90d')}
          className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm bg-white"
        >
          <option value="7d">{tr('dlp.dashboard.period.7d', 'Last 7 days')}</option>
          <option value="30d">{tr('dlp.dashboard.period.30d', 'Last 30 days')}</option>
          <option value="90d">{tr('dlp.dashboard.period.90d', 'Last 90 days')}</option>
        </select>
      </div>

      {/* Overview Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-indigo-100 rounded-lg">
              <Activity size={20} className="text-indigo-600" />
            </div>
            <div>
              <p className="text-sm text-gray-500">{tr('dlp.dashboard.totalEvents', 'Total Events')}</p>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-bold text-gray-900">{stats?.overview.totalEvents.toLocaleString() || 0}</span>
                {formatChange(stats?.overview.totalEventsChange || 0)}
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-red-100 rounded-lg">
              <Shield size={20} className="text-red-600" />
            </div>
            <div>
              <p className="text-sm text-gray-500">{tr('dlp.dashboard.blocked', 'Blocked')}</p>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-bold text-gray-900">{stats?.overview.blockedCount.toLocaleString() || 0}</span>
                {formatChange(stats?.overview.blockedCountChange || 0)}
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-orange-100 rounded-lg">
              <AlertTriangle size={20} className="text-orange-600" />
            </div>
            <div>
              <p className="text-sm text-gray-500">{tr('dlp.dashboard.highRisk', 'High Risk')}</p>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-bold text-gray-900">{stats?.overview.highRiskCount.toLocaleString() || 0}</span>
                {formatChange(stats?.overview.highRiskCountChange || 0)}
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-green-100 rounded-lg">
              <Users size={20} className="text-green-600" />
            </div>
            <div>
              <p className="text-sm text-gray-500">{tr('dlp.dashboard.activePolicies', 'Active Policies')}</p>
              <span className="text-2xl font-bold text-gray-900">{stats?.overview.activePolicies || 0}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Severity Breakdown */}
        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
          <h3 className="text-sm font-semibold text-gray-700 mb-4">{tr('dlp.dashboard.chart.bySeverity', 'Severity Breakdown')}</h3>
          <div className="space-y-3">
            {(stats?.bySeverity || []).map((item) => {
              const total = stats?.bySeverity?.reduce((acc, cur) => acc + cur.count, 0) || 1;
              const percentage = (item.count / total) * 100;
              return (
                <div key={item.severity} className="space-y-1">
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-600">{item.severity}</span>
                    <span className="text-gray-900 font-medium">{item.count}</span>
                  </div>
                  <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full ${severityColors[item.severity] || 'bg-gray-400'} rounded-full transition-all`}
                      style={{ width: `${percentage}%` }}
                    />
                  </div>
                </div>
              );
            })}
            {(!stats?.bySeverity || stats.bySeverity.length === 0) && (
              <p className="text-sm text-gray-500 text-center py-4">{tr('dlp.dashboard.noData', 'No data available')}</p>
            )}
          </div>
        </div>

        {/* Events by Source */}
        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
          <h3 className="text-sm font-semibold text-gray-700 mb-4">{tr('dlp.dashboard.chart.bySource', 'Events by Source')}</h3>
          <div className="space-y-3">
            {(stats?.bySource || []).map((item) => {
              const total = stats?.bySource?.reduce((acc, cur) => acc + cur.count, 0) || 1;
              const percentage = (item.count / total) * 100;
              const sourceLabels: Record<string, string> = {
                dlp: tr('dlp.dashboard.source.dlp', 'DLP Detection'),
                realtime: tr('dlp.dashboard.source.realtime', 'Real-time Protection'),
                ueba: tr('dlp.dashboard.source.ueba', 'Behavior Analytics'),
              };
              return (
                <div key={item.source} className="space-y-1">
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-600">{sourceLabels[item.source] || item.source}</span>
                    <span className="text-gray-900 font-medium">{item.count}</span>
                  </div>
                  <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full ${sourceColors[item.source] || 'bg-gray-400'} rounded-full transition-all`}
                      style={{ width: `${percentage}%` }}
                    />
                  </div>
                </div>
              );
            })}
            {(!stats?.bySource || stats.bySource.length === 0) && (
              <p className="text-sm text-gray-500 text-center py-4">{tr('dlp.dashboard.noData', 'No data available')}</p>
            )}
          </div>
        </div>
      </div>

      {/* Tables Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Top Triggered Policies */}
        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
          <h3 className="text-sm font-semibold text-gray-700 mb-4">{tr('dlp.dashboard.topPolicies', 'Top Triggered Policies')}</h3>
          <div className="space-y-2">
            {(stats?.topPolicies || []).slice(0, 5).map((policy, idx) => (
              <div key={policy.id} className="flex items-center justify-between py-2 border-b border-gray-100 last:border-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-gray-400 w-4">{idx + 1}.</span>
                  <span className="text-sm text-gray-700">{policy.name}</span>
                </div>
                <span className="text-sm font-medium text-gray-900">{policy.count}</span>
              </div>
            ))}
            {(!stats?.topPolicies || stats.topPolicies.length === 0) && (
              <p className="text-sm text-gray-500 text-center py-4">{tr('dlp.dashboard.noData', 'No data available')}</p>
            )}
          </div>
        </div>

        {/* Top Users with Events */}
        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
          <h3 className="text-sm font-semibold text-gray-700 mb-4">{tr('dlp.dashboard.topUsers', 'Top Users with Events')}</h3>
          <div className="space-y-2">
            {(stats?.topUsers || []).slice(0, 5).map((user, idx) => (
              <div key={user.userId} className="flex items-center justify-between py-2 border-b border-gray-100 last:border-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-gray-400 w-4">{idx + 1}.</span>
                  <span className="text-sm text-gray-700">{user.userName || user.userId}</span>
                </div>
                <span className="text-sm font-medium text-gray-900">{user.count} {tr('dlp.dashboard.events', 'events')}</span>
              </div>
            ))}
            {(!stats?.topUsers || stats.topUsers.length === 0) && (
              <p className="text-sm text-gray-500 text-center py-4">{tr('dlp.dashboard.noData', 'No data available')}</p>
            )}
          </div>
        </div>
      </div>

      {/* Recent High-Risk Events */}
      <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
        <h3 className="text-sm font-semibold text-gray-700 mb-4">{tr('dlp.dashboard.recentHighRisk', 'Recent High-Risk Events')}</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200">
                <th className="text-left py-2 px-3 text-gray-500 font-medium">{tr('dlp.securityEvents.col.time', 'Time')}</th>
                <th className="text-left py-2 px-3 text-gray-500 font-medium">{tr('dlp.securityEvents.col.eventType', 'Event Type')}</th>
                <th className="text-left py-2 px-3 text-gray-500 font-medium">{tr('dlp.securityEvents.col.user', 'User')}</th>
                <th className="text-left py-2 px-3 text-gray-500 font-medium">{tr('dlp.securityEvents.col.action', 'Action')}</th>
                <th className="text-left py-2 px-3 text-gray-500 font-medium">{tr('dlp.securityEvents.col.details', 'Details')}</th>
              </tr>
            </thead>
            <tbody>
              {(stats?.recentHighRisk || []).slice(0, 5).map((event) => (
                <tr key={event.id} className="border-b border-gray-100 last:border-0 hover:bg-gray-50">
                  <td className="py-2 px-3 text-gray-600">
                    {new Date(event.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </td>
                  <td className="py-2 px-3">
                    <span className="px-2 py-0.5 rounded text-xs font-medium bg-red-100 text-red-700">
                      {event.event_type}
                    </span>
                  </td>
                  <td className="py-2 px-3 text-gray-700">{event.user_name || '-'}</td>
                  <td className="py-2 px-3">
                    <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                      event.action_taken === 'blocked' ? 'bg-red-100 text-red-700' :
                      event.action_taken === 'masked' ? 'bg-orange-100 text-orange-700' :
                      'bg-gray-100 text-gray-700'
                    }`}>
                      {event.action_taken}
                    </span>
                  </td>
                  <td className="py-2 px-3 text-gray-600 max-w-xs truncate">
                    {event.sample_text || '-'}
                  </td>
                </tr>
              ))}
              {(!stats?.recentHighRisk || stats.recentHighRisk.length === 0) && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-gray-500">
                    {tr('dlp.dashboard.noData', 'No data available')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default SecurityDashboard;
