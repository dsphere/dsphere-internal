import React from 'react';
import { Loader2, ReceiptText, RefreshCw } from 'lucide-react';
import type { Dispatch, SetStateAction } from 'react';
import UiButton from '../../../../components/uicontrols/UiButton';
import PlainTextInput from '../../../../components/uicontrols/PlainTextInput';
import StandardCardList from '../../../../components/uicontrols/StandardCardList';
import StandardDrawer from '../../../../components/uicontrols/StandardDrawer';
import { StatusBadge } from '../StatusBadge';
import type { InvoiceRequestItem } from '../../../types';
import { useLanguage } from '../../../i18n/useLanguage';

export interface InvoiceRequestsPanelProps {
  loadInvoiceRequests: () => void | Promise<void>;
  invoiceRequestsLoading: boolean;
  invoiceRequests: InvoiceRequestItem[];
  openInvoiceRequestDrawer: (id: number) => void;
  isInvoiceDrawerOpen: boolean;
  setIsInvoiceDrawerOpen: Dispatch<SetStateAction<boolean>>;
  setSelectedInvoiceRequestId: Dispatch<SetStateAction<number | null>>;
  selectedInvoiceRequest: InvoiceRequestItem | null;
  onInvoiceStatusChange: (
    requestId: number,
    status: 'approved' | 'issued' | 'rejected' | 'void'
  ) => void;
  invoiceActionLoadingId: number | null;
  invoiceRejectReasons: Record<number, string>;
  setInvoiceRejectReasons: Dispatch<SetStateAction<Record<number, string>>>;
  onInvoiceFileUpload: (requestId: number, file: File | null) => void;
  isInvoiceTerminalStatus: (status: string | null | undefined) => boolean;
  className?: string;
};

