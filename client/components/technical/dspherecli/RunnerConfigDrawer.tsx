import React from 'react';
import { Code2, Compass, Gauge, Layers, Loader2, Save, Settings2, Timer } from 'lucide-react';
import type { QARunnerUserConfig, VibeCodeAgentConfig } from '../../../types';
import StandardDrawer from '../../uicontrols/StandardDrawer';
import { getVibeAgentBrandMeta } from '../../uicontrols/VibeAgentBrand';
import StandardCombox from '../../uicontrols/StandardCombox';

export type RunnerProfileHostOs = 'windows' | 'macos' | 'linux';
type RunnerConfigDrawerTab = 'basic' | 'runtime' | 'scheduler' | 'navigator' | 'orchestrator' | 'codeAgent';
type RunnerConfigDrawerMode = 'add' | 'edit';

interface RunnerConfigFormState {
  jobFolderPath: string;
  userRole: QARunnerUserConfig['userRole'];
  settings: NonNullable<QARunnerUserConfig['settings']>;
}

interface RunnerConfigDrawerProps {
  t: (key: string) => string;
  getI18nText: (key: string, fallback: string) => string;
  isOpen: boolean;
  onClose: () => void;
  mode: RunnerConfigDrawerMode;
  tab: RunnerConfigDrawerTab;
  setTab: React.Dispatch<React.SetStateAction<RunnerConfigDrawerTab>>;
  saving: boolean;
  form: RunnerConfigFormState;
  setForm: React.Dispatch<React.SetStateAction<RunnerConfigFormState>>;
  roleOptions: Array<QARunnerUserConfig['userRole']>;
  missingHostOses: RunnerProfileHostOs[];
  hostOs: RunnerProfileHostOs;
  onHostOsChange: (next: RunnerProfileHostOs) => void;
  getHostOsDisplayLabel: (os: RunnerProfileHostOs) => string;
  onSave: () => Promise<void> | void;
  codeAgents: VibeCodeAgentConfig[];
  codeAgentsLoading: boolean;
  formatDateTime: (value?: string) => string;
}

const normalizePlatformToHostOs = (platform: string | null | undefined): RunnerProfileHostOs => {
  const v = String(platform || '').trim().toLowerCase();
  if (v === 'linux') return 'linux';
  if (v === 'mac' || v === 'macos' || v === 'darwin') return 'macos';
  return 'windows';
};

const RunnerOsIcon: React.FC<{ os: RunnerProfileHostOs; size?: number }> = ({ os, size = 18 }) => {
  if (os === 'windows') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className="flex-shrink-0">
        <path d="M3 5.548l7.206-0.98v6.953H3V5.548z" fill="#0078D4"/>
        <path d="M11.2 4.46L21 3v8.521h-9.8V4.46z" fill="#0078D4"/>
        <path d="M11.2 12.479H21V21l-9.8-1.375V12.479z" fill="#0078D4"/>
        <path d="M3 12.479h7.206v6.87L3 18.441V12.479z" fill="#0078D4"/>
      </svg>
    );
  }
  if (os === 'macos') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className="flex-shrink-0">
        <path d="M18.71 19.5c-0.83 1.24-1.71 2.45-3.05 2.47-1.34 0.03-1.77-0.79-3.29-0.79-1.53 0-2 0.77-3.27 0.82-1.31 0.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c0.87-1.52 2.43-2.48 4.12-2.51 1.28-0.02 2.5 0.87 3.29 0.87 0.78 0 2.26-1.07 3.8-0.91 0.65 0.03 2.47 0.26 3.64 1.98-0.09 0.06-2.17 1.28-2.15 3.81 0.03 3.02 2.65 4.03 2.68 4.04-0.03 0.08-0.42 1.44-1.38 2.83M13 3.5c0.73-0.83 1.94-1.46 2.94-1.5 0.13 1.17-0.34 2.35-1.04 3.19-0.69 0.84-1.83 1.5-2.95 1.42-0.15-1.15 0.41-2.35 1.05-3.11z" fill="#555555"/>
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className="flex-shrink-0">
      <path d="M12.504 0c-0.155 0-0.312 0.015-0.47 0.043C8.082 0.693 5.424 2.457 5.424 5.235c0 2.068 1.193 3.607 3.472 4.586-1.188 0.617-2.062 1.265-2.614 1.95-0.756 0.935-1.136 2.065-1.136 3.386 0 2.696 1.928 4.843 5.37 4.843 3.3 0 5.904-2.052 5.904-5.043 0-1.404-0.456-2.543-1.356-3.398-0.678-0.638-1.543-1.076-2.608-1.41l-1.97-0.606c-1.246-0.385-1.87-0.916-1.87-1.592 0-0.874 0.81-1.524 2.11-1.524 1.532 0 2.492 0.795 2.492 2.014h3.156c0-2.673-1.88-4.441-5.47-4.441zm-0.358 12.052c1.428 0.416 2.146 1.058 2.146 1.925 0 1.128-0.978 1.938-2.336 1.938-1.52 0-2.454-0.826-2.454-2.164 0-0.864 0.45-1.47 1.33-1.802l1.314 0.103z" fill="#E95420"/>
      <circle cx="12" cy="12" r="11" stroke="#E95420" strokeWidth="1" fill="none"/>
    </svg>
  );
};

