import React, { useState, useEffect } from 'react';
import { BellRing, Cloud, KeyRound, Loader2, CloudOff } from 'lucide-react';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { CloudCredential, Customer, MemberSimpleDirectoryMember } from '../../types';
import CloudCredentialsModal from '../costcontrol/CloudCredentialsModal';
import CustomerSelect from '../uicontrols/CustomerSelect';
import AliyunBalanceAlertModal from '../aliyunbilling/AliyunBalanceAlertModal';

const CLOUD_PROVIDERS = [{ id: 'Aliyun', labelKey: 'cloud.provider.aliyun' }] as const;
type BalanceAlertConfig = {
  recipientUserIds: string[];
  rules: Array<{ commodityCode: string; threshold: number }>;
};
type BalanceAlertSchedule = {
  enabled: boolean;
  mode: 'hourly' | 'daily' | 'interval';
  minute: number;
  hour: number;
  intervalMinutes: number;
};
type BalanceAlertLastRun = {
  lastRunAt?: string;
  checked?: number;
  notified?: number;
};

const DEFAULT_ALERT_SCHEDULE: BalanceAlertSchedule = {
  enabled: true,
  mode: 'hourly',
  minute: 15,
  hour: 9,
  intervalMinutes: 10,
};

interface CloudBillingSettingsProps {
  className?: string;
}

