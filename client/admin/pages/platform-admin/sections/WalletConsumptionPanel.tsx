import React from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw, Wallet } from 'lucide-react';
import UiButton from '../../../../components/uicontrols/UiButton';
import StandardCardList from '../../../../components/uicontrols/StandardCardList';
import type { PlatformTenantWalletBalanceRow } from '../../../types';
import { useLanguage } from '../../../i18n/useLanguage';

type Props = {
  walletSearchInput: string;
  setWalletSearchInput: Dispatch<SetStateAction<string>>;
  walletSearch: string;
  setWalletSearch: Dispatch<SetStateAction<string>>;
  walletRows: PlatformTenantWalletBalanceRow[];
  walletLoading: boolean;
  walletPage: number;
  totalPages: number;
  loadWalletBalances: (page: number, search: string) => void | Promise<void>;
};

export default function WalletConsumptionPanel({
  walletSearchInput,
  setWalletSearchInput,
  walletSearch,
  setWalletSearch,
  walletRows,
  walletLoading,
  walletPage,
  totalPages,
  loadWalletBalances,
}: Props) {
  const { t } = useLanguage();
  return (
    <section>
      <StandardCardList
        title={t('wallet.title')}
        subtitle={t('wallet.subtitle')}
        titleIcon={<Wallet size={18} />}
        searchPlaceholder={t('wallet.searchPlaceholder')}
        searchValue={walletSearchInput}
        onSearchChange={setWalletSearchInput}
        onSearchClear={() => { setWalletSearchInput(''); setWalletSearch(''); }}
        headerActions={(
          <>
            <UiButton
              className="inline-flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50"
              onClick={() => setWalletSearch(walletSearchInput.trim())}
            >
              {t('common.search')}
            </UiButton>
            <UiButton
              className="inline-flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50"
              onClick={() => void loadWalletBalances(1, walletSearch)}
            >
              <RefreshCw size={14} />
              <span>{t('common.refresh')}</span>
            </UiButton>
          </>
        )}
      >
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-gray-200 bg-gray-50 text-xs uppercase tracking-wider text-gray-500">
                <th className="px-6 py-4 font-medium">{t('wallet.col.tenant')}</th>
                <th className="px-6 py-4 font-medium">{t('wallet.col.tenantStatus')}</th>
                <th className="px-6 py-4 font-medium">{t('wallet.col.walletStatus')}</th>
                <th className="px-6 py-4 font-medium">{t('wallet.col.balance')}</th>
                <th className="px-6 py-4 font-medium">{t('wallet.col.spent30d')}</th>
                <th className="px-6 py-4 font-medium">{t('wallet.col.lastTopup')}</th>
              </tr>
            </thead>
            <tbody>
              {walletLoading ? (
                <tr>
                  <td colSpan={6} className="px-6 py-10 text-center text-sm text-gray-400">
                    {t('wallet.loading')}
                  </td>
                </tr>
              ) : walletRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-10 text-center text-sm text-gray-400">
                    {t('wallet.noRows')}
                  </td>
                </tr>
              ) : (
                walletRows.map((row) => (
                  <tr key={row.id} className="border-b border-gray-100 text-sm text-gray-700">
                    <td className="px-6 py-4">
                      <div className="font-semibold text-gray-900">{row.name}</div>
                      <div className="mt-0.5 text-xs text-gray-400">{row.slug}</div>
                    </td>
                    <td className="px-6 py-4 capitalize">{row.status}</td>
                    <td className="px-6 py-4 capitalize">{row.wallet_status.replace(/_/g, ' ')}</td>
                    <td className="px-6 py-4 font-medium tabular-nums text-gray-800">
                      {Number(row.balance_credits || 0).toLocaleString()} {t('wallet.credits')}
                    </td>
                    <td className="px-6 py-4 tabular-nums text-gray-700">
                      {Number(row.spent_credits_last_30d || 0).toLocaleString()} {t('wallet.credits')}
                    </td>
                    <td className="px-6 py-4 text-gray-500">
                      {row.last_topup_at ? new Date(row.last_topup_at).toLocaleString() : '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between border-t border-gray-100 px-6 py-3 text-sm text-gray-500">
          <span>{t('common.page')} {walletPage} / {totalPages}</span>
          <div className="flex gap-2">
            <UiButton
              className="inline-flex items-center rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
              disabled={walletPage <= 1}
              onClick={() => void loadWalletBalances(walletPage - 1, walletSearch)}
            >
              <ChevronLeft size={14} />
            </UiButton>
            <UiButton
              className="inline-flex items-center rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
              disabled={walletPage >= totalPages}
              onClick={() => void loadWalletBalances(walletPage + 1, walletSearch)}
            >
              <ChevronRight size={14} />
            </UiButton>
          </div>
        </div>
      </StandardCardList>
    </section>
  );
}
