import React from 'react';
import { UserCircle, Phone } from 'lucide-react';
import { EmployeeFormState } from './types';

interface EmployeeEmergencyContactTabProps {
  tt: (key: string, fallback: string) => string;
  employeeForm: EmployeeFormState;
  setEmployeeForm: React.Dispatch<React.SetStateAction<EmployeeFormState>>;
  readOnly?: boolean;
}

const EmployeeEmergencyContactTab: React.FC<EmployeeEmergencyContactTabProps> = ({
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
      {/* Emergency Contact Person Card */}
      <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
          <UserCircle size={16} /> Emergency Contact Person
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            {readOnly ? (
              <ReadOnlyField label={tt('hr.field.emergencyContactName', 'Name')} value={employeeForm.emergencyContactName} />
            ) : (
              <>
                <label className="text-xs font-medium text-gray-500">{tt('hr.field.emergencyContactName', 'Name')}</label>
                <input
                  className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all text-sm"
                  value={employeeForm.emergencyContactName}
                  onChange={(e) => setEmployeeForm((prev) => ({ ...prev, emergencyContactName: e.target.value }))}
                />
              </>
            )}
          </div>
          <div>
            {readOnly ? (
              <ReadOnlyField label={tt('hr.field.emergencyContactRelationship', 'Relationship')} value={employeeForm.emergencyContactRelationship} />
            ) : (
              <>
                <label className="text-xs font-medium text-gray-500">{tt('hr.field.emergencyContactRelationship', 'Relationship')}</label>
                <select
                  className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all text-sm bg-white"
                  value={employeeForm.emergencyContactRelationship}
                  onChange={(e) => setEmployeeForm((prev) => ({ ...prev, emergencyContactRelationship: e.target.value }))}
                >
                  <option value="">{tt('common.select', 'Select')}</option>
                  <option value="FATHER">{tt('hr.option.relationship.father', 'Father')}</option>
                  <option value="MOTHER">{tt('hr.option.relationship.mother', 'Mother')}</option>
                  <option value="SPOUSE">{tt('hr.option.relationship.spouse', 'Spouse')}</option>
                  <option value="FRIEND">{tt('hr.option.relationship.friend', 'Friend')}</option>
                </select>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Emergency Contact Details Card */}
      <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
          <Phone size={16} /> Contact Details
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            {readOnly ? (
              <ReadOnlyField label={tt('hr.field.emergencyContactPhone', 'Phone Number')} value={employeeForm.emergencyContactPhone} />
            ) : (
              <>
                <label className="text-xs font-medium text-gray-500">{tt('hr.field.emergencyContactPhone', 'Phone Number')}</label>
                <input
                  className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all text-sm"
                  value={employeeForm.emergencyContactPhone}
                  onChange={(e) => setEmployeeForm((prev) => ({ ...prev, emergencyContactPhone: e.target.value }))}
                />
              </>
            )}
          </div>
          <div>
            {readOnly ? (
              <ReadOnlyField label={tt('hr.field.emergencyContactAddress', 'Residential Address')} value={employeeForm.emergencyContactAddress} />
            ) : (
              <>
                <label className="text-xs font-medium text-gray-500">{tt('hr.field.emergencyContactAddress', 'Residential Address')}</label>
                <input
                  className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all text-sm"
                  value={employeeForm.emergencyContactAddress}
                  onChange={(e) => setEmployeeForm((prev) => ({ ...prev, emergencyContactAddress: e.target.value }))}
                />
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default EmployeeEmergencyContactTab;
