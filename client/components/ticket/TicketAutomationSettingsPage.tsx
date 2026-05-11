/**
 * 工单自动化设置页：Tab 结构对齐系统设置页。
 * Tab1 基础信息：启用、默认客户/负责人、轮询间隔、高级参数
 * Tab2 按模块关注人
 * Tab3 权限审计（403 联动）
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Info, Loader2, Save, ShieldAlert, Sparkles, Users, Plus, Trash2, Clock3, Settings2, Table2, MessageSquareText, ListChecks } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { api, ProdIssueAutomationSettings } from '../../services/api';
import type { Customer } from '../../types';
import type { SalesMember } from '../../types';
import CustomerSelect from '../uicontrols/CustomerSelect';
import MemberSingleSelect from '../uicontrols/MemberSingleSelect';
import MemberMultiSelect from '../uicontrols/MemberMultiSelect';
import StandardCardList from '../uicontrols/StandardCardList';
import CardListActionButton from '../uicontrols/CardListActionButton';
import { FIRST_LEVEL_MENU_MODULES } from '../../utils/firstLevelMenuModules';
import { common_sidebar } from '../../utils/locales/common-modules/sidebar';
import { TICKET_AUTOMATION_TAB_IDS, type TicketAutomationTabId } from './ticketAutomationConstants';
import { LOGGED_IN_USER_ROLE_NAME } from '../../constants/permissions';

function getModuleLabels(module: typeof FIRST_LEVEL_MENU_MODULES[0]): { labelEn: string; labelZh: string } {
  if (module.labelEnDirect || module.labelZhDirect) {
    return {
      labelEn: module.labelEnDirect || module.moduleId,
      labelZh: module.labelZhDirect || module.moduleId,
    };
  }
  const en = (common_sidebar.en as Record<string, string>)[module.labelKey] || module.moduleId;
  const zh = (common_sidebar.zh as Record<string, string>)[module.labelKey] || module.moduleId;
  const en2 = module.labelKey2 ? (common_sidebar.en as Record<string, string>)[module.labelKey2] : '';
  const zh2 = module.labelKey2 ? (common_sidebar.zh as Record<string, string>)[module.labelKey2] : '';
  return {
    labelEn: module.labelKey2 ? `${en} & ${en2}` : en,
    labelZh: module.labelKey2 ? `${zh} & ${zh2}` : zh,
  };
}

export type TicketAutomationSettingsPageProps = {
  /** Full page uses URL `tab=`; drawer uses `drawerActiveTab` / `onDrawerTabChange` (tabs on StandardDrawer). */
  variant?: 'page' | 'drawer';
  /** @deprecated Drawer tabs are controlled via `drawerActiveTab`; kept for one-off sync if parent omits control. */
  initialTab?: TicketAutomationTabId;
  /** Active section when `variant` is `drawer` (required for drawer; tabs render on StandardDrawer). */
  drawerActiveTab?: TicketAutomationTabId;
  onDrawerTabChange?: (tab: TicketAutomationTabId) => void;
  onRegisterActions?: (actions: { save: () => Promise<void>; saving: boolean }) => void;
  onSaved?: () => void | Promise<void>;
};

