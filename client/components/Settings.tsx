
import React, { useMemo, useState, useEffect, useCallback } from 'react';
import { useSearchParams, Navigate } from 'react-router-dom';
import { api, ProdIssueAutomationSettings } from '../services/api';
import { useLanguage } from '../contexts/useLanguage';
import { useNotification } from '../contexts/useNotification';
import { Save, HardDrive, Building2, Wallet, Megaphone, MessageSquare, Settings2, Plus, Edit2, PlugZap, Zap, MessageCircle } from 'lucide-react';
import { useAuth } from '../contexts/useAuth';
import CompanySettings from './settings/CompanySettings';
import BankAccountsPanel, { type CompanyBankAccount } from './settings/BankAccountsPanel';
import StorageSettings, { type OssPlatformBucketCatalogItem } from './settings/StorageSettings';
import AnnouncementSettings from './settings/AnnouncementSettings';
import FeishuSettings, { type FeishuSettingsTabId } from './settings/FeishuSettings';
import TicketAutomationSettingsDrawer from './ticket/TicketAutomationSettingsDrawer';
import { parseTicketAutomationTabParam, type TicketAutomationTabId } from './ticket/ticketAutomationConstants';
import McpSettings from './settings/McpSettings';
import StandardMainPage from './uicontrols/StandardMainPage';
import StandardCardList from './uicontrols/StandardCardList';
import StandardDrawer from './uicontrols/StandardDrawer';
import CardListActionButton from './uicontrols/CardListActionButton';
import { canViewPageTab, canAccessAutomationSettingsPage } from '../utils/accessControl';
import { SETTINGS_TAB_KEY, type SettingsTabId } from '../constants/permissions';

interface SettingsProps {
  className?: string;
}

