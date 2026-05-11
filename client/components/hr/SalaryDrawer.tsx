import React from 'react';
import { DollarSign, Save, User, CalendarDays, Minus, Shield, Calculator } from 'lucide-react';
import StandardDrawer from '../uicontrols/StandardDrawer';
import StandardCombox from '../uicontrols/StandardCombox';
import { SalesMember } from '../../types';
import { formatCurrency } from '../../utils/formatters';

export interface SalaryFormState {
  id?: string;
  employeeId: string;
  effectiveDate: string;
  currency: string;
  baseSalary: string;
  bonus: string;
  fixedSalary: string;
  otherDeduction: string;
  payableSalary: string;
  pension: string;
  medical: string;
  unemployment: string;
  housingFund: string;
  preTaxSalary: string;
  personalTax: string;
  actualSalary: string;
  allowance: string;
  allowanceDescription?: string;
  houseFundingBase?: string;
}

interface SalaryDrawerProps {
  isOpen: boolean;
  isSaving: boolean;
  members: SalesMember[];
  formData: SalaryFormState;
  title: string;
  subtitle: string;
  employeeLabel: string;
  effectiveDateLabel: string;
  baseSalaryLabel: string;
  bonusLabel: string;
  fixedSalaryLabel: string;
  otherDeductionLabel: string;
  payableSalaryLabel: string;
  pensionLabel: string;
  medicalLabel: string;
  unemploymentLabel: string;
  housingFundLabel: string;
  preTaxSalaryLabel: string;
  personalTaxLabel: string;
  actualSalaryLabel: string;
  allowanceLabel: string;
  monthSelectPlaceholderLabel: string;
  formulaPrefixLabel: string;
  housingFundFormulaLabel: string;
  cancelLabel: string;
  saveLabel: string;
  savingLabel: string;
  deleteLabel?: string;
  canDelete?: boolean;
  onClose: () => void;
  onSave: () => void;
  onDelete?: () => void;
  onChange: (patch: Partial<SalaryFormState>) => void;
}

const inputStyle = 'w-full min-h-[42px] px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-200 focus:border-indigo-500';
const readOnlyDisplayContainerStyle = 'w-full rounded-md bg-slate-50 px-3 py-2';
const readOnlyDisplayTextStyle = 'text-base font-semibold text-slate-900';

