import React from 'react';

interface SalaryBaseTableProps {
  tt: (key: string, fallback: string) => string;
  salaryBaseRows: any[];
  formatDateCell: (value: any) => string;
  formatMoneyCell: (value: any) => string;
  openSalaryBaseDrawer: (row: any) => void;
}

const SalaryBaseTable: React.FC<SalaryBaseTableProps> = ({
  tt,
  salaryBaseRows,
  formatDateCell,
  formatMoneyCell,
  openSalaryBaseDrawer
}) => {
  return (
    <div>
      <div className="overflow-x-auto flex-1">
        <table className="w-full text-left border-collapse table-fixed">
          <thead>
            <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10 border-b border-gray-200">
              <th className="px-6 py-4 font-medium whitespace-normal break-words leading-tight">{tt('table.employee', 'Employee')}</th>
              <th className="px-6 py-4 font-medium whitespace-normal break-words leading-tight">{tt('hr.field.effectiveDate', 'Effective Date')}</th>
              <th className="px-6 py-4 font-medium whitespace-normal break-words leading-tight text-right">{tt('hr.field.baseSalary', 'Base Salary')}</th>
              <th className="px-6 py-4 font-medium whitespace-normal break-words leading-tight text-right">{tt('hr.field.bonus', 'Bonus')}</th>
              <th className="px-6 py-4 font-medium whitespace-normal break-words leading-tight text-right">{tt('hr.field.allowance', 'Allowance')}</th>
              <th className="px-6 py-4 font-medium whitespace-normal break-words leading-tight text-right">{tt('hr.field.houseFundingBase', 'House Funding Base')}</th>
              <th className="px-6 py-4 font-medium whitespace-normal break-words leading-tight text-right">{tt('hr.field.pension', 'Pension')}</th>
              <th className="px-6 py-4 font-medium whitespace-normal break-words leading-tight text-right">{tt('hr.field.medical', 'Medical')}</th>
              <th className="px-6 py-4 font-medium whitespace-normal break-words leading-tight text-right">{tt('hr.field.unemployment', 'Unemployment')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {salaryBaseRows.length > 0 ? salaryBaseRows.map((row) => (
              <tr
                key={`salary-base-${row.id}`}
                className="hover:bg-gray-50/60 transition-colors cursor-pointer"
                onClick={() => openSalaryBaseDrawer(row)}
                title={tt('common.edit', 'Edit')}
              >
                <td className="px-6 py-4 text-sm text-gray-700 whitespace-nowrap">{row.employeeName || '-'}</td>
                <td className="px-6 py-4 text-sm text-gray-700 whitespace-nowrap">{formatDateCell(row.effectiveDate)}</td>
                <td className="px-6 py-4 text-sm text-gray-700 text-right whitespace-nowrap">{formatMoneyCell(row.basicSalary)}</td>
                <td className="px-6 py-4 text-sm text-gray-700 text-right whitespace-nowrap">{formatMoneyCell(row.performanceSalary)}</td>
                <td className="px-6 py-4 text-sm text-gray-700 text-right whitespace-nowrap">{formatMoneyCell(row.allowance)}</td>
                <td className="px-6 py-4 text-sm text-gray-700 text-right whitespace-nowrap">{formatMoneyCell(row.houseFundingBase)}</td>
                <td className="px-6 py-4 text-sm text-gray-700 text-right whitespace-nowrap">{formatMoneyCell(row.pension)}</td>
                <td className="px-6 py-4 text-sm text-gray-700 text-right whitespace-nowrap">{formatMoneyCell(row.medical)}</td>
                <td className="px-6 py-4 text-sm text-gray-700 text-right whitespace-nowrap">{formatMoneyCell(row.unemployment)}</td>
              </tr>
            )) : (
              <tr>
                <td colSpan={9} className="px-6 py-10 text-center text-gray-500">
                  {tt('hr.salary.base.empty', 'No salary base package configured yet.')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default SalaryBaseTable;
