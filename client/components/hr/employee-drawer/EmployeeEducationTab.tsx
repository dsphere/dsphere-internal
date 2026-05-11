import React from 'react';
import { GraduationCap, CalendarDays, Award } from 'lucide-react';
import DatePicker from '../../uicontrols/DatePicker';
import { formatDateForDisplay } from '../../../utils/dateDisplay';
import { EmployeeFormState } from './types';

interface EmployeeEducationTabProps {
  tt: (key: string, fallback: string) => string;
  employeeForm: EmployeeFormState;
  setEmployeeForm: React.Dispatch<React.SetStateAction<EmployeeFormState>>;
  readOnly?: boolean;
}

const EmployeeEducationTab: React.FC<EmployeeEducationTabProps> = ({
  tt,
  employeeForm,
  setEmployeeForm,
  readOnly = false
}) => {
  const displayValue = (value: any) => {
    const text = String(value ?? '').trim();
    return text || '-';
  };

  const ReadOnlyField: React.FC<{ label: string; value: any; isDate?: boolean }> = ({ label, value, isDate = false }) => (
    <div className="space-y-1.5">
      <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{label}</div>
      <div className="text-sm text-gray-900 leading-6 whitespace-pre-wrap">{isDate ? formatDateForDisplay(value) : displayValue(value)}</div>
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Education Details Card */}
      <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
          <GraduationCap size={16} /> University Details
        </h3>
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              {readOnly ? (
                <ReadOnlyField label={tt('hr.field.universityName', 'University Name')} value={employeeForm.universityName} />
              ) : (
                <>
                  <label className="text-xs font-medium text-gray-500">{tt('hr.field.universityName', 'University Name')}</label>
                  <input
                    className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all text-sm"
                    value={employeeForm.universityName}
                    onChange={(e) => setEmployeeForm((prev) => ({ ...prev, universityName: e.target.value }))}
                  />
                </>
              )}
            </div>
            <div>
              {readOnly ? (
                <ReadOnlyField label={tt('hr.field.major', 'Major')} value={employeeForm.major} />
              ) : (
                <>
                  <label className="text-xs font-medium text-gray-500">{tt('hr.field.major', 'Major')}</label>
                  <input
                    className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all text-sm"
                    value={employeeForm.major}
                    onChange={(e) => setEmployeeForm((prev) => ({ ...prev, major: e.target.value }))}
                  />
                </>
              )}
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              {readOnly ? (
                <ReadOnlyField label={tt('hr.field.educationLevel', 'Education Level')} value={employeeForm.educationLevel} />
              ) : (
                <>
                  <label className="text-xs font-medium text-gray-500">{tt('hr.field.educationLevel', 'Education Level')}</label>
                  <select
                    className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all text-sm bg-white"
                    value={employeeForm.educationLevel}
                    onChange={(e) => setEmployeeForm((prev) => ({ ...prev, educationLevel: e.target.value }))}
                  >
                    <option value="">{tt('common.select', 'Select')}</option>
                    <option value="ASSOCIATE">{tt('hr.option.education.associate', 'Associate')}</option>
                    <option value="BACHELOR">{tt('hr.option.education.bachelor', 'Bachelor')}</option>
                    <option value="MASTER">{tt('hr.option.education.master', 'Master')}</option>
                    <option value="DOCTORATE">{tt('hr.option.education.doctorate', 'Doctorate')}</option>
                  </select>
                </>
              )}
            </div>
            <div>
              {readOnly ? (
                <ReadOnlyField label={tt('hr.field.isFullTime', 'Full-time or Not')} value={employeeForm.isFullTime} />
              ) : (
                <>
                  <label className="text-xs font-medium text-gray-500">{tt('hr.field.isFullTime', 'Full-time or Not')}</label>
                  <select
                    className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all text-sm bg-white"
                    value={employeeForm.isFullTime}
                    onChange={(e) => setEmployeeForm((prev) => ({ ...prev, isFullTime: e.target.value }))}
                  >
                    <option value="">{tt('common.select', 'Select')}</option>
                    <option value="true">{tt('common.yes', 'Yes')}</option>
                    <option value="false">{tt('common.no', 'No')}</option>
                  </select>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Education Dates Card */}
      <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
          <CalendarDays size={16} /> Education Dates
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            {readOnly ? (
              <ReadOnlyField label={tt('hr.field.enrollmentDate', 'Date of Enrollment')} value={employeeForm.enrollmentDate} isDate />
            ) : (
              <>
                <label className="text-xs font-medium text-gray-500">{tt('hr.field.enrollmentDate', 'Date of Enrollment')}</label>
                <div className="mt-1">
                  <DatePicker
                    value={employeeForm.enrollmentDate}
                    onChange={(value) => setEmployeeForm((prev) => ({ ...prev, enrollmentDate: value }))}
                    placeholder={tt('hr.field.enrollmentDate', 'Date of Enrollment')}
                  />
                </div>
              </>
            )}
          </div>
          <div>
            {readOnly ? (
              <ReadOnlyField label={tt('hr.field.graduationDate', 'Date of Graduation')} value={employeeForm.graduationDate} isDate />
            ) : (
              <>
                <label className="text-xs font-medium text-gray-500">{tt('hr.field.graduationDate', 'Date of Graduation')}</label>
                <div className="mt-1">
                  <DatePicker
                    value={employeeForm.graduationDate}
                    onChange={(value) => setEmployeeForm((prev) => ({ ...prev, graduationDate: value }))}
                    placeholder={tt('hr.field.graduationDate', 'Date of Graduation')}
                  />
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Campus Honors Card */}
      <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
          <Award size={16} /> Campus Honors & Positions
        </h3>
        <div>
          {readOnly ? (
            <ReadOnlyField label={tt('hr.field.campusPositionsHonors', 'On-campus Positions / Honors')} value={employeeForm.campusPositionsHonors} />
          ) : (
            <>
              <label className="text-xs font-medium text-gray-500">{tt('hr.field.campusPositionsHonors', 'On-campus Positions / Honors')}</label>
              <textarea
                rows={3}
                className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all text-sm"
                value={employeeForm.campusPositionsHonors}
                onChange={(e) => setEmployeeForm((prev) => ({ ...prev, campusPositionsHonors: e.target.value }))}
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default EmployeeEducationTab;
