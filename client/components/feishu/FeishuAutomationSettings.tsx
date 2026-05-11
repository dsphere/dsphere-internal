/**
 * 飞书自动化推送全局设置面板
 * 嵌入 FeishuSettings 中，管理自动化推送的全局开关和默认值。
 */

import React, { useState, useEffect } from 'react';
import { Zap, RefreshCw, ToggleLeft, SlidersHorizontal, Clock3, Sparkles, LayoutTemplate } from 'lucide-react';
import { api } from '../../services/api';
import { useNotification } from '../../contexts/useNotification';
import { useLanguage } from '../../contexts/useLanguage';

const FEISHU_SECTION_STYLES = {
  container: 'bg-white rounded-2xl border border-slate-200/90 shadow-sm p-7 md:p-8',
  header: 'space-y-2',
  titleRow: 'flex items-center gap-2.5',
  title: 'text-sm font-semibold text-gray-500 uppercase tracking-wider',
  subtitle: 'text-xs leading-5 text-gray-500',
} as const;

interface AutomationConfig {
  feishu_automation_project_enabled: string;
  feishu_automation_iteration_enabled: string;
  feishu_automation_personal_digest_enabled: string;
  feishu_automation_health_snapshot_enabled: string;
  feishu_automation_realtime_alerts_enabled: string;
  feishu_project_progress_interval_default: string;
  feishu_automation_timezone: string;
  feishu_personal_digest_channel: string;
  [key: string]: string;
}

interface FeishuAutomationSettingsProps {
  onRegisterActions?: (actions: { save: () => void; saving: boolean; loading: boolean } | null) => void;
}

