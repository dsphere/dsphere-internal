import React from 'react';

interface BatchSalaryModalProps {
  tt: (key: string, fallback: string) => string;
  isOpen: boolean;
  currentYear: number;
  batchSalaryMonth: string;
  batchMonthOptions: string[];
  batchSalaryPreviewRows: any[];
  batchSalarySaving: boolean;
  formatYearMonthCell: (value: any) => string;
  formatMoneyCell: (value: any) => string;
  onMonthChange: (month: string) => void;
  onClose: () => void;
  onConfirm: () => void;
}

const BatchSalaryModal: React.FC<BatchSalaryModalProps> = ({
  tt,
  isOpen,
  currentYear,
  batchSalaryMonth,
  batchMonthOptions,
  batchSalaryPreviewRows,
  batchSalarySaving,
  formatYearMonthCell,
  formatMoneyCell,
  onMonthChange,
  onClose,
  onConfirm
}) => {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/30 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-5xl p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-xl font-bold text-gray-800">{tt('hr.salary.batch.title', 'Batch Create Salary Records')}</h3>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg text-sm text-gray-600 hover:bg-gray-100"
          >
            {tt('common.close', 'Close')}
          </button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
          <div>
            <label htmlFor="salary-batch-month" className="block text-sm font-medium text-gray-700 mb-1">
              {tt('hr.field.month', 'Month')}
            </label>
            <select
              id="salary-batch-month"
              className="w-full min-h-[42px] px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-200 focus:border-indigo-500"
              value={batchSalaryMonth}
              onChange={(e) => onMonthChange(e.target.value)}
            >
              <option value="">{tt('common.select', 'Select')}</option>
              {batchMonthOptions.map((month) => (
                <option key={month} value={month}>{`${currentYear}-${month}`}</option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2 flex items-end">
            <div className="text-sm text-gray-600">
              {tt('hr.salary.batch.previewHint', 'Review generated records below before saving to database.')}
            </div>
          </div>
        </div>
        <div className="max-h-[420px] overflow-auto border border-gray-200 rounded-lg">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50 text-gray-600 text-xs uppercase tracking-wider">
                <th className="px-4 py-3">{tt('table.employee', 'Employee')}</th>
                <th className="px-4 py-3">{tt('hr.field.effectiveDate', 'Effective Date')}</th>
                <th className="px-4 py-3 text-right">{tt('hr.field.baseSalary', 'Base Salary')}</th>
                <th className="px-4 py-3 text-right">{tt('hr.field.bonus', 'Bonus')}</th>
                <th className="px-4 py-3 text-right">{tt('hr.field.allowance', 'Allowance')}</th>
                <th className="px-4 py-3 text-right">{tt('hr.field.actualSalary', 'Actual Salary')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {batchSalaryPreviewRows.map((row) => (
                <tr key={`${row.employeeId}-${row.effectiveDate}`}>
                  <td className="px-4 py-3 text-sm text-gray-700">{row.employeeName}</td>
                  <td className="px-4 py-3 text-sm text-gray-700">{formatYearMonthCell(row.effectiveDate)}</td>
                  <td className="px-4 py-3 text-sm text-gray-700 text-right">{formatMoneyCell(row.baseSalary)}</td>
                  <td className="px-4 py-3 text-sm text-gray-700 text-right">{formatMoneyCell(row.bonus)}</td>
                  <td className="px-4 py-3 text-sm text-gray-700 text-right">{formatMoneyCell(row.allowance)}</td>
                  <td className="px-4 py-3 text-sm font-semibold text-gray-800 text-right">{formatMoneyCell(row.actualSalary)}</td>
                </tr>
              ))}
              {!batchSalaryPreviewRows.length && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-gray-500">
                    {tt('hr.salary.batch.emptyPreview', 'No generated records yet. Please select a month.')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="mt-5 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 border border-gray-300 text-gray-700 rounded-lg text-sm"
            disabled={batchSalarySaving}
          >
            {tt('common.cancel', 'Cancel')}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={batchSalarySaving || !batchSalaryPreviewRows.length}
            className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 disabled:opacity-60"
          >
            {batchSalarySaving ? tt('common.saving', 'Saving...') : tt('common.confirm', 'Confirm')}
          </button>
        </div>
      </div>
    </div>
  );
};

export default BatchSalaryModal;
