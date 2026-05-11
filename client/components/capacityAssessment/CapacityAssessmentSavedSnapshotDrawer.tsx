import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { UiButton } from '@/components/uicontrols';
import CustomerSelect from '@/components/uicontrols/CustomerSelect';
import EmailVerificationDialog from '@/components/uicontrols/EmailVerificationDialog';
import StandardDrawer from '../uicontrols/StandardDrawer';
import { api } from '@/services/api';
import type { Customer } from '@/types';
import { useAuth } from '../../contexts/useAuth';
import { canDeleteCapacityAssessmentEvalRoutes } from '../../utils/accessControl';
import { useLanguage } from '@/contexts/useLanguage';
import { useNotification } from '@/contexts/useNotification';
import CapacityAssessmentResultPanel from './CapacityAssessmentResultPanel';
import type { CapacityAssessmentEvaluateResult, CapacityAssessmentSavedSnapshotRow } from './capacityAssessmentTypes';

function normalizeEvaluateResult(raw: unknown): CapacityAssessmentEvaluateResult | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (!Array.isArray(o.groups)) return null;
  return {
    configVersion: Number(o.configVersion) || 0,
    resultVersion: Number(o.resultVersion) || 0,
    groups: o.groups as CapacityAssessmentEvaluateResult['groups'],
    meta: o.meta && typeof o.meta === 'object' ? (o.meta as Record<string, unknown>) : {},
  };
}

export type CapacityAssessmentSavedSnapshotDrawerProps = {
  snapshotId: string | null;
  isOpen: boolean;
  onClose: () => void;
  onUpdated?: () => void;
};

