import React from 'react';
import { Search, Users } from 'lucide-react';
import { STANDARD_CARD_LIST_STYLES } from '../uicontrols/StandardCardList';

interface SickLeaveListProps {
  title: string;
  searchPlaceholder: string;
  newRequestLabel: string;
  emptyLabel: string;
  recordsLabel: string;
  showingLabel: string;
  employeeLabel: string;
  typeLabel: string;
  periodLabel: string;
  daysLabel: string;
  statusLabel: string;
  actionsLabel: string;
  approveLabel: string;
  rejectLabel: string;
  /** When false, hides actions column (approvals are in Approval Center). */
  showApprovalActions?: boolean;
  records: any[];
  search: string;
  onSearchChange: (value: string) => void;
  onCreate: () => void;
  onApprove?: (id: string) => void;
  onReject?: (id: string) => void;
  renderEmployeeCell: (item: any) => React.ReactNode;
  hideToolbar?: boolean;
}

const SickLeaveList: React.FC<SickLeaveListProps> = ({
  title,
  searchPlaceholder,
  newRequestLabel,
  emptyLabel,
  recordsLabel,
  showingLabel,
  employeeLabel,
  typeLabel,
  periodLabel,
  daysLabel,
  statusLabel,
  actionsLabel,
  approveLabel,
  rejectLabel,
  showApprovalActions = false,
  records,
  search,
  onSearchChange,
  onCreate,
  onApprove,
  onReject,
  renderEmployeeCell,
  hideToolbar = false
}) => {
  const colCount = showApprovalActions ? 6 : 5;
  return (
    <div className="flex flex-col">
      {!hideToolbar ? (
        <div className="p-5 border-b border-gray-100 flex flex-col md:flex-row gap-4 justify-between items-center bg-white">
          <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2">
            <Users className="text-blue-600" size={20} />
            {title}
          </h2>
          <div className="flex flex-col md:flex-row gap-3 w-full md:w-auto items-center">
            <div className="relative flex-1 md:w-72 w-full">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
              <input
                type="text"
                value={search}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full pl-10 pr-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <button
              onClick={onCreate}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 whitespace-nowrap"
            >
              {newRequestLabel}
            </button>
          </div>
        </div>
      ) : null}

      <div className={STANDARD_CARD_LIST_STYLES.listWrapper}>
        <table className={STANDARD_CARD_LIST_STYLES.listTable}>
          <thead>
            <tr className={STANDARD_CARD_LIST_STYLES.listHeadRow}>
              <th className="px-6 py-4">{employeeLabel}</th>
              <th className="px-6 py-4">{typeLabel}</th>
              <th className="px-6 py-4">{periodLabel}</th>
              <th className="px-6 py-4">{daysLabel}</th>
              <th className="px-6 py-4">{statusLabel}</th>
              {showApprovalActions ? <th className="px-6 py-4">{actionsLabel}</th> : null}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {records.map((item) => (
              <tr key={item.id} className={STANDARD_CARD_LIST_STYLES.listRow}>
                <td className="px-6 py-4">{renderEmployeeCell(item)}</td>
                <td className="px-6 py-4">{item.leaveType}</td>
                <td className="px-6 py-4">{item.startDate} ~ {item.endDate}</td>
                <td className="px-6 py-4">{item.days}</td>
                <td className="px-6 py-4">
                  <span className="px-2 py-1 rounded-full bg-gray-100 text-gray-700 text-xs">{item.status}</span>
                </td>
                {showApprovalActions ? (
                  <td className="px-6 py-4">
                    <div className="flex gap-2">
                      {item.status === 'Pending' && item.approvalActionAllowed === true && (
                        <>
                          <button
                            type="button"
                            onClick={() => onApprove?.(item.id)}
                            className="px-2 py-1 text-xs rounded bg-green-100 text-green-700 hover:bg-green-200"
                          >
                            {approveLabel}
                          </button>
                          <button
                            type="button"
                            onClick={() => onReject?.(item.id)}
                            className="px-2 py-1 text-xs rounded bg-red-100 text-red-700 hover:bg-red-200"
                          >
                            {rejectLabel}
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                ) : null}
              </tr>
            ))}
            {records.length === 0 && (
              <tr>
                <td colSpan={colCount} className="px-6 py-10 text-center text-gray-400">{emptyLabel}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="px-5 py-3 border-t border-gray-100 bg-gray-50 text-sm text-gray-500">
        {showingLabel} {records.length} {recordsLabel}
      </div>
    </div>
  );
};

export default SickLeaveList;
