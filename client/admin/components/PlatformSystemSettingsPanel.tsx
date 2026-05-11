import React, { useCallback, useEffect, useState } from 'react';
import { Globe, Loader2, Save, AlertTriangle } from 'lucide-react';
import UiButton from '../../components/uicontrols/UiButton';
import { platformAdminService } from '../services/platformAdminService';
import type { SystemTimezoneSetting } from '../types';
import { useLanguage } from '../i18n/useLanguage';

interface PlatformSystemSettingsPanelProps {
  setError: (msg: string | null) => void;
  className?: string;
}

export default function PlatformSystemSettingsPanel({
  setError,
  className,
}: PlatformSystemSettingsPanelProps) {
  const { t } = useLanguage();
  const [timezone, setTimezone] = useState<string>('');
  const [supportedTimezones, setSupportedTimezones] = useState<SystemTimezoneSetting['supported']>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [hasChanges, setHasChanges] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await platformAdminService.getSystemTimezone();
      setTimezone(data.timezone);
      setSupportedTimezones(data.supported || []);
      setHasChanges(false);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : t('system.error.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [setError, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleTimezoneChange = (value: string) => {
    setTimezone(value);
    setHasChanges(true);
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const data = await platformAdminService.updateSystemTimezone(timezone);
      setTimezone(data.timezone);
      setSupportedTimezones(data.supported || []);
      setHasChanges(false);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : t('system.error.updateFailed'));
    } finally {
      setSaving(false);
    }
  };

  if (loading && !supportedTimezones.length) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 size={24} className="animate-spin text-gray-400" />
      </div>
    );
  }

  return (
    <div className="p-6">
      <div className="flex items-center gap-3 mb-6">
        <Globe size={20} className="text-gray-600" />
        <h2 className="text-lg font-semibold text-gray-800">{t('system.title')}</h2>
      </div>

      <div className="max-w-2xl bg-white rounded-lg border border-gray-200 p-5">
        <h3 className="text-sm font-medium text-gray-700 mb-2">{t('system.timezone.title')}</h3>
        <p className="text-xs text-gray-500 mb-4">
          {t('system.timezone.description')}
        </p>

        <div className="mb-4">
          <select
            value={timezone}
            onChange={(e) => handleTimezoneChange(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            disabled={saving}
          >
            {supportedTimezones.map((tz) => (
              <option key={tz.value} value={tz.value}>
                {tz.label} ({tz.offset})
              </option>
            ))}
          </select>
        </div>

        {hasChanges && (
          <div className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-200 rounded-md mb-4">
            <AlertTriangle size={14} className="text-amber-500 mt-0.5 flex-shrink-0" />
            <p className="text-xs text-amber-700">
              {t('system.timezone.changeWarning')}
            </p>
          </div>
        )}

        <div className="flex justify-end">
          <UiButton
            onClick={() => void save()}
            disabled={!hasChanges || saving}
            className="inline-flex items-center px-3 py-1.5 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {saving ? <Loader2 size={14} className="mr-1 animate-spin" /> : <Save size={14} className="mr-1" />}
            {t('common.save')}
          </UiButton>
        </div>
      </div>
    </div>
  );
}
