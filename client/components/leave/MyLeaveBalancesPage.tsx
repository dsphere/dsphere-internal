import React, { useEffect, useState } from 'react';
import { Loader2, WalletCards } from 'lucide-react';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import StandardMainPage from '../uicontrols/StandardMainPage';
import StandardCardList from '../uicontrols/StandardCardList';

interface BalanceRow {
  typeId: string;
  typeName: string;
  available: number;
  used: number;
  frozen: number;
  willExpireOn?: string | null;
}

const MyLeaveBalancesPage: React.FC = () => {
  const { t } = useLanguage();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [rows, setRows] = useState<BalanceRow[]>([]);

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const result = await api.leave.getMyLeaveBalances();
      setRows(Array.isArray(result?.data) ? result.data : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('hr.leave.myBalances.error.loadFailed'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  return (
    <StandardMainPage
      pageIcon={<WalletCards size={18} />}
      title={t('hr.leave.myBalances.title')}
      subtitle={t('hr.leave.myBalances.subtitle')}
    >
      <StandardCardList title={t('hr.leave.myBalances.cardTitle')} subtitle={t('hr.leave.myBalances.cardSubtitle')}>
        {error ? (
          <div className="mx-5 mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">
            {error}
          </div>
        ) : null}
        {loading ? (
          <div className="flex items-center justify-center py-8 text-sm text-gray-500">
            <Loader2 className="animate-spin mr-2" size={16} />
            {t('hr.leave.types.loading')}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse table-fixed text-xs">
              <thead>
                <tr className="bg-gray-50 text-gray-600 border-b border-gray-200">
                  <th className="px-3 py-2 font-medium">{t('hr.leave.myBalances.col.type')}</th>
                  <th className="px-3 py-2 font-medium whitespace-nowrap">{t('hr.leave.myBalances.col.available')}</th>
                  <th className="px-3 py-2 font-medium whitespace-nowrap">{t('hr.leave.myBalances.col.used')}</th>
                  <th className="px-3 py-2 font-medium whitespace-nowrap">{t('hr.leave.myBalances.col.frozen')}</th>
                  <th className="px-3 py-2 font-medium whitespace-nowrap">{t('hr.leave.myBalances.col.expires')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {rows.map((row) => (
                  <tr key={row.typeId} className="hover:bg-indigo-50/30 transition-colors">
                    <td className="px-3 py-2 text-gray-800 font-medium leading-snug">{row.typeName}</td>
                    <td className="px-3 py-2 text-gray-700 tabular-nums whitespace-nowrap">{Number(row.available || 0).toFixed(2)}</td>
                    <td className="px-3 py-2 text-gray-700 tabular-nums whitespace-nowrap">{Number(row.used || 0).toFixed(2)}</td>
                    <td className="px-3 py-2 text-gray-700 tabular-nums whitespace-nowrap">{Number(row.frozen || 0).toFixed(2)}</td>
                    <td className="px-3 py-2 text-gray-700 whitespace-nowrap">
                      {row.willExpireOn ? String(row.willExpireOn).slice(0, 10) : '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </StandardCardList>
    </StandardMainPage>
  );
};

export default MyLeaveBalancesPage;
