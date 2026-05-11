import React, { useEffect, useMemo, useState } from 'react';
import { CalendarClock, Loader2, PlusCircle, RefreshCw } from 'lucide-react';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import StandardMainPage from '../uicontrols/StandardMainPage';
import StandardCardList from '../uicontrols/StandardCardList';
import SearchableComboBox, { ComboBoxOption } from '../uicontrols/SearchableComboBox';
import ComboBox from '../uicontrols/ComboBox';
import DatePicker from '../uicontrols/DatePicker';
import CardListActionButton from '../uicontrols/CardListActionButton';
import TabSelector from '../uicontrols/TabSelector';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import MemberSingleSelect, { Member } from '../uicontrols/MemberSingleSelect';
import UserNameAvatar from '../uicontrols/UserNameAvatar';
import { normalizeLeaveTypesResponse } from '../../utils/leaveApiNormalize';

interface LeaveTypeOption {
  id: string;
  name: string;
}

interface LeaveBalanceRow {
  id: string;
  user_id: number;
  leave_type_id: string;
  total_amount: number;
  used_amount: number;
  frozen_amount: number;
  available_amount?: number;
  valid_from: string;
  valid_to?: string | null;
  leave_type?: {
    name?: string;
  };
  user?: {
    id: number;
    name?: string;
    email?: string;
    avatar_url?: string;
    avatarUrl?: string;
  };
}

export interface LeaveBalanceListProps {
  /** When true, skip full-page chrome (for embedding under HR). */
  embedded?: boolean;
  /** Optional external search keyword for embedded toolbar filtering. */
  searchTerm?: string;
}

type BalanceTab = 'query' | 'adjust' | 'yearly';

