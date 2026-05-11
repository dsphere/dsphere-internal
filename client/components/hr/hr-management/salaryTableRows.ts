import { SalesMember } from '../../../types';
import {
  calcDiffOrMasked,
  isMaskedValue,
  pickFirstValue,
  resolveNumericOrMasked,
  toSafeNumber
} from './salaryFormatters';

export const buildSalaryTableRows = (maskedSalaryData: any[], members: SalesMember[]) => {
  return maskedSalaryData.map((item) => {
    const employeeName = item.employeeName
      || members.find((m) => String(m.id) === String(item.employeeId || ''))?.name
      || String(item.employeeId || '-');
    const basicSalary = resolveNumericOrMasked(item, ['baseSalary', 'basicSalary']);
    const performanceSalary = resolveNumericOrMasked(item, ['bonus', 'performanceSalary']);
    const fixedSalaryRaw = pickFirstValue(item, ['fixedSalary', 'grossSalary']);
    const fixedSalary = fixedSalaryRaw !== undefined
      ? (isMaskedValue(fixedSalaryRaw) ? '***' : toSafeNumber(fixedSalaryRaw))
      : (isMaskedValue(basicSalary) || isMaskedValue(performanceSalary) ? '***' : toSafeNumber(basicSalary) + toSafeNumber(performanceSalary));
    const otherDeduction = resolveNumericOrMasked(item, ['deduction', 'otherDeduction']);
    const allowance = resolveNumericOrMasked(item, ['allowance']);
    const payableSalaryRaw = pickFirstValue(item, ['payableSalary', 'totalComp']);
    const payableSalary = payableSalaryRaw !== undefined
      ? (isMaskedValue(payableSalaryRaw) ? '***' : toSafeNumber(payableSalaryRaw))
      : (isMaskedValue(fixedSalary) || isMaskedValue(otherDeduction) || isMaskedValue(allowance)
        ? '***'
        : toSafeNumber(fixedSalary) - toSafeNumber(otherDeduction) + toSafeNumber(allowance));

    const pension = resolveNumericOrMasked(item, ['pension', 'socialSecurityPension', 'siPension']);
    const medical = resolveNumericOrMasked(item, ['medical', 'socialSecurityMedical', 'siMedical']);
    const unemployment = resolveNumericOrMasked(item, ['unemployment', 'socialSecurityUnemployment', 'siUnemployment']);
    const housingFund = resolveNumericOrMasked(item, ['housingFund', 'providentFund', 'siHousingFund']);
    const insuranceTotal = isMaskedValue(pension) || isMaskedValue(medical) || isMaskedValue(unemployment) || isMaskedValue(housingFund)
      ? '***'
      : toSafeNumber(pension) + toSafeNumber(medical) + toSafeNumber(unemployment) + toSafeNumber(housingFund);

    const preTaxRaw = pickFirstValue(item, ['preTaxSalary', 'beforeTaxSalary', 'taxableSalary']);
    const preTaxSalary = preTaxRaw !== undefined
      ? (isMaskedValue(preTaxRaw) ? '***' : toSafeNumber(preTaxRaw))
      : calcDiffOrMasked(payableSalary, insuranceTotal);
    const personalTax = resolveNumericOrMasked(item, ['personalTax', 'incomeTax', 'tax']);
    const actualRaw = pickFirstValue(item, ['actualSalary', 'netSalary', 'takeHomeSalary', 'finalSalary']);
    const actualSalary = actualRaw !== undefined
      ? (isMaskedValue(actualRaw) ? '***' : toSafeNumber(actualRaw))
      : calcDiffOrMasked(preTaxSalary, personalTax);

    return {
      id: String(item.id || `${employeeName}-${item.effectiveDate || ''}`),
      employeeId: item.employeeId,
      effectiveDate: item.effectiveDate,
      currency: item.currency,
      employeeName,
      basicSalary,
      performanceSalary,
      fixedSalary,
      allowance,
      otherDeduction,
      payableSalary,
      pension,
      medical,
      unemployment,
      housingFund,
      preTaxSalary,
      personalTax,
      actualSalary
    };
  });
};