export default function InvoiceRequestsPanel(p: InvoiceRequestsPanelProps) {
  const {
    loadInvoiceRequests,
    invoiceRequestsLoading,
    invoiceRequests,
    openInvoiceRequestDrawer,
    isInvoiceDrawerOpen,
    setIsInvoiceDrawerOpen,
    setSelectedInvoiceRequestId,
    selectedInvoiceRequest,
    onInvoiceStatusChange,
    invoiceActionLoadingId,
    invoiceRejectReasons,
    setInvoiceRejectReasons,
    onInvoiceFileUpload,
    isInvoiceTerminalStatus
  } = p;
  const { t } = useLanguage();
  return (
    <section>
      <StandardCardList
        title={t('invoices.title')}
        subtitle={t('invoices.subtitle')}
        titleIcon={<ReceiptText size={18} />}
        headerActions={(
          <UiButton
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 transition-colors text-sm font-medium cursor-pointer"
            onClick={() => void loadInvoiceRequests()}
          >
            <RefreshCw size={14} />
            <span>{t('common.refresh')}</span>
          </UiButton>
        )}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200 text-gray-500 text-xs uppercase tracking-wider">
                <th className="px-6 py-4 font-medium">{t('invoices.col.tenant')}</th>
                <th className="px-6 py-4 font-medium">{t('invoices.col.invoiceTitle')}</th>
                <th className="px-6 py-4 font-medium">{t('invoices.col.amount')}</th>
                <th className="px-6 py-4 font-medium">{t('invoices.col.status')}</th>
                <th className="px-6 py-4 font-medium">{t('invoices.col.created')}</th>
              </tr>
            </thead>
            <tbody>
              {invoiceRequestsLoading ? (
                <tr>
                  <td colSpan={5} className="text-center py-10 text-gray-400">
                    <Loader2 size={18} className="animate-spin inline" />
                  </td>
                </tr>
              ) : invoiceRequests.length === 0 ? (
                <tr>
                  <td colSpan={5} className="text-center py-10 text-gray-400 text-sm">
                    {t('invoices.noRequests')}
                  </td>
                </tr>
              ) : (
                invoiceRequests.map((item) => {
                  return (
                    <tr
                      key={item.id}
                      className="border-b border-gray-100 last:border-0 hover:bg-gray-50/60 cursor-pointer"
                      onClick={() => openInvoiceRequestDrawer(item.id)}
                    >
                      <td className="px-6 py-4 text-sm">
                        <div className="font-semibold text-gray-900">{item.tenant_name || item.tenant_id}</div>
                        <div className="text-xs text-gray-400">{item.tenant_id}</div>
                      </td>
                      <td className="px-6 py-4 text-sm">
                        <div className="font-medium text-gray-800">{item.invoice_title}</div>
                        {item.tax_number && (
                          <div className="text-xs text-gray-500 mt-1">{t('invoices.tax')}{item.tax_number}</div>
                        )}
                        {item.notes && (
                          <div className="text-xs text-gray-500 mt-1 max-w-xs truncate">{t('invoices.note')}{item.notes}</div>
                        )}
                        {item.invoice_file_name && (
                          <div className="text-xs text-emerald-700 mt-1">{t('invoices.file')}{item.invoice_file_name}</div>
                        )}
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-700">
                        ¥{Number(item.amount_snapshot || 0).toFixed(2)}
                      </td>
                      <td className="px-6 py-4">
                        <StatusBadge status={item.status} />
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-500">
                        {item.created_at ? new Date(item.created_at).toLocaleString() : '-'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </StandardCardList>

      <StandardDrawer
        isOpen={isInvoiceDrawerOpen}
        onClose={() => {
          setIsInvoiceDrawerOpen(false);
          setSelectedInvoiceRequestId(null);
        }}
        title={selectedInvoiceRequest ? `${t('invoices.drawerTitle')} #${selectedInvoiceRequest.id}` : t('invoices.drawerTitle')}
        subtitle={selectedInvoiceRequest ? `${t('invoices.detailTenant')} ${selectedInvoiceRequest.tenant_name || selectedInvoiceRequest.tenant_id}` : t('invoices.drawerTitle')}
        widthClass="NormalDrawerWidth"
        footerRightActions={selectedInvoiceRequest ? [
          {
            label: invoiceActionLoadingId === selectedInvoiceRequest.id ? t('invoices.approving') : t('invoices.approve'),
            onClick: () => { void onInvoiceStatusChange(selectedInvoiceRequest.id, 'approved'); },
            disabled: invoiceActionLoadingId === selectedInvoiceRequest.id || isInvoiceTerminalStatus(selectedInvoiceRequest.status),
            variant: 'primary',
          },
          {
            label: invoiceActionLoadingId === selectedInvoiceRequest.id ? t('invoices.rejecting') : t('invoices.reject'),
            onClick: () => { void onInvoiceStatusChange(selectedInvoiceRequest.id, 'rejected'); },
            disabled: invoiceActionLoadingId === selectedInvoiceRequest.id || isInvoiceTerminalStatus(selectedInvoiceRequest.status),
            variant: 'danger',
          },
          {
            label: invoiceActionLoadingId === selectedInvoiceRequest.id ? t('invoices.voiding') : t('invoices.void'),
            onClick: () => { void onInvoiceStatusChange(selectedInvoiceRequest.id, 'void'); },
            disabled: invoiceActionLoadingId === selectedInvoiceRequest.id || isInvoiceTerminalStatus(selectedInvoiceRequest.status),
            variant: 'secondary',
          },
        ] : []}
        footerLeftActions={[
          {
            label: t('common.close'),
            onClick: () => {
              setIsInvoiceDrawerOpen(false);
              setSelectedInvoiceRequestId(null);
            },
            variant: 'secondary',
          }
        ]}
      >
        {!selectedInvoiceRequest ? (
          <div className="py-8 text-sm text-gray-500">{t('invoices.selectPrompt')}</div>
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <div className="text-xs text-gray-500">{t('invoices.detailTenant')}</div>
                <div className="text-sm font-medium text-gray-800 mt-1">{selectedInvoiceRequest.tenant_name || selectedInvoiceRequest.tenant_id}</div>
                <div className="text-xs text-gray-400 mt-1">{selectedInvoiceRequest.tenant_id}</div>
              </div>
              <div>
                <div className="text-xs text-gray-500">{t('invoices.detailStatus')}</div>
                <div className="mt-1"><StatusBadge status={selectedInvoiceRequest.status} /></div>
              </div>
              <div>
                <div className="text-xs text-gray-500">{t('invoices.detailTitle')}</div>
                <div className="text-sm font-medium text-gray-800 mt-1">{selectedInvoiceRequest.invoice_title}</div>
              </div>
              <div>
                <div className="text-xs text-gray-500">{t('invoices.detailAmount')}</div>
                <div className="text-sm font-medium text-gray-800 mt-1">¥{Number(selectedInvoiceRequest.amount_snapshot || 0).toFixed(2)}</div>
              </div>
              <div>
                <div className="text-xs text-gray-500">{t('invoices.detailTaxNumber')}</div>
                <div className="text-sm text-gray-700 mt-1">{selectedInvoiceRequest.tax_number || '—'}</div>
              </div>
              <div>
                <div className="text-xs text-gray-500">{t('invoices.detailCreated')}</div>
                <div className="text-sm text-gray-700 mt-1">
                  {selectedInvoiceRequest.created_at ? new Date(selectedInvoiceRequest.created_at).toLocaleString() : '-'}
                </div>
              </div>
            </div>

            <div>
              <div className="text-xs text-gray-500">{t('invoices.notes')}</div>
              <div className="text-sm text-gray-700 mt-1 whitespace-pre-wrap">{selectedInvoiceRequest.notes || '—'}</div>
            </div>

            <div>
              <label className="block text-xs text-gray-500 mb-1">{t('invoices.rejectReason')}</label>
              <PlainTextInput
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none disabled:bg-gray-50 disabled:text-gray-400"
                placeholder={t('invoices.rejectPlaceholder')}
                value={invoiceRejectReasons[selectedInvoiceRequest.id] || ''}
                onChange={(e) => setInvoiceRejectReasons((prev) => ({ ...prev, [selectedInvoiceRequest.id]: e.target.value }))}
                disabled={isInvoiceTerminalStatus(selectedInvoiceRequest.status)}
              />
            </div>

            <div>
              <div className="text-xs text-gray-500 mb-1">{t('invoices.invoiceFile')}</div>
              <div className="text-sm text-gray-700 mb-2">{selectedInvoiceRequest.invoice_file_name || t('invoices.noFile')}</div>
              <label className={`inline-flex items-center gap-2 px-3 py-2 text-sm rounded-lg border ${
                isInvoiceTerminalStatus(selectedInvoiceRequest.status)
                  ? 'border-gray-200 bg-gray-100 text-gray-400 cursor-not-allowed'
                  : 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 cursor-pointer'
              }`}>
                {invoiceActionLoadingId === selectedInvoiceRequest.id ? <Loader2 size={14} className="animate-spin" /> : null}
                {t('invoices.uploadFile')}
                <input
                  type="file"
                  className="hidden"
                  disabled={isInvoiceTerminalStatus(selectedInvoiceRequest.status)}
                  onChange={(e) => {
                    const file = e.target.files && e.target.files[0] ? e.target.files[0] : null;
                    void onInvoiceFileUpload(selectedInvoiceRequest.id, file);
                    e.currentTarget.value = '';
                  }}
                />
              </label>
            </div>

            {isInvoiceTerminalStatus(selectedInvoiceRequest.status) && (
              <div className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                {t('invoices.lockedMessage')}
              </div>
            )}
          </div>
        )}
      </StandardDrawer>
    </section>
  );
}