const RunnerConfigDrawer: React.FC<RunnerConfigDrawerProps> = ({
  t,
  getI18nText,
  isOpen,
  onClose,
  mode,
  tab,
  setTab,
  saving,
  form,
  setForm,
  roleOptions,
  missingHostOses,
  hostOs,
  onHostOsChange,
  getHostOsDisplayLabel,
  onSave,
  codeAgents,
  codeAgentsLoading,
  formatDateTime,
}) => {
  const cardTitleClass = 'text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-3';
  const cardTitleIconClass = 'w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0';
  const hostOsOptions = missingHostOses.map((os) => ({
    value: os,
    label: getHostOsDisplayLabel(os),
  }));
  const userRoleOptions = roleOptions.map((role) => ({ value: role, label: role }));
  const getStatusBadgeClassName = (statusRaw?: string | null) => {
    const status = String(statusRaw || '').trim().toLowerCase();
    if (['online', 'connected', 'active', 'ready', 'healthy'].includes(status)) {
      return 'bg-green-100 text-green-700 border-green-200';
    }
    if (['offline', 'disconnected', 'inactive', 'idle'].includes(status)) {
      return 'bg-gray-100 text-gray-700 border-gray-200';
    }
    if (['syncing', 'updating', 'pending', 'starting'].includes(status)) {
      return 'bg-blue-100 text-blue-700 border-blue-200';
    }
    if (['warning', 'degraded', 'stale'].includes(status)) {
      return 'bg-amber-100 text-amber-700 border-amber-200';
    }
    if (['error', 'failed', 'unhealthy', 'blocked'].includes(status)) {
      return 'bg-red-100 text-red-700 border-red-200';
    }
    return 'bg-purple-100 text-purple-700 border-purple-200';
  };

  const formatAgentLastSeen = (value?: number | null): string => {
    if (value == null || Number.isNaN(Number(value))) return formatDateTime(undefined);
    return formatDateTime(new Date(Number(value)).toISOString());
  };
  const tabAnnotationConfig: Record<RunnerConfigDrawerTab, { title: string; description: string }> = {
    basic: {
      title: getI18nText('technical.dspherecli.basic.bannerTitle', 'Basic Profile Settings'),
      description: getI18nText(
        'technical.dspherecli.basic.bannerDesc',
        'Configure host OS, workspace path, and baseline runner identity for this DSphere CLI profile.'
      ),
    },
    runtime: {
      title: getI18nText('technical.dspherecli.runtime.bannerTitle', 'Runtime Profile Settings'),
      description: getI18nText(
        'technical.dspherecli.runtime.bannerDesc',
        'Tune polling, timeout, directory, and runtime behavior for this DSphere CLI profile.'
      ),
    },
    scheduler: {
      title: getI18nText('technical.dspherecli.scheduler.bannerTitle', 'Scheduler Settings'),
      description: getI18nText(
        'technical.dspherecli.scheduler.bannerDesc',
        'Define global concurrency, channel limits, and weighted scheduling behavior across runtime job types.'
      ),
    },
    navigator: {
      title: getI18nText('technical.dspherecli.navigator.bannerTitle', 'Navigator Settings'),
      description: getI18nText(
        'technical.dspherecli.navigator.bannerDesc',
        'Adjust navigator feature flags, verification controls, and timeout tuning for browser automation flows.'
      ),
    },
    orchestrator: {
      title: getI18nText('technical.dspherecli.orchestrator.bannerTitle', 'Orchestrator Settings'),
      description: getI18nText(
        'technical.dspherecli.orchestrator.bannerDesc',
        'Configure workspace paths, integrations, and advanced settings for the DSphere orchestrator commands (new, finish, export, knowledge, ui).'
      ),
    },
    codeAgent: {
      title: getI18nText('technical.dspherecli.codeAgent.title', 'Available Code Agents in Current CLI Runtime'),
      description: getI18nText(
        'technical.dspherecli.codeAgent.subtitle',
        'Read-only list sourced from DSphere CLI runtime discovery.'
      ),
    },
  };

  return (
    <StandardDrawer
      isOpen={isOpen}
      onClose={onClose}
      title={
        mode === 'add'
          ? (t('technical.dspherecli.addConfigDrawerTitle') || 'Add DSphere CLI Configuration')
          : (t('qa.dspherecli.title') || 'dsphere-cli Configuration')
      }
      widthClass="MiddleDrawerWidth"
      headerIcon={<div className="bg-white/20 p-2 rounded-lg"><Settings2 size={22} className="text-white" /></div>}
      headerGradientClass="bg-gradient-to-r from-indigo-600 to-blue-700"
      zIndexClass="z-50"
      annotation={tabAnnotationConfig[tab]}
      contentClassName="flex min-h-0 min-w-0 max-w-full flex-1 flex-col overflow-y-auto overflow-x-auto p-5 bg-gray-50/50"
      headerTabItems={[
        {
          id: 'basic',
          label: getI18nText('technical.dspherecli.tabs.basic', 'Basic'),
          icon: <Settings2 size={14} />,
          isActive: tab === 'basic',
          onClick: () => setTab('basic')
        },
        {
          id: 'runtime',
          label: getI18nText('technical.dspherecli.tabs.runtime', 'Runtime'),
          icon: <Timer size={14} />,
          isActive: tab === 'runtime',
          onClick: () => setTab('runtime')
        },
        {
          id: 'scheduler',
          label: getI18nText('technical.dspherecli.tabs.scheduler', 'Scheduler'),
          icon: <Gauge size={14} />,
          isActive: tab === 'scheduler',
          onClick: () => setTab('scheduler')
        },
        {
          id: 'navigator',
          label: getI18nText('technical.dspherecli.tabs.navigator', 'Navigator'),
          icon: <Compass size={14} />,
          isActive: tab === 'navigator',
          onClick: () => setTab('navigator')
        },
        {
          id: 'orchestrator',
          label: getI18nText('technical.dspherecli.tabs.orchestrator', 'Orchestrator'),
          icon: <Layers size={14} />,
          isActive: tab === 'orchestrator',
          onClick: () => setTab('orchestrator')
        },
        {
          id: 'codeAgent',
          label: getI18nText('technical.dspherecli.tabs.codeAgent', 'Code Agent'),
          icon: <Code2 size={14} />,
          isActive: tab === 'codeAgent',
          onClick: () => setTab('codeAgent')
        }
      ]}
      footerRightActions={[
        {
          id: 'runner-cancel',
          label: t('common.cancel') || 'Cancel',
          onClick: onClose,
          variant: 'secondary'
        },
        {
          id: 'runner-save',
          label: saving
            ? (t('common.saving') || 'Saving...')
            : mode === 'add'
              ? (t('technical.dspherecli.addConfig.save') || 'Save New Configuration')
              : (t('qa.dspherecli.save') || 'Save Runner Config'),
          onClick: () => void onSave(),
          icon: saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />,
          disabled: saving || !String(form.jobFolderPath || '').trim(),
          variant: 'primary'
        }
      ]}
    >
      <div className="flex-1 overflow-y-auto">
        {tab === 'basic' ? (
          <>
            {mode === 'add' ? (
              <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                <h3 className={cardTitleClass}>
                  <span className={cardTitleIconClass}>
                    <Settings2 size={14} />
                  </span>
                  <span>{getI18nText('technical.dspherecli.sections.hostOperatingSystem', 'Host Operating System')}</span>
                </h3>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  {t('technical.dspherecli.addConfig.operatingSystem') || 'Operating System'}
                </label>
                <StandardCombox
                  options={hostOsOptions}
                  value={hostOs}
                  onChange={(value) => onHostOsChange(String(value) as RunnerProfileHostOs)}
                  disabled={missingHostOses.length === 1}
                  className="w-full max-w-md"
                />
                <p className="text-xs text-gray-500 mt-1">
                  {t('technical.dspherecli.addConfig.osPrompt') || 'Which operating system is this profile for?'}
                </p>
              </div>
            ) : null}

            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className={cardTitleClass}>
                <span className={cardTitleIconClass}>
                  <Settings2 size={14} />
                </span>
                <span>{getI18nText('technical.dspherecli.sections.basicSettings', 'Basic Settings')}</span>
              </h3>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.dspherecli.jobFolderPath') || 'runner-workspace'} *</label>
                  <input
                    type="text"
                    value={form.jobFolderPath}
                    onChange={(e) => setForm((prev) => ({ ...prev, jobFolderPath: e.target.value }))}
                    placeholder={t('qa.dspherecli.jobFolderPathPlaceholder') || 'e.g. C:\\runner-workspace'}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                  <p className="text-xs text-gray-500 mt-1">{getI18nText('technical.dspherecli.help.jobFolderPath', 'Root folder path for runner-workspace queues (queue/claimed/completed/failed buckets).')}</p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('qa.dspherecli.userRole') || 'User Role'}</label>
                    <StandardCombox
                      options={userRoleOptions}
                      value={form.userRole}
                      onChange={(value) => setForm((prev) => ({ ...prev, userRole: String(value) as QARunnerUserConfig['userRole'] }))}
                      className="w-full"
                    />
                    <p className="text-xs text-gray-500 mt-1">{getI18nText('technical.dspherecli.help.userRole', 'Runner identity role used by server-side capability and policy checks.')}</p>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.runnerVersion', 'Runner Version')}</label>
                    <input
                      type="text"
                      value={String(form.settings.runnerVersion || '')}
                      onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, runnerVersion: e.target.value } }))}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                    />
                    <p className="text-xs text-gray-500 mt-1">{getI18nText('technical.dspherecli.help.runnerVersion', 'Displayed in heartbeat/status to identify deployed runner build.')}</p>
                  </div>
                </div>
              </div>
            </div>
          </>
        ) : null}

        {tab === 'runtime' ? (
          <div className="space-y-5">
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className={cardTitleClass}>
                <span className={cardTitleIconClass}>
                  <Timer size={14} />
                </span>
                <span>{getI18nText('technical.dspherecli.sections.pollingHeartbeat', 'Polling & Heartbeat')}</span>
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                  <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.pollIntervalMs', 'Poll Interval (ms)')}</label>
                  <input
                    type="number"
                    min={1}
                    value={Number(form.settings.pollIntervalMs ?? 5000)}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, pollIntervalMs: Number(e.target.value || 5000) } }))}
                    className="w-full bg-white px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                  <p className="text-xs text-gray-500 mt-1.5">{getI18nText('technical.dspherecli.help.pollIntervalMs', 'Main polling loop interval for fetching and dispatching jobs.')}</p>
                </div>
                <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                  <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.heartbeatIntervalMs', 'Heartbeat Interval (ms)')}</label>
                  <input
                    type="number"
                    min={1}
                    value={Number(form.settings.heartbeatIntervalMs ?? 8000)}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, heartbeatIntervalMs: Number(e.target.value || 8000) } }))}
                    className="w-full bg-white px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                  <p className="text-xs text-gray-500 mt-1.5">{getI18nText('technical.dspherecli.help.heartbeatIntervalMs', 'How often runner presence is reported to the main application.')}</p>
                </div>
              </div>
            </div>

            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className={cardTitleClass}>
                <span className={cardTitleIconClass}>
                  <Timer size={14} />
                </span>
                <span>{getI18nText('technical.dspherecli.sections.timeoutSettings', 'Timeout Settings')}</span>
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                  <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.requestTimeoutMs', 'Request Timeout (ms)')}</label>
                  <input
                    type="number"
                    min={1}
                    value={Number(form.settings.requestTimeoutMs ?? 10000)}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, requestTimeoutMs: Number(e.target.value || 10000) } }))}
                    className="w-full bg-white px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                  <p className="text-xs text-gray-500 mt-1.5">{getI18nText('technical.dspherecli.help.requestTimeoutMs', 'Network timeout for API requests between runner and server.')}</p>
                </div>
                <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                  <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.execTimeoutMs', 'Execution Timeout (ms)')}</label>
                  <input
                    type="number"
                    min={1}
                    value={Number(form.settings.execTimeoutMs ?? 300000)}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, execTimeoutMs: Number(e.target.value || 300000) } }))}
                    className="w-full bg-white px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                  <p className="text-xs text-gray-500 mt-1.5">{getI18nText('technical.dspherecli.help.execTimeoutMs', 'Maximum wall time for a single task execution.')}</p>
                </div>
                <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 md:col-span-2">
                  <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.relayWorkerTimeoutMs', 'Relay Worker Timeout (ms)')}</label>
                  <input
                    type="number"
                    min={1000}
                    value={Number(form.settings.relayWorkerTimeoutMs ?? 300000)}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, relayWorkerTimeoutMs: Number(e.target.value || 300000) } }))}
                    className="w-full bg-white px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                  <p className="text-xs text-gray-500 mt-1.5">{getI18nText('technical.dspherecli.help.relayWorkerTimeoutMs', 'Timeout for web CLI relay worker execution before forced termination.')}</p>
                </div>
              </div>
            </div>

            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className={cardTitleClass}>
                <span className={cardTitleIconClass}>
                  <Settings2 size={14} />
                </span>
                <span>{getI18nText('technical.dspherecli.sections.runtimeOptions', 'Runtime Options')}</span>
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <label className="flex items-start gap-3 rounded-lg border border-gray-200 bg-gray-50 p-3 cursor-pointer">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={Boolean(form.settings.keepRunWorkspace)}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, keepRunWorkspace: e.target.checked } }))}
                  />
                  <span className="flex-1">
                    <span className="text-sm font-medium text-gray-700">{getI18nText('technical.dspherecli.fields.keepRunWorkspace', 'Keep Run Workspace')}</span>
                    <span className="block text-xs text-gray-500 mt-0.5">{getI18nText('technical.dspherecli.help.keepRunWorkspace', 'Preserve run folders for debugging after task completion.')}</span>
                  </span>
                </label>
                <label className="flex items-start gap-3 rounded-lg border border-gray-200 bg-gray-50 p-3 cursor-pointer">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={Boolean(form.settings.verbose)}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, verbose: e.target.checked } }))}
                  />
                  <span className="flex-1">
                    <span className="text-sm font-medium text-gray-700">{getI18nText('technical.dspherecli.fields.verbose', 'Verbose')}</span>
                    <span className="block text-xs text-gray-500 mt-0.5">{getI18nText('technical.dspherecli.help.verbose', 'Emit more detailed runtime logs for troubleshooting.')}</span>
                  </span>
                </label>
                <label className="flex items-start gap-3 rounded-lg border border-gray-200 bg-gray-50 p-3 cursor-pointer">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={Boolean(form.settings.headless)}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, headless: e.target.checked } }))}
                  />
                  <span className="flex-1">
                    <span className="text-sm font-medium text-gray-700">{getI18nText('technical.dspherecli.fields.headless', 'Headless')}</span>
                    <span className="block text-xs text-gray-500 mt-0.5">{getI18nText('technical.dspherecli.help.headless', 'Run browser automation without opening a visible browser window.')}</span>
                  </span>
                </label>
                <label className="flex items-start gap-3 rounded-lg border border-gray-200 bg-gray-50 p-3 cursor-pointer">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={Boolean(form.settings.agentRuntimeEnabled)}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, agentRuntimeEnabled: e.target.checked } }))}
                  />
                  <span className="flex-1">
                    <span className="text-sm font-medium text-gray-700">{getI18nText('technical.dspherecli.fields.agentRuntimeEnabled', 'Enable Agent Runtime')}</span>
                    <span className="block text-xs text-gray-500 mt-0.5">{getI18nText('technical.dspherecli.help.agentRuntimeEnabled', 'Enable runner agent runtime session instrumentation.')}</span>
                  </span>
                </label>
                <label className="flex items-start gap-3 rounded-lg border border-gray-200 bg-gray-50 p-3 cursor-pointer">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={Boolean(form.settings.relayInProcess)}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, relayInProcess: e.target.checked } }))}
                  />
                  <span className="flex-1">
                    <span className="text-sm font-medium text-gray-700">{getI18nText('technical.dspherecli.fields.relayInProcess', 'Run Relay In Process')}</span>
                    <span className="block text-xs text-gray-500 mt-0.5">{getI18nText('technical.dspherecli.help.relayInProcess', 'Execute web CLI relay in-process instead of a worker thread.')}</span>
                  </span>
                </label>
                <label className="flex items-start gap-3 rounded-lg border border-gray-200 bg-gray-50 p-3 cursor-pointer">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={Boolean(form.settings.relayLiveOutput ?? true)}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, relayLiveOutput: e.target.checked } }))}
                  />
                  <span className="flex-1">
                    <span className="text-sm font-medium text-gray-700">{getI18nText('technical.dspherecli.fields.relayLiveOutput', 'Relay Live Output')}</span>
                    <span className="block text-xs text-gray-500 mt-0.5">{getI18nText('technical.dspherecli.help.relayLiveOutput', 'Relay execution output is visible in both terminal and sent to server (tee mode).')}</span>
                  </span>
                </label>
              </div>
            </div>
          </div>
        ) : null}

        {tab === 'scheduler' ? (
          <div className="space-y-4">
            {/* Global Scheduler Settings Card */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className={cardTitleClass}>
                <span className={cardTitleIconClass}>
                  <Gauge size={14} />
                </span>
                <span>{getI18nText('technical.dspherecli.sections.schedulerGlobal', 'Global Scheduler Settings')}</span>
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.schedulerMaxConcurrentGlobal', 'Scheduler Max Concurrent Global')}</label>
                  <input
                    type="number"
                    min={1}
                    value={Number(form.settings.schedulerMaxConcurrentGlobal ?? 1)}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, schedulerMaxConcurrentGlobal: Number(e.target.value || 1) } }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                  <p className="text-xs text-gray-500 mt-1">{getI18nText('technical.dspherecli.help.schedulerMaxConcurrentGlobal', 'Total in-flight jobs allowed across all channels.')}</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.schedulerWorkerPoolSize', 'Scheduler Worker Pool Size')}</label>
                  <input
                    type="number"
                    min={1}
                    value={Number(form.settings.schedulerWorkerPoolSize ?? 2)}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, schedulerWorkerPoolSize: Number(e.target.value || 2) } }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                  <p className="text-xs text-gray-500 mt-1">{getI18nText('technical.dspherecli.help.schedulerWorkerPoolSize', 'Number of runner workers processing queue tasks in parallel.')}</p>
                </div>
              </div>
            </div>

            {/* Channel Concurrency Limits Card */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className={cardTitleClass}>
                <span className={cardTitleIconClass}>
                  <Gauge size={14} />
                </span>
                <span>{getI18nText('technical.dspherecli.sections.channelConcurrency', 'Channel Concurrency Limits')}</span>
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.schedulerMaxConcurrentManual', 'Scheduler Max Concurrent Manual')}</label>
                  <input
                    type="number"
                    min={1}
                    value={Number(form.settings.schedulerMaxConcurrentManual ?? 1)}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, schedulerMaxConcurrentManual: Number(e.target.value || 1) } }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                  <p className="text-xs text-gray-500 mt-1">{getI18nText('technical.dspherecli.help.schedulerMaxConcurrentManual', 'Per-channel cap for Product Manual jobs.')}</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.schedulerMaxConcurrentRuleScan', 'Scheduler Max Concurrent Rule Scan')}</label>
                  <input
                    type="number"
                    min={1}
                    value={Number(form.settings.schedulerMaxConcurrentRuleScan ?? 1)}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, schedulerMaxConcurrentRuleScan: Number(e.target.value || 1) } }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                  <p className="text-xs text-gray-500 mt-1">{getI18nText('technical.dspherecli.help.schedulerMaxConcurrentRuleScan', 'Per-channel cap for Rule Scan jobs.')}</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.schedulerMaxConcurrentRdtask', 'Scheduler Max Concurrent RDTASK')}</label>
                  <input
                    type="number"
                    min={1}
                    value={Number(form.settings.schedulerMaxConcurrentRdtask ?? 1)}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, schedulerMaxConcurrentRdtask: Number(e.target.value || 1) } }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                  <p className="text-xs text-gray-500 mt-1">{getI18nText('technical.dspherecli.help.schedulerMaxConcurrentRdtask', 'Per-channel cap for RDTASK jobs.')}</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.schedulerMaxConcurrentQaRun', 'Scheduler Max Concurrent QA Run')}</label>
                  <input
                    type="number"
                    min={1}
                    value={Number(form.settings.schedulerMaxConcurrentQaRun ?? 1)}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, schedulerMaxConcurrentQaRun: Number(e.target.value || 1) } }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                  <p className="text-xs text-gray-500 mt-1">{getI18nText('technical.dspherecli.help.schedulerMaxConcurrentQaRun', 'Per-channel cap for QA automation run jobs.')}</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.schedulerMaxConcurrentSkillInstall', 'Scheduler Max Concurrent Skill Install')}</label>
                  <input
                    type="number"
                    min={1}
                    value={Number(form.settings.schedulerMaxConcurrentSkillInstall ?? 1)}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, schedulerMaxConcurrentSkillInstall: Number(e.target.value || 1) } }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                  <p className="text-xs text-gray-500 mt-1">{getI18nText('technical.dspherecli.help.schedulerMaxConcurrentSkillInstall', 'Per-channel cap for skill installation jobs.')}</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.schedulerMaxConcurrentWebCliRelay', 'Scheduler Max Concurrent Web CLI Relay')}</label>
                  <input
                    type="number"
                    min={1}
                    value={Number(form.settings.schedulerMaxConcurrentWebCliRelay ?? 1)}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, schedulerMaxConcurrentWebCliRelay: Number(e.target.value || 1) } }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                  <p className="text-xs text-gray-500 mt-1">{getI18nText('technical.dspherecli.help.schedulerMaxConcurrentWebCliRelay', 'Per-channel cap for web CLI relay jobs.')}</p>
                </div>
              </div>
            </div>

            {/* Advanced Options Card */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className={cardTitleClass}>
                <span className={cardTitleIconClass}>
                  <Gauge size={14} />
                </span>
                <span>{getI18nText('technical.dspherecli.sections.schedulerAdvanced', 'Advanced Options')}</span>
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
                <label className="inline-flex items-center gap-2 text-sm text-gray-700">
                  <input
                    type="checkbox"
                    checked={Boolean(form.settings.schedulerDynamicConcurrencyEnabled)}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, schedulerDynamicConcurrencyEnabled: e.target.checked } }))}
                  />
                  {getI18nText('technical.dspherecli.fields.schedulerDynamicConcurrencyEnabled', 'Enable Dynamic Concurrency')}
                </label>
                <label className="inline-flex items-center gap-2 text-sm text-gray-700">
                  <input
                    type="checkbox"
                    checked={Boolean(form.settings.schedulerPrioritySchedulingEnabled)}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, schedulerPrioritySchedulingEnabled: e.target.checked } }))}
                  />
                  {getI18nText('technical.dspherecli.fields.schedulerPrioritySchedulingEnabled', 'Enable Priority Scheduling')}
                </label>
                <label className="inline-flex items-center gap-2 text-sm text-gray-700">
                  <input
                    type="checkbox"
                    checked={Boolean(form.settings.schedulerCreditPolicyEnabled)}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, schedulerCreditPolicyEnabled: e.target.checked } }))}
                  />
                  {getI18nText('technical.dspherecli.fields.schedulerCreditPolicyEnabled', 'Enable Credit Policy')}
                </label>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.schedulerTaskTypeLimitBrowser', 'Task-Type Limit Browser')}</label>
                  <input
                    type="number"
                    min={1}
                    value={Number(form.settings.schedulerTaskTypeLimitBrowser ?? 2)}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, schedulerTaskTypeLimitBrowser: Number(e.target.value || 2) } }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.schedulerTaskTypeLimitApiFile', 'Task-Type Limit API/File')}</label>
                  <input
                    type="number"
                    min={1}
                    value={Number(form.settings.schedulerTaskTypeLimitApiFile ?? 8)}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, schedulerTaskTypeLimitApiFile: Number(e.target.value || 8) } }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.schedulerTaskTypeLimitLightweight', 'Task-Type Limit Lightweight')}</label>
                  <input
                    type="number"
                    min={1}
                    value={Number(form.settings.schedulerTaskTypeLimitLightweight ?? 12)}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, schedulerTaskTypeLimitLightweight: Number(e.target.value || 12) } }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Channel Weights Card */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className={cardTitleClass}>
                <span className={cardTitleIconClass}>
                  <Gauge size={14} />
                </span>
                <span>{getI18nText('technical.dspherecli.sections.channelWeights', 'Channel Weights')}</span>
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.schedulerWeightManual', 'Scheduler Weight Manual')}</label>
                  <input
                    type="number"
                    min={1}
                    value={Number(form.settings.schedulerWeightManual ?? 2)}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, schedulerWeightManual: Number(e.target.value || 2) } }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                  <p className="text-xs text-gray-500 mt-1">{getI18nText('technical.dspherecli.help.schedulerWeightManual', 'Dispatch priority weight for Manual channel in weighted scheduler.')}</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.schedulerWeightRuleScan', 'Scheduler Weight Rule Scan')}</label>
                  <input
                    type="number"
                    min={1}
                    value={Number(form.settings.schedulerWeightRuleScan ?? 2)}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, schedulerWeightRuleScan: Number(e.target.value || 2) } }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                  <p className="text-xs text-gray-500 mt-1">{getI18nText('technical.dspherecli.help.schedulerWeightRuleScan', 'Dispatch priority weight for Rule Scan channel.')}</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.schedulerWeightRdtask', 'Scheduler Weight RDTASK')}</label>
                  <input
                    type="number"
                    min={1}
                    value={Number(form.settings.schedulerWeightRdtask ?? 2)}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, schedulerWeightRdtask: Number(e.target.value || 2) } }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                  <p className="text-xs text-gray-500 mt-1">{getI18nText('technical.dspherecli.help.schedulerWeightRdtask', 'Dispatch priority weight for RDTASK channel.')}</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.schedulerWeightQaRun', 'Scheduler Weight QA Run')}</label>
                  <input
                    type="number"
                    min={1}
                    value={Number(form.settings.schedulerWeightQaRun ?? 3)}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, schedulerWeightQaRun: Number(e.target.value || 3) } }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                  <p className="text-xs text-gray-500 mt-1">{getI18nText('technical.dspherecli.help.schedulerWeightQaRun', 'Dispatch priority weight for QA Run channel.')}</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.schedulerWeightSkillInstall', 'Scheduler Weight Skill Install')}</label>
                  <input
                    type="number"
                    min={1}
                    value={Number(form.settings.schedulerWeightSkillInstall ?? 2)}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, schedulerWeightSkillInstall: Number(e.target.value || 2) } }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                  <p className="text-xs text-gray-500 mt-1">{getI18nText('technical.dspherecli.help.schedulerWeightSkillInstall', 'Dispatch priority weight for skill-install channel.')}</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.schedulerWeightWebCliRelay', 'Scheduler Weight Web CLI Relay')}</label>
                  <input
                    type="number"
                    min={1}
                    value={Number(form.settings.schedulerWeightWebCliRelay ?? 5)}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, schedulerWeightWebCliRelay: Number(e.target.value || 5) } }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                  <p className="text-xs text-gray-500 mt-1">{getI18nText('technical.dspherecli.help.schedulerWeightWebCliRelay', 'Dispatch priority weight for web CLI relay channel.')}</p>
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {tab === 'navigator' ? (
          <div className="space-y-4">
            {/* Navigator Efficiency Flags Card */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className={cardTitleClass}>
                <span className={cardTitleIconClass}>
                  <Compass size={14} />
                </span>
                <span>{getI18nText('technical.dspherecli.sections.navigatorFlags', 'Navigator Efficiency Flags')}</span>
              </h3>
              <div className="space-y-2">
                {([
                  {
                    key: 'navigatorAdaptiveSettleEnabled' as const,
                    label: getI18nText('technical.dspherecli.navigatorFlags.navigatorAdaptiveSettleEnabled.label', 'Adaptive Settle'),
                    desc: getI18nText('technical.dspherecli.navigatorFlags.navigatorAdaptiveSettleEnabled.desc', 'Replace fixed sleep() calls with event-driven page stability detection.')
                  },
                  {
                    key: 'navigatorTieredVerifyEnabled' as const,
                    label: getI18nText('technical.dspherecli.navigatorFlags.navigatorTieredVerifyEnabled.label', 'Tiered Verify'),
                    desc: getI18nText('technical.dspherecli.navigatorFlags.navigatorTieredVerifyEnabled.desc', 'Skip full vision verify for deterministic actions (goto, scroll, type, wait).')
                  },
                  {
                    key: 'navigatorParallelCaptureEnabled' as const,
                    label: getI18nText('technical.dspherecli.navigatorFlags.navigatorParallelCaptureEnabled.label', 'Parallel Capture'),
                    desc: getI18nText('technical.dspherecli.navigatorFlags.navigatorParallelCaptureEnabled.desc', 'Run DOM poll, markdown compile, and screenshot concurrently in capturePageState.')
                  },
                  {
                    key: 'navigatorMergedPlanVerifyEnabled' as const,
                    label: getI18nText('technical.dspherecli.navigatorFlags.navigatorMergedPlanVerifyEnabled.label', 'Merged Plan Verify'),
                    desc: getI18nText('technical.dspherecli.navigatorFlags.navigatorMergedPlanVerifyEnabled.desc', 'Combine plan + verify into a single LLM call (requires server-side support).')
                  },
                  {
                    key: 'navigatorIncrementalDomEnabled' as const,
                    label: getI18nText('technical.dspherecli.navigatorFlags.navigatorIncrementalDomEnabled.label', 'Incremental DOM'),
                    desc: getI18nText('technical.dspherecli.navigatorFlags.navigatorIncrementalDomEnabled.desc', 'Send structural DOM diffs instead of full DOM after step 0.')
                  },
                  {
                    key: 'navigatorPlanCacheEnabled' as const,
                    label: getI18nText('technical.dspherecli.navigatorFlags.navigatorPlanCacheEnabled.label', 'Plan Cache'),
                    desc: getI18nText('technical.dspherecli.navigatorFlags.navigatorPlanCacheEnabled.desc', 'Cache planner responses keyed by page structure fingerprint.')
                  },
                  {
                    key: 'navigatorPersistentBridgeEnabled' as const,
                    label: getI18nText('technical.dspherecli.navigatorFlags.navigatorPersistentBridgeEnabled.label', 'Persistent Bridge'),
                    desc: getI18nText('technical.dspherecli.navigatorFlags.navigatorPersistentBridgeEnabled.desc', 'Use WS-based persistent bridge channel instead of per-action HTTP tasks.')
                  },
                  {
                    key: 'navigatorSmartDomPruningEnabled' as const,
                    label: getI18nText('technical.dspherecli.navigatorFlags.navigatorSmartDomPruningEnabled.label', 'Smart DOM Pruning'),
                    desc: getI18nText('technical.dspherecli.navigatorFlags.navigatorSmartDomPruningEnabled.desc', 'Replace byte-based DOM truncation with semantic pruning for planner input.')
                  },
                  {
                    key: 'navigatorActionLookaheadEnabled' as const,
                    label: getI18nText('technical.dspherecli.navigatorFlags.navigatorActionLookaheadEnabled.label', 'Action Lookahead'),
                    desc: getI18nText('technical.dspherecli.navigatorFlags.navigatorActionLookaheadEnabled.desc', 'Allow planner to return multi-action sequences for batch execution.')
                  },
                  {
                    key: 'navigatorExtensionQueueEnabled' as const,
                    label: getI18nText('technical.dspherecli.navigatorFlags.navigatorExtensionQueueEnabled.label', 'Extension Queue'),
                    desc: getI18nText('technical.dspherecli.navigatorFlags.navigatorExtensionQueueEnabled.desc', 'Execute simple action sequences entirely within the browser extension.')
                  },
                  {
                    key: 'navigatorRoutePrefetchEnabled' as const,
                    label: getI18nText('technical.dspherecli.navigatorFlags.navigatorRoutePrefetchEnabled.label', 'Route Prefetch'),
                    desc: getI18nText('technical.dspherecli.navigatorFlags.navigatorRoutePrefetchEnabled.desc', 'Background validation of cached routes during runner idle ticks.')
                  },
                  {
                    key: 'navigatorSpeculativePlanEnabled' as const,
                    label: getI18nText('technical.dspherecli.navigatorFlags.navigatorSpeculativePlanEnabled.label', 'Speculative Plan'),
                    desc: getI18nText('technical.dspherecli.navigatorFlags.navigatorSpeculativePlanEnabled.desc', 'Fire speculative plan requests during action execution using predicted DOM state.')
                  },
                  {
                    key: 'navigatorModelRoutingEnabled' as const,
                    label: getI18nText('technical.dspherecli.navigatorFlags.navigatorModelRoutingEnabled.label', 'Model Routing'),
                    desc: getI18nText('technical.dspherecli.navigatorFlags.navigatorModelRoutingEnabled.desc', 'Route simple navigation steps to a fast/cheap model; complex steps to the full model.')
                  },
                  {
                    key: 'navigatorStreamingPlanEnabled' as const,
                    label: getI18nText('technical.dspherecli.navigatorFlags.navigatorStreamingPlanEnabled.label', 'Streaming Plan'),
                    desc: getI18nText('technical.dspherecli.navigatorFlags.navigatorStreamingPlanEnabled.desc', 'Stream plan responses and begin action dispatch before full response arrives.')
                  },
                  {
                    key: 'navigatorExtensionReadinessGateEnabled' as const,
                    label: getI18nText('technical.dspherecli.navigatorFlags.navigatorExtensionReadinessGateEnabled.label', 'Extension Readiness Gate'),
                    desc: getI18nText('technical.dspherecli.navigatorFlags.navigatorExtensionReadinessGateEnabled.desc', 'Let browser extension action execution explicitly report page readiness so replay can skip redundant CLI settle waits.')
                  },
                  {
                    key: 'navigatorNetworkVerificationEnabled' as const,
                    label: getI18nText('technical.dspherecli.navigatorFlags.navigatorNetworkVerificationEnabled.label', 'Network Verification'),
                    desc: getI18nText('technical.dspherecli.navigatorFlags.navigatorNetworkVerificationEnabled.desc', 'Capture filtered fetch/xhr fingerprints per action and use them for deterministic verification.')
                  },
                  {
                    key: 'browserNavigateFastPathEnabled' as const,
                    label: getI18nText('technical.dspherecli.navigatorFlags.browserNavigateFastPathEnabled.label', 'Browser Navigate Fast Path'),
                    desc: getI18nText('technical.dspherecli.navigatorFlags.browserNavigateFastPathEnabled.desc', 'Skip LLM planner for browser tasks when classifier + URL are sufficient to route deterministically.')
                  },
                ]).map(({ key, label, desc }) => (
                  <label key={key} className="flex items-start gap-3 py-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={Boolean(form.settings[key])}
                      onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, [key]: e.target.checked } }))}
                    />
                    <span className="flex-1">
                      <span className="text-sm font-medium text-gray-700">{label}</span>
                      <span className="block text-xs text-gray-500">{desc}</span>
                    </span>
                  </label>
                ))}
              </div>
            </div>

            {/* Navigator Timeout Settings Card */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className={cardTitleClass}>
                <span className={cardTitleIconClass}>
                  <Timer size={14} />
                </span>
                <span>{getI18nText('technical.dspherecli.sections.navigatorTimeoutSettings', 'Navigator Timeout Settings')}</span>
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.navigatorExtensionReadinessGateTimeoutMs', 'Extension Readiness Timeout (ms)')}</label>
                  <input
                    type="number"
                    min={1200}
                    value={Number(form.settings.navigatorExtensionReadinessGateTimeoutMs ?? 8000)}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, navigatorExtensionReadinessGateTimeoutMs: Number(e.target.value || 8000) } }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                  <p className="text-xs text-gray-500 mt-1">{getI18nText('technical.dspherecli.help.navigatorExtensionReadinessGateTimeoutMs', 'Maximum extension-side readiness wait per action before replay falls back to CLI settle/capture.')}</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.navigatorNetworkVerificationWindowMs', 'Network Verification Window (ms)')}</label>
                  <input
                    type="number"
                    min={0}
                    value={Number(form.settings.navigatorNetworkVerificationWindowMs ?? 1200)}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, navigatorNetworkVerificationWindowMs: Number(e.target.value || 1200) } }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                  <p className="text-xs text-gray-500 mt-1">{getI18nText('technical.dspherecli.help.navigatorNetworkVerificationWindowMs', 'Post-action capture window in milliseconds for network fingerprint collection.')}</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.navigatorNetworkVerificationMaxEvents', 'Network Verification Max Events')}</label>
                  <input
                    type="number"
                    min={1}
                    value={Number(form.settings.navigatorNetworkVerificationMaxEvents ?? 40)}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, navigatorNetworkVerificationMaxEvents: Number(e.target.value || 40) } }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                  <p className="text-xs text-gray-500 mt-1">{getI18nText('technical.dspherecli.help.navigatorNetworkVerificationMaxEvents', 'Maximum filtered network events retained per action verification window.')}</p>
                </div>
              </div>
            </div>

            {/* Other CLI Flags Card */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className={cardTitleClass}>
                <span className={cardTitleIconClass}>
                  <Settings2 size={14} />
                </span>
                <span>{getI18nText('technical.dspherecli.sections.otherCliFlags', 'Other CLI Flags')}</span>
              </h3>
              <div className="space-y-2">
                {([
                  {
                    key: 'inProcessCommandChainEnabled' as const,
                    label: getI18nText('technical.dspherecli.otherFlags.inProcessCommandChainEnabled.label', 'In-Process Command Chain'),
                    desc: getI18nText('technical.dspherecli.otherFlags.inProcessCommandChainEnabled.desc', 'Run command-chain steps in-process instead of spawning child CLI processes.')
                  },
                  {
                    key: 'commandChainCheckpointEnabled' as const,
                    label: getI18nText('technical.dspherecli.otherFlags.commandChainCheckpointEnabled.label', 'Command Chain Checkpoint'),
                    desc: getI18nText('technical.dspherecli.otherFlags.commandChainCheckpointEnabled.desc', 'Persist and resume NL command chains.')
                  },
                  {
                    key: 'isolatedExtractorEnabled' as const,
                    label: getI18nText('technical.dspherecli.otherFlags.isolatedExtractorEnabled.label', 'Isolated Extractor'),
                    desc: getI18nText('technical.dspherecli.otherFlags.isolatedExtractorEnabled.desc', 'Run deferred extractor scripts in a worker isolate.')
                  },
                  {
                    key: 'printAiConversation' as const,
                    label: getI18nText('technical.dspherecli.otherFlags.printAiConversation.label', 'Print AI Conversation'),
                    desc: getI18nText('technical.dspherecli.otherFlags.printAiConversation.desc', 'Log full Code Planner request/response + local code-agent stdout to the CLI.')
                  },
                  {
                    key: 'memoryVectorIndexEnabled' as const,
                    label: getI18nText('technical.dspherecli.otherFlags.memoryVectorIndexEnabled.label', 'Memory Vector Index'),
                    desc: getI18nText('technical.dspherecli.otherFlags.memoryVectorIndexEnabled.desc', 'Index memory interactions into a local LanceDB vector store for semantic retrieval instead of keyword matching.')
                  },
                ]).map(({ key, label, desc }) => (
                  <label key={key} className="flex items-start gap-3 py-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={Boolean(form.settings[key])}
                      onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, [key]: e.target.checked } }))}
                    />
                    <span className="flex-1">
                      <span className="text-sm font-medium text-gray-700">{label}</span>
                      <span className="block text-xs text-gray-500">{desc}</span>
                    </span>
                  </label>
                ))}
              </div>
            </div>

            {/* CLI Timeout & Memory Settings Card */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className={cardTitleClass}>
                <span className={cardTitleIconClass}>
                  <Timer size={14} />
                </span>
                <span>{getI18nText('technical.dspherecli.sections.cliTimeoutMemorySettings', 'CLI Timeout & Memory Settings')}</span>
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.automationTimeoutMs', 'Automation Timeout (ms)')}</label>
                  <input
                    type="number"
                    min={1000}
                    value={Number(form.settings.automationTimeoutMs ?? 180000)}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, automationTimeoutMs: Number(e.target.value || 180000) } }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                  <p className="text-xs text-gray-500 mt-1">{getI18nText('technical.dspherecli.help.automationTimeoutMs', 'Maximum time allowed for a single automation step (milliseconds).')}</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.codePlannerTimeoutMs', 'Code Planner Timeout (ms)')}</label>
                  <input
                    type="number"
                    min={60000}
                    value={Number((form.settings as Record<string, unknown>).codePlannerTimeoutMs ?? 420000)}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, codePlannerTimeoutMs: Number(e.target.value || 420000) } }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                  <p className="text-xs text-gray-500 mt-1">{getI18nText('technical.dspherecli.help.codePlannerTimeoutMs', 'Local cursor-agent / Code Planner wall timeout (ms). Min 60000, max 1800000.')}</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.memoryVectorEmbeddingDimensions', 'Embedding Dimensions')}</label>
                  <input
                    type="number"
                    min={64}
                    value={Number(form.settings.memoryVectorEmbeddingDimensions ?? 1536)}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, memoryVectorEmbeddingDimensions: Number(e.target.value || 1536) } }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                  <p className="text-xs text-gray-500 mt-1">{getI18nText('technical.dspherecli.help.memoryVectorEmbeddingDimensions', 'Vector embedding dimension count. Must match the embedding model in use (default 1536 for text-embedding-3-small).')}</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.memoryEmbeddingBackend', 'Memory Embedding Backend')}</label>
                  <input
                    type="text"
                    value={String((form.settings as Record<string, unknown>).memoryEmbeddingBackend ?? 'server')}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, memoryEmbeddingBackend: e.target.value } }))}
                    placeholder="server"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                  <p className="text-xs text-gray-500 mt-1">{getI18nText('technical.dspherecli.help.memoryEmbeddingBackend', 'Memory embedding backend: "server" (default) or "local_qmd" for on-device embedding.')}</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.minFieldCoverage', 'Min Field Coverage')}</label>
                  <input
                    type="number"
                    min={0}
                    max={1}
                    step={0.05}
                    value={Number((form.settings as Record<string, unknown>).minFieldCoverage ?? 0.15)}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, minFieldCoverage: Number(e.target.value || 0.15) } }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                  <p className="text-xs text-gray-500 mt-1">{getI18nText('technical.dspherecli.help.minFieldCoverage', 'Minimum required-field coverage (0–1) for extractor validation. Default 0.15.')}</p>
                </div>
              </div>
            </div>

            {/* Observability Card */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className={cardTitleClass}>
                <span className={cardTitleIconClass}>
                  <Settings2 size={14} />
                </span>
                <span>{getI18nText('technical.dspherecli.sections.observability', 'Observability')}</span>
              </h3>
              <div className="space-y-3">
                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(form.settings.otelEnabled)}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, otelEnabled: e.target.checked } }))}
                  />
                  <span className="text-sm font-medium text-gray-700">{getI18nText('technical.dspherecli.fields.otelEnabled', 'Enable OpenTelemetry')}</span>
                </label>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.otelExporter', 'OTel Exporter')}</label>
                  <input
                    type="text"
                    value={String(form.settings.otelExporter ?? 'console')}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, otelExporter: e.target.value } }))}
                    placeholder="console"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                  <p className="text-xs text-gray-500 mt-1">{getI18nText('technical.dspherecli.help.otelExporter', 'Exporter type: console or otlp.')}</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.otelOtlpEndpoint', 'OTLP Endpoint')}</label>
                  <input
                    type="text"
                    value={String(form.settings.otelOtlpEndpoint ?? '')}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, otelOtlpEndpoint: e.target.value } }))}
                    placeholder="http://127.0.0.1:4318/v1/traces"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                  <p className="text-xs text-gray-500 mt-1">{getI18nText('technical.dspherecli.help.otelOtlpEndpoint', 'OTLP exporter endpoint URL.')}</p>
                </div>
              </div>
            </div>

            {/* Upload Limits Card */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className={cardTitleClass}>
                <span className={cardTitleIconClass}>
                  <Settings2 size={14} />
                </span>
                <span>{getI18nText('technical.dspherecli.sections.uploadLimits', 'Upload Limits')}</span>
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.uploadChunkSizeBytes', 'Upload Chunk Size (bytes)')}</label>
                  <input
                    type="number"
                    min={1024}
                    value={Number(form.settings.uploadChunkSizeBytes ?? 512000)}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, uploadChunkSizeBytes: Number(e.target.value || 512000) } }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                  <p className="text-xs text-gray-500 mt-1">{getI18nText('technical.dspherecli.help.uploadChunkSizeBytes', 'WS chunked artifact upload read size (default 512KB).')}</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.maxArtifactUploadBytes', 'Max Artifact Upload Size (bytes)')}</label>
                  <input
                    type="number"
                    min={1024}
                    value={Number(form.settings.maxArtifactUploadBytes ?? 104857600)}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, maxArtifactUploadBytes: Number(e.target.value || 104857600) } }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                  <p className="text-xs text-gray-500 mt-1">{getI18nText('technical.dspherecli.help.maxArtifactUploadBytes', 'Refuse uploads over this size to avoid OOM (default 100MB).')}</p>
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {tab === 'orchestrator' ? (
          <div className="space-y-4">
            {/* Orchestrator Workspace Paths Card */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className={cardTitleClass}>
                <span className={cardTitleIconClass}>
                  <Layers size={14} />
                </span>
                <span>{getI18nText('technical.dspherecli.sections.orchestratorPaths', 'Workspace Paths')}</span>
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.workspaceRootDir', 'Workspace Root Dir')}</label>
                  <input
                    type="text"
                    value={String((form.settings as Record<string, unknown>).workspaceRootDir ?? '')}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, workspaceRootDir: e.target.value } }))}
                    placeholder="~/dsphere/workspaces"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                  <p className="text-xs text-gray-500 mt-1">{getI18nText('technical.dspherecli.help.workspaceRootDir', 'Root directory for orchestrator workspaces.')}</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.knowledgeRootDir', 'Knowledge Root Dir')}</label>
                  <input
                    type="text"
                    value={String((form.settings as Record<string, unknown>).knowledgeRootDir ?? '')}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, knowledgeRootDir: e.target.value } }))}
                    placeholder="~/.dsphere/knowledge"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                  <p className="text-xs text-gray-500 mt-1">{getI18nText('technical.dspherecli.help.knowledgeRootDir', 'Root directory for knowledge base files.')}</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.skillCacheRootDir', 'Skill Cache Root Dir')}</label>
                  <input
                    type="text"
                    value={String((form.settings as Record<string, unknown>).skillCacheRootDir ?? '')}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, skillCacheRootDir: e.target.value } }))}
                    placeholder="~/.dsphere/skill-cache"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                  <p className="text-xs text-gray-500 mt-1">{getI18nText('technical.dspherecli.help.skillCacheRootDir', 'Root directory for cached skills.')}</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.skillMarketRepo', 'Skill Market Repo')}</label>
                  <input
                    type="text"
                    value={String((form.settings as Record<string, unknown>).skillMarketRepo ?? '')}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, skillMarketRepo: e.target.value } }))}
                    placeholder="https://github.com/org/skills-market.git"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                  <p className="text-xs text-gray-500 mt-1">{getI18nText('technical.dspherecli.help.skillMarketRepo', 'Git repository URL for skill marketplace.')}</p>
                </div>
              </div>
            </div>

            {/* Lark Integration Card */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className={cardTitleClass}>
                <span className={cardTitleIconClass}>
                  <Settings2 size={14} />
                </span>
                <span>{getI18nText('technical.dspherecli.sections.larkIntegration', 'Lark Integration')}</span>
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.larkSpaceId', 'Lark Space ID')}</label>
                  <input
                    type="text"
                    value={String((form.settings as Record<string, unknown>).larkSpaceId ?? '')}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, larkSpaceId: e.target.value } }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                  <p className="text-xs text-gray-500 mt-1">{getI18nText('technical.dspherecli.help.larkSpaceId', 'Lark wiki space ID for document export.')}</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.larkDefaultFolder', 'Lark Default Folder')}</label>
                  <input
                    type="text"
                    value={String((form.settings as Record<string, unknown>).larkDefaultFolder ?? '')}
                    onChange={(e) => setForm((prev) => ({ ...prev, settings: { ...prev.settings, larkDefaultFolder: e.target.value } }))}
                    placeholder="PRD产出"
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                  <p className="text-xs text-gray-500 mt-1">{getI18nText('technical.dspherecli.help.larkDefaultFolder', 'Default folder name in Lark wiki space.')}</p>
                </div>
              </div>
            </div>

            {/* Advanced JSON Config Card */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className={cardTitleClass}>
                <span className={cardTitleIconClass}>
                  <Settings2 size={14} />
                </span>
                <span>{getI18nText('technical.dspherecli.sections.advancedJsonConfig', 'Advanced JSON Config')}</span>
              </h3>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.automationRouting', 'Automation Routing (JSON)')}</label>
                  <textarea
                    rows={4}
                    value={(() => {
                      const val = (form.settings as Record<string, unknown>).automationRouting;
                      if (!val) return '';
                      try { return JSON.stringify(val, null, 2); } catch { return ''; }
                    })()}
                    onChange={(e) => {
                      const raw = e.target.value.trim();
                      if (!raw) {
                        setForm((prev) => ({ ...prev, settings: { ...prev.settings, automationRouting: undefined } }));
                        return;
                      }
                      try {
                        const parsed = JSON.parse(raw);
                        if (parsed && typeof parsed === 'object') {
                          setForm((prev) => ({ ...prev, settings: { ...prev.settings, automationRouting: parsed } }));
                        }
                      } catch { /* ignore invalid JSON during typing */ }
                    }}
                    placeholder='{"defaultProvider": "google", "searchEngines": [...]}'
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none font-mono text-xs"
                  />
                  <p className="text-xs text-gray-500 mt-1">{getI18nText('technical.dspherecli.help.automationRouting', 'JSON configuration for automation routing (search engines, providers).')}</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{getI18nText('technical.dspherecli.fields.claudeCustomEnv', 'Claude Custom Environment (JSON)')}</label>
                  <textarea
                    rows={3}
                    value={(() => {
                      const val = (form.settings as Record<string, unknown>).claudeCustomEnv;
                      if (!val) return '';
                      try { return JSON.stringify(val, null, 2); } catch { return ''; }
                    })()}
                    onChange={(e) => {
                      const raw = e.target.value.trim();
                      if (!raw) {
                        setForm((prev) => ({ ...prev, settings: { ...prev.settings, claudeCustomEnv: undefined } }));
                        return;
                      }
                      try {
                        const parsed = JSON.parse(raw);
                        if (parsed && typeof parsed === 'object') {
                          setForm((prev) => ({ ...prev, settings: { ...prev.settings, claudeCustomEnv: parsed } }));
                        }
                      } catch { /* ignore invalid JSON during typing */ }
                    }}
                    placeholder='{"KEY": "value"}'
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none font-mono text-xs"
                  />
                  <p className="text-xs text-gray-500 mt-1">{getI18nText('technical.dspherecli.help.claudeCustomEnv', 'Custom environment variables passed to the Claude subprocess.')}</p>
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {tab === 'codeAgent' ? (
          <div className="space-y-4">
            {codeAgentsLoading ? (
              <div className="py-8 text-center text-gray-500">
                <span className="inline-flex items-center gap-2 text-sm">
                  <Loader2 size={16} className="animate-spin" />
                  {getI18nText('technical.dspherecli.codeAgent.loading', 'Loading code agents...')}
                </span>
              </div>
            ) : codeAgents.length === 0 ? (
              <div className="rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center text-sm text-gray-500 shadow-sm">
                {getI18nText('technical.dspherecli.codeAgent.empty', 'No code agents are available in the current CLI runtime.')}
              </div>
            ) : (
              <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-gray-50 text-gray-600 text-xs uppercase tracking-wider border-b border-gray-200">
                        <th className="px-4 py-3 font-medium">{getI18nText('technical.dspherecli.codeAgent.table.name', 'Code Agent')}</th>
                        <th className="px-4 py-3 font-medium">{getI18nText('technical.dspherecli.codeAgent.table.type', 'Type')}</th>
                        <th className="px-4 py-3 font-medium">{getI18nText('technical.dspherecli.codeAgent.table.os', 'OS')}</th>
                        <th className="px-4 py-3 font-medium">{getI18nText('technical.dspherecli.codeAgent.table.status', 'Status')}</th>
                        <th className="px-4 py-3 font-medium">{getI18nText('technical.dspherecli.codeAgent.table.lastSeen', 'Last Seen')}</th>
                        <th className="px-4 py-3 font-medium">{getI18nText('technical.dspherecli.codeAgent.table.cliVersion', 'CLI Version')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                    {codeAgents.map((agent) => (
                      <tr key={String(agent.id)} className="text-sm text-gray-700">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2 min-w-0">
                            {(() => {
                              const brand = getVibeAgentBrandMeta(agent.agentType);
                              return brand.logoUrl ? (
                                <span
                                  className={`inline-flex h-6 w-6 items-center justify-center overflow-hidden rounded-full border shrink-0 ${brand.className}`}
                                  aria-label={`${brand.displayName} logo`}
                                >
                                  <img src={brand.logoUrl} alt={`${brand.displayName} logo`} className="h-full w-full object-contain" />
                                </span>
                              ) : (
                                <span
                                  className={`inline-flex h-6 min-w-[24px] items-center justify-center rounded-full border px-1.5 text-[10px] font-semibold tracking-wide shrink-0 ${brand.className}`}
                                  aria-label={`${brand.displayName} logo`}
                                >
                                  {brand.initials}
                                </span>
                              );
                            })()}
                            <div className="min-w-0">
                              <div className="font-medium text-gray-800 truncate">{agent.agentName || '-'}</div>
                              <div className="text-xs text-gray-500 truncate">{agent.agentCliPath || agent.agentPath || '-'}</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">{agent.agentType || '-'}</td>
                        <td className="px-4 py-3">
                          {(() => {
                            const os = normalizePlatformToHostOs(agent.platform);
                            const osLabel = os === 'macos'
                              ? (t('technical.dspherecli.hostOs.mac') || 'Mac')
                              : os === 'linux'
                                ? (t('technical.dspherecli.hostOs.linux') || 'Linux')
                                : (t('technical.dspherecli.hostOs.windows') || 'Windows');
                            return (
                              <span className="inline-flex items-center gap-2 text-sm text-gray-800">
                                <RunnerOsIcon os={os} size={18} />
                                {osLabel}
                              </span>
                            );
                          })()}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${getStatusBadgeClassName(agent.status)}`}>
                            {agent.status || 'Unknown'}
                          </span>
                        </td>
                        <td className="px-4 py-3">{formatAgentLastSeen(agent.lastSeenAt ?? agent.updatedAt)}</td>
                        <td className="px-4 py-3">{agent.cliVersion || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              </div>
            )}
          </div>
        ) : null}
      </div>
    </StandardDrawer>
  );
};

export default RunnerConfigDrawer;
