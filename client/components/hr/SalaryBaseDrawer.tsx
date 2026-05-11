import React from 'react';
import { Banknote, Save, User, CalendarDays, DollarSign, Shield } from 'lucide-react';
import StandardDrawer from '../uicontrols/StandardDrawer';
import DatePicker from '../uicontrols/DatePicker';
import StandardCombox from '../uicontrols/StandardCombox';
import { SalesMember } from '../../types';
import { SalaryFormState } from './SalaryDrawer';

interface SalaryBaseDrawerProps {
  isOpen: boolean;
  isSaving: boolean;
  members: SalesMember[];
  formData: SalaryFormState;
  title: string;
  subtitle: string;
  effectiveDateLabel: string;
  employeeLabel: string;
  baseSalaryLabel: string;
  bonusLabel: string;
  allowanceLabel: string;
  allowanceDescriptionLabel: string;
  houseFundingBaseLabel: string;
  allowanceSectionTitle: string;
  assuranceFundingSectionTitle: string;
  pensionLabel: string;
  medicalLabel: string;
  unemploymentLabel: string;
  cancelLabel: string;
  saveLabel: string;
  savingLabel: string;
  onClose: () => void;
  onSave: () => void;
  onChange: (patch: Partial<SalaryFormState>) => void;
}

const inputStyle = 'w-full min-h-[42px] px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-200 focus:border-indigo-500';
const readOnlyInputStyle = 'w-full min-h-[42px] px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 text-gray-700 cursor-not-allowed';

const SalaryBaseDrawer: React.FC<SalaryBaseDrawerProps> = ({
  isOpen,
  isSaving,
  members,
  formData,
  title,
  subtitle,
  effectiveDateLabel,
  employeeLabel,
  baseSalaryLabel,
  bonusLabel,
  allowanceLabel,
  allowanceDescriptionLabel,
  houseFundingBaseLabel,
  allowanceSectionTitle,
  assuranceFundingSectionTitle,
  pensionLabel,
  medicalLabel,
  unemploymentLabel,
  cancelLabel,
  saveLabel,
  savingLabel,
  onClose,
  onSave,
  onChange
}) => {
  const memberOptions = members.map((member) => ({
    value: String(member.id),
    label: member.name || String(member.id)
  }));

  const toNumber = (value: string) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  };

  return (
    <StandardDrawer
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      headerIcon={<div className="bg-white/20 p-2 rounded-lg"><Banknote size={18} /></div>}
      widthClass="MiddleDrawerWidth"
      footerRightActions={[
        {
          id: 'salarybase-cancel',
          label: cancelLabel,
          onClick: onClose,
          variant: 'secondary'
        },
        {
          id: 'salarybase-save',
          label: isSaving ? savingLabel : saveLabel,
          icon: isSaving ? undefined : <Save size={18} />,
          onClick: onSave,
          disabled: isSaving,
          variant: 'primary'
        }
      ]}
    >
      <div className="space-y-4">
        {/* Employee & Effective Date Card */}
        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
          <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
            <User size={14} className="rounded bg-gray-100 p-0.5 text-gray-500 shrink-0" />
            <span>Employee & Effective Date</span>
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">{employeeLabel}</label>
              <StandardCombox
                options={memberOptions}
                value={String(formData.employeeId || '')}
                onChange={(value) => onChange({ employeeId: String(value || '') })}
                placeholder={employeeLabel}
                className="w-full"
              />
            </div>
            <div>
              <DatePicker
                label={effectiveDateLabel}
                value={formData.effectiveDate}
                onChange={(value) => onChange({ effectiveDate: value })}
                className="w-full"
              />
            </div>
          </div>
        </div>

        {/* Salary Components Card */}
        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
          <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
            <DollarSign size={14} className="rounded bg-gray-100 p-0.5 text-gray-500 shrink-0" />
            <span>Salary Components</span>
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="salary-base-base" className="text-xs font-medium text-gray-500">{baseSalaryLabel}</label>
              <input
                id="salary-base-base"
                type="number"
                className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                value={formData.baseSalary}
                onChange={(e) => onChange({ baseSalary: e.target.value })}
              />
            </div>
            <div>
              <label htmlFor="salary-base-bonus" className="text-xs font-medium text-gray-500">{bonusLabel}</label>
              <input
                id="salary-base-bonus"
                type="number"
                className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                value={formData.bonus}
                onChange={(e) => onChange({ bonus: e.target.value })}
              />
            </div>
          </div>
        </div>

        {/* Allowance Card */}
        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
          <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
            <DollarSign size={14} className="rounded bg-gray-100 p-0.5 text-gray-500 shrink-0" />
            <span>{allowanceSectionTitle}</span>
          </h3>
          <div className="space-y-4">
            <div>
              <label htmlFor="salary-base-allowance" className="text-xs font-medium text-gray-500">{allowanceLabel}</label>
              <input
                id="salary-base-allowance"
                type="number"
                className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                value={formData.allowance}
                onChange={(e) => onChange({ allowance: e.target.value })}
              />
            </div>
            <div>
              <label htmlFor="salary-base-allowance-description" className="text-xs font-medium text-gray-500">{allowanceDescriptionLabel}</label>
              <textarea
                id="salary-base-allowance-description"
                className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none min-h-[88px]"
                value={formData.allowanceDescription || ''}
                onChange={(e) => onChange({ allowanceDescription: e.target.value })}
              />
            </div>
          </div>
        </div>

        {/* Social Insurance Card */}
        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
          <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
            <Shield size={14} className="rounded bg-gray-100 p-0.5 text-gray-500 shrink-0" />
            <span>{assuranceFundingSectionTitle}</span>
          </h3>
          <div className="space-y-4">
            <div>
              <label htmlFor="salary-base-house-funding-base" className="text-xs font-medium text-gray-500">{houseFundingBaseLabel}</label>
              <input
                id="salary-base-house-funding-base"
                type="number"
                className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                value={formData.houseFundingBase || ''}
                onChange={(e) => onChange({ houseFundingBase: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label htmlFor="salary-base-pension" className="text-xs font-medium text-gray-500">{pensionLabel}</label>
                <input
                  id="salary-base-pension"
                  type="number"
                  className="mt-1 w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 text-gray-700 cursor-not-allowed"
                  value={formData.pension}
                  readOnly
                />
              </div>
              <div>
                <label htmlFor="salary-base-medical" className="text-xs font-medium text-gray-500">{medicalLabel}</label>
                <input
                  id="salary-base-medical"
                  type="number"
                  className="mt-1 w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 text-gray-700 cursor-not-allowed"
                  value={formData.medical}
                  readOnly
                />
              </div>
              <div>
                <label htmlFor="salary-base-unemployment" className="text-xs font-medium text-gray-500">{unemploymentLabel}</label>
                <input
                  id="salary-base-unemployment"
                  type="number"
                  className="mt-1 w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50 text-gray-700 cursor-not-allowed"
                  value={formData.unemployment}
                  readOnly
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </StandardDrawer>
  );
};

export default SalaryBaseDrawer;
