import React from 'react';
import { Coins, ReceiptText, TrendingDown } from 'lucide-react';
import { useLanguage } from '../../../../contexts/useLanguage';

interface WalletSummaryCardsProps {
  balanceCredits: number;
  spentCreditsLast30d: number;
  transactionCount: number;
  /** Hide the current balance tile (e.g. when balance is shown in the plan header card). */
  omitCurrentBalance?: boolean;
}

function StatCard({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
          {icon}
        </div>
        <div>
          <div className="text-sm text-gray-500">{label}</div>
          <div className="mt-1 text-2xl font-semibold text-gray-800">{value}</div>
        </div>
      </div>
    </div>
  );
}

const WalletSummaryCards: React.FC<WalletSummaryCardsProps> = ({
  balanceCredits,
  spentCreditsLast30d,
  transactionCount,
  omitCurrentBalance = false,
}) => {
  const { t } = useLanguage();

  return (
    <div
      className={`grid grid-cols-1 gap-4 ${
        omitCurrentBalance ? 'md:grid-cols-2' : 'md:grid-cols-3'
      }`}
    >
      {!omitCurrentBalance && (
        <StatCard
          icon={<Coins size={20} />}
          label={t('wallet.summary.currentBalance')}
          value={`${balanceCredits.toLocaleString()} ${t('wallet.unit.credits')}`}
        />
      )}
      <StatCard icon={<TrendingDown size={20} />} label={t('wallet.summary.spentLast30Days')} value={`${spentCreditsLast30d.toLocaleString()} ${t('wallet.unit.credits')}`} />
      <StatCard icon={<ReceiptText size={20} />} label={t('wallet.summary.recentTransactions')} value={transactionCount.toLocaleString()} />
    </div>
  );
};

export default WalletSummaryCards;
