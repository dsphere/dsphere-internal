import React, { useEffect, useState, DragEvent } from 'react';
import { Loader2, PlusCircle, GripVertical } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { normalizeLeaveTypesResponse } from '../../utils/leaveApiNormalize';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import StandardCardList, { STANDARD_CARD_LIST_STYLES } from '../uicontrols/StandardCardList';
import CardListActionButton from '../uicontrols/CardListActionButton';
import UiButton from '../uicontrols/UiButton';

interface LeaveType {
  id: string;
  name: string;
  paid_type: 'FULL' | 'UNPAID' | 'PROPORTIONAL';
  paid_ratio: number | null;
  min_unit: 'DAY' | 'HALF_DAY' | 'HOUR';
  status: 'ACTIVE' | 'INACTIVE';
  issuance_rules?: unknown;
  usage_rules?: unknown;
}

export interface LeaveTypeListProps {
  /** When true, render only list body (for embedding in HR module). */
  embedded?: boolean;
  /** If set, "编辑规则" calls this instead of routing to `/admin/leave/types/edit/:id`. */
  onEditLeaveType?: (id: string) => void;
  /** Show bootstrap defaults button inside list content (for standalone usage). */
  showBootstrapInline?: boolean;
  /** Optional external search keyword for embedded toolbar filtering. */
  searchTerm?: string;
}

function normalizeLeaveStatus(raw: unknown): 'ACTIVE' | 'INACTIVE' {
  const s = String(raw ?? '').toUpperCase();
  return s === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE';
}

