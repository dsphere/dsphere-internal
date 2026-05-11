import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, RefreshCw, Table } from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { api } from '../../../../services/api';
import { useLanguage } from '../../../../contexts/useLanguage';
import PlainTextInput from '../../../uicontrols/PlainTextInput';
import UiButton from '../../../uicontrols/UiButton';
import type { SkillMarketplaceInsightRow } from '../../../../services/api/skillMarketplaceExt';

type ViewMode = 'chart' | 'table';

const DATE_PRESETS = [
  { label: 'Last 7 days', value: 7 },
  { label: 'Last 30 days', value: 30 },
  { label: 'Last 90 days', value: 90 },
];

const formatDateForInput = (date: Date) => date.toISOString().split('T')[0];

const InsightsTabPanel: React.FC = () => {
  const { t } = useLanguage();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('chart');

  const { data, isLoading, error, refetch } = useQuery<{ data: SkillMarketplaceInsightRow[]; total: number }>({
    queryKey: ['skillMarketplace', 'insights', { from, to }],
    queryFn: () =>
      api.skillMarketplaceExt.getInsights({
        from: from || undefined,
        to: to || undefined,
      }),
    retry: false,
  });

  const rows = data?.data ?? [];

  const chartData = useMemo(() => {
    return rows
      .slice(0, 10)
      .map((row) => ({
        name: (row.skill_name || row.skill_id || 'Unknown').slice(0, 20),
        total_uses: row.total_uses,
        distinct_tasks: row.distinct_tasks,
      }));
  }, [rows]);

  const handlePresetClick = (days: number) => {
    const now = new Date();
    const fromDate = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
    setFrom(formatDateForInput(fromDate));
    setTo(formatDateForInput(now));
  };

  return (
    <div className="p-5 space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex gap-2">
          {DATE_PRESETS.map((preset) => (
            <UiButton
              key={preset.value}
              className="inline-flex h-8 items-center rounded border border-gray-300 bg-white px-2 text-xs text-gray-600 hover:bg-gray-100"
              onClick={() => handlePresetClick(preset.value)}
            >
              {preset.label}
            </UiButton>
          ))}
        </div>
        <div className="flex-1" />
        <div>
          <label className="block text-xs font-medium text-gray-600">
            {t('common.from') || 'From'}
          </label>
          <PlainTextInput
            className="mt-1 h-8 rounded border border-gray-300 px-2 text-sm"
            placeholder="YYYY-MM-DD"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-600">
            {t('common.to') || 'To'}
          </label>
          <PlainTextInput
            className="mt-1 h-8 rounded border border-gray-300 px-2 text-sm"
            placeholder="YYYY-MM-DD"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </div>
        <div className="flex gap-1">
          <UiButton
            className={`inline-flex h-8 items-center gap-1 rounded-l border border-gray-300 px-2 text-sm ${
              viewMode === 'chart' ? 'bg-blue-50 text-blue-700 border-blue-300' : 'bg-white text-gray-700 hover:bg-gray-50'
            }`}
            onClick={() => setViewMode('chart')}
          >
            <BarChart3 size={14} />
          </UiButton>
          <UiButton
            className={`inline-flex h-8 items-center gap-1 rounded-r border border-gray-300 px-2 text-sm ${
              viewMode === 'table' ? 'bg-blue-50 text-blue-700 border-blue-300' : 'bg-white text-gray-700 hover:bg-gray-50'
            }`}
            onClick={() => setViewMode('table')}
          >
            <Table size={14} />
          </UiButton>
        </div>
        <UiButton
          className="inline-flex h-8 items-center gap-1 rounded border border-gray-300 bg-white px-3 text-sm text-gray-700 hover:bg-gray-50"
          onClick={() => void refetch()}
        >
          <RefreshCw size={14} />
          {t('common.refresh') || 'Refresh'}
        </UiButton>
      </div>

      {isLoading ? (
        <div className="p-4 text-sm text-gray-500">{t('skill.insights.loading') || 'Loading insights...'}</div>
      ) : error ? (
        <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          <div className="font-semibold">{t('skill.insights.loadError') || 'Failed to load insights'}</div>
          <div className="mt-1 text-xs">{String((error as Error)?.message || error)}</div>
        </div>
      ) : rows.length === 0 ? (
        <div className="py-16 text-center">
          <BarChart3 size={32} className="mx-auto text-gray-400 mb-3" />
          <p className="text-sm text-gray-600">
            {t('skill.insights.empty') || 'No usage recorded in this range.'}
          </p>
          <p className="text-xs text-gray-500 mt-1">
            {t('skill.insights.emptyHint') || 'Insights appear after skills are used in tasks.'}
          </p>
        </div>
      ) : viewMode === 'chart' ? (
        <div>
          <h4 className="text-sm font-medium text-gray-700 mb-4">
            {t('skill.insights.topSkills') || 'Top 10 Skills by Usage'}
          </h4>
          <ResponsiveContainer width="100%" height={320}>
            <BarChart data={chartData} layout="vertical" margin={{ top: 5, right: 30, left: 80, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
              <XAxis type="number" tick={{ fontSize: 12 }} />
              <YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} width={75} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#fff',
                  border: '1px solid #e5e7eb',
                  borderRadius: '6px',
                  fontSize: '12px',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Bar dataKey="total_uses" name="Total Uses" fill="#6366f1" radius={[0, 4, 4, 0]} />
              <Bar dataKey="distinct_tasks" name="Distinct Tasks" fill="#10b981" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-md border border-gray-200">
          <table className="min-w-full divide-y divide-gray-200 text-sm">
            <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-600">
              <tr>
                <th className="px-3 py-2 text-left">{t('skill.field.name') || 'Skill'}</th>
                <th className="px-3 py-2 text-right">{t('skill.insights.totalUses') || 'Total Uses'}</th>
                <th className="px-3 py-2 text-right">{t('skill.insights.distinctTasks') || 'Distinct Tasks'}</th>
                <th className="px-3 py-2 text-left">{t('skill.insights.lastUsed') || 'Last Used'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 bg-white">
              {rows.map((row) => (
                <tr key={row.skill_id} className="hover:bg-gray-50">
                  <td className="px-3 py-2">
                    <div className="font-medium text-gray-900">
                      {row.skill_name || row.skill_id}
                    </div>
                    <div className="font-mono text-[11px] text-gray-500">{row.skill_id}</div>
                  </td>
                  <td className="px-3 py-2 text-right font-mono">{row.total_uses}</td>
                  <td className="px-3 py-2 text-right font-mono">{row.distinct_tasks}</td>
                  <td className="px-3 py-2 text-xs text-gray-600">
                    {row.last_used_at ? new Date(row.last_used_at).toLocaleString() : '-'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default InsightsTabPanel;
