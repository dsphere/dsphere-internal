import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useAuth } from '../../contexts/useAuth';
import { createPortal } from 'react-dom';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { BarChart2, TrendingUp, Loader2, X, ChevronDown } from 'lucide-react';
import {
  AreaChart, Area,
  BarChart, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { api } from '../../services/api';
import StandardMainPage from '../uicontrols/StandardMainPage';
import DatePicker from '../uicontrols/DatePicker';
import TabSelector from '../uicontrols/TabSelector';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import { getModuleLabel } from '../../utils/usageModuleLabel';
import { canViewPageTab } from '../../utils/accessControl';
import { USAGE_TAB_KEY, type UsageTabId } from '../../constants/permissions';

function last7Days(): { from: string; to: string } {
  const to = new Date();
  const from = new Date(to);
  from.setDate(from.getDate() - 6);
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  return { from: fmt(from), to: fmt(to) };
}

type DrillDown =
  | { type: 'module'; moduleId: string; moduleLabel: string }
  | { type: 'user'; userId: string; userName: string }
  | null;

/** When embedded under Audit, `usageTab` holds By Module / By User so `tab` stays `module-usage`. */
const USAGE_SUBTAB_QUERY_KEY = 'usageTab';

export type UsageStatsPageProps = {
  embeddedInAudit?: boolean;
};

const UsageStatsPage: React.FC<UsageStatsPageProps> = ({ embeddedInAudit = false }) => {
  const { t } = useLanguage();
  const { showNotification } = useNotification();
  const { user } = useAuth();

  const allowedUsageTabs = useMemo(() => {
    const all: UsageTabId[] = ['by_module', 'by_user'];
    return all.filter((id) => canViewPageTab(user, USAGE_TAB_KEY, id));
  }, [user]);

  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const usageSubtabParam = embeddedInAudit ? USAGE_SUBTAB_QUERY_KEY : 'tab';
  const tabFromUrl = (searchParams.get(usageSubtabParam) as UsageTabId) || 'by_module';
  const activeTab = useMemo((): UsageTabId => {
    if (!allowedUsageTabs.length) return 'by_module';
    if (allowedUsageTabs.includes(tabFromUrl)) return tabFromUrl;
    return allowedUsageTabs[0];
  }, [allowedUsageTabs, tabFromUrl]);

  useEffect(() => {
    if (!allowedUsageTabs.length) {
      navigate(embeddedInAudit ? '/audit' : '/settings', { replace: true });
      return;
    }
    if (allowedUsageTabs.includes(tabFromUrl)) return;
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set(usageSubtabParam, allowedUsageTabs[0]);
        return next;
      },
      { replace: true },
    );
  }, [allowedUsageTabs, tabFromUrl, embeddedInAudit, navigate, setSearchParams, usageSubtabParam]);

  // ── 日期范围 ────────────────────────────────────────────────────
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  // ── 原始数据 ───────────────────────────────────────────────────
  const [byModuleData, setByModuleData] = useState<Array<{ date: string; module: string; function: string; count: number }>>([]);
  const [byUserData, setByUserData] = useState<Array<{ date: string; userId: string; userName: string | null; module: string; function: string; count: number }>>([]);
  const [loadingModule, setLoadingModule] = useState(false);
  const [loadingUser, setLoadingUser] = useState(false);

  // ── 聚合 ────────────────────────────────────────────────────────
  const [aggregateConfirmOpen, setAggregateConfirmOpen] = useState(false);
  const [aggregating, setAggregating] = useState(false);

  // ── 过滤器 ──────────────────────────────────────────────────────
  const [moduleFilter, setModuleFilter] = useState<string>(''); // '' = 全部模块
  const [userFilter, setUserFilter] = useState<string>('');     // '' = 全部用户

  // ── 下钻弹窗 ────────────────────────────────────────────────────
  const [drillDown, setDrillDown] = useState<DrillDown>(null);
  const [drillDownData, setDrillDownData] = useState<Array<{ name: string; count: number }>>([]);
  const [drillDownLoading, setDrillDownLoading] = useState(false);

  // ── 明细折叠控制 ────────────────────────────────────────────────
  const [showModuleDetail, setShowModuleDetail] = useState(false);
  const [showUserDetail, setShowUserDetail] = useState(false);

  // ── 子表格展开（模块 / 人员）────────────────────────────────────
  const [expandedModuleId, setExpandedModuleId] = useState<string | null>(null);
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);

  // ── 初始化日期 ──────────────────────────────────────────────────
  useEffect(() => {
    const { from: f, to: t } = last7Days();
    setFrom(f);
    setTo(t);
  }, []);

  // ── 拉取按模块数据 ──────────────────────────────────────────────
  useEffect(() => {
    if (!from || !to) return;
    setLoadingModule(true);
    api
      .getUsageDailyByModule(from, to)
      .then((res) => setByModuleData(res.data || []))
      .catch(() => showNotification(t('settings.usage.noData') || 'No data', 'error'))
      .finally(() => setLoadingModule(false));
  }, [from, to]);

  // ── 拉取按用户数据（仅 by_user Tab 激活时）──────────────────────
  useEffect(() => {
    if (!from || !to || activeTab !== 'by_user') return;
    setLoadingUser(true);
    api
      .getUsageDailyByUser(from, to)
      .then((res) => setByUserData(res.data || []))
      .catch(() => showNotification(t('settings.usage.noData') || 'No data', 'error'))
      .finally(() => setLoadingUser(false));
  }, [from, to, activeTab]);

  // ── 日期变更时关闭下钻面板并重置过滤器、折叠子表 ─────────────────
  useEffect(() => {
    setDrillDown(null);
    setDrillDownData([]);
    setDrillDownLoading(false);
    setModuleFilter('');
    setUserFilter('');
    setExpandedModuleId(null);
    setExpandedUserId(null);
  }, [from, to]);

  // ── 底部全局趋势（AreaChart，原有逻辑保留）──────────────────────
  const trendData = useMemo(() => {
    const byDate: Record<string, number> = {};
    byModuleData.forEach((r) => {
      byDate[r.date] = (byDate[r.date] || 0) + r.count;
    });
    return Object.entries(byDate)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, count]) => ({ date, count, name: date }));
  }, [byModuleData]);

  // ═══════════════════════════════════════════════════════════════
  // By Module Tab — 派生数据
  // ═══════════════════════════════════════════════════════════════

  const filteredModuleData = useMemo(
    () => (moduleFilter ? byModuleData.filter((r) => r.module === moduleFilter) : byModuleData),
    [byModuleData, moduleFilter],
  );

  const moduleChartData = useMemo(() => {
    const m: Record<string, number> = {};
    filteredModuleData.forEach((r) => { m[r.date] = (m[r.date] || 0) + r.count; });
    return Object.entries(m)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, count]) => ({ date, count }));
  }, [filteredModuleData]);

  const moduleOptions = useMemo(
    () =>
      [...new Set(byModuleData.map((r) => r.module))]
        .map((id) => ({ value: id, label: getModuleLabel(id) }))
        .sort((a, b) => a.label.localeCompare(b.label, 'zh')),
    [byModuleData],
  );

  const moduleSummaryRows = useMemo(() => {
    const m: Record<string, number> = {};
    filteredModuleData.forEach((r) => { m[r.module] = (m[r.module] || 0) + r.count; });
    return Object.entries(m)
      .map(([id, total]) => ({ moduleId: id, moduleLabel: getModuleLabel(id), total }))
      .sort((a, b) => b.total - a.total);
  }, [filteredModuleData]);

  /** 按模块聚合：每个模块下 功能 → 合计，用于子表格 */
  const moduleOperationByModule = useMemo(() => {
    const m: Record<string, Array<{ function: string; total: number }>> = {};
    filteredModuleData.forEach((r) => {
      if (!m[r.module]) m[r.module] = [];
      const entry = m[r.module].find((x) => x.function === r.function);
      if (entry) entry.total += r.count;
      else m[r.module].push({ function: r.function, total: r.count });
    });
    Object.keys(m).forEach((id) => {
      m[id].sort((a, b) => b.total - a.total);
    });
    return m;
  }, [filteredModuleData]);

  // ═══════════════════════════════════════════════════════════════
  // By User Tab — 派生数据
  // ═══════════════════════════════════════════════════════════════

  const filteredUserData = useMemo(
    () => (userFilter ? byUserData.filter((r) => r.userId === userFilter) : byUserData),
    [byUserData, userFilter],
  );

  const userChartData = useMemo(() => {
    const m: Record<string, number> = {};
    filteredUserData.forEach((r) => { m[r.date] = (m[r.date] || 0) + r.count; });
    return Object.entries(m)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, count]) => ({ date, count }));
  }, [filteredUserData]);

  const userOptions = useMemo(
    () =>
      [...new Map(byUserData.map((r) => [r.userId, r.userName ?? r.userId]))]
        .map(([value, label]) => ({ value, label }))
        .sort((a, b) => a.label.localeCompare(b.label, 'zh')),
    [byUserData],
  );

  const userSummaryRows = useMemo(() => {
    const m: Record<string, { name: string; total: number }> = {};
    filteredUserData.forEach((r) => {
      if (!m[r.userId]) m[r.userId] = { name: r.userName ?? r.userId, total: 0 };
      m[r.userId].total += r.count;
    });
    return Object.entries(m)
      .map(([userId, v]) => ({ userId, userName: v.name, total: v.total }))
      .sort((a, b) => b.total - a.total);
  }, [filteredUserData]);

  /** 按用户聚合：每个用户下 模块+功能 → 合计，用于子表格 */
  const userBreakdownByUser = useMemo(() => {
    const m: Record<string, Array<{ moduleLabel: string; function: string; total: number }>> = {};
    filteredUserData.forEach((r) => {
      if (!m[r.userId]) m[r.userId] = [];
      const moduleLabel = getModuleLabel(r.module);
      const existing = m[r.userId].find((x) => x.moduleLabel === moduleLabel && x.function === r.function);
      if (existing) existing.total += r.count;
      else m[r.userId].push({ moduleLabel, function: r.function, total: r.count });
    });
    Object.keys(m).forEach((id) => {
      m[id].sort((a, b) => b.total - a.total);
    });
    return m;
  }, [filteredUserData]);

  // ── 聚合处理 ────────────────────────────────────────────────────
  const handleAggregate = () => {
    if (!from || !to) return;
    setAggregating(true);
    api
      .postUsageAggregate(from, to)
      .then(() => {
        showNotification(t('settings.usage.aggregateSuccess') || 'Aggregation completed.', 'success');
        setAggregateConfirmOpen(false);
        setLoadingModule(true);
        setLoadingUser(true);
        return api.getUsageDailyByModule(from, to);
      })
      .then((res) => setByModuleData(res.data || []))
      .catch(() => showNotification(t('settings.usage.aggregateFailed') || 'Aggregation failed.', 'error'))
      .finally(() => {
        setAggregating(false);
        setLoadingModule(false);
        setLoadingUser(false);
      });
  };

  // ── 下钻触发 & 关闭 ─────────────────────────────────────────────

  function closeDrillDown() {
    setDrillDown(null);
    setDrillDownData([]);
    setDrillDownLoading(false);
  }

  async function openModuleDrillDown(moduleId: string) {
    const moduleLabel = getModuleLabel(moduleId);
    setDrillDown({ type: 'module', moduleId, moduleLabel });
    setDrillDownLoading(true);
    setDrillDownData([]);
    try {
      const res = await api.getUsageDailyByUser(from, to, undefined, moduleId);
      const m: Record<string, { name: string; total: number }> = {};
      (res.data || []).forEach((r: { userId: string; userName: string | null; count: number }) => {
        if (!m[r.userId]) m[r.userId] = { name: r.userName ?? r.userId, total: 0 };
        m[r.userId].total += r.count;
      });
      setDrillDownData(
        Object.entries(m)
          .map(([, v]) => ({ name: v.name, count: v.total }))
          .sort((a, b) => b.count - a.count),
      );
    } catch {
      showNotification(t('settings.usage.noData') || 'No data', 'error');
    } finally {
      setDrillDownLoading(false);
    }
  }

  function openUserDrillDown(userId: string, userName: string) {
    setDrillDown({ type: 'user', userId, userName });
    const rows = byUserData.filter((r) => r.userId === userId);
    const m: Record<string, number> = {};
    rows.forEach((r) => { m[r.module] = (m[r.module] || 0) + r.count; });
    setDrillDownData(
      Object.entries(m)
        .map(([mod, count]) => ({ name: getModuleLabel(mod), count }))
        .sort((a, b) => b.count - a.count),
    );
  }

  // ── Tab 配置 ────────────────────────────────────────────────────
  const tabs = useMemo(
    () =>
      [
        { id: 'by_module', label: t('settings.usage.tab.byModule') || 'By Module and Function', icon: <BarChart2 size={14} /> },
        { id: 'by_user', label: t('settings.usage.tab.byUser') || 'By User', icon: <BarChart2 size={14} /> },
      ].filter((tab) => allowedUsageTabs.includes(tab.id as UsageTabId)),
    [allowedUsageTabs, t],
  );

  const handleUsageTabChange = useCallback(
    (id: string) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set(usageSubtabParam, id);
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams, usageSubtabParam],
  );

  // ── 内联子组件：每日趋势 BarChart ──────────────────────────────
  const UsageDailyBarChart = ({ data }: { data: Array<{ date: string; count: number }> }) => {
    if (data.length === 0) {
      return (
        <p className="text-sm text-gray-400 flex items-center justify-center h-full">
          {t('settings.usage.noData')}
        </p>
      );
    }
    return (
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f3f4f6" />
          <XAxis
            dataKey="date"
            axisLine={false}
            tickLine={false}
            tick={{ fill: '#9ca3af', fontSize: 10 }}
            tickFormatter={(val) => (val && val.length >= 10 ? val.slice(5) : val)}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            tick={{ fill: '#9ca3af', fontSize: 10 }}
            allowDecimals={false}
          />
          <Tooltip
            contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1)' }}
          />
          <Bar dataKey="count" fill="#6366f1" radius={[3, 3, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    );
  };

  const usageBody = (
        <div className="bg-white rounded-xl shadow-md border border-gray-200 overflow-hidden p-6 space-y-6">
          {/* ── 顶部控制栏 ── */}
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-gray-700">{t('settings.usage.from')}</span>
              <DatePicker value={from} onChange={setFrom} min={undefined} />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-gray-700">{t('settings.usage.to')}</span>
              <DatePicker value={to} onChange={setTo} min={from} />
            </div>
            <button
              type="button"
              onClick={() => setAggregateConfirmOpen(true)}
              disabled={aggregating}
              className="px-3 py-2 text-sm font-medium text-gray-700 bg-gray-100 border border-gray-300 rounded-lg hover:bg-gray-200 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {t('settings.usage.aggregate')}
            </button>
            {!embeddedInAudit ? (
              <button
                type="button"
                onClick={() => navigate('/settings')}
                className="px-3 py-2 text-sm font-medium text-gray-600 hover:text-gray-800"
              >
                ← {t('settings.title')}
              </button>
            ) : null}
          </div>

          {allowedUsageTabs.length > 1 ? (
            <TabSelector tabs={tabs} activeTab={activeTab} onTabChange={handleUsageTabChange} />
          ) : null}

          {/* ═══════════════════ by_module Tab ═══════════════════ */}
          {activeTab === 'by_module' && (
            <div className="space-y-4">
              {/* 模块过滤器 */}
              <div className="flex items-center gap-3">
                <span className="text-sm font-medium text-gray-600 shrink-0">
                  {t('settings.usage.filter.module')}
                </span>
                <div className="relative">
                  <select
                    value={moduleFilter}
                    onChange={(e) => setModuleFilter(e.target.value)}
                    className="appearance-none pl-3 pr-8 py-1.5 text-sm border border-gray-300 rounded-lg bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-indigo-300"
                  >
                    <option value="">{t('settings.usage.filter.allModules')}</option>
                    {moduleOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                  <ChevronDown size={14} className="absolute right-2 top-2.5 text-gray-400 pointer-events-none" />
                </div>
              </div>

              {/* 两图同行：左 当前筛选每日趋势 BarChart，右 全部模块汇总（按天）AreaChart */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm h-64 flex flex-col">
                  <div className="flex-1 min-h-0">
                    {loadingModule ? (
                      <div className="flex items-center justify-center h-full text-gray-400">
                        <Loader2 className="animate-spin mr-2" size={18} />
                        {t('settings.usage.drilldown.loading')}
                      </div>
                    ) : (
                      <UsageDailyBarChart data={moduleChartData} />
                    )}
                  </div>
                </div>
                <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm h-64 flex flex-col">
                  <h3 className="font-bold text-gray-800 mb-2 flex items-center gap-2 shrink-0">
                    <TrendingUp size={18} className="text-blue-500" /> {t('settings.usage.trendTitle')}
                  </h3>
                  <div className="flex-1 min-h-0">
                    {trendData.length === 0 ? (
                      <p className="text-sm text-gray-500 flex items-center justify-center h-full">{t('settings.usage.noData')}</p>
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={trendData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f3f4f6" />
                          <XAxis dataKey="date" axisLine={false} tickLine={false} tick={{ fill: '#9ca3af', fontSize: 10 }} tickFormatter={(val) => (val && val.length >= 10 ? val.slice(5) : val)} />
                          <YAxis axisLine={false} tickLine={false} tick={{ fill: '#9ca3af', fontSize: 10 }} />
                          <Tooltip contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)' }} />
                          <Area type="monotone" dataKey="count" stroke="#3b82f6" fill="#3b82f6" fillOpacity={0.3} />
                        </AreaChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </div>
              </div>

              {/* 模块汇总表格（可展开子表：功能 | 次数）+ 下钻入口 */}
              <div className="rounded-xl border border-gray-200 bg-white overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-gray-50 text-gray-600 text-xs uppercase tracking-wider border-b border-gray-200">
                      <th className="w-8 px-2 py-3 font-medium"></th>
                      <th className="px-5 py-3 font-medium">{t('settings.usage.summary.module')}</th>
                      <th className="px-5 py-3 font-medium">{t('settings.usage.summary.total')}</th>
                      <th className="px-5 py-3 font-medium"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {loadingModule ? (
                      <tr>
                        <td colSpan={4} className="px-5 py-10 text-sm text-gray-500 text-center">
                          {t('common.loading') || 'Loading...'}
                        </td>
                      </tr>
                    ) : moduleSummaryRows.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-5 py-10 text-sm text-gray-500 text-center">
                          {t('settings.usage.noData')}
                        </td>
                      </tr>
                    ) : (
                      moduleSummaryRows.map((row) => {
                        const subRows = moduleOperationByModule[row.moduleId] ?? [];
                        const isExpanded = expandedModuleId === row.moduleId;
                        return (
                          <React.Fragment key={row.moduleId}>
                            <tr className="text-sm text-gray-700 hover:bg-gray-50">
                              <td className="w-8 px-2 py-3 align-middle">
                                {subRows.length > 0 ? (
                                  <button
                                    type="button"
                                    onClick={() => setExpandedModuleId((id) => (id === row.moduleId ? null : row.moduleId))}
                                    className="p-0.5 rounded hover:bg-gray-200 text-gray-500 hover:text-gray-700"
                                    aria-expanded={isExpanded}
                                  >
                                    <ChevronDown
                                      size={16}
                                      className={`transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                                    />
                                  </button>
                                ) : null}
                              </td>
                              <td className="px-5 py-3 font-medium text-gray-800">{row.moduleLabel}</td>
                              <td className="px-5 py-3">{row.total.toLocaleString()}</td>
                              <td className="px-5 py-3">
                                <button
                                  type="button"
                                  onClick={() => openModuleDrillDown(row.moduleId)}
                                  className="text-xs text-indigo-600 hover:text-indigo-800 font-medium"
                                >
                                  {t('settings.usage.summary.viewDetail')}
                                </button>
                              </td>
                            </tr>
                            {isExpanded && subRows.length > 0 && (
                              <tr className="bg-gray-50/80">
                                <td colSpan={4} className="px-0 py-0 align-top">
                                  <div className="px-5 pb-3 pt-0">
                                    <table className="w-full text-left border-collapse text-sm ml-6 border border-gray-200 rounded-lg overflow-hidden bg-white">
                                      <thead>
                                        <tr className="bg-gray-100 text-gray-600 text-xs uppercase tracking-wider border-b border-gray-200">
                                          <th className="px-4 py-2 font-medium">{t('settings.usage.table.function')}</th>
                                          <th className="px-4 py-2 font-medium">{t('settings.usage.summary.total')}</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-gray-100">
                                        {subRows.map((sub) => (
                                          <tr key={sub.function} className="text-gray-700">
                                            <td className="px-4 py-2">{sub.function}</td>
                                            <td className="px-4 py-2">{sub.total.toLocaleString()}</td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* 原始明细（可折叠）*/}
              <div>
                <button
                  type="button"
                  onClick={() => setShowModuleDetail((v) => !v)}
                  className="text-xs text-gray-500 hover:text-gray-700 flex items-center gap-1"
                >
                  <ChevronDown
                    size={14}
                    className={`transition-transform ${showModuleDetail ? 'rotate-180' : ''}`}
                  />
                  {t('settings.usage.detail.toggle')}（{filteredModuleData.length} 行）
                </button>
                {showModuleDetail && (
                  <div className="mt-2 rounded-xl border border-gray-200 bg-white overflow-hidden">
                    <div className="overflow-x-auto max-h-72 overflow-y-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead className="sticky top-0 bg-gray-50">
                          <tr className="text-gray-600 uppercase tracking-wider border-b border-gray-200">
                            <th className="px-4 py-2 font-medium">{t('settings.usage.table.date')}</th>
                            <th className="px-4 py-2 font-medium">{t('settings.usage.table.module')}</th>
                            <th className="px-4 py-2 font-medium">{t('settings.usage.table.function')}</th>
                            <th className="px-4 py-2 font-medium">{t('settings.usage.table.count')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                          {filteredModuleData.map((row, i) => (
                            <tr key={`${row.date}-${row.module}-${row.function}-${i}`} className="text-gray-700">
                              <td className="px-4 py-2">{row.date}</td>
                              <td className="px-4 py-2 font-medium">{getModuleLabel(row.module)}</td>
                              <td className="px-4 py-2">{row.function}</td>
                              <td className="px-4 py-2">{row.count}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ═══════════════════ by_user Tab ═══════════════════ */}
          {activeTab === 'by_user' && (
            <div className="space-y-4">
              {/* 用户过滤器 */}
              <div className="flex items-center gap-3">
                <span className="text-sm font-medium text-gray-600 shrink-0">
                  {t('settings.usage.filter.user')}
                </span>
                <div className="relative">
                  <select
                    value={userFilter}
                    onChange={(e) => setUserFilter(e.target.value)}
                    className="appearance-none pl-3 pr-8 py-1.5 text-sm border border-gray-300 rounded-lg bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-indigo-300"
                  >
                    <option value="">{t('settings.usage.filter.allUsers')}</option>
                    {userOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                  <ChevronDown size={14} className="absolute right-2 top-2.5 text-gray-400 pointer-events-none" />
                </div>
              </div>

              {/* 两图同行：左 当前筛选每日趋势 BarChart，右 全部模块汇总（按天）AreaChart */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm h-64 flex flex-col">
                  <div className="flex-1 min-h-0">
                    {loadingUser ? (
                      <div className="flex items-center justify-center h-full text-gray-400">
                        <Loader2 className="animate-spin mr-2" size={18} />
                        {t('settings.usage.drilldown.loading')}
                      </div>
                    ) : (
                      <UsageDailyBarChart data={userChartData} />
                    )}
                  </div>
                </div>
                <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm h-64 flex flex-col">
                  <h3 className="font-bold text-gray-800 mb-2 flex items-center gap-2 shrink-0">
                    <TrendingUp size={18} className="text-blue-500" /> {t('settings.usage.trendTitle')}
                  </h3>
                  <div className="flex-1 min-h-0">
                    {trendData.length === 0 ? (
                      <p className="text-sm text-gray-500 flex items-center justify-center h-full">{t('settings.usage.noData')}</p>
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={trendData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f3f4f6" />
                          <XAxis dataKey="date" axisLine={false} tickLine={false} tick={{ fill: '#9ca3af', fontSize: 10 }} tickFormatter={(val) => (val && val.length >= 10 ? val.slice(5) : val)} />
                          <YAxis axisLine={false} tickLine={false} tick={{ fill: '#9ca3af', fontSize: 10 }} />
                          <Tooltip contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)' }} />
                          <Area type="monotone" dataKey="count" stroke="#3b82f6" fill="#3b82f6" fillOpacity={0.3} />
                        </AreaChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </div>
              </div>

              {/* 用户汇总表格（可展开子表：模块 | 功能 | 次数）+ 下钻入口 */}
              <div className="rounded-xl border border-gray-200 bg-white overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-gray-50 text-gray-600 text-xs uppercase tracking-wider border-b border-gray-200">
                      <th className="w-8 px-2 py-3 font-medium"></th>
                      <th className="px-5 py-3 font-medium">{t('settings.usage.summary.user')}</th>
                      <th className="px-5 py-3 font-medium">{t('settings.usage.summary.total')}</th>
                      <th className="px-5 py-3 font-medium"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {loadingUser ? (
                      <tr>
                        <td colSpan={4} className="px-5 py-10 text-sm text-gray-500 text-center">
                          {t('common.loading') || 'Loading...'}
                        </td>
                      </tr>
                    ) : userSummaryRows.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-5 py-10 text-sm text-gray-500 text-center">
                          {t('settings.usage.noData')}
                        </td>
                      </tr>
                    ) : (
                      userSummaryRows.map((row) => {
                        const subRows = userBreakdownByUser[row.userId] ?? [];
                        const isExpanded = expandedUserId === row.userId;
                        return (
                          <React.Fragment key={row.userId}>
                            <tr className="text-sm text-gray-700 hover:bg-gray-50">
                              <td className="w-8 px-2 py-3 align-middle">
                                {subRows.length > 0 ? (
                                  <button
                                    type="button"
                                    onClick={() => setExpandedUserId((id) => (id === row.userId ? null : row.userId))}
                                    className="p-0.5 rounded hover:bg-gray-200 text-gray-500 hover:text-gray-700"
                                    aria-expanded={isExpanded}
                                  >
                                    <ChevronDown
                                      size={16}
                                      className={`transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                                    />
                                  </button>
                                ) : null}
                              </td>
                              <td className="px-5 py-3 font-medium text-gray-800">{row.userName}</td>
                              <td className="px-5 py-3">{row.total.toLocaleString()}</td>
                              <td className="px-5 py-3">
                                <button
                                  type="button"
                                  onClick={() => openUserDrillDown(row.userId, row.userName)}
                                  className="text-xs text-indigo-600 hover:text-indigo-800 font-medium"
                                >
                                  {t('settings.usage.summary.viewDetail')}
                                </button>
                              </td>
                            </tr>
                            {isExpanded && subRows.length > 0 && (
                              <tr className="bg-gray-50/80">
                                <td colSpan={4} className="px-0 py-0 align-top">
                                  <div className="px-5 pb-3 pt-0">
                                    <table className="w-full text-left border-collapse text-sm ml-6 border border-gray-200 rounded-lg overflow-hidden bg-white">
                                      <thead>
                                        <tr className="bg-gray-100 text-gray-600 text-xs uppercase tracking-wider border-b border-gray-200">
                                          <th className="px-4 py-2 font-medium">{t('settings.usage.summary.module')}</th>
                                          <th className="px-4 py-2 font-medium">{t('settings.usage.table.function')}</th>
                                          <th className="px-4 py-2 font-medium">{t('settings.usage.summary.total')}</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-gray-100">
                                        {subRows.map((sub, i) => (
                                          <tr key={`${sub.moduleLabel}-${sub.function}-${i}`} className="text-gray-700">
                                            <td className="px-4 py-2">{sub.moduleLabel}</td>
                                            <td className="px-4 py-2">{sub.function}</td>
                                            <td className="px-4 py-2">{sub.total.toLocaleString()}</td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* 原始明细（可折叠）*/}
              <div>
                <button
                  type="button"
                  onClick={() => setShowUserDetail((v) => !v)}
                  className="text-xs text-gray-500 hover:text-gray-700 flex items-center gap-1"
                >
                  <ChevronDown
                    size={14}
                    className={`transition-transform ${showUserDetail ? 'rotate-180' : ''}`}
                  />
                  {t('settings.usage.detail.toggle')}（{filteredUserData.length} 行）
                </button>
                {showUserDetail && (
                  <div className="mt-2 rounded-xl border border-gray-200 bg-white overflow-hidden">
                    <div className="overflow-x-auto max-h-72 overflow-y-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead className="sticky top-0 bg-gray-50">
                          <tr className="text-gray-600 uppercase tracking-wider border-b border-gray-200">
                            <th className="px-4 py-2 font-medium">{t('settings.usage.table.date')}</th>
                            <th className="px-4 py-2 font-medium">{t('settings.usage.table.user')}</th>
                            <th className="px-4 py-2 font-medium">{t('settings.usage.table.module')}</th>
                            <th className="px-4 py-2 font-medium">{t('settings.usage.table.function')}</th>
                            <th className="px-4 py-2 font-medium">{t('settings.usage.table.count')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                          {filteredUserData.map((row, i) => (
                            <tr key={`${row.date}-${row.userId}-${row.module}-${row.function}-${i}`} className="text-gray-700">
                              <td className="px-4 py-2">{row.date}</td>
                              <td className="px-4 py-2">{row.userName ?? row.userId}</td>
                              <td className="px-4 py-2 font-medium">{getModuleLabel(row.module)}</td>
                              <td className="px-4 py-2">{row.function}</td>
                              <td className="px-4 py-2">{row.count}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

        </div>
  );

  return (
    <>
      {embeddedInAudit ? (
        <div className="space-y-6">{usageBody}</div>
      ) : (
        <StandardMainPage
          pageIcon={<BarChart2 className="text-indigo-600" size={22} />}
          title={t('settings.usage.title')}
          subtitle={t('settings.usage.subtitle')}
          middleClassName="space-y-6"
        >
          {usageBody}
        </StandardMainPage>
      )}

      {/* ── 聚合确认弹窗 ── */}
      <ConfirmDialog
        isOpen={aggregateConfirmOpen}
        onCancel={() => setAggregateConfirmOpen(false)}
        onConfirm={handleAggregate}
        title={t('settings.usage.aggregate')}
        message={t('settings.usage.aggregateConfirm')}
        confirmText={t('common.confirm') || 'Confirm'}
        cancelText={t('common.cancel') || 'Cancel'}
        variant="info"
      />

      {/* ── 下钻弹窗（Portal，挂载到 document.body）── */}
      {drillDown !== null &&
        createPortal(
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/30 backdrop-blur-sm p-4">
            <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col p-6 mx-4">
              {/* 标题行 */}
              <div className="flex items-center justify-between mb-4 shrink-0">
                <h3 className="text-lg font-bold text-gray-800">
                  {drillDown.type === 'module'
                    ? `${drillDown.moduleLabel} — ${t('settings.usage.drilldown.moduleTitle')}`
                    : `${drillDown.userName} — ${t('settings.usage.drilldown.userTitle')}`}
                </h3>
                <button
                  type="button"
                  onClick={closeDrillDown}
                  className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500 hover:text-gray-700"
                >
                  <X size={18} />
                </button>
              </div>

              {/* 图表区 */}
              <div className={drillDownData.length > 15 ? 'min-h-96 max-h-[60vh] overflow-y-auto' : 'h-80'}>
                {drillDownLoading ? (
                  <div className="flex items-center justify-center h-full text-gray-400">
                    <Loader2 className="animate-spin mr-2" size={20} />
                    {t('settings.usage.drilldown.loading')}
                  </div>
                ) : drillDownData.length === 0 ? (
                  <p className="flex items-center justify-center h-full text-sm text-gray-400">
                    {t('settings.usage.drilldown.noData')}
                  </p>
                ) : (
                  <ResponsiveContainer
                    width="100%"
                    height={drillDownData.length > 15 ? drillDownData.length * 32 : '100%'}
                  >
                    <BarChart
                      data={drillDownData}
                      layout="vertical"
                      margin={{ top: 4, right: 24, left: 0, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f3f4f6" />
                      <XAxis
                        type="number"
                        axisLine={false}
                        tickLine={false}
                        tick={{ fill: '#9ca3af', fontSize: 10 }}
                        allowDecimals={false}
                      />
                      <YAxis
                        type="category"
                        dataKey="name"
                        width={120}
                        axisLine={false}
                        tickLine={false}
                        tick={{ fill: '#6b7280', fontSize: 11 }}
                      />
                      <Tooltip
                        contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1)' }}
                      />
                      <Bar dataKey="count" fill="#3b82f6" radius={[0, 3, 3, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>

              {/* 底部关闭按钮 */}
              <div className="flex justify-end mt-4">
                <button
                  type="button"
                  onClick={closeDrillDown}
                  className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg font-medium transition-colors text-sm"
                >
                  {t('settings.usage.drilldown.close')}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
};

export default UsageStatsPage;