const CloudBillingSettings: React.FC<CloudBillingSettingsProps> = ({ className }) => {
  const { t } = useLanguage();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [selectedProvider, setSelectedProvider] = useState<string>('Aliyun');
  const [loadingCustomers, setLoadingCustomers] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [aliyunCredentials, setAliyunCredentials] = useState<CloudCredential[]>([]);
  const [loadingCredentials, setLoadingCredentials] = useState(false);
  const [selectedCredentialId, setSelectedCredentialId] = useState('');
  const [alertModalOpen, setAlertModalOpen] = useState(false);
  const [alertLoading, setAlertLoading] = useState(false);
  const [alertConfig, setAlertConfig] = useState<BalanceAlertConfig>({ recipientUserIds: [], rules: [] });
  const [alertMembers, setAlertMembers] = useState<MemberSimpleDirectoryMember[]>([]);
  const [alertCommodityOptions, setAlertCommodityOptions] = useState<Array<{ commodityCode: string; count: number }>>([]);
  const [alertNotice, setAlertNotice] = useState('');
  const [alertSchedule, setAlertSchedule] = useState<BalanceAlertSchedule>(DEFAULT_ALERT_SCHEDULE);
  const [scheduleSaving, setScheduleSaving] = useState(false);
  const [scheduleNotice, setScheduleNotice] = useState('');
  const [lastRunInfo, setLastRunInfo] = useState<BalanceAlertLastRun>({});

  const searchCustomersFn = React.useCallback(async (search: string): Promise<Customer[]> => {
      if (!search.trim()) return [];
      const res = await api.getCustomers({ search, limit: 50, page: 1 });
      const rows = Array.isArray((res as any)?.data) ? (res as any).data : [];
      return rows.map((c: any) => ({
          id: c.id,
          companyName: c.companyName || c.shortName || '-',
          shortName: c.shortName || c.companyName || '-',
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

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [settings] = await Promise.all([
          api.getSystemSettings(),
        ]);
        if (mounted) {
          const rawSchedule = settings?.aliyun_balance_alert_schedule_json;
          if (rawSchedule) {
            try {
              const parsed = JSON.parse(rawSchedule);
              setAlertSchedule({
                enabled: parsed?.enabled !== false,
                mode: parsed?.mode === 'daily' ? 'daily' : (parsed?.mode === 'interval' ? 'interval' : 'hourly'),
                minute: Number.isFinite(Number(parsed?.minute)) ? Math.max(0, Math.min(59, Number(parsed.minute))) : DEFAULT_ALERT_SCHEDULE.minute,
                hour: Number.isFinite(Number(parsed?.hour)) ? Math.max(0, Math.min(23, Number(parsed.hour))) : DEFAULT_ALERT_SCHEDULE.hour,
                intervalMinutes: Number.isFinite(Number(parsed?.intervalMinutes)) ? Math.max(1, Math.min(59, Number(parsed.intervalMinutes))) : DEFAULT_ALERT_SCHEDULE.intervalMinutes,
              });
            } catch (error) {
              console.error(error);
              setAlertSchedule(DEFAULT_ALERT_SCHEDULE);
            }
          }
          const rawLastRun = settings?.aliyun_balance_alert_last_run_json;
          if (rawLastRun) {
            try {
              const parsed = JSON.parse(rawLastRun);
              setLastRunInfo({
                lastRunAt: parsed?.lastRunAt,
                checked: parsed?.checked,
                notified: parsed?.notified,
              });
            } catch (error) {
              console.error(error);
              setLastRunInfo({});
            }
          }
        }
      } catch (e) {
        console.error(e);
      } finally {
        if (mounted) setLoadingCustomers(false);
      }
    })();
    return () => { mounted = false; };
  }, []);

  const selectedCustomer = customers.find((c) => String(c.id) === selectedCustomerId);
  const activeCredential = aliyunCredentials.find((item) => item.id === selectedCredentialId) || aliyunCredentials[0] || null;

  useEffect(() => {
    if (!selectedCustomerId) {
      setAliyunCredentials([]);
      setSelectedCredentialId('');
      return;
    }

    let mounted = true;
    (async () => {
      setLoadingCredentials(true);
      try {
        const result = await api.getCloudCredentials(selectedCustomerId);
        const nextCredentials = (Array.isArray(result) ? result : [])
          .filter((item) => item.provider === 'Aliyun')
          .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

        if (!mounted) return;
        setAliyunCredentials(nextCredentials);
        setSelectedCredentialId((prev) => {
          if (prev && nextCredentials.some((item) => item.id === prev)) return prev;
          return nextCredentials[0]?.id || '';
        });
      } catch (e) {
        console.error(e);
        if (!mounted) return;
        setAliyunCredentials([]);
        setSelectedCredentialId('');
      } finally {
        if (mounted) setLoadingCredentials(false);
      }
    })();

    return () => { mounted = false; };
  }, [selectedCustomerId]);

  const openAlertModal = async () => {
    if (!selectedCustomerId || !selectedCredentialId) return;
    setAlertModalOpen(true);
    setAlertLoading(true);
    try {
      const [config, members, stats] = await Promise.all([
        api.getAliyunBalanceAlertConfig(selectedCustomerId, selectedCredentialId),
        api.getMemberSimpleDirectory(),
        api.getAliyunPackageStats(selectedCustomerId, { credentialId: selectedCredentialId }),
      ]);
      setAlertConfig({
        recipientUserIds: Array.isArray(config?.recipientUserIds) ? config.recipientUserIds : [],
        rules: Array.isArray(config?.rules) ? config.rules : [],
      });
      setAlertMembers(Array.isArray(members) ? members : []);
      setAlertCommodityOptions(
        Array.isArray(stats?.Data?.Stats)
          ? stats.Data.Stats.map((item: any) => ({
            commodityCode: String(item?.CommodityCode || ''),
            count: Number(item?.Count || 0),
          })).filter((item: { commodityCode: string }) => item.commodityCode)
          : []
      );
    } catch (e) {
      console.error(e);
      setAlertConfig({ recipientUserIds: [], rules: [] });
      setAlertMembers([]);
      setAlertCommodityOptions([]);
    } finally {
      setAlertLoading(false);
    }
  };

  const saveAlertConfig = async (payload: BalanceAlertConfig) => {
    if (!selectedCustomerId || !selectedCredentialId) return;
    const result = await api.saveAliyunBalanceAlertConfig(selectedCustomerId, selectedCredentialId, payload);
    setAlertConfig({
      recipientUserIds: Array.isArray(result?.recipientUserIds) ? result.recipientUserIds : [],
      rules: Array.isArray(result?.rules) ? result.rules : [],
    });
    setAlertNotice('余额告警已保存（按不同凭证分别生效），系统每小时巡检一次并发送邮件');
    window.setTimeout(() => setAlertNotice(''), 2600);
  };

  const saveAlertSchedule = async () => {
    setScheduleSaving(true);
    try {
      const nextSchedule = {
        enabled: alertSchedule.enabled,
        mode: alertSchedule.mode,
        minute: Math.max(0, Math.min(59, Number(alertSchedule.minute) || 0)),
        hour: Math.max(0, Math.min(23, Number(alertSchedule.hour) || 0)),
        intervalMinutes: Math.max(1, Math.min(59, Number(alertSchedule.intervalMinutes) || DEFAULT_ALERT_SCHEDULE.intervalMinutes)),
      };
      await api.updateSystemSetting('aliyun_balance_alert_schedule_json', JSON.stringify(nextSchedule));
      setAlertSchedule(nextSchedule);
      setScheduleNotice('巡检规则已保存，服务端会按这里的设置执行账单告警检查');
      window.setTimeout(() => setScheduleNotice(''), 2600);
    } catch (error) {
      console.error(error);
      setScheduleNotice('巡检规则保存失败，请稍后重试');
      window.setTimeout(() => setScheduleNotice(''), 2600);
    } finally {
      setScheduleSaving(false);
    }
  };

  const [activeTab, setActiveTab] = useState<'credentials' | 'alertrules'>('credentials');

  const headerTabItems = [
    {
      id: 'credentials',
      label: t('settings.cloudBilling.credentialsTitle') || '云凭证',
      icon: <KeyRound size={14} />,
      isActive: activeTab === 'credentials',
      onClick: () => setActiveTab('credentials'),
    },
    {
      id: 'alertrules',
      label: t('settings.cloudBilling.alertRulesTab') || '告警规则',
      icon: <BellRing size={14} />,
      isActive: activeTab === 'alertrules',
      onClick: () => setActiveTab('alertrules'),
    },
  ];

  return (
    <div className={`space-y-6 ${className || ''}`}>
      {/* Drawer Annotation */}
      <div className="mb-4 p-4 bg-blue-50 border border-blue-200 rounded-xl">
        <h3 className="text-sm font-semibold text-blue-800 mb-1">
          {t('settings.cloudBilling.annotation.title') || 'What is Cloud Billing?'}
        </h3>
        <p className="text-sm text-blue-600">
          {t('settings.cloudBilling.annotation.desc') || 'Cloud Billing displays usage costs from connected cloud provider accounts (e.g., Aliyun). Configure credentials and set balance alerts to monitor spending.'}
        </p>
      </div>
      {/* Header */}
      <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
        <h4 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
          <Cloud size={16} />
          {t('settings.cloudBilling.stepTitle') || '配置云账单凭证'}
        </h4>
        <p className="text-sm text-gray-500 mt-2">
          {t('settings.cloudBilling.stepDesc') || '选择客户与云服务商后，可添加或管理该客户下的云凭证。云服务账单页面仅展示已配置凭证的客户。'}
        </p>
      </div>

      {/* Customer & Provider Selection */}
      <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
              {t('settings.cloudBilling.selectCustomer') || '选择客户'}
            </label>
            <CustomerSelect
              customers={customers}
              value={selectedCustomerId}
              onChange={(v) => setSelectedCustomerId(Array.isArray(v) ? (v[0] || '') : (v || ''))}
              disabled={loadingCustomers}
              placeholder="搜索客户..."
              className="w-full"
              searchFn={searchCustomersFn}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
              {t('settings.cloudBilling.selectProvider') || '选择云服务商'}
            </label>
            <div className="relative">
              <Cloud size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <select
                value={selectedProvider}
                onChange={(e) => setSelectedProvider(e.target.value)}
                className="w-full pl-9 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
              >
                {CLOUD_PROVIDERS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {t(p.labelKey) || p.id}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </div>

      {selectedCustomerId && (
        <>
          {/* Tabs */}
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
            <div className="border-b border-gray-100 px-4">
              <div className="flex gap-6 text-sm font-medium">
                {headerTabItems.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={tab.onClick}
                    className={`py-3 border-b-2 transition-colors flex items-center gap-2 ${
                      tab.isActive
                        ? 'border-blue-600 text-blue-600'
                        : 'border-transparent text-gray-500 hover:text-gray-700'
                    }`}
                  >
                    {tab.icon}
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-5">
              {activeTab === 'credentials' && (
                <div className="space-y-5">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-gray-500 uppercase tracking-wider">
                      {t('settings.cloudBilling.manageCredentials') || '设置凭证'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setModalOpen(true)}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 transition-colors"
                    >
                      <KeyRound size={16} />
                      {t('settings.cloudBilling.addOrManage') || '添加 / 管理凭证'}
                    </button>
                  </div>
                  <p className="text-sm text-gray-500">
                    {selectedCustomer?.companyName || selectedCustomerId} · {t(CLOUD_PROVIDERS.find((p) => p.id === selectedProvider)?.labelKey || '') || selectedProvider}
                  </p>
                </div>
              )}

              {activeTab === 'alertrules' && (
                <div className="space-y-5">
                  {/* Alert Config Card */}
                  <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                    <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                      <div>
                        <div className="text-sm font-semibold text-gray-700">余额告警（按凭证配置）</div>
                        <div className="mt-1 text-xs text-gray-500">按当前客户 + 选定阿里云凭证，将相同 CommodityCode 的剩余量聚合后与阈值比较，达到阈值时邮件通知固定成员。</div>
                      </div>
                      <button
                        type="button"
                        onClick={openAlertModal}
                        disabled={!selectedCredentialId || loadingCredentials}
                        className="inline-flex items-center justify-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {loadingCredentials ? <Loader2 size={16} className="animate-spin" /> : <BellRing size={16} />}
                        配置余额告警
                      </button>
                    </div>

                    <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
                      <div>
                        <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">选择凭证</label>
                        <select
                          value={selectedCredentialId}
                          onChange={(e) => setSelectedCredentialId(e.target.value)}
                          disabled={loadingCredentials || aliyunCredentials.length === 0}
                          className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 outline-none transition focus:border-rose-300 focus:ring-2 focus:ring-rose-100 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {aliyunCredentials.map((cred) => (
                            <option key={cred.id} value={cred.id}>
                              {(cred.remark || cred.accessKeyId)} / {cred.region || 'Global'}
                            </option>
                          ))}
                        </select>
                        <div className="mt-2 text-xs text-gray-500">
                          当前：{activeCredential ? `${activeCredential.remark || activeCredential.accessKeyId} / ${activeCredential.region || 'Global'}` : '暂无凭证'}
                        </div>
                      </div>
                      <div className="text-xs text-gray-500">
                        <div className="font-semibold text-gray-700 mb-2">巡检频率</div>
                        <div>由下方"定时规则"统一配置，服务端每分钟检查是否命中当前规则。</div>
                        <div className="mt-2 font-semibold text-gray-700 mb-2">告警触发</div>
                        <div>当聚合剩余量从阈值以上跌破到阈值内时发一次；恢复到阈值以上后再次跌破会重新告警。</div>
                      </div>
                    </div>

                    {alertNotice && (
                      <div className="mt-4 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-700">
                        {alertNotice}
                      </div>
                    )}
                  </div>

                  {/* Schedule Rules Card */}
                  <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                    <div className="text-sm font-semibold text-gray-700">定时规则</div>
                    <div className="mt-1 text-xs text-gray-500">这里配置账单告警任务的执行时间，所有凭证共用这套巡检规则。</div>

                    <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-4">
                      <label className="flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-700">
                        <input
                          type="checkbox"
                          checked={alertSchedule.enabled}
                          onChange={(e) => setAlertSchedule((prev) => ({ ...prev, enabled: e.target.checked }))}
                          className="h-4 w-4 rounded border-gray-300 text-rose-600 focus:ring-rose-500"
                        />
                        启用巡检
                      </label>

                      <div>
                        <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">规则类型</label>
                        <select
                          value={alertSchedule.mode}
                          onChange={(e) => setAlertSchedule((prev) => ({
                            ...prev,
                            mode: e.target.value === 'daily' ? 'daily' : (e.target.value === 'interval' ? 'interval' : 'hourly')
                          }))}
                          className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 outline-none transition focus:border-rose-300 focus:ring-2 focus:ring-rose-100"
                        >
                          <option value="hourly">每小时</option>
                          <option value="daily">每天</option>
                          <option value="interval">每隔</option>
                        </select>
                      </div>

                      {alertSchedule.mode === 'daily' && (
                        <div>
                          <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">小时</label>
                          <input
                            type="number"
                            min="0"
                            max="23"
                            value={alertSchedule.hour}
                            onChange={(e) => setAlertSchedule((prev) => ({ ...prev, hour: Number(e.target.value) }))}
                            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 outline-none transition focus:border-rose-300 focus:ring-2 focus:ring-rose-100"
                          />
                        </div>
                      )}

                      {alertSchedule.mode === 'interval' ? (
                        <div>
                          <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">间隔分钟</label>
                          <input
                            type="number"
                            min="1"
                            max="59"
                            value={alertSchedule.intervalMinutes}
                            onChange={(e) => setAlertSchedule((prev) => ({ ...prev, intervalMinutes: Number(e.target.value) }))}
                            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 outline-none transition focus:border-rose-300 focus:ring-2 focus:ring-rose-100"
                          />
                        </div>
                      ) : (
                        <div>
                          <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">分钟</label>
                          <input
                            type="number"
                            min="0"
                            max="59"
                            value={alertSchedule.minute}
                            onChange={(e) => setAlertSchedule((prev) => ({ ...prev, minute: Number(e.target.value) }))}
                            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 outline-none transition focus:border-rose-300 focus:ring-2 focus:ring-rose-100"
                          />
                        </div>
                      )}
                    </div>

                    <div className="mt-4 flex items-center justify-between gap-3">
                      <div className="text-xs text-gray-500">
                        当前规则：{alertSchedule.enabled ? (
                          alertSchedule.mode === 'daily'
                            ? `每天 ${String(alertSchedule.hour).padStart(2, '0')}:${String(alertSchedule.minute).padStart(2, '0')}`
                            : alertSchedule.mode === 'interval'
                              ? `每隔 ${String(alertSchedule.intervalMinutes)} 分钟`
                              : `每小时 ${String(alertSchedule.minute).padStart(2, '0')} 分`
                        ) : '已停用'}
                        {lastRunInfo.lastRunAt && (
                          <span className="ml-2 text-gray-400">
                            最近执行：{new Date(lastRunInfo.lastRunAt).toLocaleString()}，检查 {lastRunInfo.checked ?? 0}，发送 {lastRunInfo.notified ?? 0}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={saveAlertSchedule}
                        disabled={scheduleSaving}
                        className="inline-flex items-center justify-center gap-2 rounded-lg bg-rose-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {scheduleSaving && <Loader2 size={16} className="animate-spin" />}
                        保存定时规则
                      </button>
                    </div>

                    {scheduleNotice && (
                      <div className={`mt-4 rounded-lg px-3 py-2 text-sm ${scheduleNotice.includes('失败') ? 'border border-red-200 bg-red-50 text-red-700' : 'border border-green-200 bg-green-50 text-green-700'}`}>
                        {scheduleNotice}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* No Customer Selected State */}
      {!selectedCustomerId && (
        <div className="bg-white p-8 rounded-xl border border-gray-200 shadow-sm text-center">
          <CloudOff size={40} className="mx-auto text-gray-300 mb-3" />
          <p className="text-sm text-gray-500">请先选择客户以配置云账单凭证</p>
        </div>
      )}

      {selectedCustomerId && selectedCustomer && (
        <CloudCredentialsModal
          isOpen={modalOpen}
          onClose={() => setModalOpen(false)}
          customerId={selectedCustomerId}
          customerName={selectedCustomer.companyName || selectedCustomer.shortName || ''}
          allowedProviders={['Aliyun']}
          filterProvider="Aliyun"
          title={t('settings.cloudBilling.credentialsTitle') || '云账单凭证'}
          subtitle={`${t('settings.cloudBilling.selectCustomer') || '客户'}: ${selectedCustomer.companyName || ''}`}
          onCredentialsChanged={() => {}}
        />
      )}

      <AliyunBalanceAlertModal
        isOpen={alertModalOpen}
        loading={alertLoading}
        customerLabel={selectedCustomer?.companyName || selectedCustomerId}
        credentialLabel={activeCredential?.remark || activeCredential?.accessKeyId || '-'}
        members={alertMembers}
        commodityOptions={alertCommodityOptions}
        initialConfig={alertConfig}
        onClose={() => setAlertModalOpen(false)}
        onSubmit={saveAlertConfig}
      />
    </div>
  );
};

export default CloudBillingSettings;
