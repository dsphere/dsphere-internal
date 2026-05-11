import React from 'react';
import { Save, Shield } from 'lucide-react';
import StandardDrawer from '../uicontrols/StandardDrawer';
import { SalaryFormState } from './SalaryDrawer';

interface EmployeeAssuranceDrawerProps {
  isOpen: boolean;
  isSaving: boolean;
  formData: SalaryFormState;
  title: string;
  subtitle: string;
  assuranceSectionTitle: string;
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

const EmployeeAssuranceDrawer: React.FC<EmployeeAssuranceDrawerProps> = ({
  isOpen,
  isSaving,
  formData,
  title,
  subtitle,
  assuranceSectionTitle,
  pensionLabel,
  medicalLabel,
  unemploymentLabel,
  cancelLabel,
  saveLabel,
  savingLabel,
  onClose,
  onSave,
  onChange
}) => (
  <StandardDrawer
    isOpen={isOpen}
    onClose={onClose}
    title={title}
    subtitle={subtitle}
    widthClass="MiddleDrawerWidth"
    footerRightActions={[
      {
        id: 'assurance-cancel',
        label: cancelLabel,
        onClick: onClose,
        variant: 'secondary'
      },
      {
        id: 'assurance-save',
        label: isSaving ? savingLabel : saveLabel,
        icon: isSaving ? undefined : <Save size={18} />,
        onClick: onSave,
        disabled: isSaving,
        variant: 'primary'
      }
    ]}
  >
    <div className="space-y-4">
      <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
          <Shield size={14} className="rounded bg-gray-100 p-0.5 text-gray-500 shrink-0" />
          <span>{assuranceSectionTitle}</span>
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="employee-assurance-pension" className="block text-sm text-gray-600 mb-2">{pensionLabel}</label>
            <input
              id="employee-assurance-pension"
              type="number"
              className={inputStyle}
              value={formData.pension}
              onChange={(e) => onChange({ pension: e.target.value })}
            />
          </div>
          <div>
            <label htmlFor="employee-assurance-medical" className="block text-sm text-gray-600 mb-2">{medicalLabel}</label>
            <input
              id="employee-assurance-medical"
              type="number"
              className={inputStyle}
              value={formData.medical}
              onChange={(e) => onChange({ medical: e.target.value })}
            />
          </div>
          <div>
            <label htmlFor="employee-assurance-unemployment" className="block text-sm text-gray-600 mb-2">{unemploymentLabel}</label>
            <input
              id="employee-assurance-unemployment"
              type="number"
              className={inputStyle}
              value={formData.unemployment}
              onChange={(e) => onChange({ unemployment: e.target.value })}
            />
          </div>
        </div>
      </div>
    </div>
  </StandardDrawer>
);

export default EmployeeAssuranceDrawer;
