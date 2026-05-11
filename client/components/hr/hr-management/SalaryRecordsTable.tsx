import React from 'react';
import { Download } from 'lucide-react';

interface SalaryRecordsTableProps {
  tt: (key: string, fallback: string) => string;
  salaryTableRows: any[];
  salaryPdfDownloadingId: string | null;
  formatYearMonthCell: (value: any) => string;
  formatMoneyCell: (value: any) => string;
  openSalaryDrawer: (row: any) => void;
  handleDownloadSalaryPdf: (event: React.MouseEvent, row: any) => void;
}

const SalaryRecordsTable: React.FC<SalaryRecordsTableProps> = ({
  tt,
  salaryTableRows,
  salaryPdfDownloadingId,
  formatYearMonthCell,
  formatMoneyCell,
  openSalaryDrawer,
  handleDownloadSalaryPdf
}) => {
  return (
    <div className="overflow-x-auto flex-1">
      <table className="w-full min-w-[1350px] text-left border-collapse table-fixed">
        <thead>
          <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10 border-b border-gray-200">
            <th rowSpan={2} className="px-6 py-4 font-medium whitespace-nowrap">{tt('table.employee', 'Employee')}</th>
            <th rowSpan={2} className="px-6 py-4 font-medium whitespace-nowrap">{tt('hr.field.effectiveDate', 'Effective Date')}</th>
            <th rowSpan={2} className="px-6 py-4 font-medium whitespace-nowrap">{tt('hr.field.baseSalary', 'Base Salary')}</th>
            <th rowSpan={2} className="px-6 py-4 font-medium whitespace-nowrap">{tt('hr.field.bonus', 'Bonus')}</th>
            <th rowSpan={2} className="px-6 py-4 font-medium whitespace-nowrap">{tt('hr.field.otherDeduction', 'Other Deduction')}</th>
            <th rowSpan={2} className="px-6 py-4 font-medium whitespace-nowrap">{tt('hr.field.allowance', 'Allowance')}</th>
            <th colSpan={4} className="px-6 py-4 font-medium text-center whitespace-nowrap">{tt('hr.field.fiveInsurancesOneFund', 'Five Insurances and One Fund')}</th>
            <th rowSpan={2} className="px-6 py-4 font-medium whitespace-nowrap">{tt('hr.field.personalTax', 'Personal Tax')}</th>
            <th rowSpan={2} className="px-6 py-4 font-medium whitespace-nowrap">{tt('hr.field.actualSalary', 'Actual Salary')}</th>
          </tr>
          <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider border-b border-gray-200">
            <th className="px-6 py-3 font-medium whitespace-nowrap">{tt('hr.field.pension', 'Pension')}</th>
            <th className="px-6 py-3 font-medium whitespace-nowrap">{tt('hr.field.medical', 'Medical')}</th>
            <th className="px-6 py-3 font-medium whitespace-nowrap">{tt('hr.field.unemployment', 'Unemployment')}</th>
            <th className="px-6 py-3 font-medium whitespace-nowrap">{tt('hr.field.housingFund', 'Housing Fund')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {salaryTableRows.length > 0 ? salaryTableRows.map((row) => (
            <tr
              key={row.id}
              className="group hover:bg-gray-50/60 transition-colors cursor-pointer"
              onClick={() => openSalaryDrawer(row)}
              title={tt('common.edit', 'Edit')}
            >
              <td className="px-6 py-4 text-sm text-gray-700 whitespace-nowrap">
                <span>{row.employeeName || '-'}</span>
              </td>
              <td className="px-6 py-4 text-sm text-gray-700 whitespace-nowrap">{formatYearMonthCell(row.effectiveDate)}</td>
              <td className="px-6 py-4 text-sm text-gray-700 text-right whitespace-nowrap">{formatMoneyCell(row.basicSalary)}</td>
              <td className="px-6 py-4 text-sm text-gray-700 text-right whitespace-nowrap">{formatMoneyCell(row.performanceSalary)}</td>
              <td className="px-6 py-4 text-sm text-gray-700 text-right whitespace-nowrap">{formatMoneyCell(row.otherDeduction)}</td>
              <td className="px-6 py-4 text-sm text-gray-700 text-right whitespace-nowrap">{formatMoneyCell(row.allowance)}</td>
              <td className="px-6 py-4 text-sm text-gray-700 text-right whitespace-nowrap">{formatMoneyCell(row.pension)}</td>
              <td className="px-6 py-4 text-sm text-gray-700 text-right whitespace-nowrap">{formatMoneyCell(row.medical)}</td>
              <td className="px-6 py-4 text-sm text-gray-700 text-right whitespace-nowrap">{formatMoneyCell(row.unemployment)}</td>
              <td className="px-6 py-4 text-sm text-gray-700 text-right whitespace-nowrap">{formatMoneyCell(row.housingFund)}</td>
              <td className="px-6 py-4 text-sm text-gray-700 text-right whitespace-nowrap">{formatMoneyCell(row.personalTax)}</td>
              <td className="px-6 py-4 text-sm text-gray-700 text-right whitespace-nowrap relative">
                <div className="inline-flex w-full justify-end">
                  <button
                    type="button"
                    onClick={(event) => handleDownloadSalaryPdf(event, row)}
                    disabled={salaryPdfDownloadingId === String(row.id)}
                    className="absolute right-6 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-blue-50 text-blue-600 border border-blue-100 hover:bg-blue-100 hover:border-blue-200 shadow-sm disabled:opacity-60"
                    title={tt('hr.salary.downloadPdf', 'Download salary PDF')}
                  >
                    <Download size={12} />
                    {salaryPdfDownloadingId === String(row.id)
                      ? tt('common.downloading', 'Downloading...')
                      : tt('hr.salary.downloadPdf', 'Download PDF')}
                  </button>
                  <span>{formatMoneyCell(row.actualSalary)}</span>
                </div>
              </td>
            </tr>
          )) : (
            <tr>
              <td colSpan={12} className="px-6 py-10 text-center text-gray-500">
                {tt('hr.salary.empty', 'No salary records.')}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
};

export default SalaryRecordsTable;
