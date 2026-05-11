import React from 'react';
import { CalendarClock, Save, Settings, DollarSign, FileText } from 'lucide-react';
import StandardDrawer from '../../uicontrols/StandardDrawer';

interface LeavePolicyDrawerProps {
  tt: (key: string, fallback: string) => string;
  isOpen: boolean;
  onClose: () => void;
  onOpenDeleteConfirm: () => void;
  onSubmit: () => void;
  leavePolicyForm: any;
  setLeavePolicyForm: React.Dispatch<React.SetStateAction<any>>;
  leaveTypeOptions: string[];
  quickActionSaving: boolean;
  employeeDrawerTab: string;
}

const LeavePolicyDrawer: React.FC<LeavePolicyDrawerProps> = ({
  tt,
  isOpen,
  onClose,
  onOpenDeleteConfirm,
  onSubmit,
  leavePolicyForm,
  setLeavePolicyForm,
  leaveTypeOptions,
  quickActionSaving,
  employeeDrawerTab
}) => {
  const getLeaveTypeLabel = (option: string) => {
    const key = String(option || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '.')
      .replace(/^\.+|\.+$/g, '');
    return tt(`hr.leaveType.${key}`, option);
  };
  const isEditMode = Boolean(leavePolicyForm?.id);

  return (
    <StandardDrawer
      isOpen={isOpen}
      onClose={onClose}
      title={isEditMode ? tt('hr.action.updateLeavePolicy', 'Update Leave Policy') : tt('hr.action.createLeavePolicy', 'Create Leave Policy')}
      subtitle={tt('hr.leavePolicy.title', 'Leave Policy')}
      widthClass="MiddleDrawerWidth"
      headerIcon={<div className="bg-white/20 p-2 rounded-lg"><CalendarClock size={18} /></div>}
      footerDeleteAction={leavePolicyForm.id ? {
        label: tt('common.delete', 'Delete'),
        onClick: onOpenDeleteConfirm,
        disabled: quickActionSaving
      } : undefined}
      footerRightActions={[
        {
          id: 'leave-policy-cancel',
          label: tt('common.cancel', 'Cancel'),
          onClick: onClose,
          variant: 'secondary'
        },
        {
          id: 'leave-policy-save',
          label: quickActionSaving ? tt('common.saving', 'Saving...') : tt('common.save', 'Save'),
          icon: quickActionSaving ? undefined : <Save size={18} />,
          onClick: onSubmit,
          disabled: quickActionSaving,
          variant: 'primary'
        }
      ]}
    >
      <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
          <span className="w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0">
            <Settings size={14} />
          </span>
          <span>Leave Settings</span>
        </h3>
        <div className="grid grid-cols-4 gap-4">
          <div>
            <label className="text-xs font-medium text-gray-500">{tt('hr.field.type', 'Type')}</label>
            <select
              className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
              value={leavePolicyForm.leaveType}
              onChange={(e) => setLeavePolicyForm((prev: any) => ({ ...prev, leaveType: e.target.value }))}
            >
              {leaveTypeOptions.map((option) => (
                <option key={option} value={option}>{getLeaveTypeLabel(option)}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs font-medium text-gray-500">{tt('hr.field.calculationType', 'Calculation Type')}</label>
            <select
              className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
              value={leavePolicyForm.calculationType}
              onChange={(e) => setLeavePolicyForm((prev: any) => ({ ...prev, calculationType: e.target.value }))}
            >
              <option value="FIXED">{tt('hr.leavePolicy.calculationType.fixed', 'Fixed')}</option>
              <option value="DYNAMIC">{tt('hr.leavePolicy.calculationType.dynamic', 'Dynamic')}</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-medium text-gray-500">{tt('hr.field.gender', 'Gender')}</label>
            <select
              className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
              value={leavePolicyForm.gender}
              onChange={(e) => setLeavePolicyForm((prev: any) => ({ ...prev, gender: e.target.value }))}
            >
              <option value="ALL">{tt('hr.leavePolicy.gender.all', 'All')}</option>
              <option value="MALE">{tt('hr.leavePolicy.gender.male', 'Male')}</option>
              <option value="FEMALE">{tt('hr.leavePolicy.gender.female', 'Female')}</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-medium text-gray-500">{tt('table.status', 'Status')}</label>
            <select
              className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
              value={leavePolicyForm.status}
              onChange={(e) => setLeavePolicyForm((prev: any) => ({ ...prev, status: e.target.value }))}
            >
              <option value="ACTIVE">{tt('common.status.active', 'Active')}</option>
              <option value="INACTIVE">{tt('common.status.inactive', 'Inactive')}</option>
            </select>
          </div>
        </div>
        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
          <span className="w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0">
            <DollarSign size={14} />
          </span>
          <span>Quota Settings</span>
        </h3>
        <div>
          <label className="text-xs font-medium text-gray-500">{tt('hr.field.annualQuotaDays', 'Annual Quota')}</label>
          <input
            type="number"
            className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
            value={leavePolicyForm.annualQuotaDays}
            onChange={(e) => setLeavePolicyForm((prev: any) => ({ ...prev, annualQuotaDays: e.target.value }))}
          />
        </div>
        {leavePolicyForm.leaveType === 'PAID LEAVE' && leavePolicyForm.calculationType === 'DYNAMIC' && (
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
            <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
              <span className="w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0">
                <DollarSign size={14} />
              </span>
              <span>{tt('hr.leavePolicy.dynamicFormula.title', 'Dynamic Annual Quota Formula')}</span>
            </h3>
            <div className="space-y-2">
              <div className="text-xs font-medium text-indigo-800">
                {tt('hr.leavePolicy.dynamicFormula.serviceYears', 'Service Years Condition')}
              </div>
              <div className="overflow-x-auto rounded-lg border border-indigo-100 bg-white">
                <table className="w-full text-left text-xs">
                  <thead className="bg-indigo-50 text-indigo-700">
                    <tr>
                      <th className="px-3 py-2 font-medium">{tt('hr.leavePolicy.dynamicFormula.condition', 'Condition')}</th>
                      <th className="px-3 py-2 font-medium">{tt('hr.leavePolicy.dynamicFormula.vacationDays', 'Vacation Days')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-indigo-50 text-gray-700">
                    <tr><td className="px-3 py-2">{tt('hr.leavePolicy.dynamicFormula.serviceYearsRow1', 'Service Years < 1')}</td><td className="px-3 py-2">0.00</td></tr>
                    <tr><td className="px-3 py-2">{tt('hr.leavePolicy.dynamicFormula.serviceYearsRow2', '1 <= Service Years < 10')}</td><td className="px-3 py-2">0.00</td></tr>
                    <tr><td className="px-3 py-2">{tt('hr.leavePolicy.dynamicFormula.serviceYearsRow3', '10 <= Service Years < 20')}</td><td className="px-3 py-2">10.00</td></tr>
                    <tr><td className="px-3 py-2">{tt('hr.leavePolicy.dynamicFormula.serviceYearsRow4', 'Service Years >= 20')}</td><td className="px-3 py-2">14.00</td></tr>
                  </tbody>
                </table>
              </div>
              <div className="text-[11px] text-indigo-700">
                {tt('hr.leavePolicy.dynamicFormula.serviceYearsNote', 'Service Years = years from join_date to current date')}
              </div>
            </div>
            <div className="space-y-2">
              <div className="text-xs font-medium text-indigo-800">
                {tt('hr.leavePolicy.dynamicFormula.companyTenure', 'Company Tenure Condition')}
              </div>
              <div className="overflow-x-auto rounded-lg border border-indigo-100 bg-white">
                <table className="w-full text-left text-xs">
                  <thead className="bg-indigo-50 text-indigo-700">
                    <tr>
                      <th className="px-3 py-2 font-medium">{tt('hr.leavePolicy.dynamicFormula.condition', 'Condition')}</th>
                      <th className="px-3 py-2 font-medium">{tt('hr.leavePolicy.dynamicFormula.vacationDays', 'Vacation Days')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-indigo-50 text-gray-700">
                    <tr><td className="px-3 py-2">{tt('hr.leavePolicy.dynamicFormula.companyTenureRow1', 'Company Tenure < 1')}</td><td className="px-3 py-2">0.00</td></tr>
                    <tr><td className="px-3 py-2">{tt('hr.leavePolicy.dynamicFormula.companyTenureRow2', '1 <= Company Tenure < 2')}</td><td className="px-3 py-2">5.50</td></tr>
                    <tr><td className="px-3 py-2">{tt('hr.leavePolicy.dynamicFormula.companyTenureRow3', '2 <= Company Tenure < 3')}</td><td className="px-3 py-2">6.00</td></tr>
                    <tr><td className="px-3 py-2">{tt('hr.leavePolicy.dynamicFormula.companyTenureRow4', '3 <= Company Tenure < 4')}</td><td className="px-3 py-2">6.50</td></tr>
                    <tr><td className="px-3 py-2">{tt('hr.leavePolicy.dynamicFormula.companyTenureRow5', '4 <= Company Tenure < 5')}</td><td className="px-3 py-2">7.00</td></tr>
                    <tr><td className="px-3 py-2">{tt('hr.leavePolicy.dynamicFormula.companyTenureRow6', '5 <= Company Tenure < 6')}</td><td className="px-3 py-2">7.50</td></tr>
                    <tr><td className="px-3 py-2">{tt('hr.leavePolicy.dynamicFormula.companyTenureRow7', 'Company Tenure >= 6')}</td><td className="px-3 py-2">8.00</td></tr>
                  </tbody>
                </table>
              </div>
              <div className="text-[11px] text-indigo-700">
                {tt('hr.leavePolicy.dynamicFormula.companyTenureNote', 'Company Tenure = years from first_working_date to current date')}
              </div>
            </div>
          </div>
        )}
        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
          <span className="w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0">
            <FileText size={14} />
          </span>
          <span>Description</span>
        </h3>
        <div>
          <label className="text-xs font-medium text-gray-500">{tt('table.description', 'Description')}</label>
          <input
            className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
            value={leavePolicyForm.description}
            onChange={(e) => setLeavePolicyForm((prev: any) => ({ ...prev, description: e.target.value }))}
          />
        </div>
      </div>
    </StandardDrawer>
  );
};

export default LeavePolicyDrawer;
