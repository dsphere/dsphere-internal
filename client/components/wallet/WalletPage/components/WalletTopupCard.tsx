import React from 'react';
import { CreditCard, Loader2 } from 'lucide-react';
import UiButton from '../../../uicontrols/UiButton';
import PlainTextInput from '../../../uicontrols/PlainTextInput';
import { useLanguage } from '../../../../contexts/useLanguage';

interface WalletTopupCardProps {
  amountCny: string;
  setAmountCny: (value: string) => void;
  topupSubmitting: boolean;
  onSubmit: () => void;
}

const WalletTopupCard: React.FC<WalletTopupCardProps> = ({
  amountCny,
  setAmountCny,
  topupSubmitting,
  onSubmit,
}) => {
  const { t } = useLanguage();

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-gray-800">{t('wallet.topup.title')}</h2>
          <p className="mt-1 text-sm text-gray-500">
            {t('wallet.topup.subtitle')}
          </p>
        </div>
        <div className="rounded-lg bg-blue-50 p-2 text-blue-600">
          <CreditCard size={18} />
        </div>
      </div>

      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1">
          <label className="mb-1 block text-sm font-medium text-gray-700">{t('wallet.topup.rechargeAmountCny')}</label>
          <PlainTextInput
            value={amountCny}
            onChange={(e) => setAmountCny(e.target.value)}
            placeholder="100"
            className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-transparent focus:ring-2 focus:ring-blue-500"
          />
          <p className="mt-1 text-xs text-gray-400">{t('wallet.topup.mockConversionHint')}</p>
        </div>
        <UiButton
          onClick={onSubmit}
          disabled={topupSubmitting}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {topupSubmitting ? <Loader2 size={16} className="animate-spin" /> : <CreditCard size={16} />}
          <span>{topupSubmitting ? t('wallet.topup.processing') : t('wallet.topup.mockAlipayRecharge')}</span>
        </UiButton>
      </div>
    </div>
  );
};

export default WalletTopupCard;
