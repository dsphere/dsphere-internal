import React from 'react';
import { Plus, Search, Wallet } from 'lucide-react';

interface SalaryListProps {
  title: string;
  searchPlaceholder: string;
  newRecordLabel: string;
  emptyLabel: string;
  recordsLabel: string;
  showingLabel: string;
  employeeLabel: string;
  effectiveDateLabel: string;
  baseLabel: string;
  bonusLabel: string;
  totalLabel: string;
  employeeIdLabel: string;
  loadLabel: string;
  records: any[];
  search: string;
  onSearchChange: (value: string) => void;
  employeeFilter: string;
  onEmployeeFilterChange: (value: string) => void;
  onLoad: () => void;
  onCreate: () => void;
  onEdit: (item: any) => void;
  isHrRole: boolean;
  renderEmployeeCell: (item: any) => React.ReactNode;
}

const SalaryList: React.FC<SalaryListProps> = ({
  title,
  searchPlaceholder,
  newRecordLabel,
  emptyLabel,
  recordsLabel,
  showingLabel,
  employeeLabel,
  effectiveDateLabel,
  baseLabel,
  bonusLabel,
  totalLabel,
  employeeIdLabel,
  loadLabel,
  records,
  search,
  onSearchChange,
  employeeFilter,
  onEmployeeFilterChange,
  onLoad,
  onCreate,
  onEdit,
  isHrRole,
  renderEmployeeCell
}) => {
  return (
    <div className="bg-white rounded-xl shadow-md overflow-hidden flex flex-col">
      <div className="p-5 border-b border-gray-100 flex flex-col md:flex-row gap-4 justify-between items-center bg-white">
        <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2">
          <Wallet className="text-indigo-600" size={20} />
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
          {isHrRole && (
            <>
              <input
                className="px-3 py-2 border border-gray-300 rounded-lg text-sm w-40"
                placeholder={employeeIdLabel}
                value={employeeFilter}
                onChange={(e) => onEmployeeFilterChange(e.target.value)}
              />
              <button
                onClick={onLoad}
                className="px-3 py-2 rounded-lg border border-gray-300 text-sm text-gray-700 hover:bg-gray-50"
              >
                {loadLabel}
              </button>
              <button
                onClick={onCreate}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 whitespace-nowrap"
              >
                <Plus size={14} />
                {newRecordLabel}
              </button>
            </>
          )}
        </div>
      </div>

      <div className="overflow-x-auto flex-1">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10 border-b border-gray-200">
              <th className="px-6 py-4">{employeeLabel}</th>
              <th className="px-6 py-4">{effectiveDateLabel}</th>
              <th className="px-6 py-4">{baseLabel}</th>
              <th className="px-6 py-4">{bonusLabel}</th>
              <th className="px-6 py-4">{totalLabel}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {records.map((item) => (
              <tr
                key={item.id}
                className={`hover:bg-blue-50/30 transition-colors ${isHrRole ? 'cursor-pointer' : ''}`}
                onClick={() => isHrRole && onEdit(item)}
              >
                <td className="px-6 py-4">{renderEmployeeCell(item)}</td>
                <td className="px-6 py-4">{item.effectiveDate}</td>
                <td className="px-6 py-4">{item.currency} {item.baseSalary}</td>
                <td className="px-6 py-4">{item.currency} {item.bonus}</td>
                <td className="px-6 py-4 font-medium">{item.currency} {item.totalComp}</td>
              </tr>
            ))}
            {records.length === 0 && (
              <tr>
                <td colSpan={5} className="px-6 py-10 text-center text-gray-400">{emptyLabel}</td>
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

export default SalaryList;
