import React, { useEffect, useMemo, useState } from 'react';
import { STANDARD_CARD_LIST_STYLES } from '../../../uicontrols/StandardCardList';
import UserNameAvatar from '../../../uicontrols/UserNameAvatar';
import ListColumnFilter from '../../../uicontrols/ListColumnFilter';
import { Download, Loader2 } from 'lucide-react';
import { formatCurrency } from '../../../../utils/formatters';
import { translateRecordStatus } from '../employeeLoanLabels';
import { EmployeeLoanAdvanceRow } from '../EmployeeLoanDrawer';

type AdvanceListRow = EmployeeLoanAdvanceRow & {
    requestedByName?: string | null;
    requestedByAvatarUrl?: string | null;
    createdAt?: string | null;
    counterpartyEntityName?: string | null;
};

type EmployeeLoanAdvancesTableProps = {
    rows: AdvanceListRow[];
    t: (key: string) => string;
    onRowClick: (row: AdvanceListRow) => void;
    statusBadge: (status: string) => string;
    statusIcon: (status: string) => React.ReactNode;
    counterpartyNameByEntityId?: Record<string, string>;
    onDownloadPdf?: (id: string) => void | Promise<void>;
    downloadingId?: string | null;
};

const EmployeeLoanAdvancesTable: React.FC<EmployeeLoanAdvancesTableProps> = ({
    rows,
    t,
    onRowClick,
    statusBadge,
    statusIcon,
    counterpartyNameByEntityId = {},
    onDownloadPdf,
    downloadingId = null
}) => {
    const [showNeedWriteoffFilter, setShowNeedWriteoffFilter] = useState(false);
    const [needWriteoffFilter, setNeedWriteoffFilter] = useState('');

    useEffect(() => {
        if (!showNeedWriteoffFilter) return;
        const onDocClick = (event: MouseEvent) => {
            const target = event.target as HTMLElement | null;
            if (!target) return;
            if (target.closest('.filter-button') || target.closest('.filter-dropdown')) return;
            setShowNeedWriteoffFilter(false);
        };
        document.addEventListener('click', onDocClick);
        return () => document.removeEventListener('click', onDocClick);
    }, [showNeedWriteoffFilter]);

    const filteredRows = useMemo(() => {
        if (!needWriteoffFilter) return rows;
        return rows.filter((row) => {
            const val = row.needWriteoff === false ? 'no' : 'yes';
            return val === needWriteoffFilter;
        });
    }, [rows, needWriteoffFilter]);

    const getCounterpartyName = (row: EmployeeLoanAdvanceRow) => {
        const displayPayee = row.payeeSnapshot?.displayPayee;
        if (displayPayee && String(displayPayee).trim()) return String(displayPayee).trim();
        const entityName = row.payeeSnapshot?.entityName;
        if (entityName && String(entityName).trim()) return String(entityName).trim();
        const directEntityName = (row as AdvanceListRow).counterpartyEntityName;
        if (directEntityName && String(directEntityName).trim()) return String(directEntityName).trim();
        const entityId = row.counterpartyEntityId != null ? String(row.counterpartyEntityId) : '';
        if (entityId && counterpartyNameByEntityId[entityId]) return counterpartyNameByEntityId[entityId];
        return '—';
    };

    const formatDateTime = (value: unknown) => {
        if (!value) return '—';
        const d = new Date(String(value));
        if (Number.isNaN(d.getTime())) return '—';
        return d.toLocaleString();
    };

    return (
        <div className={STANDARD_CARD_LIST_STYLES.listWrapper}>
            <table className={STANDARD_CARD_LIST_STYLES.listTable}>
                <thead>
                    <tr className={STANDARD_CARD_LIST_STYLES.listHeadRow}>
                        <th scope="col" className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-16`}>#</th>
                        <th scope="col" className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('employeeLoan.col.userName')}</th>
                        <th scope="col" className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('employeeLoan.col.createdTime')}</th>
                        <th scope="col" className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('employeeLoan.col.purpose')}</th>
                        <th scope="col" className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('employeeLoan.col.amount')}</th>
                        <th scope="col" className={STANDARD_CARD_LIST_STYLES.listHeadCell}>
                            <div className="flex items-center gap-1">
                                <span>{t('employeeLoan.col.needWriteoff')}</span>
                                <ListColumnFilter
                                    title={t('employeeLoan.col.needWriteoff')}
                                    onToggle={(e) => {
                                        e.stopPropagation();
                                        setShowNeedWriteoffFilter((open) => !open);
                                    }}
                                    isOpen={showNeedWriteoffFilter}
                                    activeCount={needWriteoffFilter ? 1 : 0}
                                    allLabel={t('common.all') || 'All'}
                                    isAllSelected={!needWriteoffFilter}
                                    onClear={() => setNeedWriteoffFilter('')}
                                    options={[
                                        { key: 'yes', label: t('employeeLoan.needWriteoff.yes') },
                                        { key: 'no', label: t('employeeLoan.needWriteoff.no') }
                                    ]}
                                    selectedKeys={needWriteoffFilter ? [needWriteoffFilter] : []}
                                    onToggleOption={(key) =>
                                        setNeedWriteoffFilter((prev) => (prev === key ? '' : key))
                                    }
                                    dropdownClassName="min-w-[160px]"
                                />
                            </div>
                        </th>
                        <th scope="col" className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('employeeLoan.col.invoiceTotal')}</th>
                        <th scope="col" className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('employeeLoan.col.counterpartyName')}</th>
                        <th scope="col" className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('employeeLoan.col.status')}</th>
                    </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-100">
                    {filteredRows.length === 0 ? (
                        <tr>
                            <td colSpan={9} className={`${STANDARD_CARD_LIST_STYLES.listCell} text-center text-sm text-gray-500`}>
                                {t('expense.common.noData') || 'No data'}
                            </td>
                        </tr>
                    ) : filteredRows.map((row) => {
                        const status = String(row.status || '');
                        return (
                            <tr
                                key={row.id}
                                className={`${STANDARD_CARD_LIST_STYLES.listRow} group relative`}
                                onClick={() => onRowClick(row)}
                            >
                                <td className={`${STANDARD_CARD_LIST_STYLES.listCell} w-16 whitespace-nowrap text-sm text-gray-900 font-medium`}>
                                    #{row.id}
                                </td>
                                <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-sm text-gray-700`}>
                                    <UserNameAvatar
                                        name={row.requestedByName || '—'}
                                        avatarUrl={row.requestedByAvatarUrl || null}
                                    />
                                </td>
                                <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-sm text-gray-600`}>
                                    {formatDateTime(row.createdAt)}
                                </td>
                                <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-sm text-gray-800`}>
                                    <span className="block truncate" title={row.purpose || '—'}>
                                        {row.purpose || '—'}
                                    </span>
                                </td>
                                <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-sm text-gray-900 font-medium`}>
                                    {row.amount != null ? `￥${formatCurrency(Number(row.amount))}` : '—'}
                                </td>
                                <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-sm`}>
                                    {row.needWriteoff === false ? (
                                        <span className="inline-flex items-center rounded-full bg-emerald-100 px-2 py-1 text-xs font-medium text-emerald-700">
                                            {t('employeeLoan.needWriteoff.no')}
                                        </span>
                                    ) : (
                                        <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-1 text-xs font-medium text-amber-700">
                                            {t('employeeLoan.needWriteoff.yes')}
                                        </span>
                                    )}
                                </td>
                                <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-sm text-gray-900 font-medium`}>
                                    ￥{formatCurrency(Number(row.invoiceTotalAmount || 0))}
                                </td>
                                <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-sm text-gray-700`}>
                                    <span className="block truncate" title={getCounterpartyName(row)}>
                                        {getCounterpartyName(row)}
                                    </span>
                                </td>
                                <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-sm`}>
                                    <span className={statusBadge(status)}>
                                        {statusIcon(status)}
                                        {translateRecordStatus(t, status)}
                                    </span>
                                    {onDownloadPdf ? (
                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                void onDownloadPdf(String(row.id));
                                            }}
                                            className="absolute right-4 top-1/2 -translate-y-1/2 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border rounded transition-colors shadow-sm text-gray-700 bg-gray-100 border-gray-200 hover:bg-gray-200 opacity-0 group-hover:opacity-100"
                                            disabled={downloadingId === String(row.id)}
                                        >
                                            {downloadingId === String(row.id) ? (
                                                <Loader2 size={14} className="animate-spin text-blue-600" />
                                            ) : (
                                                <Download size={14} />
                                            )}
                                            PDF
                                        </button>
                                    ) : null}
                                </td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
};

export default EmployeeLoanAdvancesTable;