const CapacityAssessmentSavedSnapshotDrawer: React.FC<CapacityAssessmentSavedSnapshotDrawerProps> = ({
  snapshotId,
  isOpen,
  onClose,
  onUpdated,
}) => {
  const { t } = useLanguage();
  const { user } = useAuth();
  const { showNotification, showApiError } = useNotification();
  const resultSectionRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(false);
  const [row, setRow] = useState<CapacityAssessmentSavedSnapshotRow | null>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loadingCustomers, setLoadingCustomers] = useState(false);
  const [remark, setRemark] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [saving, setSaving] = useState(false);
  const [reevaluating, setReevaluating] = useState(false);
  const [deleteVerificationOpen, setDeleteVerificationOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const canDeleteCurrent = useMemo(() => {
    if (!user?.id || row?.created_by == null) return false;
    if (!canDeleteCapacityAssessmentEvalRoutes(user)) return false;
    return Number(row.created_by) === Number(user.id);
  }, [row?.created_by, user]);

  useEffect(() => {
    if (!isOpen || !snapshotId) {
      setRow(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    void api
      .getCapacityAssessmentSavedSnapshot(snapshotId)
      .then((raw: Record<string, unknown>) => {
        if (cancelled) return;
        const r = raw as unknown as CapacityAssessmentSavedSnapshotRow;
        setRow(r);
        setRemark(String(r.remark ?? ''));
        setCustomerId(r.customer?.id != null ? String(r.customer.id) : String(r.customer_id ?? ''));
      })
      .catch((e: unknown) => {
        if (!cancelled) showApiError(e, t('capacityAssessment.savedLoadDetailError'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, snapshotId, showApiError, t]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setLoadingCustomers(true);
    void api
      .getCustomers({ limit: 100, sortBy: 'company_name', sortDir: 'asc' })
      .then((res: unknown) => {
        if (cancelled) return;
        const list = Array.isArray(res) ? res : (res as { data?: Customer[] })?.data;
        setCustomers(Array.isArray(list) ? list : []);
      })
      .catch(() => {
        if (!cancelled) setCustomers([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingCustomers(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  const result = useMemo(() => (row ? normalizeEvaluateResult(row.evaluate_result) : null), [row]);

  const handleSaveMeta = useCallback(async () => {
    if (!snapshotId || !row) return;
    const r = remark.trim();
    if (!r) {
      showNotification(t('capacityAssessment.saveSnapshotRemarkPlaceholder'), 'warning');
      return;
    }
    const cid = Number.parseInt(String(customerId).trim(), 10);
    if (!Number.isFinite(cid) || cid < 1) {
      showNotification(t('capacityAssessment.saveSnapshotCustomer'), 'warning');
      return;
    }
    setSaving(true);
    try {
      const updated = (await api.patchCapacityAssessmentSavedSnapshot(snapshotId, {
        remark: r,
        customerId: cid,
      })) as unknown as CapacityAssessmentSavedSnapshotRow;
      setRow(updated);
      showNotification(t('capacityAssessment.saveSnapshotSuccess'), 'success');
      onUpdated?.();
    } catch (e: unknown) {
      showApiError(e, t('capacityAssessment.savedSaveFailed'));
    } finally {
      setSaving(false);
    }
  }, [customerId, onUpdated, remark, row, showApiError, showNotification, snapshotId, t]);

  const handleRecalculate = useCallback(async () => {
    if (!snapshotId) return;
    setReevaluating(true);
    try {
      const updated = (await api.patchCapacityAssessmentSavedSnapshot(snapshotId, {
        reevaluate: true,
      })) as unknown as CapacityAssessmentSavedSnapshotRow;
      setRow(updated);
      showNotification(t('capacityAssessment.saveSnapshotSuccess'), 'success');
      onUpdated?.();
    } catch (e: unknown) {
      showApiError(e, t('capacityAssessment.savedSaveFailed'));
    } finally {
      setReevaluating(false);
    }
  }, [onUpdated, showApiError, showNotification, snapshotId, t]);

  const handleSendDeleteVerificationCode = useCallback(async () => {
    if (!user?.email) {
      showNotification(t('capacityAssessment.savedDeleteNoEmail'), 'error');
      throw new Error('no email');
    }
    await api.sendLoginCode(user.email, 'ACTION_VERIFICATION', t('capacityAssessment.savedDeleteActionName'));
    showNotification(t('common.verification.codeSentToEmail'), 'success');
  }, [showNotification, t, user?.email]);

  const handleConfirmDeleteWithCode = useCallback(
    async (code: string) => {
      if (!snapshotId || !user?.email) return;
      setDeleting(true);
      try {
        await api.deleteCapacityAssessmentSavedSnapshot(snapshotId, { code });
        showNotification(t('capacityAssessment.savedDeleteSuccess'), 'success');
        setDeleteVerificationOpen(false);
        onClose();
        onUpdated?.();
      } catch (err: unknown) {
        const codeErr = (err as { data?: { code?: string } })?.data?.code;
        if (codeErr === 'CAP_OTP_INVALID') {
          showNotification(t('capacityAssessment.errorCode.CAP_OTP_INVALID'), 'error');
        } else if (codeErr === 'CAP_FORBIDDEN') {
          showNotification(t('capacityAssessment.savedDeleteForbidden'), 'error');
        } else {
          showApiError(err, t('capacityAssessment.savedSaveFailed'));
        }
        throw err;
      } finally {
        setDeleting(false);
      }
    },
    [onClose, onUpdated, showApiError, showNotification, snapshotId, t, user?.email],
  );

  return (
    <>
      <StandardDrawer
        isOpen={isOpen}
        onClose={onClose}
        title={t('capacityAssessment.savedDrawerTitle')}
        subtitle={row?.template_code ? `${t('capacityAssessment.savedColTemplate')}: ${row.template_code}` : undefined}
        widthClass="w-full md:w-[750px] md:min-w-[600px]"
        zIndexClass="z-[70]"
        headerActions={
          canDeleteCurrent && row ? (
            <UiButton
              type="button"
              onClick={() => setDeleteVerificationOpen(true)}
              disabled={deleting}
              className="px-3 py-1.5 rounded-lg text-sm border border-red-200 bg-white/90 text-red-700 hover:bg-red-50 disabled:opacity-50"
            >
              {t('capacityAssessment.savedDelete')}
            </UiButton>
          ) : undefined
        }
      >
        {loading ? (
          <p className="text-sm text-gray-500">{t('capacityAssessment.loadingTemplates')}</p>
        ) : !row || !result ? (
          <p className="text-sm text-amber-800">{t('capacityAssessment.savedLoadDetailError')}</p>
        ) : (
          <div className="space-y-6">
            <div className="space-y-3 bg-gray-50 border border-gray-200 rounded-lg p-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  {t('capacityAssessment.saveSnapshotCustomer')}
                </label>
                <CustomerSelect
                  value={customerId}
                  onChange={(v) => setCustomerId(Array.isArray(v) ? '' : String(v))}
                  customers={customers}
                  disabled={loadingCustomers}
                  required
                  portalDropdown
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  {t('capacityAssessment.saveSnapshotRemark')}
                </label>
                <textarea
                  value={remark}
                  onChange={(e) => setRemark(e.target.value)}
                  rows={3}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-800 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <UiButton
                  type="button"
                  onClick={() => void handleSaveMeta()}
                  disabled={saving}
                  className="px-4 py-2 rounded-lg text-sm bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {saving ? '…' : t('capacityAssessment.savedSave')}
                </UiButton>
                <UiButton
                  type="button"
                  onClick={() => void handleRecalculate()}
                  disabled={reevaluating}
                  className="px-4 py-2 rounded-lg text-sm border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                >
                  {reevaluating ? '…' : t('capacityAssessment.savedRecalculate')}
                </UiButton>
              </div>
              <p className="text-xs text-gray-500">{t('capacityAssessment.savedRecalculateHint')}</p>
            </div>

            <CapacityAssessmentResultPanel
              result={result}
              templateDisplayName={row.template_code}
              resultSectionRef={resultSectionRef}
              onClearResult={() => {}}
              hideClearButton
            />
          </div>
        )}
      </StandardDrawer>

      <EmailVerificationDialog
        isOpen={deleteVerificationOpen}
        title={t('capacityAssessment.savedDelete')}
        message={t('capacityAssessment.savedDeleteMessage')}
        userEmail={user?.email || ''}
        confirmText={t('capacityAssessment.savedDelete')}
        onSendCode={handleSendDeleteVerificationCode}
        onConfirm={handleConfirmDeleteWithCode}
        onCancel={() => {
          if (deleting) return;
          setDeleteVerificationOpen(false);
        }}
      />
    </>
  );
};

export default CapacityAssessmentSavedSnapshotDrawer;