const LeaveTypeList: React.FC<LeaveTypeListProps> = ({
  embedded = false,
  onEditLeaveType,
  showBootstrapInline = true,
  searchTerm = ''
}) => {
  const { t } = useLanguage();
  const [leaveTypes, setLeaveTypes] = useState<LeaveType[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [bootstrapping, setBootstrapping] = useState(false);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [sorting, setSorting] = useState(false);
  const navigate = useNavigate();

  const fetchLeaveTypes = async () => {
    try {
      setLoading(true);
      setError('');
      const data = await api.leave.getLeaveTypes();
      const rows = normalizeLeaveTypesResponse(data) as LeaveType[];
      setLeaveTypes(
        rows.map((row) => ({
          ...row,
          status: normalizeLeaveStatus(row.status)
        }))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : t('hr.leave.types.error.loadFailed'));
    } finally {
      setLoading(false);
    }
  };

  const handleBootstrapDefaults = async () => {
    try {
      setBootstrapping(true);
      setError('');
      await api.leave.bootstrapDefaultLeaveTypes();
      await fetchLeaveTypes();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('hr.leave.types.error.bootstrapFailed'));
    } finally {
      setBootstrapping(false);
    }
  };

  useEffect(() => {
    fetchLeaveTypes();
  }, []);

  const handleStatusChange = async (id: string, status: 'ACTIVE' | 'INACTIVE') => {
    try {
      setUpdatingId(id);
      setError('');
      await api.leave.updateLeaveTypeStatus(id, status);
      setLeaveTypes((prev) => prev.map((row) => (row.id === id ? { ...row, status } : row)));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('hr.leave.types.error.statusUpdateFailed'));
    } finally {
      setUpdatingId(null);
    }
  };

  const openLeaveTypeEditor = (id: string) => {
    if (onEditLeaveType) onEditLeaveType(id);
    else navigate(`/admin/leave/types/edit/${id}`);
  };

  // --- Drag-and-drop reorder ---
  const handleDragStart = (e: DragEvent<HTMLTableRowElement>, id: string) => {
    setDraggedId(id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', id);
  };

  const handleDragOver = (e: DragEvent<HTMLTableRowElement>, id: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (draggedId !== id) {
      setDragOverId(id);
    }
  };

  const handleDragLeave = () => {
    setDragOverId(null);
  };

  const handleDrop = (e: DragEvent<HTMLTableRowElement>, targetId: string) => {
    e.preventDefault();
    if (!draggedId || draggedId === targetId) {
      setDraggedId(null);
      setDragOverId(null);
      return;
    }

    // Capture previous order for potential rollback on API failure
    const previousOrder = leaveTypes;

    let newOrder: LeaveType[] = [];
    setLeaveTypes((prev) => {
      const items = [...prev];
      const draggedIndex = items.findIndex((i) => i.id === draggedId);
      const targetIndex = items.findIndex((i) => i.id === targetId);
      if (draggedIndex === -1 || targetIndex === -1) return prev;

      const [draggedItem] = items.splice(draggedIndex, 1);
      items.splice(targetIndex, 0, draggedItem);
      newOrder = items;
      return items;
    });

    setDraggedId(null);
    setDragOverId(null);

    // Auto-save the new sort order after state update; roll back on failure
    if (newOrder.length > 0) {
      const items = newOrder.map((item, index) => ({ id: item.id, sort_order: index + 1 }));
      setSorting(true);
      api.leave.updateLeaveTypesSortOrder(items)
        .catch((err) => {
          // Roll back to previous order so UI stays consistent with persisted data
          setLeaveTypes(previousOrder);
          setError(err instanceof Error ? err.message : t('hr.leave.types.error.sortFailed'));
        })
        .finally(() => {
          setSorting(false);
        });
    }
  };

  const handleDragEnd = () => {
    setDraggedId(null);
    setDragOverId(null);
  };

  const formatPaidType = (row: LeaveType) => {
    if (row.paid_type === 'FULL') return t('hr.leave.types.paid.full');
    if (row.paid_type === 'UNPAID') return t('hr.leave.types.paid.unpaid');
    if (row.paid_type === 'PROPORTIONAL')
      return t('hr.leave.types.paid.proportional').replace('{ratio}', String(row.paid_ratio ?? 0));
    return '-';
  };

  const formatMinUnit = (value: LeaveType['min_unit']) => {
    if (value === 'DAY') return t('hr.leave.types.unit.day');
    if (value === 'HALF_DAY') return t('hr.leave.types.unit.halfDay');
    if (value === 'HOUR') return t('hr.leave.types.unit.hour');
    return '-';
  };

  const formatApplicableScope = (row: LeaveType) => {
    const raw = row.usage_rules;
    let rules: Record<string, unknown> = {};
    if (typeof raw === 'string') {
      try {
        const parsed = JSON.parse(raw);
        rules = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
      } catch {
        rules = {};
      }
    } else if (raw && typeof raw === 'object') {
      rules = raw as Record<string, unknown>;
    }
    const scope = String(rules.applicable_scope || 'ALL').toUpperCase();
    if (scope !== 'PARTIAL') {
      return t('hr.leave.edit.scope.all');
    }
    const target = String(rules.applicable_target_type || 'EMPLOYEE').toUpperCase();
    if (target === 'DEPARTMENT') {
      const ids = rules.applicable_team_ids;
      const n = Array.isArray(ids) ? ids.length : 0;
      return t('hr.leave.types.scope.partialDepartments').replace('{n}', String(n));
    }
    const ids = rules.applicable_user_ids;
    const n = Array.isArray(ids) ? ids.length : 0;
    return t('hr.leave.types.scope.partialEmployees').replace('{n}', String(n));
  };

  const formatIssuanceRule = (row: LeaveType) => {
    const raw = row.issuance_rules;
    let rules: any = {};
    if (typeof raw === 'string') {
      try {
        rules = JSON.parse(raw);
      } catch {
        rules = {};
      }
    } else if (raw && typeof raw === 'object') {
      rules = raw;
    }

    const issueCycle = String(rules?.issue_cycle || '').toUpperCase();
    const amountType = String(rules?.issue_amount_type || '').toUpperCase();
    const fixedAmount = rules?.fixed_amount;

    if (issueCycle === 'YEARLY' && amountType === 'FIXED') {
      return t('hr.leave.types.issuance.yearlyFixed').replace('{days}', String(fixedAmount ?? 0));
    }
    if (issueCycle === 'YEARLY' && amountType === 'TIERED') {
      return t('hr.leave.types.issuance.yearlyTiered');
    }
    if (issueCycle === 'MONTHLY') {
      return t('hr.leave.types.issuance.monthly');
    }
    if (issueCycle === 'COMPENSATORY') {
      return t('hr.leave.types.issuance.compensatory');
    }
    if (issueCycle === 'MANUAL') {
      return t('hr.leave.types.issuance.manual');
    }
    return '-';
  };

  const filteredLeaveTypes = leaveTypes.filter((row) => {
    const kw = String(searchTerm || '').trim().toLowerCase();
    if (!kw) return true;
    const statusLabel = normalizeLeaveStatus(row.status) === 'ACTIVE'
      ? t('hr.leave.types.status.enabled')
      : t('hr.leave.types.status.disabled');
    const haystack = [
      row.name,
      formatApplicableScope(row),
      formatPaidType(row),
      formatIssuanceRule(row),
      formatMinUnit(row.min_unit),
      statusLabel
    ].map((v) => String(v || '').toLowerCase()).join(' ');
    return haystack.includes(kw);
  });

  if (loading) {
    return (
      <div className="flex items-center justify-center py-10 text-sm text-gray-500">
        <Loader2 className="animate-spin mr-2" size={16} />
        {t('hr.leave.types.loading')}
      </div>
    );
  }

  const tableBlock = (
    <div className={STANDARD_CARD_LIST_STYLES.listWrapper}>
        {sorting ? (
          <div className="mx-5 mt-3 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-600 flex items-center gap-2">
            <Loader2 className="h-3 w-3 animate-spin" />
            {t('hr.leave.types.sorting')}
          </div>
        ) : error ? (
          <div className="mx-5 mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">
            {error}
          </div>
        ) : null}
        {showBootstrapInline && leaveTypes.length === 0 ? (
          <div className="mx-5 mt-3 mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-3">
            <div className="text-xs text-amber-800 mb-2">{t('hr.leave.types.emptyHint')}</div>
            <CardListActionButton
              icon={<PlusCircle size={14} />}
              label={bootstrapping ? t('hr.leave.types.bootstrap.working') : t('hr.leave.types.bootstrap.idle')}
              onClick={() => void handleBootstrapDefaults()}
              disabled={bootstrapping}
              variant="primary"
              className="!w-auto"
            />
          </div>
        ) : null}
        <table className={STANDARD_CARD_LIST_STYLES.listTable}>
          <thead>
            <tr className={STANDARD_CARD_LIST_STYLES.listHeadRow}>
              <th className="w-10 px-4 py-4"></th>
              <th className="px-6 py-4">{t('hr.leave.types.column.name')}</th>
              <th className="px-6 py-4">{t('hr.leave.types.column.scope')}</th>
              <th className="px-6 py-4">{t('hr.leave.types.column.paidRule')}</th>
              <th className="px-6 py-4">{t('hr.leave.types.column.issuanceRule')}</th>
              <th className="px-6 py-4">{t('hr.leave.types.column.minUnit')}</th>
              <th className="px-6 py-4">{t('hr.leave.types.column.status')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {filteredLeaveTypes.map((row) => {
              const issuanceText = formatIssuanceRule(row);
              const isActive = normalizeLeaveStatus(row.status) === 'ACTIVE';
              const statusBusy = updatingId === row.id;
              const isDragging = draggedId === row.id;
              const isDragOver = dragOverId === row.id;
              return (
              <tr
                key={row.id}
                draggable
                onDragStart={(e) => void handleDragStart(e, row.id)}
                onDragOver={(e) => void handleDragOver(e, row.id)}
                onDragLeave={() => void handleDragLeave()}
                onDrop={(e) => void handleDrop(e, row.id)}
                onDragEnd={() => void handleDragEnd()}
                onClick={() => openLeaveTypeEditor(row.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openLeaveTypeEditor(row.id);
                  }
                }}
                tabIndex={0}
                className={[
                  `${STANDARD_CARD_LIST_STYLES.listRow} cursor-pointer`,
                  isDragging ? 'opacity-50 bg-indigo-50' : '',
                  isDragOver ? 'border-t-2 border-indigo-400' : ''
                ].filter(Boolean).join(' ')}
              >
                <td
                  className="px-4 py-4 align-middle cursor-grab text-gray-400 hover:text-gray-600"
                  onClick={(e) => e.stopPropagation()}
                >
                  <GripVertical size={14} />
                </td>
                <td className="px-6 py-4 font-medium text-gray-800 align-middle leading-snug">{row.name}</td>
                <td className="px-6 py-4 text-gray-700 align-middle leading-snug">{formatApplicableScope(row)}</td>
                <td className="px-6 py-4 text-gray-700 align-middle leading-snug">{formatPaidType(row)}</td>
                <td className="px-6 py-4 text-gray-700 align-middle leading-snug min-w-0">
                  <span className="line-clamp-2 text-sm" title={issuanceText}>
                    {issuanceText}
                  </span>
                </td>
                <td className="px-6 py-4 text-gray-700 align-middle whitespace-nowrap">{formatMinUnit(row.min_unit)}</td>
                <td className="px-6 py-4 align-middle relative pr-16">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <UiButton
                      type="button"
                      role="switch"
                      aria-checked={isActive}
                      disabled={statusBusy}
                      aria-label={
                        isActive ? t('hr.leave.types.toggle.ariaOff') : t('hr.leave.types.toggle.ariaOn')
                      }
                      onClick={(e) => {
                        e.stopPropagation();
                        handleStatusChange(row.id, isActive ? 'INACTIVE' : 'ACTIVE');
                      }}
                      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-0 px-0.5 shadow-none transition-colors duration-200 ease-in-out focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50 ${
                        isActive ? 'bg-green-500' : 'bg-gray-300'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition duration-200 ease-in-out ${
                          isActive ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </UiButton>
                    {statusBusy ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-gray-400" />
                        <span className="text-xs text-gray-500 whitespace-nowrap">
                          {t('hr.leave.types.status.updating')}
                        </span>
                      </>
                    ) : (
                      <span className={`px-2 py-1 rounded-full text-xs whitespace-nowrap ${
                        isActive ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-700'
                      }`}>
                        {isActive
                          ? t('hr.leave.types.status.enabled')
                          : t('hr.leave.types.status.disabled')}
                      </span>
                    )}
                  </div>
                </td>
              </tr>
            );
            })}
          </tbody>
        </table>
        <div className="px-5 py-3 border-t border-gray-100 bg-gray-50 text-sm text-gray-500">
          {t('hr.sickLeave.showingLabel') || 'Showing'} {filteredLeaveTypes.length} {t('hr.leave.types.column.name') || 'Leave Types'}
        </div>
      </div>
  );

  if (embedded) {
    return tableBlock;
  }

  return (
    <StandardCardList
      title={t('hr.leave.types.title')}
      subtitle={t('hr.leave.types.subtitle')}
    >
      {tableBlock}
    </StandardCardList>
  );
};

export default LeaveTypeList;
