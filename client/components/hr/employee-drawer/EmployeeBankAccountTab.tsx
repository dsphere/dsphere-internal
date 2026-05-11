import React from 'react';
import { CreditCard } from 'lucide-react';
import { EmployeeFormState } from './types';

interface EmployeeBankAccountTabProps {
  tt: (key: string, fallback: string) => string;
  employeeForm: EmployeeFormState;
  setEmployeeForm: React.Dispatch<React.SetStateAction<EmployeeFormState>>;
  readOnly?: boolean;
}

const EmployeeBankAccountTab: React.FC<EmployeeBankAccountTabProps> = ({
  tt,
  employeeForm,
  setEmployeeForm,
  readOnly = false
}) => {
  const displayValue = (value: any) => {
    const text = String(value ?? '').trim();
    return text || '-';
  };

  const ReadOnlyField: React.FC<{ label: string; value: any }> = ({ label, value }) => (
    <div className="space-y-1.5">
      <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{label}</div>
      <div className="text-sm text-gray-900 leading-6">{displayValue(value)}</div>
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Bank Account Card */}
      <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
          <CreditCard size={16} /> Bank Account Information
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            {readOnly ? (
              <ReadOnlyField label={tt('hr.field.bankCardNumber', 'Card Number')} value={employeeForm.bankCardNumber} />
            ) : (
              <>
                <label className="text-xs font-medium text-gray-500">{tt('hr.field.bankCardNumber', 'Card Number')}</label>
                <input
                  className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all text-sm"
                  value={employeeForm.bankCardNumber}
                  onChange={(e) => setEmployeeForm((prev) => ({ ...prev, bankCardNumber: e.target.value }))}
                />
              </>
            )}
          </div>
          <div>
            {readOnly ? (
              <ReadOnlyField label={tt('hr.field.bankName', 'Bank Name')} value={employeeForm.bankName} />
            ) : (
              <>
                <label className="text-xs font-medium text-gray-500">{tt('hr.field.bankName', 'Bank Name')}</label>
                <input
                  className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all text-sm"
                  value={employeeForm.bankName}
                  onChange={(e) => setEmployeeForm((prev) => ({ ...prev, bankName: e.target.value }))}
                />
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default EmployeeBankAccountTab;
