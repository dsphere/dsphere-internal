import React, { useEffect, useMemo, useState } from 'react';
import { CalendarPlus, Loader2 } from 'lucide-react';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import StandardMainPage from '../uicontrols/StandardMainPage';
import StandardCardList from '../uicontrols/StandardCardList';
import SearchableComboBox, { ComboBoxOption } from '../uicontrols/SearchableComboBox';
import DatePicker from '../uicontrols/DatePicker';
import ComboBox from '../uicontrols/ComboBox';
import CardListActionButton from '../uicontrols/CardListActionButton';
import AttachmentManager from '../uicontrols/AttachmentManager';
import { normalizeLeaveTypesResponse } from '../../utils/leaveApiNormalize';

interface LeaveTypeOption {
  id: string;
  name: string;
}

interface LeaveBalance {
  id: string;
  leave_type_id: string;
  leave_type?: {
    name?: string;
  };
  total_amount: number;
  used_amount: number;
  frozen_amount: number;
  available_amount?: number;
  valid_from: string;
  valid_to?: string | null;
}

const LeaveApplyPage: React.FC = () => {
  const { t } = useLanguage();
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [leaveTypes, setLeaveTypes] = useState<LeaveTypeOption[]>([]);
  const [balances, setBalances] = useState<LeaveBalance[]>([]);
  const [durationHours, setDurationHours] = useState<number | null>(null);
  const [attachments, setAttachments] = useState<string[]>([]);

  const [leaveTypeId, setLeaveTypeId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('');

  const options = useMemo<ComboBoxOption[]>(
    () => leaveTypes.map((item) => ({ value: item.id, label: item.name || item.id })),
    [leaveTypes]
  );

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [typesResult, balancesResult] = await Promise.all([
        api.leave.getMyLeaveTypes().catch(() => ({ data: [] as unknown[] })),
        api.leave.getMyLeaveBalances().catch(() => ({ data: [] as unknown[] }))
      ]);
      const list = normalizeLeaveTypesResponse(typesResult);
      const activeTypes: LeaveTypeOption[] = (Array.isArray(list) ? list : [])
        .filter((item: any) => String(item?.status || '').toUpperCase() === 'ACTIVE')
        .map((item: any) => ({
          id: String(item?.id || '').trim(),
          name: String(item?.name || item?.id || '').trim()
        }))
        .filter((item) => !!item.id);
      setLeaveTypes(activeTypes);
      setBalances(Array.isArray(balancesResult?.data) ? balancesResult.data : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('hr.leave.apply.error.loadFailed'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleCalcDuration = async () => {
    if (!leaveTypeId || !startDate || !endDate) {
      setError(t('hr.leave.apply.error.needDates'));
      return;
    }
    setError('');
    try {
      const result = await api.leave.calculateLeaveDuration({
        leaveTypeId,
        startTime: `${startDate}T00:00:00`,
        endTime: `${endDate}T23:59:59`
      });
      setDurationHours(Number(result?.data?.durationHours || 0));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('hr.leave.apply.error.calcFailed'));
    }
  };

  const handleSubmit = async () => {
    if (!leaveTypeId || !startDate || !endDate || !reason.trim()) {
      setError(t('hr.leave.apply.error.incomplete'));
      return;
    }
    setSubmitting(true);
    setError('');
    setSuccessMessage('');
    try {
      await api.leave.createLeaveRequest({
        leaveTypeId,
        startTime: `${startDate}T00:00:00`,
        endTime: `${endDate}T23:59:59`,
        reason: reason.trim(),
        attachments
      });
      setSuccessMessage(t('hr.leave.apply.success'));
      setReason('');
      setDurationHours(null);
      setAttachments([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('hr.leave.apply.error.submitFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  const selectedBalance = useMemo(() => {
    if (!leaveTypeId) return null;
    return balances.find((b) => b.leave_type_id === leaveTypeId);
  }, [balances, leaveTypeId]);

  return (
    <StandardMainPage
      pageIcon={<CalendarPlus size={18} />}
      title={t('hr.leave.apply.pageTitle')}
      subtitle={t('hr.leave.apply.pageSubtitle')}
    >
      <StandardCardList title={t('hr.leave.apply.card.balances')} subtitle={t('hr.leave.apply.card.balancesSubtitle')}>
        <div className="p-5 grid grid-cols-1 md:grid-cols-3 gap-4">
          {balances.length === 0 ? (
            <div className="md:col-span-3 text-sm text-gray-500">{t('hr.leave.apply.balance.empty')}</div>
          ) : (
            balances.map((balance) => {
              const available = balance.available_amount ?? (Number(balance.total_amount || 0) - Number(balance.used_amount || 0) - Number(balance.frozen_amount || 0));
              const isSelected = balance.leave_type_id === leaveTypeId;
              return (
                <div
                  key={balance.id}
                  className={`rounded-xl border p-4 cursor-pointer transition-colors ${
                    isSelected ? 'border-indigo-500 bg-indigo-50/50' : 'border-gray-200 hover:border-gray-300'
                  }`}
                  onClick={() => setLeaveTypeId(balance.leave_type_id)}
                >
                  <div className="font-medium text-gray-800">
                    {balance.leave_type?.name || balance.leave_type_id}
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <div className="text-gray-500">{t('hr.leave.apply.balance.total')}</div>
                      <div className="font-semibold text-gray-800">
                        {Number(balance.total_amount || 0).toFixed(1)} {t('hr.leave.apply.balance.unitDay')}
                      </div>
                    </div>
                    <div>
                      <div className="text-gray-500">{t('hr.leave.apply.balance.used')}</div>
                      <div className="font-semibold text-gray-800">
                        {Number(balance.used_amount || 0).toFixed(1)} {t('hr.leave.apply.balance.unitDay')}
                      </div>
                    </div>
                    <div>
                      <div className="text-gray-500">{t('hr.leave.apply.balance.available')}</div>
                      <div className="font-semibold text-indigo-600">
                        {Math.max(available, 0).toFixed(1)} {t('hr.leave.apply.balance.unitDay')}
                      </div>
                    </div>
                  </div>
                  {balance.valid_to ? (
                    <div className="mt-2 text-xs text-gray-500">
                      {t('hr.leave.apply.balance.validity')} {String(balance.valid_from).slice(0, 10)} ~{' '}
                      {String(balance.valid_to).slice(0, 10)}
                    </div>
                  ) : null}
                </div>
              );
            })
          )}
        </div>
      </StandardCardList>

      <StandardCardList title={t('hr.leave.apply.card.form')} subtitle={t('hr.leave.apply.card.formSubtitle')}>
        <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-3">
          <SearchableComboBox
            options={options}
            value={leaveTypeId}
            onValueChange={setLeaveTypeId}
            placeholder={t('hr.leave.apply.placeholder.leaveType')}
          />
          <DatePicker value={startDate} onChange={setStartDate} placeholder={t('hr.leave.apply.placeholder.startDate')} />
          <DatePicker value={endDate} onChange={setEndDate} placeholder={t('hr.leave.apply.placeholder.endDate')} />
          <ComboBox value={reason} onChange={setReason} options={[]} allowCustom placeholder={t('hr.leave.apply.placeholder.reason')} />
          <div className="md:col-span-2 flex items-center gap-3">
            <CardListActionButton
              label={loading ? t('hr.leave.types.loading') : t('hr.leave.apply.calcDuration')}
              onClick={() => void handleCalcDuration()}
              disabled={loading}
              variant="secondary"
            />
            <CardListActionButton
              label={submitting ? t('hr.leave.apply.submitting') : t('hr.leave.apply.submit')}
              onClick={() => void handleSubmit()}
              disabled={submitting}
              variant="primary"
            />
            {durationHours != null ? (
              <div className="text-sm text-gray-700">
                {t('hr.leave.apply.durationEstimated').replace('{hours}', durationHours.toFixed(2))}
              </div>
            ) : null}
          </div>
        </div>
        <div className="px-5">
          <AttachmentManager
            attachments={attachments}
            onAttachmentsChange={setAttachments}
            uploadFolder="leave-attachments"
            labels={{
              title: t('hr.leave.apply.attachment.title'),
              uploading: t('hr.leave.apply.attachment.uploading'),
              addFile: t('hr.leave.apply.attachment.addFile'),
              supportPaste: t('hr.leave.apply.attachment.supportPaste'),
              newFile: t('hr.leave.apply.attachment.newFile'),
              noAttachments: t('hr.leave.apply.attachment.noAttachments'),
              preview: t('hr.leave.apply.attachment.preview'),
              download: t('hr.leave.apply.attachment.download'),
              remove: t('hr.leave.apply.attachment.remove')
            }}
          />
        </div>
        {loading ? (
          <div className="flex items-center justify-center pb-6 text-gray-500">
            <Loader2 className="animate-spin mr-2" size={16} />
            {t('hr.leave.types.loading')}
          </div>
        ) : null}
        {error ? (
          <div className="mx-5 mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
            {error}
          </div>
        ) : null}
        {successMessage ? (
          <div className="mx-5 mb-5 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
            {successMessage}
          </div>
        ) : null}
      </StandardCardList>
    </StandardMainPage>
  );
};

export default LeaveApplyPage;
