import React, { useCallback, useEffect, useState } from 'react';
import { Eye, EyeOff, HardDrive, Loader2, Plus, RefreshCw } from 'lucide-react';
import { platformAdminService } from '../services/platformAdminService';
import type { PlatformOssBucketAdminRow } from '../types';
import UiButton from '../../components/uicontrols/UiButton';
import PlainTextInput from '../../components/uicontrols/PlainTextInput';
import StandardCardList from '../../components/uicontrols/StandardCardList';
import StandardDrawer from '../../components/uicontrols/StandardDrawer';
import CardListActionButton from '../../components/uicontrols/CardListActionButton';
import UiCheckbox from '../../components/uicontrols/UiCheckbox';
import { useLanguage } from '../i18n/useLanguage';

const SECRET_MASK = '******';

interface PlatformOssBucketsPanelProps {
  setError: (msg: string | null) => void;
  className?: string;
}

export default function PlatformOssBucketsPanel({
  setError,
  className,
}: PlatformOssBucketsPanelProps) {
  const [rows, setRows] = useState<PlatformOssBucketAdminRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [secretsLoading, setSecretsLoading] = useState(false);
  const [accessKeyIdVisible, setAccessKeyIdVisible] = useState(false);
  const [accessKeySecretVisible, setAccessKeySecretVisible] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draft, setDraft] = useState({
    display_name: '',
    region: 'oss-cn-hangzhou',
    endpoint: '',
    bucket: '',
    access_key_id: '',
    access_key_secret: '',
    sort_order: 0,
    is_enabled: true,
  });
  const { t } = useLanguage();

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await platformAdminService.listOssBuckets();
      setRows(Array.isArray(data) ? data : []);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load OSS buckets');
    } finally {
      setLoading(false);
    }
  }, [setError]);

  useEffect(() => {
    void load();
  }, [load]);

  const resetDraft = () => {
    setSecretsLoading(false);
    setAccessKeyIdVisible(false);
    setAccessKeySecretVisible(false);
    setEditingId(null);
    setDraft({
      display_name: '',
      region: 'oss-cn-hangzhou',
      endpoint: '',
      bucket: '',
      access_key_id: '',
      access_key_secret: '',
      sort_order: 0,
      is_enabled: true,
    });
  };

  const openCreate = () => {
    resetDraft();
    setDrawerOpen(true);
  };

  const openEdit = (r: PlatformOssBucketAdminRow) => {
    setAccessKeyIdVisible(false);
    setAccessKeySecretVisible(false);
    setEditingId(r.id);
    setDraft({
      display_name: r.display_name || '',
      region: r.region || 'oss-cn-hangzhou',
      endpoint: r.endpoint || '',
      bucket: r.bucket || '',
      access_key_id: SECRET_MASK,
      access_key_secret: SECRET_MASK,
      sort_order: r.sort_order ?? 0,
      is_enabled: r.is_enabled !== false,
    });
    setDrawerOpen(true);
    setSecretsLoading(true);
    setError(null);
    void (async () => {
      try {
        const d = await platformAdminService.getOssBucket(r.id);
        setDraft({
          display_name: d.display_name || '',
          region: d.region || 'oss-cn-hangzhou',
          endpoint: d.endpoint || '',
          bucket: d.bucket || '',
          access_key_id: d.access_key_id || '',
          access_key_secret: d.access_key_secret || '',
          sort_order: d.sort_order ?? 0,
          is_enabled: d.is_enabled !== false,
        });
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : 'Failed to load bucket credentials');
      } finally {
        setSecretsLoading(false);
      }
    })();
  };

  const closeDrawer = () => {
    setDrawerOpen(false);
    resetDraft();
  };

  const onSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const payload: Record<string, unknown> = {
        display_name: draft.display_name.trim(),
        region: draft.region.trim() || 'oss-cn-hangzhou',
        endpoint: draft.endpoint.trim() || null,
        bucket: draft.bucket.trim(),
        sort_order: Number(draft.sort_order) || 0,
        is_enabled: draft.is_enabled,
      };
      if (draft.access_key_id.trim() && draft.access_key_id.trim() !== SECRET_MASK) {
        payload.access_key_id = draft.access_key_id.trim();
      }
      if (draft.access_key_secret.trim() && draft.access_key_secret.trim() !== SECRET_MASK) {
        payload.access_key_secret = draft.access_key_secret.trim();
      }
      if (!payload.display_name || !payload.bucket) {
        setError('Display name and bucket are required.');
        setSaving(false);
        return;
      }
      if (!editingId && (!payload.access_key_id || !payload.access_key_secret)) {
        setError('Access key id and secret are required for new buckets.');
        setSaving(false);
        return;
      }
      if (editingId) {
        await platformAdminService.updateOssBucket(editingId, payload);
      } else {
        await platformAdminService.createOssBucket(payload);
      }
      await load();
      closeDrawer();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to save OSS bucket');
    } finally {
      setSaving(false);
    }
  };

  const toggleEnabled = async (r: PlatformOssBucketAdminRow, next: boolean) => {
    setError(null);
    try {
      await platformAdminService.setOssBucketEnabled(r.id, next);
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to update bucket');
    }
  };

  return (
    <section>
      <StandardCardList
        title={t('storage.title')}
        subtitle={t('storage.subtitle')}
        titleIcon={<HardDrive size={18} />}
        headerActions={(
          <>
            <CardListActionButton label={t('storage.addBucket')} icon={<Plus size={16} />} onClick={openCreate} />
            <UiButton
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 transition-colors text-sm font-medium cursor-pointer"
              onClick={() => void load()}
            >
              <RefreshCw size={14} />
              <span>{t('common.refresh')}</span>
            </UiButton>
          </>
        )}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200 text-gray-500 text-xs uppercase tracking-wider">
                <th className="px-6 py-4 font-medium">{t('storage.col.name')}</th>
                <th className="px-6 py-4 font-medium">{t('storage.col.region')}</th>
                <th className="px-6 py-4 font-medium">{t('storage.col.bucket')}</th>
                <th className="px-6 py-4 font-medium">{t('storage.col.enabled')}</th>
                <th className="px-6 py-4 font-medium">{t('storage.col.sort')}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={5} className="text-center py-10 text-gray-400">
                    <Loader2 size={18} className="animate-spin inline" />
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="text-center py-10 text-gray-400 text-sm">
                    {t('storage.noBuckets')}
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr
                    key={r.id}
                    className="cursor-pointer border-b border-gray-100 last:border-0 hover:bg-gray-50/80 transition-colors"
                    onClick={() => openEdit(r)}
                  >
                    <td className="px-6 py-4 text-sm font-semibold text-gray-900">{r.display_name}</td>
                    <td className="px-6 py-4 text-sm text-gray-700">{r.region}</td>
                    <td className="px-6 py-4 text-sm text-gray-700">{r.bucket}</td>
                    <td className="px-6 py-4 text-sm" onClick={(e) => e.stopPropagation()}>
                      <UiCheckbox
                        checked={r.is_enabled !== false}
                        onChange={(e) => void toggleEnabled(r, e.target.checked)}
                      />
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-700">{r.sort_order}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </StandardCardList>

      <StandardDrawer
        isOpen={drawerOpen}
        onClose={closeDrawer}
        title={editingId ? `${t('storage.editBucket')} #${editingId}` : t('storage.createBucket')}
        subtitle={t('storage.secretsHint')}
        widthClass="MiddleDrawerWidth"
        footerRightActions={[
          {
            label: saving ? t('common.saving') : editingId ? t('storage.saveChanges') : t('common.create'),
            onClick: () => void onSave(),
            disabled: saving || Boolean(secretsLoading && editingId),
            variant: 'primary',
          },
        ]}
        footerLeftActions={[{ label: t('common.cancel'), onClick: closeDrawer, variant: 'secondary' }]}
      >
        <div className="flex flex-col gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('storage.displayName')}</label>
            <PlainTextInput
              className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm"
              value={draft.display_name}
              onChange={(e) => setDraft((p) => ({ ...p, display_name: e.target.value }))}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('storage.region')}</label>
              <PlainTextInput
                className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm"
                value={draft.region}
                onChange={(e) => setDraft((p) => ({ ...p, region: e.target.value }))}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t('storage.sortOrder')}</label>
              <input
                type="number"
                className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm"
                value={draft.sort_order}
                onChange={(e) => setDraft((p) => ({ ...p, sort_order: Number(e.target.value) }))}
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('storage.endpoint')}</label>
            <PlainTextInput
              className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm"
              value={draft.endpoint}
              onChange={(e) => setDraft((p) => ({ ...p, endpoint: e.target.value }))}
              placeholder="e.g. oss-cn-hangzhou.aliyuncs.com"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('storage.bucket')}</label>
            <PlainTextInput
              className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm"
              value={draft.bucket}
              onChange={(e) => setDraft((p) => ({ ...p, bucket: e.target.value }))}
            />
          </div>
          <div>
            <label className="flex items-center gap-2 text-sm font-medium text-gray-700 mb-1">
              {t('storage.accessKeyId')}
              {secretsLoading && editingId ? (
                <Loader2 size={14} className="animate-spin text-gray-400" aria-hidden />
              ) : null}
            </label>
            <div className="relative">
              <PlainTextInput
                className="w-full border border-gray-300 rounded-lg pl-3 pr-11 py-2.5 text-sm font-mono"
                value={draft.access_key_id}
                onChange={(e) => setDraft((p) => ({ ...p, access_key_id: e.target.value }))}
                type={accessKeyIdVisible ? 'text' : 'password'}
                autoComplete="off"
                disabled={Boolean(secretsLoading && editingId)}
              />
              <button
                type="button"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-gray-500 hover:text-gray-800 hover:bg-gray-100 disabled:opacity-40 disabled:pointer-events-none"
                onClick={() => setAccessKeyIdVisible((v) => !v)}
                disabled={Boolean(secretsLoading && editingId)}
                aria-label={accessKeyIdVisible ? 'Hide Access Key Id' : 'Show Access Key Id'}
              >
                {accessKeyIdVisible ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
              </button>
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('storage.accessKeySecret')}</label>
            <div className="relative">
              <PlainTextInput
                className="w-full border border-gray-300 rounded-lg pl-3 pr-11 py-2.5 text-sm font-mono"
                value={draft.access_key_secret}
                onChange={(e) => setDraft((p) => ({ ...p, access_key_secret: e.target.value }))}
                type={accessKeySecretVisible ? 'text' : 'password'}
                autoComplete="new-password"
                disabled={Boolean(secretsLoading && editingId)}
              />
              <button
                type="button"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-gray-500 hover:text-gray-800 hover:bg-gray-100 disabled:opacity-40 disabled:pointer-events-none"
                onClick={() => setAccessKeySecretVisible((v) => !v)}
                disabled={Boolean(secretsLoading && editingId)}
                aria-label={accessKeySecretVisible ? 'Hide Access Key Secret' : 'Show Access Key Secret'}
              >
                {accessKeySecretVisible ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
              </button>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <UiCheckbox
              checked={draft.is_enabled}
              onChange={(e) => setDraft((p) => ({ ...p, is_enabled: e.target.checked }))}
            />
            <span className="text-sm text-gray-700">{t('common.enabled')}</span>
          </div>
        </div>
      </StandardDrawer>
    </section>
  );
}