const FeishuAutomationSettings: React.FC<FeishuAutomationSettingsProps> = ({ onRegisterActions }) => {
  const { showNotification } = useNotification();
  const { t } = useLanguage();
  const [config, setConfig] = useState<AutomationConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pushingDigest, setPushingDigest] = useState(false);
  const [pushingAiWeekly, setPushingAiWeekly] = useState(false);

  useEffect(() => {
    loadConfig();
  }, []);

  const tt = (key: string, fallback: string) => t(key) || fallback;

  const loadConfig = async () => {
    setLoading(true);
    try {
      const res = await api.getFeishuAutomationConfig();
      setConfig(res.data);
    } catch {
      showNotification(tt('settings.feishu.automation.loadFailed', 'Failed to load automation settings'), 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (key: string, value: string) => {
    setConfig(prev => prev ? { ...prev, [key]: value } : prev);
  };

  const handleToggle = (key: string) => {
    setConfig(prev => {
      if (!prev) return prev;
      return { ...prev, [key]: prev[key] === 'true' ? 'false' : 'true' };
    });
  };

  const handleSave = async () => {
    if (!config) {
      return;
    }
    onRegisterActions({ save: handleSave, saving: true, loading });
    setSaving(true);
    try {
      await api.updateFeishuAutomationConfig(config);
      showNotification(tt('settings.feishu.automation.saved', 'Automation settings saved'), 'success');
    } catch (err) {
      console.error('[FeishuAutomationSettings] handleSave error', err);
      showNotification(tt('settings.feishu.automation.saveFailed', 'Save failed'), 'error');
    } finally {
      setSaving(false);
      onRegisterActions({ save: handleSave, saving: false, loading });
    }
  };

  useEffect(() => {
    if (!onRegisterActions) return;
    onRegisterActions({ save: handleSave, saving, loading });
    return () => onRegisterActions(null);
  }, [onRegisterActions, loading]);

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-gray-400 p-6">
        <RefreshCw size={16} className="animate-spin" />
        <span className="text-sm">{tt('common.loading', 'Loading...')}</span>
      </div>
    );
  }

  if (!config) return null;

  return (
    <div className="space-y-6" data-testid="feishu-automation-settings-panel">
      {/* Tab Annotation */}
      <div className="mb-4 p-4 bg-slate-50 border border-slate-200 rounded-2xl">
        <h3 className="text-sm font-semibold text-slate-700 mb-1">
          {t('settings.feishu.tab.automation.annotation.title') || 'What is Automation Push?'}
        </h3>
        <p className="text-sm text-slate-600">
          {t('settings.feishu.tab.automation.annotation.desc') || 'Configure automatic ticket updates to Feishu groups when status changes or access is denied.'}
        </p>
      </div>
      <div className={FEISHU_SECTION_STYLES.container}>
        <div className={FEISHU_SECTION_STYLES.header}>
          <div className={FEISHU_SECTION_STYLES.titleRow}>
            <Zap className="text-gray-500" size={20} />
            <h3 className={FEISHU_SECTION_STYLES.title}>{tt('settings.feishu.automation.title', 'Automation Push')}</h3>
          </div>
          <p className={FEISHU_SECTION_STYLES.subtitle}>{tt('settings.feishu.automation.subtitle', 'Manage global toggles and default values for project, iteration, and personal push notifications')}</p>
        </div>
      </div>

      <div className={FEISHU_SECTION_STYLES.container}>
        <div className="mb-7">
          <h4 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
            <ToggleLeft size={16} /> {tt('settings.feishu.automation.card.toggles', 'Push Modules')}
          </h4>
          <p className="text-xs leading-5 text-gray-500 mt-2">{tt('settings.feishu.automation.card.togglesHint', 'Enable or disable each automation module.')}</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {[
            { key: 'feishu_automation_project_enabled', label: tt('settings.feishu.automation.toggle.project', 'Project Progress Push'), hint: tt('settings.feishu.automation.toggle.projectHint', 'Automatically push project progress updates to linked Feishu groups based on the configured interval') },
            { key: 'feishu_automation_iteration_enabled', label: tt('settings.feishu.automation.toggle.iteration', 'Iteration Progress Push'), hint: tt('settings.feishu.automation.toggle.iterationHint', 'Automatically push iteration progress updates to linked Feishu groups') },
            { key: 'feishu_automation_personal_digest_enabled', label: tt('settings.feishu.automation.toggle.personalDigest', 'Personal Daily Digest'), hint: tt('settings.feishu.automation.toggle.personalDigestHint', 'Send a daily digest of personal tasks and assignments to each member via direct chat or group') },
            { key: 'feishu_automation_realtime_alerts_enabled', label: tt('settings.feishu.automation.toggle.realtimeAlerts', 'Realtime Task Alerts'), hint: tt('settings.feishu.automation.toggle.realtimeAlertsHint', 'Send immediate notifications when tasks are assigned, completed, or updated') },
            { key: 'feishu_automation_health_snapshot_enabled', label: tt('settings.feishu.automation.toggle.healthSnapshot', 'Iteration Health Snapshot'), hint: tt('settings.feishu.automation.toggle.healthSnapshotHint', 'Weekly snapshot of iteration health metrics including burndown, blocked tasks, and velocity') },
            { key: 'feishu_project_ai_weekly_enabled', label: tt('settings.feishu.automation.toggle.aiWeekly', 'Project AI Weekly Push'), hint: tt('settings.feishu.automation.toggle.aiWeeklyHint', 'Use AI to generate and push a weekly project summary report every Friday working day') },
          ].map(({ key, label, hint }) => (
            <div key={key} className="flex items-start gap-3">
              <input
                type="checkbox"
                id={key}
                checked={config[key] === 'true'}
                onChange={() => handleToggle(key)}
                className="w-4 h-4 text-indigo-600 border-gray-300 rounded focus:ring-indigo-500 mt-0.5"
              />
              <div>
                <label htmlFor={key} className="text-sm text-gray-700">{label}</label>
                <p className="text-xs leading-5 text-gray-500 mt-1">{hint}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className={FEISHU_SECTION_STYLES.container}>
        <div className="mb-7">
          <h4 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
            <SlidersHorizontal size={16} /> {tt('settings.feishu.automation.card.rules', 'Push Rules')}
          </h4>
          <p className="text-xs leading-5 text-gray-500 mt-2">{tt('settings.feishu.automation.card.rulesHint', 'Configure default delivery frequency and channel.')}</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">{tt('settings.feishu.automation.projectInterval', 'Project Push Interval (Working Days)')}</label>
            <select
              value={config.feishu_project_progress_interval_default}
              onChange={e => handleChange('feishu_project_progress_interval_default', e.target.value)}
              className="w-full max-w-xs px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none text-sm"
            >
              <option value="1">{tt('settings.feishu.automation.interval.daily', 'Every Working Day')}</option>
              <option value="3">{tt('settings.feishu.automation.interval.threeDays', 'Every 3 Working Days')}</option>
              <option value="5">{tt('settings.feishu.automation.interval.fiveDays', 'Every 5 Working Days')}</option>
            </select>
            <p className="text-xs leading-5 text-gray-500 mt-2">{tt('settings.feishu.automation.projectIntervalHint', 'How often to send project progress updates to linked Feishu groups')}</p>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">{tt('settings.feishu.automation.digestChannel', 'Personal Digest Channel')}</label>
            <select
              value={config.feishu_personal_digest_channel}
              onChange={e => handleChange('feishu_personal_digest_channel', e.target.value)}
              className="w-full max-w-xs px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none text-sm"
            >
              <option value="p2p">{tt('settings.feishu.automation.channel.p2p', 'Direct Chat')}</option>
              <option value="rd_group">{tt('settings.feishu.automation.channel.rdGroup', 'R&D Group')}</option>
              <option value="both">{tt('settings.feishu.automation.channel.both', 'Both')}</option>
            </select>
            <p className="text-xs leading-5 text-gray-500 mt-2">{tt('settings.feishu.automation.digestChannelHint', 'Where to send personal daily digest: direct chat, R&D group, or both')}</p>
          </div>
        </div>
      </div>

      <div className={FEISHU_SECTION_STYLES.container}>
        <div className="mb-7">
          <h4 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
            <Clock3 size={16} /> {tt('settings.feishu.automation.card.schedule', 'Push Schedule')}
          </h4>
          <p className="text-xs leading-5 text-gray-500 mt-2">{tt('settings.feishu.automation.card.scheduleHint', 'Set the default daily push time for each message type.')}</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">{tt('settings.feishu.automation.projectPushTime', 'Project Push Time')}</label>
            <input
              type="time"
              value={config.feishu_project_push_time || '09:30'}
              onChange={e => handleChange('feishu_project_push_time', e.target.value)}
              className="w-full max-w-xs px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none text-sm"
            />
            <p className="text-xs leading-5 text-gray-500 mt-2">{tt('settings.feishu.automation.projectPushTimeHint', 'Time to send project progress updates on working days')}</p>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">{tt('settings.feishu.automation.iterationPushTime', 'Iteration Push Time')}</label>
            <input
              type="time"
              value={config.feishu_iteration_push_time || '10:00'}
              onChange={e => handleChange('feishu_iteration_push_time', e.target.value)}
              className="w-full max-w-xs px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none text-sm"
            />
            <p className="text-xs leading-5 text-gray-500 mt-2">{tt('settings.feishu.automation.iterationPushTimeHint', 'Time to send iteration progress updates on working days')}</p>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">{tt('settings.feishu.automation.digestPushTime', 'Personal Digest Push Time')}</label>
            <input
              type="time"
              value={config.feishu_personal_digest_push_time || '09:30'}
              onChange={e => handleChange('feishu_personal_digest_push_time', e.target.value)}
              className="w-full max-w-xs px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none text-sm"
            />
            <p className="text-xs leading-5 text-gray-500 mt-2">{tt('settings.feishu.automation.digestPushTimeHint', 'Time to send personal daily digest to each member')}</p>
            <button
              type="button"
              disabled={pushingDigest}
              onClick={async () => {
                setPushingDigest(true);
                try {
                  await api.pushFeishuPersonalDigest();
                  showNotification(tt('settings.feishu.automation.digestTriggerSuccess', 'Personal digest push triggered'), 'success');
                } catch (err: any) {
                  showNotification(err?.message || tt('settings.feishu.automation.triggerFailed', 'Push failed'), 'error');
                } finally {
                  setPushingDigest(false);
                }
              }}
              className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 disabled:opacity-50"
            >
              <Zap className="w-3.5 h-3.5" />
              {pushingDigest ? tt('settings.feishu.automation.pushing', 'Pushing...') : tt('settings.feishu.automation.manualPush', 'Manual Push')}
            </button>
          </div>
        </div>
      </div>

      <div className={FEISHU_SECTION_STYLES.container}>
        <div className="mb-7">
          <h4 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
            <Sparkles size={16} /> {tt('settings.feishu.automation.card.aiWeekly', 'AI Weekly Settings')}
          </h4>
          <p className="text-xs leading-5 text-gray-500 mt-2">{tt('settings.feishu.automation.card.aiWeeklyHint', 'Configure AI weekly report schedule and command cooldown.')}</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">{tt('settings.feishu.automation.aiWeeklyPushTime', 'AI Weekly Push Time')}</label>
            <input
              type="time"
              value={config.feishu_project_ai_weekly_push_time || '16:00'}
              onChange={e => handleChange('feishu_project_ai_weekly_push_time', e.target.value)}
              className="w-full max-w-xs px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none text-sm"
            />
            <p className="text-xs leading-5 text-gray-500 mt-2">{tt('settings.feishu.automation.aiWeeklyPushTimeHint', 'Time to auto-push AI-generated weekly reports (runs on Friday working day in Shanghai timezone)')}</p>
            <button
              type="button"
              disabled={pushingAiWeekly}
              onClick={async () => {
                setPushingAiWeekly(true);
                try {
                  const res = await api.pushFeishuAiWeekly();
                  showNotification(res.message || tt('settings.feishu.automation.aiWeeklyTriggerSuccess', 'AI weekly push triggered'), res.success ? 'success' : 'error');
                } catch (err: any) {
                  showNotification(err?.message || tt('settings.feishu.automation.triggerFailed', 'Push failed'), 'error');
                } finally {
                  setPushingAiWeekly(false);
                }
              }}
              className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 disabled:opacity-50"
            >
              <Zap className="w-3.5 h-3.5" />
              {pushingAiWeekly ? tt('settings.feishu.automation.pushing', 'Pushing...') : tt('settings.feishu.automation.manualPushAllGroups', 'Push All Groups')}
            </button>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">{tt('settings.feishu.automation.aiWeeklyCooldown', 'AI Weekly Command Cooldown (sec)')}</label>
            <input
              type="number"
              min={0}
              max={86400}
              value={config.feishu_project_ai_weekly_cooldown_sec || '600'}
              onChange={e => handleChange('feishu_project_ai_weekly_cooldown_sec', e.target.value)}
              className="w-full max-w-xs px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none text-sm"
            />
            <p className="text-xs leading-5 text-gray-500 mt-2">{tt('settings.feishu.automation.aiWeeklyCooldownHint', 'Minimum interval (in seconds) between AI weekly report requests in the same group chat')}</p>
          </div>
        </div>
      </div>

      <div className={FEISHU_SECTION_STYLES.container}>
        <div className="mb-7">
          <h4 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
            <LayoutTemplate size={16} /> {tt('settings.feishu.automation.card.templates', 'Card Templates')}
          </h4>
          <p className="text-xs leading-5 text-gray-500 mt-2">{tt('settings.feishu.automation.card.templatesHint', 'Optional custom template IDs from Feishu Open Platform.')}</p>
        </div>
        <div className="space-y-6">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">{tt('settings.feishu.automation.projectStartTemplateId', 'Project Start Card Template ID')}</label>
            <input
              type="text"
              value={config.feishu_project_start_template_id || ''}
              onChange={e => handleChange('feishu_project_start_template_id', e.target.value)}
              placeholder={tt('settings.feishu.automation.templatePlaceholderDefault', 'Leave empty to use default interactive card')}
              className="w-full max-w-md px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none text-sm"
            />
            <p className="text-xs leading-5 text-gray-500 mt-2">{tt('settings.feishu.automation.projectStartTemplateHint', 'Custom Feishu card template for project startup messages sent when a new project group is created')}</p>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">{tt('settings.feishu.automation.projectProgressTemplateId', 'Project Progress Card Template ID')}</label>
            <input
              type="text"
              value={config.feishu_project_progress_template_id || ''}
              onChange={e => handleChange('feishu_project_progress_template_id', e.target.value)}
              placeholder={tt('settings.feishu.automation.templatePlaceholderDefault', 'Leave empty to use default interactive card')}
              className="w-full max-w-md px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none text-sm"
            />
            <p className="text-xs leading-5 text-gray-500 mt-2">{tt('settings.feishu.automation.projectProgressTemplateHint', 'Custom Feishu card template for project progress updates; register templates at Feishu Open Platform')}</p>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">{tt('settings.feishu.automation.personalDigestTemplateId', 'Personal Digest Card Template ID')}</label>
            <input
              type="text"
              value={config.feishu_personal_digest_template_id || ''}
              onChange={e => handleChange('feishu_personal_digest_template_id', e.target.value)}
              placeholder={tt('settings.feishu.automation.personalDigestTemplatePlaceholder', 'Leave empty to use default template')}
              className="w-full max-w-md px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none text-sm"
            />
            <p className="text-xs leading-5 text-gray-500 mt-2">{tt('settings.feishu.automation.personalDigestTemplateHint', 'Custom Feishu card template for personal daily digest; uses built-in template when empty')}</p>
          </div>
        </div>
      </div>

    </div>
  );
};

export default FeishuAutomationSettings;