const Settings: React.FC<SettingsProps> = ({ className }) => {
  const { t } = useLanguage();
  const { showNotification, showApiError } = useNotification();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const allowedSettingsTabs = useMemo(() => {
    const all: SettingsTabId[] = [
      'COMPANY',
      'STORAGE',
      'ANNOUNCEMENTS',
      'FEISHU',
      'MCP',
    ];
    return all.filter((id) => canViewPageTab(user, SETTINGS_TAB_KEY, id));
  }, [user]);
  const allowedTabSet = useMemo(() => new Set(allowedSettingsTabs), [allowedSettingsTabs]);
  const rawTab = String(searchParams.get('tab') || '').trim();
  const activeTab =
    allowedTabSet.has(rawTab as SettingsTabId) ? rawTab : (allowedSettingsTabs[0] ?? 'COMPANY');

  useEffect(() => {
    if (!allowedSettingsTabs.length) return;
    // Legacy `tab=BANKING` URLs are migrated in a dedicated effect (may switch to Company + bank sub-tab).
    if (rawTab === 'BANKING') return;
    if (!allowedTabSet.has(rawTab as SettingsTabId) && allowedSettingsTabs[0]) {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('tab', allowedSettingsTabs[0]);
          return next;
        },
        { replace: true },
      );
    }
  }, [allowedTabSet, allowedSettingsTabs, rawTab, setSearchParams]);

  const setActiveTab = (tab: string) => {
    setSearchParams(prev => {
        const newParams = new URLSearchParams(prev);
        newParams.set('tab', tab);
        return newParams;
    }, { replace: true });
  };

  const [settings, setSettings] = useState<Record<string, string>>({});
  const [ossPlatformBucketsCatalog, setOssPlatformBucketsCatalog] = useState<OssPlatformBucketCatalogItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [isTabDrawerOpen, setIsTabDrawerOpen] = useState(false);
  const [feishuIntegrationDrawerOpen, setFeishuIntegrationDrawerOpen] = useState(false);
  const [automationDrawerOpen, setAutomationDrawerOpen] = useState(false);
  const [automationDrawerInitialTab, setAutomationDrawerInitialTab] = useState<TicketAutomationTabId>('BASIC');
  const [automationPreview, setAutomationPreview] = useState<ProdIssueAutomationSettings | null>(null);
  const [automationPreviewLoading, setAutomationPreviewLoading] = useState(false);
  const [feishuDrawerTab, setFeishuDrawerTab] = useState<FeishuSettingsTabId>('basic');
  const [feishuDrawerActions, setFeishuDrawerActions] = useState<{ save: () => void; saving: boolean; canSave: boolean } | null>(null);

  const [companyDrawerTab, setCompanyDrawerTab] = useState<'PROFILE' | 'BANK_ACCOUNTS'>('PROFILE');
  const [companyBankAccounts, setCompanyBankAccounts] = useState<CompanyBankAccount[]>([]);
  const [companyBankAccountsLoading, setCompanyBankAccountsLoading] = useState(false);
  const closeTabDrawer = () => {
    setIsTabDrawerOpen(false);
    setCompanyDrawerTab('PROFILE');
  };

  useEffect(() => {
    if (rawTab !== 'BANKING') return;
    if (allowedTabSet.has('COMPANY')) {
      setCompanyDrawerTab('BANK_ACCOUNTS');
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('tab', 'COMPANY');
          return next;
        },
        { replace: true },
      );
    } else {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('tab', allowedSettingsTabs[0] ?? 'COMPANY');
          return next;
        },
        { replace: true },
      );
    }
  }, [rawTab, allowedTabSet, allowedSettingsTabs, setSearchParams]);

  const tabs = useMemo(() => {
    const all = [
      { id: 'COMPANY', label: t('settings.tab.company'), icon: <Building2 size={16} /> },
      { id: 'STORAGE', label: t('settings.tab.storage'), icon: <HardDrive size={16} /> },
      { id: 'ANNOUNCEMENTS', label: t('settings.tab.announcements') || 'Announcements', icon: <Megaphone size={16} /> },
      { id: 'FEISHU', label: t('settings.tab.feishu'), icon: <MessageSquare size={16} /> },
      { id: 'MCP', label: 'MCP Services', icon: <PlugZap size={16} /> },
    ] as const;
    return all.filter((tab) => allowedTabSet.has(tab.id as SettingsTabId));
  }, [t, allowedTabSet]);
  const cardListTabs = allowedSettingsTabs.length > 1 ? tabs : [];
  const activeTabMeta = useMemo(() => {
    const current = tabs.find((tab) => tab.id === activeTab);
    const descriptions: Record<string, string> = {
      COMPANY: t('settings.tab.description.company') || 'Manage company profile, branding, bank accounts, and organization details.',
      STORAGE: t('settings.tab.description.storage') || 'Manage object storage endpoint, bucket, and access settings.',
      ANNOUNCEMENTS: t('settings.tab.description.announcements') || 'Create and maintain system-wide announcement content.',
      FEISHU: t('settings.tab.description.feishu') || 'Configure Feishu integration credentials and bot options.',
      MCP: 'Configure MCP remote access for AI clients (Cursor, Claude Desktop, Cline).'
    };
    return {
      title: current?.label || (t('settings.title') || 'System Configuration'),
      description: descriptions[activeTab] || (t('settings.subtitle') || '')
    };
  }, [tabs, activeTab, t]);

  const mainDrawerHeaderTabs = useMemo(() => {
    if (activeTab === 'COMPANY') {
      return [
        {
          id: 'company-profile',
          label: t('settings.company.drawerTabProfile') || 'Company Profile',
          icon: <Building2 size={14} />,
          isActive: companyDrawerTab === 'PROFILE',
          onClick: () => setCompanyDrawerTab('PROFILE'),
        },
        {
          id: 'company-bank',
          label: t('settings.company.drawerTabBankAccounts') || 'Bank Accounts',
          icon: <Wallet size={14} />,
          isActive: companyDrawerTab === 'BANK_ACCOUNTS',
          onClick: () => setCompanyDrawerTab('BANK_ACCOUNTS'),
        },
      ];
    }
    return undefined;
  }, [activeTab, companyDrawerTab, t]);

  useEffect(() => {
    const tabsNeedingSettings = new Set<SettingsTabId>(['COMPANY', 'STORAGE', 'MCP']);
    if (tabsNeedingSettings.has(activeTab as SettingsTabId)) {
      void loadSettings();
    }
  }, [activeTab]);

  useEffect(() => {
    if (activeTab !== 'FEISHU') return;
    void loadFeishuSettings();
  }, [activeTab]);

  useEffect(() => {
    if (activeTab !== 'FEISHU' || !canAccessAutomationSettingsPage(user)) {
      setAutomationPreview(null);
      return;
    }
    let cancelled = false;
    setAutomationPreviewLoading(true);
    void api
      .getProdIssueAutomationSettings()
      .then((s) => {
        if (!cancelled) setAutomationPreview(s);
      })
      .catch(() => {
        if (!cancelled) setAutomationPreview(null);
      })
      .finally(() => {
        if (!cancelled) setAutomationPreviewLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab, user]);

  const feishuDrawerParam = searchParams.get('feishuDrawer');
  const autoTabParam = searchParams.get('autoTab');
  useEffect(() => {
    if (activeTab !== 'FEISHU' || !feishuDrawerParam) return;
    const autoTab = parseTicketAutomationTabParam(autoTabParam);
    if (feishuDrawerParam === 'integration') {
      setFeishuIntegrationDrawerOpen(true);
    } else if (feishuDrawerParam === 'automation' && canAccessAutomationSettingsPage(user)) {
      setAutomationDrawerInitialTab(autoTab ?? 'BASIC');
      setAutomationDrawerOpen(true);
    }
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('feishuDrawer');
        next.delete('autoTab');
        return next;
      },
      { replace: true }
    );
  }, [activeTab, feishuDrawerParam, autoTabParam, user, setSearchParams]);

  const loadSettings = async () => {
    try {
      const data = await api.getSettings();
      const raw = data as Record<string, unknown>;
      const catalog = raw?.oss_platform_buckets_catalog;
      setOssPlatformBucketsCatalog(Array.isArray(catalog) ? (catalog as OssPlatformBucketCatalogItem[]) : []);
      const { oss_platform_buckets_catalog: _drop, ai_platform_models_catalog: _aiDrop, ...rest } = raw;
      setSettings(rest as Record<string, string>);
    } catch (error) {
      console.error('Failed to load settings', error);
      showApiError(error, t('settings.error') || 'Failed to load settings');
    }
  };

  const loadFeishuSettings = async () => {
    try {
      const response = await api.getFeishuSettings();
      const feishuSettings = response?.data && typeof response.data === 'object' ? response.data : response;
      if (!feishuSettings || typeof feishuSettings !== 'object') return;
      setSettings((prev) => ({ ...prev, ...feishuSettings }));
    } catch (error) {
      console.error('Failed to load Feishu settings', error);
      showApiError(error, t('settings.error') || 'Failed to load settings');
    }
  };

  const loadCompanyBankAccounts = useCallback(async () => {
    setCompanyBankAccountsLoading(true);
    try {
      const data = await api.getCompanyBankAccounts();
      setCompanyBankAccounts(Array.isArray(data) ? data : []);
    } catch {
      setCompanyBankAccounts([]);
    } finally {
      setCompanyBankAccountsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab !== 'COMPANY') return;
    void loadCompanyBankAccounts();
  }, [activeTab, loadCompanyBankAccounts]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const target = e.target;
    const name = target.name;
    const fieldValue =
      target instanceof HTMLInputElement && target.type === 'checkbox'
        ? (target.checked ? 'true' : 'false')
        : target.value;
    setSettings((prev) => ({
      ...prev,
      [name]: fieldValue
    }));
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploadingLogo(true);
    try {
      const uploadResponse = await api.uploadFile(file, 'logos');
      const url = uploadResponse.url || uploadResponse.ossUrl || uploadResponse;
      setSettings(prev => ({ ...prev, company_logo: url }));
      showNotification(t('settings.notifications.logoUploadSuccess') || 'Logo uploaded successfully', 'success');
    } catch (e) {
      console.error(e);
      showNotification(t('settings.notifications.logoUploadFailed') || 'Failed to upload logo', 'error');
    } finally {
      setIsUploadingLogo(false);
    }
  };

  const saveSettingsValues = async () => {
    setSaving(true);
    try {
      const { oss_platform_buckets_catalog: _c, ai_platform_models_catalog: _ai, ...payload } = settings as unknown as Record<string, unknown>;
      await api.saveSettings(payload);
      // Re-fetch from server so UI always reflects persisted values (including masked secrets).
      await loadSettings();
      showNotification(t('settings.success'), 'success');
      if (activeTab === 'STORAGE') {
        closeTabDrawer();
      }
    } catch (error) {
      showNotification(t('settings.error'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const showAddAction =
    activeTab === 'COMPANY' && companyDrawerTab === 'BANK_ACCOUNTS';
  const showEditAction = true;
  const showSaveInMainSettingsDrawer =
    (activeTab === 'COMPANY' && companyDrawerTab === 'PROFILE') ||
    activeTab === 'STORAGE' ||
    activeTab === 'MCP';

  const maskSecret = (value?: string) => {
    const text = String(value || '').trim();
    if (!text) return '-';
    if (text.length <= 4) return '****';
    return `${text.slice(0, 2)}****${text.slice(-2)}`;
  };

  const getSummaryValue = (key: string, fallback = '-') => {
    const value = String(settings[key] || '').trim();
    return value || fallback;
  };

  const hasAnyConfigured = (keys: string[]) => keys.some((key) => String(settings[key] || '').trim() !== '');

  const SummaryCard: React.FC<{
    title: string;
    description?: string;
    fields: Array<{ label: string; value: React.ReactNode }>;
    isConfigured: boolean;
    className?: string;
    headerRight?: React.ReactNode;
  }> = ({ title, description, fields, isConfigured, className, headerRight }) => (
    <div className={`rounded-xl border border-gray-200 bg-white p-5 ${className || ''}`.trim()}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h4 className="text-sm font-semibold text-gray-800">{title}</h4>
          {description ? <p className="mt-1 text-xs text-gray-500">{description}</p> : null}
        </div>
        <div className="flex items-center gap-2 shrink-0 ml-2">
          {headerRight}
          <span
            className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold ${
              isConfigured ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'
            }`}
          >
            {isConfigured ? (t('settings.status.configured') || 'Configured') : (t('settings.status.notConfigured') || 'Not Configured')}
          </span>
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {fields.map((item, index) => (
          <div key={`${item.label}-${index}`}>
            <p className="text-xs uppercase tracking-wide font-semibold text-gray-500">{item.label}</p>
            <div
              className={`mt-1 text-sm text-gray-800 ${typeof item.value === 'string' ? 'break-all' : ''}`}
            >
              {item.value}
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  const renderReadOnlySummary = () => {
    if (activeTab === 'COMPANY') {
      const bankAccountsSummaryValue = companyBankAccountsLoading ? (
        <span className="text-gray-500">{t('common.loading') || 'Loading...'}</span>
      ) : companyBankAccounts.length === 0 ? (
        <span className="text-gray-500">{t('settings.bank.summaryEmpty') || 'No bank accounts on file.'}</span>
      ) : (
        <div className="space-y-3">
          {companyBankAccounts.map((acc) => (
            <div
              key={acc.id}
              className="rounded-lg border border-gray-100 bg-gray-50/80 p-3 text-sm text-gray-800 space-y-1"
            >
              <div className="font-semibold text-gray-900">{acc.bankName || '—'}</div>
              <div>
                <span className="text-gray-500">{t('settings.bank.accountNumber') || 'Account Number'}: </span>
                {acc.accountNumber || '—'}
              </div>
              <div>
                <span className="text-gray-500">{t('settings.bank.taxNumberId') || 'Tax Number (ID)'}: </span>
                {acc.taxNumber || '—'}
              </div>
              {(acc.bankAddress || acc.contactPhone || acc.contactAddress) ? (
                <div className="pt-1 text-xs text-gray-600 space-y-0.5">
                  {acc.bankAddress ? <div>{acc.bankAddress}</div> : null}
                  {acc.contactPhone ? <div>{acc.contactPhone}</div> : null}
                  {acc.contactAddress ? <div>{acc.contactAddress}</div> : null}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      );

      return (
        <div className="space-y-4">
          <SummaryCard
            title={t('settings.tab.company') || 'Company Profile'}
            isConfigured={hasAnyConfigured([
              'company_name',
              'company_short_name',
              'company_tax_id',
              'company_phone',
              'company_email',
              'company_website',
              'company_address',
              'company_logo',
            ])}
            fields={[
              { label: t('settings.company.name') || 'Company Name', value: getSummaryValue('company_name') },
              { label: t('settings.company.shortName') || 'Short Name', value: getSummaryValue('company_short_name') },
              { label: t('settings.company.taxId') || 'Tax ID', value: getSummaryValue('company_tax_id') },
              { label: t('settings.company.phone') || 'Phone', value: getSummaryValue('company_phone') },
              { label: t('settings.company.email') || 'Email', value: getSummaryValue('company_email') },
              { label: t('settings.company.website') || 'Website', value: getSummaryValue('company_website') },
              { label: t('settings.company.address') || 'Address', value: getSummaryValue('company_address') },
              {
                label: t('settings.company.logo') || 'Logo',
                value: String(settings.company_logo || '').trim() ? (
                  <img
                    src={settings.company_logo}
                    alt={t('settings.company.logo') || 'Company logo'}
                    className="max-h-24 max-w-full rounded-lg border border-gray-200 bg-gray-50 object-contain"
                  />
                ) : (
                  getSummaryValue('company_logo')
                ),
              },
            ]}
          />
          <SummaryCard
            title={t('settings.bank.title') || 'Bank Accounts'}
            isConfigured={companyBankAccounts.length > 0}
            fields={[
              {
                label: t('settings.bank.summaryAccountsLabel') || 'Registered Accounts',
                value: bankAccountsSummaryValue,
              },
            ]}
          />
        </div>
      );
    }

    if (activeTab === 'STORAGE') {
      const mode = (settings.oss_storage_mode || 'custom').trim().toLowerCase();
      const platformConfigured = mode === 'platform' && String(settings.oss_platform_bucket_id || '').trim() !== '';
      const customConfigured = hasAnyConfigured([
        'oss_region',
        'oss_endpoint',
        'oss_bucket',
        'oss_access_key_id',
        'oss_access_key_secret',
      ]);
      const isConfigured = mode === 'platform' ? platformConfigured : customConfigured;
      const catalogName =
        mode === 'platform' && settings.oss_platform_bucket_id
          ? ossPlatformBucketsCatalog.find((r) => String(r.id) === String(settings.oss_platform_bucket_id))?.name
          : '';
      const fields =
        mode === 'platform'
          ? [
              { label: t('settings.oss.summary.mode') || 'Storage Mode', value: t('settings.oss.mode.platform') || 'Platform Bucket' },
              ...(catalogName
                ? [{ label: t('settings.oss.platformCatalog') || 'Platform Bucket', value: catalogName }]
                : []),
              { label: t('settings.oss.summary.bucketId') || 'Catalog Id', value: getSummaryValue('oss_platform_bucket_id') },
            ]
          : [
              { label: t('settings.oss.summary.mode') || 'Storage Mode', value: t('settings.oss.mode.custom') || 'Custom Storage' },
              { label: t('settings.oss.region') || 'Region', value: getSummaryValue('oss_region', 'oss-cn-hangzhou') },
              { label: t('settings.oss.endpoint') || 'Endpoint', value: getSummaryValue('oss_endpoint') },
              { label: t('settings.oss.bucket') || 'Bucket', value: getSummaryValue('oss_bucket') },
            ];
      return (
        <SummaryCard
          title={t('settings.tab.storage') || 'Storage'}
          isConfigured={isConfigured}
          fields={fields}
        />
      );
    }

    if (activeTab === 'MCP') {
      return (
        <SummaryCard
          title="MCP Services"
          isConfigured={settings.mcp_enabled === 'true'}
          fields={[
            { label: 'Status', value: settings.mcp_enabled === 'true' ? 'Enabled' : 'Disabled' },
            { label: 'Permission', value: (settings.mcp_permission || 'read').charAt(0).toUpperCase() + (settings.mcp_permission || 'read').slice(1) },
            { label: 'Token', value: settings.mcp_token ? 'Configured' : 'Not Set' }
          ]}
        />
      );
    }

    if (activeTab === 'FEISHU') {
      const automationFields =
        automationPreviewLoading
          ? [{ label: t('common.loading') || 'Loading', value: '—' }]
          : automationPreview
            ? [
                {
                  label: t('settings.feishu.automationList.enabled'),
                  value: automationPreview.enabled
                    ? t('common.enabled')
                    : t('common.disabled'),
                },
                {
                  label: t('settings.feishu.automationList.pollIntervalMinutes'),
                  value: String(automationPreview.pollIntervalMinutes ?? '—'),
                },
                {
                  label: t('settings.feishu.automationList.accessDenial'),
                  value: automationPreview.accessDenialAutomationEnabled
                    ? t('common.enabled')
                    : t('common.disabled'),
                },
              ]
            : [{ label: t('settings.error') || 'Error', value: '—' }];

      return (
        <div className="space-y-4">
          <SummaryCard
            title={t('settings.feishu.integrationSummaryTitle') || 'Feishu Integration'}
            isConfigured={hasAnyConfigured([
              'feishu_app_id',
              'feishu_app_secret',
              'feishu_encrypt_key',
              'feishu_verification_token',
            ])}
            fields={[
              { label: t('settings.feishu.summary.appId'), value: getSummaryValue('feishu_app_id') },
              { label: t('settings.feishu.summary.appSecret'), value: maskSecret(settings.feishu_app_secret) },
              { label: t('settings.feishu.summary.encryptKey'), value: maskSecret(settings.feishu_encrypt_key) },
              { label: t('settings.feishu.summary.verificationToken'), value: maskSecret(settings.feishu_verification_token) },
              {
                label: t('settings.feishu.botEnabled'),
                value:
                  getSummaryValue('feishu_bot_enabled', 'false') === 'true'
                    ? t('common.enabled')
                    : t('common.disabled'),
              },
              {
                label: t('settings.feishu.longConnection'),
                value:
                  getSummaryValue('feishu_use_long_connection', 'true') === 'true'
                    ? t('common.enabled')
                    : t('common.disabled'),
              },
              {
                label: t('settings.feishu.qrLoginEnabled'),
                value:
                  getSummaryValue('feishu_qr_login_enabled', 'false') === 'true'
                    ? t('common.enabled')
                    : t('common.disabled'),
              },
            ]}
          />
          {canAccessAutomationSettingsPage(user) ? (
            <SummaryCard
              title={t('settings.feishu.automationSummaryTitle') || 'Ticket Automation'}
              isConfigured={Boolean(automationPreview?.enabled)}
              fields={automationFields}
            />
          ) : null}
        </div>
      );
    }

    if (activeTab === 'ANNOUNCEMENTS') {
      return (
        <SummaryCard
          title={t('settings.tab.announcements') || 'Announcements'}
          isConfigured
          fields={[
            { label: t('settings.summary.mode') || 'Mode', value: t('settings.summary.announcementsMode') || 'Managed as announcement list' },
            { label: t('settings.summary.primaryAction') || 'Primary Action', value: t('settings.summary.announcementsAction') || 'Use Add or Edit to create and update announcements' }
          ]}
        />
      );
    }

    return null;
  };

  const renderTabBody = () => {
    if (activeTab === 'ANNOUNCEMENTS') {
      return <AnnouncementSettings />;
    }

    if (activeTab === 'MCP') {
      return (
        <McpSettings
          settings={settings}
          handleChange={handleChange}
        />
      );
    }

    return (
      <div className="space-y-6">
        {activeTab === 'COMPANY' && companyDrawerTab === 'PROFILE' && (
          <CompanySettings
            settings={settings}
            handleChange={handleChange}
            handleLogoUpload={handleLogoUpload}
            isUploadingLogo={isUploadingLogo}
          />
        )}

        {activeTab === 'COMPANY' && companyDrawerTab === 'BANK_ACCOUNTS' && (
          <BankAccountsPanel onAccountsChanged={() => void loadCompanyBankAccounts()} />
        )}

        {activeTab === 'STORAGE' && (
          <StorageSettings
            settings={settings}
            ossPlatformBucketsCatalog={ossPlatformBucketsCatalog}
            handleChange={handleChange}
          />
        )}
      </div>
    );
  };

  const drawerFooterActions = (showSaveInMainSettingsDrawer ? [
    {
      id: 'cancel',
      label: t('common.cancel') || 'Cancel',
      onClick: closeTabDrawer,
      variant: 'secondary' as const
    },
    {
      id: 'save',
      label: saving ? (t('settings.saving') || 'Saving...') : (t('settings.save') || 'Save'),
      onClick: () => {
        void saveSettingsValues();
      },
      icon: saving ? <span className="animate-spin w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full" /> : <Save size={14} />,
      disabled: saving,
      variant: 'primary' as const
    }
  ] : [
    {
      id: 'close',
      label: t('common.close') || 'Close',
      onClick: closeTabDrawer,
      variant: 'secondary' as const
    }
  ]);

  if (rawTab === 'AI_MODELS') {
    return <Navigate to="/ai-llm" replace />;
  }

  return (
    <>
      <StandardMainPage
        pageIcon={<Settings2 className="text-indigo-600" size={22} />}
        title={t('settings.title')}
        subtitle={t('settings.subtitle')}
        middleClassName="space-y-6"
      >
        <StandardCardList
          title={activeTabMeta.title}
          subtitle={activeTabMeta.description}
          tabs={cardListTabs}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          headerActions={(
            <>
              {showAddAction ? (
                <CardListActionButton
                  label={t('common.add') || 'Add'}
                  icon={<Plus size={16} />}
                  onClick={() => {
                    if (activeTab === 'COMPANY') {
                      setCompanyDrawerTab('BANK_ACCOUNTS');
                    }
                    setIsTabDrawerOpen(true);
                  }}
                />
              ) : null}
              {showEditAction ? (
                <CardListActionButton
                  label={t('common.edit') || 'Edit'}
                  icon={<Edit2 size={16} />}
                  onClick={() => {
                    if (activeTab === 'FEISHU') {
                      setFeishuDrawerTab('basic');
                      setFeishuIntegrationDrawerOpen(true);
                      return;
                    }
                    if (activeTab === 'COMPANY') {
                      setCompanyDrawerTab('PROFILE');
                    }
                    setIsTabDrawerOpen(true);
                  }}
                  variant={showAddAction ? 'secondary' : 'primary'}
                />
              ) : null}
            </>
          )}
        >
          <div className="p-6 sm:p-8 min-h-[600px]">
            {renderReadOnlySummary()}
          </div>
        </StandardCardList>
      </StandardMainPage>

      <StandardDrawer
        isOpen={isTabDrawerOpen}
        onClose={closeTabDrawer}
        title={tabs.find((tab) => tab.id === activeTab)?.label || (t('settings.title') || 'Settings')}
        subtitle={t('settings.subtitle')}
        widthClass="MiddleDrawerWidth"
        headerIcon={<Settings2 size={18} />}
        headerGradientClass="bg-gradient-to-r from-indigo-600 to-blue-700"
        headerTabItems={mainDrawerHeaderTabs}
        footerRightActions={drawerFooterActions}
      >
        {renderTabBody()}
      </StandardDrawer>

      <StandardDrawer
        isOpen={feishuIntegrationDrawerOpen}
        onClose={() => {
          setFeishuIntegrationDrawerOpen(false);
          setFeishuDrawerTab('basic');
          setFeishuDrawerActions(null);
        }}
        title={t('settings.feishu.integrationSummaryTitle') || 'Feishu Integration'}
        subtitle={t('settings.tab.description.feishu') || ''}
        widthClass="MiddleDrawerWidth"
        headerIcon={<MessageSquare size={18} />}
        headerGradientClass="bg-gradient-to-r from-indigo-600 to-blue-700"
        headerTabItems={[
          {
            id: 'feishu-basic',
            label: t('settings.feishu.tab.basic') || 'Basic Configuration',
            icon: <Settings2 size={14} />,
            isActive: feishuDrawerTab === 'basic',
            onClick: () => setFeishuDrawerTab('basic'),
          },
          {
            id: 'feishu-message',
            label: t('settings.feishu.tab.message') || 'Message and Reply',
            icon: <MessageSquare size={14} />,
            isActive: feishuDrawerTab === 'message',
            onClick: () => setFeishuDrawerTab('message'),
          },
          {
            id: 'feishu-automation',
            label: t('settings.feishu.tab.automation') || 'Automation Push',
            icon: <Zap size={14} />,
            isActive: feishuDrawerTab === 'automation',
            onClick: () => setFeishuDrawerTab('automation'),
          },
          {
            id: 'feishu-rules',
            label: t('settings.feishu.tab.rules') || 'Auto Reply Rules',
            icon: <MessageCircle size={14} />,
            isActive: feishuDrawerTab === 'rules',
            onClick: () => setFeishuDrawerTab('rules'),
          },
        ]}
        footerRightActions={[
          ...(feishuDrawerActions ? [
            {
              id: 'feishu-integration-save',
              label: feishuDrawerActions.saving ? (t('settings.saving') || 'Saving...') : (t('settings.save') || 'Save'),
              onClick: () => feishuDrawerActions.save(),
              icon: feishuDrawerActions.saving ? <span className="animate-spin w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full" /> : <Save size={14} />,
              disabled: !feishuDrawerActions.canSave || feishuDrawerActions.saving,
              variant: 'primary' as const
            }
          ] : []),
          {
            id: 'feishu-integration-close',
            label: t('common.close') || 'Close',
            onClick: () => {
              setFeishuIntegrationDrawerOpen(false);
              setFeishuDrawerTab('basic');
              setFeishuDrawerActions(null);
            },
            variant: 'secondary' as const,
          },
        ]}
      >
        {feishuIntegrationDrawerOpen ? (
          <FeishuSettings
            settings={settings}
            handleChange={handleChange}
            onSaveSuccess={async () => {
              await loadFeishuSettings();
            }}
            activeTab={feishuDrawerTab}
            onRegisterDrawerActions={setFeishuDrawerActions}
          />
        ) : null}
      </StandardDrawer>

      <TicketAutomationSettingsDrawer
        isOpen={automationDrawerOpen}
        onClose={() => setAutomationDrawerOpen(false)}
        initialTab={automationDrawerInitialTab}
        canSave={canAccessAutomationSettingsPage(user)}
        onSaved={async () => {
          try {
            const s = await api.getProdIssueAutomationSettings();
            setAutomationPreview(s);
          } catch {
            setAutomationPreview(null);
          }
        }}
      />
    </>
  );
};

export default Settings;
