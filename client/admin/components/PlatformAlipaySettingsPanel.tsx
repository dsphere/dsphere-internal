import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, CreditCard, Eye, EyeOff, Loader2, Plus, RefreshCw } from 'lucide-react';
import { platformAdminService } from '../services/platformAdminService';
import type { PlatformAlipayAccount, PlatformAlipaySettings } from '../types';
import UiButton from '../../components/uicontrols/UiButton';
import PlainTextInput from '../../components/uicontrols/PlainTextInput';
import StandardCardList from '../../components/uicontrols/StandardCardList';
import StandardDrawer from '../../components/uicontrols/StandardDrawer';
import CardListActionButton from '../../components/uicontrols/CardListActionButton';
import UiCheckbox from '../../components/uicontrols/UiCheckbox';
import { useLanguage } from '../i18n/useLanguage';

const DEFAULT_GATEWAY = 'https://openapi.alipay.com/gateway.do';

const createDraftAccount = (): PlatformAlipayAccount => ({
  id: `alipay_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
  name: '',
  app_id: '',
  private_key: '',
  public_key: '',
  gateway: DEFAULT_GATEWAY,
  notify_url: '',
  is_active: false
});

const normalizeAccount = (account: PlatformAlipayAccount): PlatformAlipayAccount => ({
  id: String(account.id || '').trim(),
  name: String(account.name || '').trim(),
  app_id: String(account.app_id || '').trim(),
  private_key: String(account.private_key || '').replace(/\s+/g, ''),
  public_key: String(account.public_key || '').replace(/\s+/g, ''),
  gateway: String(account.gateway || '').trim(),
  notify_url: String(account.notify_url || '').trim(),
  is_active: Boolean(account.is_active)
});

const isHttpsUrl = (value: string) => /^https:\/\//i.test(String(value || ''));

interface PlatformAlipaySettingsPanelProps {
  setError: (msg: string | null) => void;
  className?: string;
}

export default function PlatformAlipaySettingsPanel({
  setError,
  className,
}: PlatformAlipaySettingsPanelProps) {
  const [rows, setRows] = useState<PlatformAlipayAccount[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [appIdVisible, setAppIdVisible] = useState(false);
  const [privateKeyVisible, setPrivateKeyVisible] = useState(false);
  const [publicKeyVisible, setPublicKeyVisible] = useState(false);
  const [draft, setDraft] = useState<PlatformAlipayAccount>(createDraftAccount());
  const { t } = useLanguage();

  const activeCount = useMemo(
    () => rows.filter((account) => account.is_active).length,
    [rows]
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await platformAdminService.getAlipaySettings();
      const normalizedRows = Array.isArray(data?.accounts)
        ? data.accounts.map((account) => normalizeAccount(account))
        : [];
      setRows(normalizedRows);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load AliPay accounts');
    } finally {
      setLoading(false);
    }
  }, [setError]);

  useEffect(() => {
    void load();
  }, [load]);

  const resetDraft = () => {
    setEditingId(null);
    setAppIdVisible(false);
    setPrivateKeyVisible(false);
    setPublicKeyVisible(false);
    setDraft(createDraftAccount());
  };

  const persistAccounts = async (nextRows: PlatformAlipayAccount[]) => {
    if (nextRows.length === 0) {
      setError('At least one AliPay account is required.');
      return false;
    }
    const normalizedRows = nextRows.map((account) => normalizeAccount(account));
    if (normalizedRows.filter((account) => account.is_active).length !== 1) {
      setError('Exactly one AliPay account must be active.');
      return false;
    }

    setSaving(true);
    setError(null);
    try {
      const payload = { accounts: normalizedRows };
      const saved: PlatformAlipaySettings = await platformAdminService.updateAlipaySettings(payload);
      const savedRows = Array.isArray(saved?.accounts) ? saved.accounts.map((account) => normalizeAccount(account)) : [];
      setRows(savedRows);
      return true;
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to save AliPay settings');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const openCreate = () => {
    resetDraft();
    setDraft((prev) => ({ ...prev, is_active: activeCount === 0 }));
    setDrawerOpen(true);
  };

  const openEdit = (row: PlatformAlipayAccount) => {
    setEditingId(row.id);
    setAppIdVisible(false);
    setPrivateKeyVisible(false);
    setPublicKeyVisible(false);
    setDraft(normalizeAccount(row));
    setDrawerOpen(true);
  };

  const closeDrawer = () => {
    setDrawerOpen(false);
    resetDraft();
  };

  const validateDraft = (candidate: PlatformAlipayAccount) => {
    if (!candidate.name) return 'Account Name is required.';
    if (!candidate.app_id || !candidate.private_key || !candidate.public_key) {
      return 'App ID, private key, and public key are required.';
    }
    if (!candidate.gateway || !isHttpsUrl(candidate.gateway)) {
      return 'Gateway must start with https://';
    }
    if (!candidate.notify_url || !isHttpsUrl(candidate.notify_url)) {
      return 'Notify URL must start with https://';
    }
    return null;
  };

  const onSave = async () => {
    const normalizedDraft = normalizeAccount(draft);
    const validationError = validateDraft(normalizedDraft);
    if (validationError) {
      setError(validationError);
      return;
    }

    const nextRows = editingId
      ? rows.map((row) => (row.id === editingId ? normalizedDraft : row))
      : [...rows, normalizedDraft];
    const finalRows = normalizedDraft.is_active
      ? nextRows.map((row) => ({ ...row, is_active: row.id === normalizedDraft.id }))
      : nextRows;

    if (!(await persistAccounts(finalRows))) return;
    closeDrawer();
  };

  const onDelete = async () => {
    if (!editingId) return;
    if (rows.length <= 1) {
      setError('At least one AliPay account must remain.');
      return;
    }
    const remaining = rows.filter((row) => row.id !== editingId);
    if (!remaining.some((row) => row.is_active) && remaining.length > 0) {
      remaining[0] = { ...remaining[0], is_active: true };
    }
    if (!(await persistAccounts(remaining))) return;
    closeDrawer();
  };

  const onToggleActive = async (rowId: string, next: boolean) => {
    if (!next) {
      setError('Active account cannot be disabled directly. Activate another account instead.');
      return;
    }
    const nextRows = rows.map((row) => ({ ...row, is_active: row.id === rowId }));
    await persistAccounts(nextRows);
  };

  return (
    <section>
      <StandardCardList
        title={t('alipay.title')}
        subtitle={t('alipay.subtitle')}
        titleIcon={<CreditCard size={18} />}
        headerActions={(
          <>
            <CardListActionButton label={t('alipay.addAccount')} icon={<Plus size={16} />} onClick={openCreate} />
            <UiButton
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 transition-colors text-sm font-medium cursor-pointer"
              onClick={() => void load()}
              disabled={loading || saving}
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
                <th className="px-6 py-4 font-medium">{t('alipay.col.accountName')}</th>
                <th className="px-6 py-4 font-medium">{t('alipay.col.appId')}</th>
                <th className="px-6 py-4 font-medium">{t('alipay.col.gateway')}</th>
                <th className="px-6 py-4 font-medium">{t('alipay.col.notifyUrl')}</th>
                <th className="px-6 py-4 font-medium">{t('alipay.col.active')}</th>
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
                    {t('alipay.noAccounts')}
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr
                    key={row.id}
                    className="cursor-pointer border-b border-gray-100 last:border-0 hover:bg-gray-50/80 transition-colors"
                    onClick={() => openEdit(row)}
                  >
                    <td className="px-6 py-4 text-sm font-semibold text-gray-900">{row.name}</td>
                    <td className="px-6 py-4 text-sm text-gray-700 font-mono">{row.app_id || '-'}</td>
                    <td className="px-6 py-4 text-sm text-gray-700">{row.gateway || '-'}</td>
                    <td className="px-6 py-4 text-sm text-gray-700">{row.notify_url || '-'}</td>
                    <td className="px-6 py-4 text-sm" onClick={(e) => e.stopPropagation()}>
                      <UiCheckbox
                        checked={row.is_active}
                        onChange={(e) => void onToggleActive(row.id, e.target.checked)}
                      />
                    </td>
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
        title={editingId ? t('alipay.editAccount') : t('alipay.createAccount')}
        subtitle={t('alipay.secretsHint')}
        widthClass="MiddleDrawerWidth"
        footerDeleteAction={editingId ? {
          label: t('common.delete'),
          onClick: () => { void onDelete(); },
          disabled: saving || rows.length <= 1,
          variant: 'danger'
        } : undefined}
        footerRightActions={[
          {
            label: saving ? t('common.saving') : editingId ? t('alipay.saveChanges') : t('common.create'),
            onClick: () => { void onSave(); },
            disabled: saving,
            variant: 'primary',
          }
        ]}
        footerLeftActions={[{ label: t('common.cancel'), onClick: closeDrawer, variant: 'secondary' }]}
      >
        <div className="flex flex-col gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('alipay.accountName')}</label>
            <PlainTextInput
              className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm"
              value={draft.name}
              onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
              placeholder="e.g. Production Main"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('alipay.appId')}</label>
            <div className="relative">
              <PlainTextInput
                className="w-full border border-gray-300 rounded-lg pl-3 pr-11 py-2.5 text-sm font-mono"
                value={draft.app_id}
                onChange={(e) => setDraft((prev) => ({ ...prev, app_id: e.target.value }))}
                type={appIdVisible ? 'text' : 'password'}
                autoComplete="off"
              />
              <button
                type="button"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-gray-500 hover:text-gray-800 hover:bg-gray-100"
                onClick={() => setAppIdVisible((value) => !value)}
                aria-label={appIdVisible ? 'Hide AliPay App ID' : 'Show AliPay App ID'}
              >
                {appIdVisible ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('alipay.privateKey')}</label>
            <div className="relative">
              <PlainTextInput
                className="w-full border border-gray-300 rounded-lg pl-3 pr-11 py-2.5 text-sm font-mono"
                value={draft.private_key}
                onChange={(e) => setDraft((prev) => ({ ...prev, private_key: e.target.value }))}
                type={privateKeyVisible ? 'text' : 'password'}
                autoComplete="new-password"
              />
              <button
                type="button"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-gray-500 hover:text-gray-800 hover:bg-gray-100"
                onClick={() => setPrivateKeyVisible((value) => !value)}
                aria-label={privateKeyVisible ? 'Hide AliPay Private Key' : 'Show AliPay Private Key'}
              >
                {privateKeyVisible ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('alipay.publicKey')}</label>
            <div className="relative">
              <PlainTextInput
                className="w-full border border-gray-300 rounded-lg pl-3 pr-11 py-2.5 text-sm font-mono"
                value={draft.public_key}
                onChange={(e) => setDraft((prev) => ({ ...prev, public_key: e.target.value }))}
                type={publicKeyVisible ? 'text' : 'password'}
                autoComplete="new-password"
              />
              <button
                type="button"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-gray-500 hover:text-gray-800 hover:bg-gray-100"
                onClick={() => setPublicKeyVisible((value) => !value)}
                aria-label={publicKeyVisible ? 'Hide AliPay Public Key' : 'Show AliPay Public Key'}
              >
                {publicKeyVisible ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('alipay.gateway')}</label>
            <PlainTextInput
              className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm"
              value={draft.gateway}
              onChange={(e) => setDraft((prev) => ({ ...prev, gateway: e.target.value }))}
              placeholder={DEFAULT_GATEWAY}
              type="url"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('alipay.notifyUrl')}</label>
            <PlainTextInput
              className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm"
              value={draft.notify_url}
              onChange={(e) => setDraft((prev) => ({ ...prev, notify_url: e.target.value }))}
              placeholder="https://your-domain.com/api/billing/alipay/notify"
              type="url"
            />
          </div>

          <div className="flex items-center gap-2">
            <UiCheckbox
              checked={draft.is_active}
              onChange={(e) => setDraft((prev) => ({ ...prev, is_active: e.target.checked }))}
            />
            <span className="text-sm text-gray-700 inline-flex items-center gap-1.5">
              <CheckCircle2 size={14} className="text-green-600" />
              {t('alipay.activeAccount')}
            </span>
          </div>
        </div>
      </StandardDrawer>
    </section>
  );
}
