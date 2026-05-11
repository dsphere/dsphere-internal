import React, { useCallback, useEffect, useState } from 'react';
import { UiButton } from '@/components/uicontrols';
import CustomerSelect from '@/components/uicontrols/CustomerSelect';
import { api } from '@/services/api';
import type { Customer } from '@/types';
import { useLanguage } from '@/contexts/useLanguage';
import { useNotification } from '@/contexts/useNotification';

export type CapacityAssessmentSaveSnapshotModalProps = {
  isOpen: boolean;
  onClose: () => void;
  /** Called after successful save (parent may refresh list). */
  onSaved?: () => void;
  templateCode: string;
  input: { isPoc?: boolean; userCount?: number; choices?: Record<string, string> };
};

const CapacityAssessmentSaveSnapshotModal: React.FC<CapacityAssessmentSaveSnapshotModalProps> = ({
  isOpen,
  onClose,
  onSaved,
  templateCode,
  input,
}) => {
  const { t } = useLanguage();
  const { showNotification, showApiError } = useNotification();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loadingCustomers, setLoadingCustomers] = useState(false);
  const [customerId, setCustomerId] = useState('');
  const [remark, setRemark] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setRemark('');
    setCustomerId('');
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

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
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
      if (!templateCode.trim()) {
        showNotification(t('capacityAssessment.selectTemplateRequired'), 'warning');
        return;
      }
      setSubmitting(true);
      try {
        await api.postCapacityAssessmentSavedSnapshot({
          customerId: cid,
          remark: r,
          templateCode: templateCode.trim(),
          input,
        });
        showNotification(t('capacityAssessment.saveSnapshotSuccess'), 'success');
        onSaved?.();
        onClose();
      } catch (err: unknown) {
        showApiError(err, t('capacityAssessment.savedSaveFailed'));
      } finally {
        setSubmitting(false);
      }
    },
    [customerId, input, onClose, onSaved, remark, showApiError, showNotification, t, templateCode],
  );

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 backdrop-blur-sm animate-fade-in p-4"
      onClick={onClose}
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="cap-save-snapshot-title"
        className="bg-white rounded-xl shadow-xl max-w-lg w-full border border-gray-200 overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-gray-200">
          <h2 id="cap-save-snapshot-title" className="text-lg font-semibold text-gray-800">
            {t('capacityAssessment.saveSnapshotTitle')}
          </h2>
        </div>
        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col flex-1 min-h-0">
          <div className="px-5 py-4 space-y-4 overflow-y-auto">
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
                rows={4}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-800 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                placeholder={t('capacityAssessment.saveSnapshotRemarkPlaceholder')}
                required
              />
            </div>
          </div>
          <div className="px-5 py-3 border-t border-gray-200 flex justify-end gap-2 bg-gray-50">
            <UiButton
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 rounded-lg text-sm border border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
            >
              {t('capacityAssessment.saveSnapshotCancel')}
            </UiButton>
            <UiButton
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-lg text-sm bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {submitting ? '…' : t('capacityAssessment.saveSnapshotSubmit')}
            </UiButton>
          </div>
        </form>
      </div>
    </div>
  );
};

export default CapacityAssessmentSaveSnapshotModal;
