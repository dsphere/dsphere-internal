import React from 'react';
import { SalesMember } from '../../types';
import SalaryDrawer, { SalaryFormState } from './SalaryDrawer';

interface SalaryRecordDrawerContainerProps {
  tt: (key: string, fallback: string) => string;
  isOpen: boolean;
  isSaving: boolean;
  members: SalesMember[];
  formData: SalaryFormState;
  salaryEditingId?: string;
  onClose: () => void;
  onSave: () => void;
  onDelete?: () => void;
  onChange: (patch: Partial<SalaryFormState>) => void;
}

const SalaryRecordDrawerContainer: React.FC<SalaryRecordDrawerContainerProps> = ({
  tt,
  isOpen,
  isSaving,
  members,
  formData,
  salaryEditingId,
  onClose,
  onSave,
  onDelete,
  onChange
}) => {
  return (
    <div className="salary-record-drawer-container">
      <SalaryDrawer
        isOpen={isOpen}
        isSaving={isSaving}
        members={members}
        formData={formData}
        title={salaryEditingId ? tt('hr.action.editSalaryRecord', 'Edit Salary Record') : tt('hr.action.newSalaryRecord', 'New Salary Record')}
        subtitle={tt('hr.tab.salary', 'Salary')}
        employeeLabel={tt('table.employee', 'Employee')}
        effectiveDateLabel={tt('hr.field.effectiveDate', 'Effective Date')}
        baseSalaryLabel={tt('hr.field.baseSalary', 'Base Salary')}
        bonusLabel={tt('hr.field.bonus', 'Bonus')}
        fixedSalaryLabel={tt('hr.field.fixedSalary', 'Fixed Salary')}
        otherDeductionLabel={tt('hr.field.otherDeduction', 'Other Deduction')}
        payableSalaryLabel={tt('hr.field.payableSalary', 'Payable Salary')}
        pensionLabel={tt('hr.field.pension', 'Pension')}
        medicalLabel={tt('hr.field.medical', 'Medical')}
        unemploymentLabel={tt('hr.field.unemployment', 'Unemployment')}
        housingFundLabel={tt('hr.field.housingFund', 'Housing Fund')}
        preTaxSalaryLabel={tt('hr.field.preTaxSalary', 'Pre-tax Salary')}
        personalTaxLabel={tt('hr.field.personalTax', 'Personal Tax')}
        actualSalaryLabel={tt('hr.field.actualSalary', 'Actual Salary')}
        allowanceLabel={tt('hr.field.allowance', 'Allowance')}
        monthSelectPlaceholderLabel={tt('hr.placeholder.selectMonth', 'Select month')}
        formulaPrefixLabel={tt('common.formula', 'Formula')}
        housingFundFormulaLabel={tt('hr.formula.housingFund', 'House Funding Base * 12% * 2')}
        cancelLabel={tt('common.cancel', 'Cancel')}
        saveLabel={tt('common.save', 'Save')}
        savingLabel={tt('common.saving', 'Saving...')}
        deleteLabel={tt('common.delete', 'Delete')}
        canDelete={!!salaryEditingId}
        onClose={onClose}
        onSave={onSave}
        onDelete={onDelete}
        onChange={onChange}
      />
    </div>
  );
};

export default SalaryRecordDrawerContainer;