const TicketAutomationSettingsPage: React.FC<TicketAutomationSettingsPageProps> = ({
  variant = 'page',
  initialTab = 'BASIC',
  drawerActiveTab,
  onDrawerTabChange,
  onRegisterActions,
  onSaved,
}) => {
  const { t } = useLanguage();
  const { showNotification, showApiError } = useNotification();
  const tt = useCallback((key: string, fallback: string) => {
    const translated = t(key);
    return translated && translated !== key ? translated : fallback;
  }, [t]);
  const drawerCardClass = 'bg-white p-5 rounded-xl border border-gray-200 shadow-sm';
  const drawerCardTitleClass = 'text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-3';
  const drawerCardTitleIconClass = 'w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0';
  const isDrawer = variant === 'drawer';
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = String(searchParams.get('tab') || '').trim();
  const [drawerTabFallback, setDrawerTabFallback] = useState<TicketAutomationTabId>(initialTab);

  useEffect(() => {
    if (!isDrawer) return;
    if (drawerActiveTab === undefined) {
      setDrawerTabFallback(initialTab);
    }
  }, [isDrawer, initialTab, drawerActiveTab]);

  const urlTab: TicketAutomationTabId = TICKET_AUTOMATION_TAB_IDS.includes(rawTab as TicketAutomationTabId)
    ? (rawTab as TicketAutomationTabId)
    : 'BASIC';
  const activeTab = isDrawer
    ? (drawerActiveTab !== undefined ? drawerActiveTab : drawerTabFallback)
    : urlTab;

  const setActiveTab = (tab: string) => {
    const nextId = tab as TicketAutomationTabId;
    if (isDrawer) {
      if (onDrawerTabChange) {
        onDrawerTabChange(nextId);
      } else {
        setDrawerTabFallback(nextId);
      }
      return;
    }
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('tab', tab);
      return next;
    }, { replace: true });
  };

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [members, setMembers] = useState<SalesMember[]>([]);

  const searchCustomersFn = React.useCallback(async (search: string): Promise<Customer[]> => {
      if (!search.trim()) return [];
      const res = await api.getCustomers({ search, limit: 50, page: 1 });
      const rows = Array.isArray((res as any)?.data) ? (res as any).data : [];
      return rows.map((c: any) => ({
          id: c.id,
          companyName: c.companyName ?? c.company_name ?? '',
          shortName: c.shortName ?? c.short_name ?? null,
          logo: c.logo,
          industry: c.industry || '',
          status: c.status,
          addresses: c.addresses || [],
          website: c.website || '',
          contacts: c.contacts || [],
          interactions: c.interactions || [],
          followingSalesMember: c.followingSalesMember || '',
          tags: c.tags || []
      }));
  }, []);
  const [settings, setSettings] = useState<ProdIssueAutomationSettings | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const s = await api.getProdIssueAutomationSettings();
      const customerIds = new Set<string>();
      const memberIds = new Set<string>();
      const addMember = (v: unknown) => {
        if (v == null || v === '') return;
        memberIds.add(String(v));
      };
      if (s?.defaultCustomerId) customerIds.add(String(s.defaultCustomerId));
      if (s?.defaultAssigneeId) addMember(s.defaultAssigneeId);
      if (s?.systemUserId) addMember(s.systemUserId);
      (s?.globalWatcherIds || []).forEach((id) => addMember(id));
      Object.values(s?.moduleWatchers || {}).forEach((arr) => {
        (Array.isArray(arr) ? arr : []).forEach((id) => addMember(id));
      });

      const [cdRows, mdRows, simpleMembers] = await Promise.all([
        customerIds.size > 0 ? api.getCustomerDirectory(Array.from(customerIds)) : Promise.resolve([]),
        memberIds.size > 0 ? api.getCustomerDirectoryMembers(Array.from(memberIds)) : Promise.resolve([]),
        api.getMemberSimpleDirectory(),
      ]);

      const custById = new Map<string, any>();
      for (const row of Array.isArray(cdRows) ? cdRows : []) {
        const id = String((row as any).id);
        custById.set(id, {
          id,
          companyName: (row as any).companyName ?? (row as any).company_name ?? '',
          shortName: (row as any).shortName ?? (row as any).short_name ?? null,
          logo: (row as any).logo,
        });
      }
      setCustomers(
        Array.from(custById.values()).map((c: any) => ({
          ...c,
          id: c.id,
          companyName: c.companyName ?? c.company_name ?? '',
          shortName: c.shortName ?? c.short_name ?? null,
        }))
      );

      const directoryMemberById = new Map(
        (Array.isArray(mdRows) ? mdRows : []).map((m: any) => [String(m.id), m])
      );
      const sm = Array.isArray(simpleMembers) ? simpleMembers : [];
      setMembers(
        sm.map((m: any) => {
          const id = String(m.id);
          const fromDir = directoryMemberById.get(id);
          return {
            id,
            name: (fromDir as any)?.name || m.name || '',
            email: '',
            role: LOGGED_IN_USER_ROLE_NAME,
            roles: [LOGGED_IN_USER_ROLE_NAME],
            activeClients: 0,
            totalRevenue: 0,
            avatarUrl: (fromDir as any)?.avatarUrl || m.avatarUrl || undefined,
            roleTitle: (fromDir as any)?.title || undefined,
            teamName: (fromDir as any)?.teamName || m.team || undefined,
          } as SalesMember;
        })
      );
      setSettings(
        s
          ? {
              ...s,
              accessDenialAutomationEnabled: s.accessDenialAutomationEnabled ?? false,
              accessDenialSystemLogEnabled: s.accessDenialSystemLogEnabled ?? false,
              accessDenialFeishuChatId: s.accessDenialFeishuChatId ?? '',
              accessDenialCreateTicketAndGroup: s.accessDenialCreateTicketAndGroup ?? false,
              accessDenialCooldownSeconds: s.accessDenialCooldownSeconds ?? 300,
              globalWatcherIds: Array.isArray(s.globalWatcherIds) ? s.globalWatcherIds : [],
            }
          : s
      );
    } catch (e) {
      console.error(e);
      showApiError(e, t('settings.error') || 'Failed to load settings');
    } finally {
      setLoading(false);
    }
  }, [showNotification, t]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSave = useCallback(async () => {
    if (!settings) return;
    setSaving(true);
    try {
      await api.updateProdIssueAutomationSettings(settings);
      showNotification(t('common.saved') || 'Saved', 'success');
      await loadData();
      await onSaved?.();
    } catch (e) {
      console.error(e);
      showNotification(t('settings.error') || 'Failed to save', 'error');
    } finally {
      setSaving(false);
    }
  }, [settings, loadData, onSaved, showNotification, t]);

  useEffect(() => {
    if (!onRegisterActions) return;
    onRegisterActions({
      save: handleSave,
      saving,
    });
  }, [onRegisterActions, handleSave, saving]);

  const tabs = useMemo(
    () => [
      { id: 'BASIC', label: t('ticket.automation.settings.tab.basic') || 'Basic Info', icon: <Info size={16} /> },
      { id: 'MODULE_WATCHERS', label: t('ticket.automation.settings.tab.moduleWatchers') || 'Module Watchers', icon: <Users size={16} /> },
      {
        id: 'ACCESS_DENIAL',
        label: t('ticket.automation.settings.tab.accessDenial') || 'Access audit',
        icon: <ShieldAlert size={16} />,
      },
      { id: 'SKILLS', label: tt('ticket.automation.settings.tab.skills', 'Skills'), icon: <Sparkles size={16} /> },
    ],
    [t]
  );

  const activeTabMeta = useMemo(() => {
    const current = tabs.find((tab) => tab.id === activeTab);
    const descriptions: Record<string, string> = {
      BASIC: t('ticket.automation.settings.subtitle') || 'Enable automation, default customer and assignee, poll interval.',
      MODULE_WATCHERS: t('ticket.automation.settings.moduleWatchers') || 'Configure watchers per module.',
      ACCESS_DENIAL:
        t('ticket.automation.settings.accessDenialSubtitle') ||
        'On 403 permission denial: system log, Feishu bot, optional ticket + group.',
      SKILLS: t('ticket.automation.settings.skills') || 'Skills used for AI preprocessing.',
    };
    return {
      title: current?.label || (t('ticket.automation.settings.title') || 'Ticket Automation Settings'),
      description: descriptions[activeTab] || '',
    };
  }, [tabs, activeTab, t]);

  if (loading || !settings) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  const memberList = members.map((m) => ({
    id: Number(m.id),
    name: m.name || '',
    avatarUrl: (m as any).avatarUrl,
    email: (m as any).email,
  }));

  const renderTabContent = () => {
    if (activeTab === 'BASIC') {
      return (
        <div className="space-y-4">
          {/* Enable Automation Card */}
          <div className={drawerCardClass}>
            <div className="flex items-center gap-3">
              <input
                type="checkbox"
                id="enabled"
                checked={settings.enabled}
                onChange={(e) => setSettings((s) => (s ? { ...s, enabled: e.target.checked } : s))}
                className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
              />
              <label htmlFor="enabled" className="text-sm font-medium text-gray-700">
                {t('ticket.automation.settings.enabled') || 'Enable automation'}
              </label>
            </div>
          </div>

          {/* Default Settings Card */}
          <div className={drawerCardClass}>
            <h3 className={drawerCardTitleClass}>
              <span className={drawerCardTitleIconClass}>
                <Info size={14} />
              </span>
              <span>{tt('ticket.automation.settings.defaultSettingsCard', 'Default Settings')}</span>
            </h3>
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    {t('ticket.automation.settings.defaultCustomer') || 'Default Customer'}
                  </label>
                  <CustomerSelect
                    customers={customers}
                    value={settings.defaultCustomerId || ''}
                    onChange={(v) => setSettings((s) => (s ? { ...s, defaultCustomerId: String(v || '') } : s))}
                    placeholder="搜索客户..."
                    searchFn={searchCustomersFn}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    {t('ticket.automation.settings.defaultAssignee') || 'Default Assignee'}
                  </label>
                  <MemberSingleSelect
                    members={memberList}
                    selectedId={settings.defaultAssigneeId ? Number(settings.defaultAssigneeId) : null}
                    onChange={(id) => setSettings((s) => (s ? { ...s, defaultAssigneeId: id != null ? String(id) : null } : s))}
                    placeholder={t('ticket.automation.settings.selectAssignee') || 'Select assignee'}
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  {t('ticket.automation.settings.globalWatchers') || 'Default watchers (all modules)'}
                </label>
                <p className="text-xs text-gray-500 mb-2">
                  {t('ticket.automation.settings.globalWatchersHint') ||
                    'When a module has no watchers below, these members are added. Per-module rows override this for that module only.'}
                </p>
                <MemberMultiSelect
                  members={memberList}
                  selectedIds={(settings.globalWatcherIds || []).map(Number)}
                  onChange={(ids) =>
                    setSettings((s) => (s ? { ...s, globalWatcherIds: ids.map(Number) } : s))
                  }
                  placeholder={t('ticket.automation.settings.selectWatchers') || 'Select watchers'}
                  className="w-full"
                />
              </div>
            </div>
          </div>

          {/* Poll Interval Card */}
          <div className={drawerCardClass}>
            <h3 className={drawerCardTitleClass}>
              <span className={drawerCardTitleIconClass}>
                <Clock3 size={14} />
              </span>
              <span>{tt('ticket.automation.settings.pollingCard', 'Polling')}</span>
            </h3>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {t('ticket.automation.settings.pollIntervalMinutes') || 'Poll Interval (minutes)'}
              </label>
              <input
                type="number"
                min={1}
                max={60}
                value={settings.pollIntervalMinutes}
                onChange={(e) =>
                  setSettings((s) => (s ? { ...s, pollIntervalMinutes: Math.max(1, parseInt(e.target.value, 10) || 5) } : s))
                }
                className="w-32 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              />
            </div>
          </div>

          {/* Advanced Settings Card */}
          <div className={drawerCardClass}>
            <h3 className={drawerCardTitleClass}>
              <span className={drawerCardTitleIconClass}>
                <Settings2 size={14} />
              </span>
              <span>{tt('ticket.automation.settings.advancedCard', 'Advanced')}</span>
            </h3>
            <details className="group" open>
              <summary className="cursor-pointer text-sm font-medium text-gray-700">
                {tt('ticket.automation.settings.advanced', 'Advanced')}
              </summary>
              <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm text-gray-600 mb-1">
                    {t('ticket.automation.settings.dedupWindowMinutes') || 'Dedup window (minutes)'}
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={settings.dedupWindowMinutes}
                    onChange={(e) =>
                      setSettings((s) => (s ? { ...s, dedupWindowMinutes: Math.max(1, parseInt(e.target.value, 10) || 60) } : s))
                    }
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm text-gray-600 mb-1">
                    {t('ticket.automation.settings.frequencyThreshold') || 'Frequency threshold'}
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={settings.frequencyThreshold}
                    onChange={(e) =>
                      setSettings((s) => (s ? { ...s, frequencyThreshold: Math.max(1, parseInt(e.target.value, 10) || 5) } : s))
                    }
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                </div>
              </div>
            </details>
          </div>
        </div>
      );
    }

    if (activeTab === 'MODULE_WATCHERS') {
      return (
        <div className="space-y-4">
          <div className={`${drawerCardClass} overflow-hidden`}>
            <h3 className={drawerCardTitleClass}>
              <span className={drawerCardTitleIconClass}>
                <Table2 size={14} />
              </span>
              <span>{tt('ticket.automation.settings.moduleWatchersCard', 'Module Watchers')}</span>
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b border-gray-200 bg-gray-50 text-left text-gray-600 font-medium">
                    <th className="py-3 px-4 whitespace-nowrap">{t('ticket.automation.settings.modulePath') || 'Path'}</th>
                    <th className="py-3 px-4 whitespace-nowrap">{t('ticket.automation.settings.moduleNameZh') || 'Name (Zh)'}</th>
                    <th className="py-3 px-4 whitespace-nowrap">{t('ticket.automation.settings.moduleNameEn') || 'Name (En)'}</th>
                    <th className="py-3 px-4 whitespace-nowrap">{t('ticket.automation.settings.watchers') || 'Watchers'}</th>
                  </tr>
                </thead>
                <tbody>
                  {FIRST_LEVEL_MENU_MODULES.map((module) => {
                    const { labelEn, labelZh } = getModuleLabels(module);
                    return (
                      <tr key={module.moduleId} className="border-b border-gray-100 hover:bg-gray-50/50">
                        <td className="py-3 px-4 font-mono text-gray-700">{module.path}</td>
                        <td className="py-3 px-4 text-gray-800">{labelZh}</td>
                        <td className="py-3 px-4 text-gray-600">{labelEn}</td>
                        <td className="py-3 px-4 min-w-[220px]">
                          <MemberMultiSelect
                            members={memberList}
                            selectedIds={(settings.moduleWatchers[module.moduleId] || []).map(Number)}
                            onChange={(ids) =>
                              setSettings((s) =>
                                s ? { ...s, moduleWatchers: { ...s.moduleWatchers, [module.moduleId]: ids.map(Number) } } : s
                              )
                            }
                            placeholder={t('ticket.automation.settings.selectWatchers') || 'Select watchers'}
                            className="w-full"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      );
    }

    if (activeTab === 'ACCESS_DENIAL') {
      return (
        <div className="space-y-4">
          {/* Intro Card */}
          <div className={drawerCardClass}>
            <h3 className={drawerCardTitleClass}>
              <span className={drawerCardTitleIconClass}>
                <Info size={14} />
              </span>
              <span>{tt('ticket.automation.settings.accessDenialOverviewCard', 'Overview')}</span>
            </h3>
            <p className="text-sm text-gray-600">
              {t('ticket.automation.settings.accessDenialIntro') ||
                'When the API gate returns 403 (missing permission), optionally mirror system logs, notify a Feishu group, and create a ticket with Feishu group — same defaults as Basic (customer, assignee, system user).'}
            </p>
          </div>

          {/* Access Denial Master Toggle Card */}
          <div className={drawerCardClass}>
            <h3 className={drawerCardTitleClass}>
              <span className={drawerCardTitleIconClass}>
                <ShieldAlert size={14} />
              </span>
              <span>{tt('ticket.automation.settings.accessDenialSwitchCard', 'Master Switch')}</span>
            </h3>
            <div className="flex items-center gap-3">
              <input
                type="checkbox"
                id="accessDenialAutomationEnabled"
                checked={settings.accessDenialAutomationEnabled}
                onChange={(e) =>
                  setSettings((s) => (s ? { ...s, accessDenialAutomationEnabled: e.target.checked } : s))
                }
                className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
              />
              <label htmlFor="accessDenialAutomationEnabled" className="text-sm font-medium text-gray-700">
                {t('ticket.automation.settings.accessDenialMaster') || 'Enable access-denial automation'}
              </label>
            </div>
          </div>

          {/* Access Denial Options Card */}
          <div className={`${drawerCardClass} space-y-4 ${!settings.accessDenialAutomationEnabled ? 'opacity-50 pointer-events-none' : ''}`}>
            <h3 className={drawerCardTitleClass}>
              <span className={drawerCardTitleIconClass}>
                <ListChecks size={14} />
              </span>
              <span>{tt('ticket.automation.settings.accessDenialOptionsCard', 'Options')}</span>
            </h3>
            <div className="flex items-center gap-3">
              <input
                type="checkbox"
                id="accessDenialSystemLogEnabled"
                checked={settings.accessDenialSystemLogEnabled}
                onChange={(e) =>
                  setSettings((s) => (s ? { ...s, accessDenialSystemLogEnabled: e.target.checked } : s))
                }
                className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
              />
              <label htmlFor="accessDenialSystemLogEnabled" className="text-sm text-gray-700">
                {t('ticket.automation.settings.accessDenialSystemLog') || 'Write to system logs (error_reports)'}
              </label>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {t('ticket.automation.settings.accessDenialFeishuChatId') || 'Feishu group chat_id (optional)'}
              </label>
              <input
                type="text"
                value={settings.accessDenialFeishuChatId}
                onChange={(e) =>
                  setSettings((s) => (s ? { ...s, accessDenialFeishuChatId: e.target.value } : s))
                }
                placeholder="oc_xxxxxxxx"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg font-mono text-sm focus:ring-2 focus:ring-blue-500 outline-none"
              />
              <p className="text-xs text-gray-500 mt-1">
                {t('ticket.automation.settings.accessDenialFeishuHint') || 'Bot must be in the group. Leave empty to skip.'}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <input
                type="checkbox"
                id="accessDenialCreateTicketAndGroup"
                checked={settings.accessDenialCreateTicketAndGroup}
                onChange={(e) =>
                  setSettings((s) => (s ? { ...s, accessDenialCreateTicketAndGroup: e.target.checked } : s))
                }
                className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
              />
              <label htmlFor="accessDenialCreateTicketAndGroup" className="text-sm text-gray-700">
                {t('ticket.automation.settings.accessDenialTicketGroup') ||
                  'Create ticket + Feishu group (uses default customer / assignee / system user from Basic)'}
              </label>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {t('ticket.automation.settings.accessDenialCooldown') || 'Cooldown (seconds)'}
              </label>
              <input
                type="number"
                min={30}
                value={settings.accessDenialCooldownSeconds}
                onChange={(e) =>
                  setSettings((s) =>
                    s
                      ? {
                          ...s,
                          accessDenialCooldownSeconds: Math.max(30, parseInt(e.target.value, 10) || 300),
                        }
                      : s
                  )
                }
                className="w-40 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
              />
              <p className="text-xs text-gray-500 mt-1">
                {t('ticket.automation.settings.accessDenialCooldownHint') ||
                  'Same user + path + required keys within this window only fires once.'}
              </p>
            </div>
          </div>
        </div>
      );
    }

    if (activeTab === 'SKILLS') {
      const skills: Array<{ id?: number; title: string; content: string | null; sortOrder: number }> =
        Array.isArray(settings.skills) ? settings.skills : [];
      const updateSkill = (idx: number, field: string, value: string) => {
        const updated = [...skills];
        updated[idx] = { ...updated[idx], [field]: value };
        setSettings((prev: any) => ({ ...prev, skills: updated }));
      };
      const addSkill = () => {
        setSettings((prev: any) => ({
          ...prev,
          skills: [...skills, { title: '', content: '', sortOrder: skills.length }],
        }));
      };
      const removeSkill = (idx: number) => {
        setSettings((prev: any) => ({
          ...prev,
          skills: skills.filter((_: any, i: number) => i !== idx),
        }));
      };
      return (
        <div className="space-y-4">
          {/* Skills Description Card */}
          <div className={drawerCardClass}>
            <h3 className={drawerCardTitleClass}>
              <span className={drawerCardTitleIconClass}>
                <MessageSquareText size={14} />
              </span>
              <span>{tt('ticket.automation.skills.descriptionCard', 'Description')}</span>
            </h3>
            <p className="text-sm text-gray-500">
              {tt(
                'ticket.automation.skills.description',
                'Define reusable skills/prompts that normalize and enrich incoming ticket context before downstream automation runs.'
              )}
            </p>
          </div>

          {/* Skills List Card */}
          <div className={`${drawerCardClass} space-y-4`}>
            <h3 className={drawerCardTitleClass}>
              <span className={drawerCardTitleIconClass}>
                <Sparkles size={14} />
              </span>
              <span>{tt('ticket.automation.skills.listCard', 'Skills')}</span>
            </h3>
            {skills.map((skill, idx) => (
              <div key={idx} className="p-4 border border-gray-200 rounded-lg space-y-3 relative bg-gray-50/50">
                <button
                  type="button"
                  onClick={() => removeSkill(idx)}
                  className="absolute top-2 right-2 p-1 text-gray-400 hover:text-red-500 transition-colors"
                >
                  <Trash2 size={14} />
                </button>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">{tt('ticket.automation.skills.fieldName', 'Name')}</label>
                  <input
                    type="text"
                    value={skill.title || ''}
                    onChange={(e) => updateSkill(idx, 'title', e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                    placeholder={tt('ticket.automation.skills.fieldNamePlaceholder', 'Enter skill name')}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">{tt('ticket.automation.skills.fieldFixes', 'Fixes')}</label>
                  <textarea
                    value={skill.content || ''}
                    onChange={(e) => updateSkill(idx, 'content', e.target.value)}
                    rows={3}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                    placeholder={tt('ticket.automation.skills.fieldFixesPlaceholder', 'Describe prompts or patching rules')}
                  />
                </div>
              </div>
            ))}
            <button
              type="button"
              onClick={addSkill}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-sm text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
            >
              <Plus size={14} /> {tt('ticket.automation.skills.add', 'Add skill')}
            </button>
          </div>
        </div>
      );
    }

    return null;
  };

  if (isDrawer) {
    return <div className="flex-1 overflow-y-auto bg-gray-50/50 p-5 space-y-4">{renderTabContent()}</div>;
  }

  return (
    <>
      <StandardCardList
        title={activeTabMeta.title}
        subtitle={activeTabMeta.description}
        tabs={tabs}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        headerActions={
          <CardListActionButton
            label={saving ? (t('settings.saving') || 'Saving...') : (t('common.save') || 'Save')}
            icon={saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
            onClick={() => void handleSave()}
            disabled={saving}
          />
        }
      >
        <div className="p-6 sm:p-8 min-h-[400px]">{renderTabContent()}</div>
      </StandardCardList>
    </>
  );
};

export default TicketAutomationSettingsPage;
