import React from 'react';
import { ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import { useLanguage } from '../../../../contexts/useLanguage';

export type WalletTransactionRow = {
  id: string;
  type: string;
  direction: 'credit' | 'debit';
  amount_credits: number;
  balance_after_credits: number;
  description: string | null;
  /** Fen (1/100 CNY) from `wallet_topup_orders.amount_cny_minor` when present — source of truth for cash paid. */
  topup_amount_cny_minor?: number | null;
  metadata_json?: {
    amountCnyMinor?: number;
    subscriptionPaymentHistoryId?: number;
    creditRechargeMillions?: number;
  } | null;
  created_at: string | null;
  topup_order_id?: string | null;
  reference_type?: string | null;
  reference_id?: string | null;
};

/**
 * Cash paid in CNY for a top-up (invoice + display). Uses the order's `amount_cny_minor` first;
 * never treats `amount_credits` as yuan (credits can match fen only for legacy bundled rows).
 */
export function getWalletTopupCashYuan(row: WalletTransactionRow): number | null {
  const orderMinor = row.topup_amount_cny_minor;
  if (orderMinor != null) {
    const m = Number(orderMinor);
    if (Number.isFinite(m) && m > 0) return Math.round(m) / 100;
  }
  const metaMinor = Number(row.metadata_json?.amountCnyMinor);
  if (Number.isFinite(metaMinor) && metaMinor > 0) {
    return Math.round(metaMinor) / 100;
  }
  const match = String(row.description || '').match(/¥\s*(\d+(?:\.\d+)?)/);
  if (match?.[1]) {
    const y = Number(match[1]);
    if (Number.isFinite(y) && y > 0) return y;
  }
  return null;
}

/** Cash amount in yuan for display (e.g. top-up); empty string when not applicable. */
export function formatWalletTransactionCashYuan(row: WalletTransactionRow): string {
  const yuan = getWalletTopupCashYuan(row);
  if (yuan != null && yuan >= 0) {
    return `￥${yuan.toFixed(2)}`;
  }
  return '';
}

interface WalletTransactionsTableProps {
  rows: WalletTransactionRow[];
  loading: boolean;
}

const WalletTransactionsTable: React.FC<WalletTransactionsTableProps> = ({ rows, loading }) => {
  const { t } = useLanguage();
  const typeLabels: Record<string, string> = {
    topup: t('wallet.transactionType.topup'),
    debit: t('wallet.transactionType.debit'),
    refund: t('wallet.transactionType.refund'),
    adjustment: t('wallet.transactionType.adjustment'),
    reversal: t('wallet.transactionType.reversal'),
  };

  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="border-b border-gray-200 bg-gray-50 text-xs uppercase tracking-wider text-gray-500">
            <th className="px-5 py-3 font-medium">{t('wallet.table.type')}</th>
            <th className="px-5 py-3 font-medium">{t('wallet.table.amount')}</th>
            <th className="px-5 py-3 font-medium">{t('wallet.table.credits')}</th>
            <th className="px-5 py-3 font-medium">{t('wallet.table.balanceAfter')}</th>
            <th className="px-5 py-3 font-medium">{t('wallet.table.created')}</th>
          </tr>
        </thead>
        <tbody>
          {loading ? (
            <tr>
              <td colSpan={5} className="px-5 py-10 text-center text-sm text-gray-400">
                {t('wallet.transactions.loading')}
              </td>
            </tr>
          ) : rows.length === 0 ? (
            <tr>
              <td colSpan={5} className="px-5 py-10 text-center text-sm text-gray-400">
                {t('wallet.transactions.empty')}
              </td>
            </tr>
          ) : (
            rows.map((row) => {
              const isCredit = row.direction === 'credit';
              return (
                <tr key={row.id} className="border-b border-gray-100 text-sm text-gray-700">
                  <td className="px-5 py-4">
                    <span className="inline-flex items-center gap-2 rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-700">
                      {isCredit ? <ArrowDownLeft size={12} className="text-green-600" /> : <ArrowUpRight size={12} className="text-red-600" />}
                      {typeLabels[row.type] || row.type}
                    </span>
                  </td>
                  <td className="px-5 py-4 tabular-nums">{formatWalletTransactionCashYuan(row) || '-'}</td>
                  <td className={`px-5 py-4 font-medium tabular-nums ${isCredit ? 'text-green-600' : 'text-red-600'}`}>
                    {isCredit ? '+' : '-'}
                    {Math.abs(Number(row.amount_credits || 0)).toLocaleString()} {t('wallet.unit.credits')}
                  </td>
                  <td className="px-5 py-4 tabular-nums text-gray-700">
                    {Number(row.balance_after_credits || 0).toLocaleString()} {t('wallet.unit.credits')}
                  </td>
                  <td className="px-5 py-4 text-gray-500">
                    {row.created_at ? new Date(row.created_at).toLocaleString() : '-'}
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
};

export default WalletTransactionsTable;
