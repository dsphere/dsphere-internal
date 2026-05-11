import React from 'react';

interface AssuranceCardsProps {
  tt: (key: string, fallback: string) => string;
  assuranceRows: any[];
  isHrRole: boolean;
  formatMoneyCell: (value: any) => string;
  openAssuranceDrawer: (row: any) => void;
}

const AssuranceCards: React.FC<AssuranceCardsProps> = ({
  tt,
  assuranceRows,
  isHrRole,
  formatMoneyCell,
  openAssuranceDrawer
}) => {
  return (
    <div className="p-5">
      {assuranceRows.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {assuranceRows.map((row) => (
            <div
              key={`assurance-${row.id}`}
              className={`rounded-xl border border-gray-200 bg-white shadow-sm p-4 ${isHrRole ? 'cursor-pointer hover:border-indigo-300' : ''}`}
              onClick={isHrRole ? () => openAssuranceDrawer(row) : undefined}
            >
              <div className="mb-3">
                <div className="text-sm font-semibold text-gray-800">
                  {row.employeeName || tt('hr.assurance.appliesAllEmployees', 'All Employees')}
                </div>
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-gray-500">{tt('hr.field.pension', 'Pension')}</span>
                  <span className="font-medium text-gray-800">{formatMoneyCell(row.pension)}</span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-gray-500">{tt('hr.field.medical', 'Medical')}</span>
                  <span className="font-medium text-gray-800">{formatMoneyCell(row.medical)}</span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-gray-500">{tt('hr.field.unemployment', 'Unemployment')}</span>
                  <span className="font-medium text-gray-800">{formatMoneyCell(row.unemployment)}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="px-6 py-10 text-center text-gray-500">
          {tt('hr.salary.assurance.empty', 'No assurance records.')}
        </div>
      )}
    </div>
  );
};

export default AssuranceCards;
