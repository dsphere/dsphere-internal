import React, { useCallback, useState } from 'react';
import { RefreshCw, Wallet as WalletIcon } from 'lucide-react';
import UiButton from '../../../uicontrols/UiButton';
import { api } from '../../../../services/api';
import { useLanguage } from '../../../../contexts/useLanguage';
import { useNotification } from '../../../../contexts/useNotification';
import WalletSummaryCards from './WalletSummaryCards';
import WalletTopupCard from './WalletTopupCard';
import type { WalletTransactionRow } from './WalletTransactionsTable';

export type WalletSummaryResponse = {
  account: {
    id: number;
    currency: string;
    balance_credits: number;
    status: string;
    last_topup_at: string | null;
  } | null;
  metrics: {
    spent_credits_last_30d: number;
  };
  transactions: WalletTransactionRow[];
};

export type WalletSectionProps = {
  summary: WalletSummaryResponse | null;
  onReload: () => void | Promise<void>;
  onSummaryReplace: (next: WalletSummaryResponse) => void;
  /** When true, the balance stat card is omitted (balance is shown elsewhere). */
  omitCurrentBalanceStat?: boolean;
};

const WalletSection: React.FC<WalletSectionProps> = ({
  summary,
  onReload,
  onSummaryReplace,
  omitCurrentBalanceStat = false,
}) => {
  const { t } = useLanguage();
  const { showApiError, showNotification } = useNotification();
  const [topupSubmitting, setTopupSubmitting] = useState(false);
  const [amountCny, setAmountCny] = useState('100');

  const onMockTopup = useCallback(async () => {
    const amount = Number(amountCny);
    if (!Number.isFinite(amount) || amount <= 0) {
      showNotification(t('wallet.notification.invalidRechargeAmount'), 'warning');
      return;
    }
    setTopupSubmitting(true);
    try {
      const payload = await api.createMockWalletTopup(amount);
      onSummaryReplace(payload);
      showNotification(t('wallet.notification.rechargeCompleted'), 'success');
    } catch (error) {
      showApiError(error, t('wallet.error.rechargeWallet'));
    } finally {
      setTopupSubmitting(false);
    }
  }, [amountCny, onSummaryReplace, showApiError, showNotification, t]);

  const balanceCredits = Number(summary?.account?.balance_credits || 0);
  const spentCreditsLast30d = Number(summary?.metrics?.spent_credits_last_30d || 0);
  const transactions = summary?.transactions || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <WalletIcon size={16} className="text-blue-500" />
          <h3 className="font-semibold text-gray-800">{t('app.wallet') || 'Wallet'}</h3>
        </div>
        <UiButton
          onClick={() => void onReload()}
          className="inline-flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50"
        >
          <RefreshCw size={14} />
          <span>{t('wallet.action.refresh')}</span>
        </UiButton>
      </div>

      <WalletSummaryCards
        balanceCredits={balanceCredits}
        spentCreditsLast30d={spentCreditsLast30d}
        transactionCount={transactions.length}
        omitCurrentBalance={omitCurrentBalanceStat}
      />

      <WalletTopupCard
        amountCny={amountCny}
        setAmountCny={setAmountCny}
        topupSubmitting={topupSubmitting}
        onSubmit={onMockTopup}
      />
    </div>
  );
};

export default WalletSection;
