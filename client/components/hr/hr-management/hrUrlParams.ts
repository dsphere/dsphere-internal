/** HR module URL search params: ?tab=people|leave|salary|assets &section=types|sick|balances|overview|flow &salaryTab=records|base|assurance &edit=<leaveTypeId> */

export type HrMainTab = 'people' | 'leave' | 'salary' | 'assets';
export type HrLeaveSection = 'types' | 'sick' | 'balances' | 'overview' | 'flow';
export type HrSalaryTab = 'records' | 'base' | 'assurance';

export const HR_MAIN_TAB_VALUES: HrMainTab[] = ['people', 'leave', 'salary', 'assets'];
export const HR_LEAVE_SECTION_VALUES: HrLeaveSection[] = ['types', 'sick', 'balances', 'overview', 'flow'];
export const HR_SALARY_TAB_VALUES: HrSalaryTab[] = ['records', 'base', 'assurance'];

export function parseHrMainTab(raw: string | null): HrMainTab {
  const v = String(raw || '').toLowerCase();
  if (v === 'leave' || v === 'salary' || v === 'assets' || v === 'people') return v;
  return 'people';
}

export function parseHrLeaveSection(raw: string | null): HrLeaveSection {
  const v = String(raw || '').toLowerCase();
  if (v === 'sick' || v === 'balances' || v === 'overview' || v === 'types' || v === 'flow') return v;
  return 'types';
}

export function parseHrSalaryTab(raw: string | null): HrSalaryTab {
  const v = String(raw || '').toLowerCase();
  if (v === 'base' || v === 'assurance' || v === 'records') return v;
  return 'records';
}
