import React from 'react';
import { ScrollText } from 'lucide-react';
import { formatDateForDisplay } from '../../../utils/dateDisplay';
import { getFileName } from '../../../utils/previewEncryptedFile';
import { EmployeeLaborContractRow } from './types';

interface EmployeeLaborContractTabProps {
  tt: (key: string, fallback: string) => string;
  contracts: EmployeeLaborContractRow[];
  readOnly?: boolean;
  onOpenCreateDrawer: () => void;
  onRowClick: (id: string) => void;
}

const EmployeeLaborContractTab: React.FC<EmployeeLaborContractTabProps> = ({
  tt,
  contracts,
  readOnly = false,
  onOpenCreateDrawer,
  onRowClick
}) => {
  return (
    <div className="space-y-4">
      {/* Labor Contracts Card */}
      <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
          <ScrollText size={16} /> Labor Contracts
        </h3>
          {!readOnly ? (
            <button
              type="button"
              onClick={onOpenCreateDrawer}
              className="inline-flex items-center px-3 py-1.5 rounded-lg bg-white text-gray-700 text-xs font-medium border border-gray-300 hover:bg-gray-50"
            >
              {tt('common.add', 'Add')}
            </button>
          ) : null}
        </div>
        <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-gray-50 text-gray-600 uppercase tracking-wide">
            <tr>
              <th className="px-3 py-2 font-medium">{tt('hr.field.signedDate', 'Signed Date')}</th>
              <th className="px-3 py-2 font-medium">{tt('hr.field.periodDates', 'Period Dates')}</th>
              <th className="px-3 py-2 font-medium">{tt('hr.field.expirationReminderDays', 'Reminder Days')}</th>
              <th className="px-3 py-2 font-medium">{tt('table.description', 'Description')}</th>
              <th className="px-3 py-2 font-medium">{tt('hr.field.laborContract', 'Contract File')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {contracts.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-6 text-center text-gray-400">
                  {tt('hr.placeholder.noLaborContract', 'No labor contract records')}
                </td>
              </tr>
            ) : contracts.map((contract) => (
              <tr
                key={contract.id}
                onClick={readOnly ? undefined : () => onRowClick(contract.id)}
                className={readOnly ? 'transition-colors' : 'cursor-pointer hover:bg-blue-50/30 transition-colors'}
              >
                <td className="px-3 py-2 align-top text-gray-700">
                  {formatDateForDisplay(contract.signedDate)}
                </td>
                <td className="px-3 py-2 align-top text-gray-700">
                  {formatDateForDisplay(contract.startDate)} - {formatDateForDisplay(contract.endDate)}
                </td>
                <td className="px-3 py-2 align-top text-gray-700">
                  {contract.expirationReminderDays || '-'}
                </td>
                <td className="px-3 py-2 align-top text-gray-700">
                  {contract.description || '-'}
                </td>
                <td className="px-3 py-2 align-top text-gray-700">
                  <div className="min-w-0 text-[11px] text-gray-600 truncate">
                    {contract.contractFileUrl ? getFileName(contract.contractFileUrl) || contract.contractFileUrl : tt('hr.placeholder.noLaborContract', 'No labor contract uploaded')}
                  </div>
                </td>
              </tr>
            ))}
              </tbody>
            </table>
        </div>
      </div>
    </div>
  );
};

export default EmployeeLaborContractTab;