const SalaryDrawer: React.FC<SalaryDrawerProps> = ({
  isOpen,
  isSaving,
  members,
  formData,
  title,
  subtitle,
  employeeLabel,
  effectiveDateLabel,
  baseSalaryLabel,
  bonusLabel,
  fixedSalaryLabel,
  otherDeductionLabel,
  payableSalaryLabel,
  pensionLabel,
  medicalLabel,
  unemploymentLabel,
  housingFundLabel,
  preTaxSalaryLabel,
  personalTaxLabel,
  actualSalaryLabel,
  allowanceLabel,
  monthSelectPlaceholderLabel,
  formulaPrefixLabel,
  housingFundFormulaLabel,
  cancelLabel,
  saveLabel,
  savingLabel,
  deleteLabel,
  canDelete,
  onClose,
  onSave,
  onDelete,
  onChange
}) => {
  const toNumber = (value: string) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  };
  const currencyText = (value: string | number) => `¥${formatCurrency(typeof value === 'number' ? value : toNumber(value))}`;
  const computedHousingFund = (toNumber(String(formData.houseFundingBase || '')) * 0.12 * 2).toFixed(2);
  const housingFundValueForCalc = computedHousingFund;
  const currentYear = new Date().getFullYear();
  const monthOptions = Array.from({ length: 12 }, (_, idx) => {
    const month = String(idx + 1).padStart(2, '0');
    return { value: month, label: `${currentYear}-${month}` };
  });
  const selectedMonth = (() => {
    const raw = String(formData.effectiveDate || '').trim();
    const match = raw.match(/^(\d{4})-(\d{2})/);
    if (!match) return '';
    if (Number(match[1]) !== currentYear) return '';
    return match[2];
  })();
  const memberOptions = members.map((member) => ({
    value: String(member.id),
    label: member.name || String(member.id)
  }));

  const computedFixedSalary = (toNumber(formData.baseSalary) + toNumber(formData.bonus)).toFixed(2);
  const computedPayableSalary = (toNumber(computedFixedSalary) - toNumber(formData.otherDeduction) + toNumber(formData.allowance)).toFixed(2);
  const computedPreTaxSalary = (
    toNumber(computedPayableSalary)
    - toNumber(formData.pension)
    - toNumber(formData.medical)
    - toNumber(formData.unemployment)
    - toNumber(housingFundValueForCalc)
  ).toFixed(2);
  const computedActualSalary = (toNumber(computedPreTaxSalary) - toNumber(formData.personalTax)).toFixed(2);
  const renderReadOnlyValue = (label: string, value: string | number, formula?: string) => (
    <div>
      <label className="block text-sm text-gray-600 mb-2">{label}</label>
      <div className={readOnlyDisplayContainerStyle}>
        <span className={readOnlyDisplayTextStyle}>{currencyText(value)}</span>
      </div>
      {formula ? <div className="mt-1 text-[11px] text-indigo-600">{formula}</div> : null}
    </div>
  );
  const renderTotalStyleValue = (label: string, value: string | number, formula?: string) => (
    <div className="p-4 bg-blue-50/50 rounded-xl border border-blue-100 flex flex-col items-end">
      <span className="text-sm text-gray-500 font-medium mb-1">{label}</span>
      <span className="text-2xl font-bold text-gray-800 font-mono">
        {currencyText(value)}
      </span>
      {formula ? <span className="text-xs text-blue-600 font-medium bg-blue-50 px-2 py-0.5 rounded mt-1 border border-blue-100">{formula}</span> : null}
    </div>
  );
  return (
    <StandardDrawer
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      headerIcon={<div className="bg-white/20 p-2 rounded-lg"><DollarSign size={20} /></div>}
      widthClass="w-full md:w-[750px]"
      footerDeleteAction={canDelete && onDelete ? {
        label: deleteLabel || 'Delete',
        onClick: onDelete,
        disabled: isSaving
      } : undefined}
      footerRightActions={[
        {
          id: 'salary-cancel',
          label: cancelLabel,
          onClick: onClose,
          variant: 'secondary'
        },
        {
          id: 'salary-save',
          label: isSaving ? savingLabel : saveLabel,
          icon: isSaving ? undefined : <Save size={18} />,
          onClick: onSave,
          disabled: isSaving,
          variant: 'primary'
        }
      ]}
    >
      <div className="space-y-4">
        {/* Employee & Period Card */}
        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
          <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
            <User size={14} className="rounded bg-gray-100 p-0.5 text-gray-500 shrink-0" />
            <span>Employee & Period</span>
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
              <label htmlFor="salary-effective-month" className="text-xs font-medium text-gray-500">{effectiveDateLabel}</label>
              <select
                id="salary-effective-month"
                className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-blue-500 outline-none"
                value={selectedMonth}
                onChange={(e) => onChange({ effectiveDate: `${currentYear}-${e.target.value}-01` })}
              >
                <option value="">{monthSelectPlaceholderLabel}</option>
                {monthOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Earnings Card */}
        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
          <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
            <DollarSign size={14} className="rounded bg-gray-100 p-0.5 text-gray-500 shrink-0" />
            <span>Earnings</span>
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>{renderReadOnlyValue(baseSalaryLabel, formData.baseSalary)}</div>
            <div>{renderReadOnlyValue(bonusLabel, formData.bonus)}</div>
            <div>{renderReadOnlyValue(allowanceLabel, formData.allowance)}</div>
            <div>{renderReadOnlyValue(fixedSalaryLabel, computedFixedSalary, `${formulaPrefixLabel}: ${baseSalaryLabel} + ${bonusLabel}`)}</div>
          </div>
        </div>

        {/* Deductions Card */}
        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
          <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
            <Minus size={14} className="rounded bg-gray-100 p-0.5 text-gray-500 shrink-0" />
            <span>Deductions</span>
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="salary-other-deduction" className="text-xs font-medium text-gray-500">{otherDeductionLabel}</label>
              <input
                id="salary-other-deduction"
                type="number"
                className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                value={formData.otherDeduction}
                onChange={(e) => onChange({ otherDeduction: e.target.value })}
              />
              <div className="mt-1 text-xs text-gray-500">{currencyText(formData.otherDeduction)}</div>
            </div>
            <div>
              <label htmlFor="salary-personal-tax" className="text-xs font-medium text-gray-500">{personalTaxLabel}</label>
              <input
                id="salary-personal-tax"
                type="number"
                className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                value={formData.personalTax}
                onChange={(e) => onChange({ personalTax: e.target.value })}
              />
              <div className="mt-1 text-xs text-gray-500">{currencyText(formData.personalTax)}</div>
            </div>
          </div>
        </div>

        {/* Social Insurance Card */}
        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
          <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
            <Shield size={14} className="rounded bg-gray-100 p-0.5 text-gray-500 shrink-0" />
            <span>Social Insurance</span>
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>{renderReadOnlyValue(pensionLabel, formData.pension)}</div>
            <div>{renderReadOnlyValue(medicalLabel, formData.medical)}</div>
            <div>{renderReadOnlyValue(unemploymentLabel, formData.unemployment)}</div>
            <div>{renderReadOnlyValue(housingFundLabel, computedHousingFund, `${formulaPrefixLabel}: ${housingFundFormulaLabel}`)}</div>
          </div>
        </div>

        {/* Salary Summary Card */}
        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
          <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
            <Calculator size={14} className="rounded bg-gray-100 p-0.5 text-gray-500 shrink-0" />
            <span>Salary Summary</span>
          </h3>
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>{renderReadOnlyValue(payableSalaryLabel, computedPayableSalary, `${formulaPrefixLabel}: ${fixedSalaryLabel} - ${otherDeductionLabel} + ${allowanceLabel}`)}</div>
              <div>{renderReadOnlyValue(preTaxSalaryLabel, computedPreTaxSalary, `${formulaPrefixLabel}: ${payableSalaryLabel} - ${pensionLabel} - ${medicalLabel} - ${unemploymentLabel} - ${housingFundLabel}`)}</div>
            </div>
            <div>{renderTotalStyleValue(actualSalaryLabel, computedActualSalary, `${formulaPrefixLabel}: ${preTaxSalaryLabel} - ${personalTaxLabel}`)}</div>
          </div>
        </div>
      </div>
    </StandardDrawer>
  );
};

export default SalaryDrawer;
