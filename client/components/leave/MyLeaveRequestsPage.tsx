import React, { useEffect, useState } from 'react';
import { FileClock, Loader2 } from 'lucide-react';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import StandardMainPage from '../uicontrols/StandardMainPage';
import StandardCardList from '../uicontrols/StandardCardList';
import CardListActionButton from '../uicontrols/CardListActionButton';
import ComboBox from '../uicontrols/ComboBox';

interface RequestRow {
  id: string;
  leave_type_id: string;
  leave_type?: {
    name?: string;
  };
  start_time: string;
  end_time: string;
  duration_hours: number;
  status: string;
  reason?: string | null;
}

const MyLeaveRequestsPage: React.FC = () => {
  const { t } = useLanguage();
  const [loading, setLoading] = useState(false);
  const [cancellingId, setCancellingId] = useState('');
  const [error, setError] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const [rows, setRows] = useState<RequestRow[]>([]);

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const result = await api.leave.getMyLeaveRequests({ page: 1, limit: 200 });
      setRows(Array.isArray(result?.data) ? result.data : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('hr.leave.myRequests.error.loadFailed'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleCancel = async (id: string) => {
    setCancellingId(id);
    setError('');
    try {
      await api.leave.cancelMyLeaveRequest(id, { reason: cancelReason || undefined });
      await loadData();
      setCancelReason('');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('hr.leave.myRequests.error.cancelFailed'));
    } finally {
      setCancellingId('');
    }
  };

  return (
    <StandardMainPage
      pageIcon={<FileClock size={18} />}
      title={t('hr.leave.myRequests.title')}
      subtitle={t('hr.leave.myRequests.subtitle')}
    >
      <StandardCardList title={t('hr.leave.myRequests.cardTitle')} subtitle={t('hr.leave.myRequests.cardSubtitle')}>
        <div className="p-5 border-b border-gray-100 bg-gray-50">
          <ComboBox
            value={cancelReason}
            onChange={setCancelReason}
            options={[]}
            allowCustom
            placeholder={t('hr.leave.myRequests.cancelPlaceholder')}
          />
        </div>
        {error ? (
          <div className="mx-5 mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
            {error}
          </div>
        ) : null}
        {loading ? (
          <div className="flex items-center justify-center py-12 text-gray-500">
            <Loader2 className="animate-spin mr-2" size={18} />
            {t('hr.leave.types.loading')}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse table-fixed">
              <thead>
                <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider border-b border-gray-200">
                  <th className="px-4 py-3 font-medium">{t('hr.leave.myRequests.col.type')}</th>
                  <th className="px-4 py-3 font-medium">{t('hr.leave.myRequests.col.period')}</th>
                  <th className="px-4 py-3 font-medium">{t('hr.leave.myRequests.col.hours')}</th>
                  <th className="px-4 py-3 font-medium">{t('hr.leave.myRequests.col.status')}</th>
                  <th className="px-4 py-3 font-medium">{t('hr.leave.myRequests.col.reason')}</th>
                  <th className="px-4 py-3 font-medium">{t('hr.leave.myRequests.col.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {rows.map((row) => {
                  const cancellable = row.status === 'PENDING' || row.status === 'APPROVED';
                  return (
                    <tr key={row.id} className="hover:bg-indigo-50/30 transition-colors">
                      <td className="px-4 py-3 text-sm text-gray-800 font-medium">
                        {row.leave_type?.name || row.leave_type_id}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-700">
                        {String(row.start_time || '').slice(0, 16)} ~ {String(row.end_time || '').slice(0, 16)}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-700">{Number(row.duration_hours || 0).toFixed(2)}</td>
                      <td className="px-4 py-3 text-sm text-gray-700">{row.status}</td>
                      <td className="px-4 py-3 text-sm text-gray-700">{row.reason || '-'}</td>
                      <td className="px-4 py-3 text-sm">
                        {cancellable ? (
                          <CardListActionButton
                            label={
                              cancellingId === row.id
                                ? t('hr.leave.myRequests.action.cancelling')
                                : t('hr.leave.myRequests.action.cancel')
                            }
                            onClick={() => void handleCancel(row.id)}
                            disabled={cancellingId === row.id}
                            variant="secondary"
                            className="!text-xs"
                          />
                        ) : (
                          <span className="text-gray-400">-</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </StandardCardList>
    </StandardMainPage>
  );
};

export default MyLeaveRequestsPage;