const LeaveBalanceList: React.FC<LeaveBalanceListProps> = ({ embedded = false, searchTerm = '' }) => {
  const { t } = useLanguage();
  const { showNotification } = useNotification();
  const [loading, setLoading] = useState(false);
  const [adjustSaving, setAdjustSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const [rows, setRows] = useState<LeaveBalanceRow[]>([]);
  const [leaveTypes, setLeaveTypes] = useState<LeaveTypeOption[]>([]);

  const [balanceTab, setBalanceTab] = useState<BalanceTab>('query');

  const [filterUserId, setFilterUserId] = useState('');
  const [filterLeaveTypeId, setFilterLeaveTypeId] = useState('');

  const [adjustMemberOptions, setAdjustMemberOptions] = useState<Member[]>([]);
  const [adjustMemberLoading, setAdjustMemberLoading] = useState(false);
  const [adjustUserId, setAdjustUserId] = useState<number | null>(null);
  const [adjustLeaveTypeId, setAdjustLeaveTypeId] = useState('');
  const [adjustAmount, setAdjustAmount] = useState('');
  const [adjustValidFrom, setAdjustValidFrom] = useState('');
  const [adjustValidTo, setAdjustValidTo] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const [generateYear, setGenerateYear] = useState(String(new Date().getFullYear()));
  const [generateConfirmOpen, setGenerateConfirmOpen] = useState(false);
  const [bootstrapping, setBootstrapping] = useState(false);

  const leaveTypeOptions = useMemo<ComboBoxOption[]>(
    () => leaveTypes.map((item) => ({ value: item.id, label: item.name || item.id })),
    [leaveTypes]
  );

  const filteredRows = useMemo(() => {
    const kw = String(searchTerm || '').trim().toLowerCase();
    if (!kw) return rows;
    return rows.filter((row) => {
      const availableAmount =
        row.available_amount ??
        Number(row.total_amount || 0) - Number(row.used_amount || 0) - Number(row.frozen_amount || 0);
      const haystack = [
        row.user?.name,
        row.user?.email,
        row.user_id,
        row.leave_type?.name,
        row.leave_type_id,
        String(row.valid_from || '').slice(0, 10),
        row.valid_to ? String(row.valid_to).slice(0, 10) : t('hr.leave.balances.validity.openEnded'),
        Number(availableAmount || 0).toFixed(2)
      ].map((v) => String(v || '').toLowerCase()).join(' ');
      return haystack.includes(kw);
    });
  }, [rows, searchTerm, t]);

  const loadMeta = async () => {
    try {
      const result = await api.leave.getLeaveTypes();
      const list = normalizeLeaveTypesResponse(result);
      setLeaveTypes(list as LeaveTypeOption[]);
    } catch {
      setLeaveTypes([]);
    }
  };

  const loadBalances = async () => {
    setLoading(true);
    setError('');
    try {
      const result = await api.leave.getLeaveBalances({
        userId: filterUserId ? Number(filterUserId) : undefined,
        leaveTypeId: filterLeaveTypeId || undefined,
        page: 1,
        limit: 100
      });
      setRows(Array.isArray(result?.data) ? result.data : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('hr.leave.balances.error.loadFailed'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadMeta();
    void loadBalances();
  }, []);

  useEffect(() => {
    if (balanceTab !== 'adjust') return;
    let cancelled = false;
    const loadMembersForAdjust = async () => {
      setAdjustMemberLoading(true);
      try {
        const rows = await api.getMembers();
        if (cancelled) return;
        const list = Array.isArray(rows) ? rows : [];
        setAdjustMemberOptions(
          list.map((item: any) => ({
            id: Number(item?.id ?? 0),
            name: String(item?.name || item?.email || item?.id || ''),
            email: String(item?.email || ''),
            teamName: item?.teamName ? String(item.teamName) : undefined,
            department: item?.teamName ? String(item.teamName) : undefined
          })).filter((m: Member) => Number(m.id) > 0)
        );
      } catch {
        if (!cancelled) setAdjustMemberOptions([]);
      } finally {
        if (!cancelled) setAdjustMemberLoading(false);
      }
    };
    void loadMembersForAdjust();
    return () => {
      cancelled = true;
    };
  }, [balanceTab]);

  const handleAdjust = async () => {
    const amount = Number(adjustAmount);
    const userId = adjustUserId != null ? Number(adjustUserId) : 0;
    if (!userId || !adjustLeaveTypeId || Number.isNaN(amount) || amount === 0) {
      setError(t('hr.leave.balances.error.adjustParams'));
      return;
    }
    setAdjustSaving(true);
    setError('');
    try {
      await api.leave.adjustLeaveBalance({
        userId,
        leaveTypeId: adjustLeaveTypeId,
        amount,
        validFrom: adjustValidFrom || undefined,
        validTo: adjustValidTo || undefined,
        reason: adjustReason || undefined
      });
      await loadBalances();
      setAdjustAmount('');
      setAdjustReason('');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('hr.leave.balances.error.adjustFailed'));
    } finally {
      setAdjustSaving(false);
    }
  };

  const runGenerateForYear = async () => {
    const year = Number(generateYear);
    if (!Number.isFinite(year) || year < 1900 || year > 2100) {
      setError(t('hr.leave.balances.error.invalidYear'));
      setGenerateConfirmOpen(false);
      return;
    }
    setGenerating(true);
    setError('');
    try {
      const raw = await api.leave.generateLeaveBalances({ year });
      const data = raw && typeof raw === 'object' && 'data' in raw ? (raw as { data?: unknown }).data : raw;
      const payload = (data && typeof data === 'object' ? data : {}) as {
        skippedTieredIncompleteProfileCount?: number;
        skippedTieredUniqueUserCount?: number;
      };
      await loadBalances();
      setGenerateConfirmOpen(false);
      const msg = t('hr.message.leaveBalanceGeneratedForYear').replace('{year}', String(year));
      showNotification(msg, 'success');
      const skippedRows = Number(payload.skippedTieredIncompleteProfileCount || 0);
      if (skippedRows > 0) {
        const uniqueUsers = Number(payload.skippedTieredUniqueUserCount || 0);
        const warn = t('hr.leave.balances.generate.warnIncompleteProfile')
          .replace('{skippedRows}', String(skippedRows))
          .replace('{uniqueUsers}', String(uniqueUsers || skippedRows));
        showNotification(warn, 'warning');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('hr.leave.balances.error.generateFailed'));
    } finally {
      setGenerating(false);
    }
  };

  const handleBootstrapDefaults = async () => {
    setBootstrapping(true);
    setError('');
    try {
      await api.leave.bootstrapDefaultLeaveTypes();
      await loadMeta();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('hr.leave.balances.error.bootstrapFailed'));
    } finally {
      setBootstrapping(false);
    }
  };

  const tabOptions = useMemo(
    () => [
      { id: 'query', label: t('hr.leave.balances.tab.query') },
      { id: 'adjust', label: t('hr.leave.balances.tab.adjust') },
      { id: 'yearly', label: t('hr.leave.balances.tab.yearly') }
    ],
    [t]
  );

  const generateConfirmMessage = t('hr.leave.balances.generateConfirm.message').replace('{year}', generateYear);

  if (embedded) {
    return (
      <div>
        {error ? (
          <div className="mx-5 mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">
            {error}
          </div>
        ) : null}
        {loading ? (
          <div className="flex items-center justify-center py-8 text-sm text-gray-500">
            <Loader2 className="animate-spin mr-2" size={16} />
            {t('hr.leave.balances.action.querying')}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse table-fixed">
              <thead>
                <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10 border-b border-gray-200">
                  <th className="px-6 py-4">{t('hr.leave.balances.col.employee') || 'Employee Name'}</th>
                  <th className="px-6 py-4">{t('hr.leave.balances.col.leaveType') || 'Leave Type'}</th>
                  <th className="px-6 py-4">{t('hr.leave.balances.col.available') || 'Available Amount'}</th>
                  <th className="px-6 py-4">{t('hr.leave.balances.col.validity') || 'Period'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredRows.map((row) => {
                  const availableAmount =
                    row.available_amount ??
                    Number(row.total_amount || 0) - Number(row.used_amount || 0) - Number(row.frozen_amount || 0);
                  return (
                    <tr key={row.id} className="h-[76px] hover:bg-indigo-50/30 transition-colors">
                      <td className="px-6 py-4 text-gray-700 leading-snug">
                        <UserNameAvatar
                          name={row.user?.name || row.user?.email || String(row.user_id)}
                          avatarUrl={row.user?.avatar_url || row.user?.avatarUrl}
                          avatarSize={20}
                          textClassName="text-sm text-gray-700"
                        />
                      </td>
                      <td className="px-6 py-4 text-gray-700 leading-snug">
                        {row.leave_type?.name || row.leave_type_id}
                      </td>
                      <td className="px-6 py-4 text-gray-700 tabular-nums whitespace-nowrap">
                        {Number(availableAmount || 0).toFixed(2)}
                      </td>
                      <td className="px-6 py-4 text-gray-700 leading-snug min-w-0">
                        {String(row.valid_from || '').slice(0, 10)} {'->'}{' '}
                        {row.valid_to ? String(row.valid_to).slice(0, 10) : t('hr.leave.balances.validity.openEnded')}
                      </td>
                    </tr>
                  );
                })}
                {filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-6 py-10 text-center text-gray-400">
                      {t('hr.leave.balances.emptyRows')}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  const balanceHeaderActions = (
    <div className="flex items-center gap-2 flex-wrap">
      {leaveTypes.length === 0 ? (
        <CardListActionButton
          icon={<PlusCircle size={14} />}
          label={bootstrapping ? t('hr.leave.types.bootstrap.working') : t('hr.leave.types.bootstrap.idle')}
          onClick={() => void handleBootstrapDefaults()}
          disabled={bootstrapping}
          variant="primary"
          className="!w-auto"
        />
      ) : null}
      {balanceTab === 'query' ? (
        <CardListActionButton
          icon={<RefreshCw size={16} />}
          label={loading ? t('hr.leave.balances.action.querying') : t('hr.leave.balances.action.query')}
          onClick={() => void loadBalances()}
          disabled={loading}
          variant="primary"
        />
      ) : null}
      {balanceTab === 'adjust' ? (
        <CardListActionButton
          label={adjustSaving ? t('hr.leave.balances.action.submitting') : t('hr.leave.balances.action.submitAdjust')}
          onClick={() => void handleAdjust()}
          disabled={adjustSaving}
          variant="purple"
        />
      ) : null}
      {balanceTab === 'yearly' ? (
        <>
          <div className="w-28">
            <ComboBox value={generateYear} onChange={setGenerateYear} options={[]} allowCustom placeholder={t('hr.leave.balances.placeholder.year')} />
          </div>
          <CardListActionButton
            label={generating ? t('hr.leave.balances.action.running') : t('hr.leave.balances.action.runYearly')}
            onClick={() => setGenerateConfirmOpen(true)}
            disabled={generating}
            variant="primary"
          />
        </>
      ) : null}
    </div>
  );

  const inner = (
    <StandardCardList
      hideTitleBlock={embedded}
      title={embedded ? t('hr.leave.balances.embeddedTitle') : t('hr.leave.balances.cardList.title')}
      subtitle={embedded ? undefined : t('hr.leave.balances.cardList.subtitle')}
      headerActions={balanceHeaderActions}
    >
      {leaveTypes.length === 0 ? (
        <div className="mx-5 mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-3">
          <div className="text-xs text-amber-800 mb-2">{t('hr.leave.balances.emptyTypesHint')}</div>
        </div>
      ) : null}

      <div className="px-3 pt-3 pb-2 border-b border-gray-100 bg-white">
        <TabSelector
          tabs={tabOptions}
          activeTab={balanceTab}
          onTabChange={(id) => setBalanceTab(id as BalanceTab)}
          activeVariant="neutral"
        />
      </div>

      {balanceTab === 'query' ? (
        <>
          <div className="p-3 border-b border-gray-100 bg-gray-50">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              <ComboBox
                value={filterUserId}
                onChange={setFilterUserId}
                options={[]}
                allowCustom
                placeholder={t('hr.leave.balances.filter.userId')}
              />
              <SearchableComboBox
                options={leaveTypeOptions}
                value={filterLeaveTypeId}
                onValueChange={setFilterLeaveTypeId}
                placeholder={t('hr.leave.balances.filter.leaveType')}
              />
            </div>
          </div>
        </>
      ) : null}

      {balanceTab === 'adjust' ? (
        <div className="p-3 border-b border-gray-100 bg-white">
          <div className="text-xs font-semibold text-gray-800 mb-2">{t('hr.leave.balances.section.adjust')}</div>
          <p className="text-xs text-gray-500 mb-3 leading-relaxed">{t('hr.leave.balances.adjust.hint')}</p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
            <div className="md:col-span-1">
              <MemberSingleSelect
                members={adjustMemberOptions}
                selectedId={adjustUserId}
                onChange={(id) => setAdjustUserId(id == null ? null : Number(id))}
                label={t('hr.leave.balances.adjust.employeeLabel')}
                placeholder={adjustMemberLoading ? t('hr.leave.balances.adjust.loadingMembers') : t('hr.leave.balances.adjust.selectEmployee')}
                disabled={adjustMemberLoading}
                allowClear
              />
            </div>
            <SearchableComboBox
              options={leaveTypeOptions}
              value={adjustLeaveTypeId}
              onValueChange={setAdjustLeaveTypeId}
              placeholder={t('hr.leave.balances.placeholder.leaveType')}
            />
            <ComboBox value={adjustAmount} onChange={setAdjustAmount} options={[]} allowCustom placeholder={t('hr.leave.balances.placeholder.adjustAmount')} />
            <DatePicker value={adjustValidFrom} onChange={setAdjustValidFrom} placeholder={t('hr.leave.balances.placeholder.validFrom')} />
            <DatePicker value={adjustValidTo} onChange={setAdjustValidTo} placeholder={t('hr.leave.balances.placeholder.validTo')} />
            <ComboBox value={adjustReason} onChange={setAdjustReason} options={[]} allowCustom placeholder={t('hr.leave.balances.placeholder.reason')} />
          </div>
        </div>
      ) : null}

      {balanceTab === 'yearly' ? (
        <div className="p-3 border-b border-gray-100 bg-white space-y-3">
          <div className="text-xs font-semibold text-gray-800">{t('hr.leave.balances.section.yearly')}</div>
          <p className="text-xs text-gray-500 leading-relaxed">{t('hr.leave.balances.yearly.hint')}</p>
        </div>
      ) : null}

      <ConfirmDialog
        isOpen={generateConfirmOpen}
        title={t('hr.leave.balances.generateConfirm.title')}
        message={generateConfirmMessage}
        variant="warning"
        onConfirm={() => void runGenerateForYear()}
        onCancel={() => setGenerateConfirmOpen(false)}
      />

      {error ? (
        <div className="mx-5 mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">
          {error}
        </div>
      ) : null}

      {balanceTab === 'query' ? (
        loading ? (
          <div className="flex items-center justify-center py-8 text-sm text-gray-500">
            <Loader2 className="animate-spin mr-2" size={16} />
            {t('hr.leave.balances.action.querying')}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse table-fixed text-xs">
              <thead>
                <tr className="bg-gray-50 text-gray-600 border-b border-gray-200">
                  <th className="px-3 py-2 font-medium">{t('hr.leave.balances.col.employee')}</th>
                  <th className="px-3 py-2 font-medium">{t('hr.leave.balances.col.leaveType')}</th>
                  <th className="px-3 py-2 font-medium whitespace-nowrap">{t('hr.leave.balances.col.total')}</th>
                  <th className="px-3 py-2 font-medium whitespace-nowrap">{t('hr.leave.balances.col.used')}</th>
                  <th className="px-3 py-2 font-medium whitespace-nowrap">{t('hr.leave.balances.col.frozen')}</th>
                  <th className="px-3 py-2 font-medium whitespace-nowrap">{t('hr.leave.balances.col.available')}</th>
                  <th className="px-3 py-2 font-medium min-w-0">{t('hr.leave.balances.col.validity')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredRows.map((row) => (
                  <tr key={row.id} className="hover:bg-indigo-50/30 transition-colors">
                    <td className="px-3 py-2 text-gray-700 leading-snug">
                      <UserNameAvatar
                        name={row.user?.name || row.user?.email || String(row.user_id)}
                        avatarUrl={row.user?.avatar_url || row.user?.avatarUrl}
                        avatarSize={20}
                        textClassName="text-xs text-gray-700"
                      />
                    </td>
                    <td className="px-3 py-2 text-gray-700 leading-snug">{row.leave_type?.name || row.leave_type_id}</td>
                    <td className="px-3 py-2 text-gray-700 tabular-nums whitespace-nowrap">{Number(row.total_amount || 0).toFixed(2)}</td>
                    <td className="px-3 py-2 text-gray-700 tabular-nums whitespace-nowrap">{Number(row.used_amount || 0).toFixed(2)}</td>
                    <td className="px-3 py-2 text-gray-700 tabular-nums whitespace-nowrap">{Number(row.frozen_amount || 0).toFixed(2)}</td>
                    <td className="px-3 py-2 text-gray-700 tabular-nums whitespace-nowrap">
                      {Number((row.available_amount ?? Number(row.total_amount || 0) - Number(row.used_amount || 0) - Number(row.frozen_amount || 0)) || 0).toFixed(2)}
                    </td>
                    <td className="px-3 py-2 text-gray-700 leading-snug min-w-0">
                      {String(row.valid_from || '').slice(0, 10)} ~{' '}
                      {row.valid_to ? String(row.valid_to).slice(0, 10) : t('hr.leave.balances.validity.openEnded')}
                    </td>
                  </tr>
                ))}
                {filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-3 py-6 text-center text-gray-500">
                      {t('hr.leave.balances.emptyRows')}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        )
      ) : null}
    </StandardCardList>
  );

  return (
    <StandardMainPage
      pageIcon={<CalendarClock size={18} />}
      title={t('hr.leave.balances.titlePage')}
      subtitle={t('hr.leave.balances.subtitlePage')}
    >
      {inner}
    </StandardMainPage>
  );
};

export default LeaveBalanceList;
