import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, Mail, RefreshCw, Save } from 'lucide-react';
import StandardCardList from '../../components/uicontrols/StandardCardList';
import PlainTextInput from '../../components/uicontrols/PlainTextInput';
import UiButton from '../../components/uicontrols/UiButton';
import { platformAdminService } from '../services/platformAdminService';
import type { PlatformNotificationMailSettings } from '../types';
import { useLanguage } from '../i18n/useLanguage';

const DEFAULT_SETTINGS: PlatformNotificationMailSettings = {
  from_name: '',
  email_from: '',
  smtp_host: '',
  smtp_port: '587',
  smtp_user: '',
  smtp_pass: '',
};

interface PlatformNotificationMailSettingsPanelProps {
  setError: (msg: string | null) => void;
  className?: string;
}

export default function PlatformNotificationMailSettingsPanel({
  setError,
  className,
}: PlatformNotificationMailSettingsPanelProps) {
  const { t } = useLanguage();
  const [settings, setSettings] = useState<PlatformNotificationMailSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await platformAdminService.getNotificationMailSettings();
      setSettings({
        from_name: String(data?.from_name || ''),
        email_from: String(data?.email_from || ''),
        smtp_host: String(data?.smtp_host || ''),
        smtp_port: String(data?.smtp_port || '587'),
        smtp_user: String(data?.smtp_user || ''),
        smtp_pass: String(data?.smtp_pass || ''),
      });
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load notification mail settings');
    } finally {
      setLoading(false);
    }
  }, [setError]);

  useEffect(() => {
    void load();
  }, [load]);

  const updateField = (key: keyof PlatformNotificationMailSettings, value: string) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const saved = await platformAdminService.updateNotificationMailSettings({
        from_name: String(settings.from_name || '').trim(),
        email_from: String(settings.email_from || '').trim(),
        smtp_host: String(settings.smtp_host || '').trim(),
        smtp_port: String(settings.smtp_port || '').trim() || '587',
        smtp_user: String(settings.smtp_user || '').trim(),
        smtp_pass: String(settings.smtp_pass || '').trim(),
      });
      setSettings({
        from_name: String(saved?.from_name || ''),
        email_from: String(saved?.email_from || ''),
        smtp_host: String(saved?.smtp_host || ''),
        smtp_port: String(saved?.smtp_port || '587'),
        smtp_user: String(saved?.smtp_user || ''),
        smtp_pass: String(saved?.smtp_pass || ''),
      });
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to save notification mail settings');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section>
      <StandardCardList
        title={t('notificationMail.title')}
        subtitle={t('notificationMail.subtitle')}
        titleIcon={<Mail size={18} />}
        headerActions={(
          <UiButton
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 transition-colors text-sm font-medium cursor-pointer"
            onClick={() => void load()}
            disabled={loading || saving}
          >
            <RefreshCw size={14} />
            <span>{t('common.refresh')}</span>
          </UiButton>
        )}
      >
        {loading ? (
          <div className="py-10 text-center text-gray-500">
            <Loader2 size={18} className="animate-spin inline" />
          </div>
        ) : (
          <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('notificationMail.fromName')}</label>
              <PlainTextInput
                className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm"
                value={settings.from_name}
                onChange={(e) => updateField('from_name', e.target.value)}
                placeholder="DSphere Internal"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('notificationMail.fromEmail')}</label>
              <PlainTextInput
                className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm"
                value={settings.email_from}
                onChange={(e) => updateField('email_from', e.target.value)}
                placeholder="no-reply@example.com"
                type="email"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('notificationMail.smtpHost')}</label>
              <PlainTextInput
                className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm"
                value={settings.smtp_host}
                onChange={(e) => updateField('smtp_host', e.target.value)}
                placeholder="smtp.example.com"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('notificationMail.smtpPort')}</label>
              <PlainTextInput
                className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm"
                value={settings.smtp_port}
                onChange={(e) => updateField('smtp_port', e.target.value)}
                placeholder="587"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('notificationMail.smtpUser')}</label>
              <PlainTextInput
                className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm"
                value={settings.smtp_user}
                onChange={(e) => updateField('smtp_user', e.target.value)}
                placeholder="smtp-user@example.com"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('notificationMail.smtpPassword')}</label>
              <PlainTextInput
                className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm"
                value={settings.smtp_pass}
                onChange={(e) => updateField('smtp_pass', e.target.value)}
                placeholder="••••••••"
                type="password"
                autoComplete="new-password"
              />
            </div>
            <div className="md:col-span-2">
              <UiButton
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors text-sm font-medium cursor-pointer"
                onClick={() => void save()}
                disabled={saving}
              >
                {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                <span>{saving ? t('common.saving') : t('common.save')}</span>
              </UiButton>
            </div>
          </div>
        )}
      </StandardCardList>
    </section>
  );
}
