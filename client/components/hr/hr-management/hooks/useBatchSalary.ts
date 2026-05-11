import { useMemo, useState } from 'react';
import { api } from '../../../../services/api';
import { reportUsage } from '../../../../utils/reportUsage';

type TranslateFn = (key: string, fallback: string) => string;
type NotifyFn = (message: string, type: 'success' | 'warning' | 'error') => void;

type UseBatchSalaryParams = {
  employeeAssuranceData: any[];
  salaryBaseData: any[];
  tt: TranslateFn;
  showNotification: NotifyFn;
  loadData: () => Promise<void>;
};

export const useBatchSalary = ({
  employeeAssuranceData,
  salaryBaseData,
  tt,
  showNotification,
  loadData
}: UseBatchSalaryParams) => {
  const [batchSalaryModalOpen, setBatchSalaryModalOpen] = useState(false);
  const [batchSalarySaving, setBatchSalarySaving] = useState(false);
  const [batchSalaryMonth, setBatchSalaryMonth] = useState<string>('');
  const currentYear = new Date().getFullYear();

  const batchMonthOptions = useMemo(
    () => Array.from({ length: 12 }, (_, idx) => String(idx + 1).padStart(2, '0')),
    []
  );

  const batchSalaryPreviewRows = useMemo(() => {
    if (!batchSalaryMonth) return [];
    const assuranceList = Array.isArray(employeeAssuranceData) ? employeeAssuranceData : [];
    if (!assuranceList.length) return [];
    const latestAssurance = [...assuranceList].sort((a: any, b: any) => (
      String(b?.createdAt || b?.updatedAt || '').localeCompare(String(a?.createdAt || a?.updatedAt || ''))
    ))[0];
    const baseRows = (Array.isArray(salaryBaseData) ? salaryBaseData : []).map((row: any) => ({
      ...row,
      employeeId: Number(row?.employeeId || row?.employee_id || 0),
      baseSalary: Number(row?.baseSalary ?? row?.basicSalary ?? 0),
      bonus: Number(row?.bonus ?? row?.performanceSalary ?? 0),
      allowance: Number(row?.allowance ?? 0),
      houseFundingBase: Number(row?.houseFundingBase ?? row?.house_funding_base ?? 0),
      effectiveDate: String(row?.effectiveDate || row?.effective_date || ''),
      createdAt: String(row?.createdAt || row?.created_at || ''),
      updatedAt: String(row?.updatedAt || row?.updated_at || '')
    }));
    if (!baseRows.length) return [];
    const latestBaseRowsByEmployee = [...baseRows]
      .sort((a: any, b: any) => (
        String(b?.effectiveDate || b?.createdAt || b?.updatedAt || '')
          .localeCompare(String(a?.effectiveDate || a?.createdAt || a?.updatedAt || ''))
      ))
      .reduce((acc: Map<number, any>, row: any) => {
        if (!row.employeeId || acc.has(row.employeeId)) return acc;
        acc.set(row.employeeId, row);
        return acc;
      }, new Map<number, any>());
    const latestBaseRows = Array.from(latestBaseRowsByEmployee.values());
    if (!latestBaseRows.length) return [];
    const effectiveDate = `${currentYear}-${batchSalaryMonth}-01`;
    return latestBaseRows.map((row: any) => {
      const baseSalary = Number(row?.baseSalary ?? 0);
      const bonus = Number(row?.bonus ?? 0);
      const allowance = Number(row?.allowance ?? 0);
      const otherDeduction = 0;
      const personalTax = 0;
      const fixedSalary = baseSalary + bonus;
      const payableSalary = fixedSalary - otherDeduction + allowance;
      const pension = Number(latestAssurance?.pension ?? 0);
      const medical = Number(latestAssurance?.medical ?? 0);
      const unemployment = Number(latestAssurance?.unemployment ?? 0);
      const houseFundingBase = Number(row?.houseFundingBase ?? 0);
      const housingFund = Number((houseFundingBase * 0.12 * 2).toFixed(2));
      const preTaxSalary = payableSalary - pension - medical - unemployment - housingFund;
      const actualSalary = preTaxSalary - personalTax;
      return {
        employeeId: Number(row?.employeeId || 0),
        employeeName: row?.employeeName || '-',
        effectiveDate,
        baseSalary,
        bonus,
        allowance,
        otherDeduction,
        fixedSalary,
        payableSalary,
        pension,
        medical,
        unemployment,
        housingFund,
        preTaxSalary,
        personalTax,
        actualSalary
      };
    }).filter((row) => Number(row.employeeId) > 0);
  }, [batchSalaryMonth, currentYear, employeeAssuranceData, salaryBaseData]);

  const openBatchSalaryModal = () => {
    if (!Array.isArray(employeeAssuranceData) || !employeeAssuranceData.length) {
      showNotification(tt('hr.salary.batch.assuranceRequired', 'Please configure global assurance first.'), 'warning');
      return;
    }
    if (!Array.isArray(salaryBaseData) || !salaryBaseData.length) {
      showNotification(tt('hr.salary.batch.baseRequired', 'Please configure salary base records first.'), 'warning');
      return;
    }
    setBatchSalaryMonth(String(new Date().getMonth() + 1).padStart(2, '0'));
    setBatchSalaryModalOpen(true);
  };

  const handleBatchCreateSalary = async () => {
    if (!batchSalaryPreviewRows.length) {
      showNotification(tt('hr.salary.batch.noRows', 'No records to generate.'), 'warning');
      return;
    }
    try {
      setBatchSalarySaving(true);
      let successCount = 0;
      const failedRows: string[] = [];
      for (const row of batchSalaryPreviewRows) {
        try {
          await api.createHRSalary({
            employeeId: row.employeeId,
            effectiveDate: row.effectiveDate,
            currency: 'CNY',
            baseSalary: row.baseSalary,
            bonus: row.bonus,
            allowance: row.allowance,
            otherDeduction: row.otherDeduction,
            fixedSalary: row.fixedSalary,
            payableSalary: row.payableSalary,
            pension: row.pension,
            medical: row.medical,
            unemployment: row.unemployment,
            housingFund: row.housingFund,
            preTaxSalary: row.preTaxSalary,
            personalTax: row.personalTax,
            actualSalary: row.actualSalary
          });
          reportUsage('HR', 'create');
          successCount += 1;
        } catch (rowError: any) {
          const rowLabel = row.employeeName || `${tt('table.employee', 'Employee')} ${row.employeeId}`;
          failedRows.push(`${rowLabel}: ${rowError?.message || tt('common.unknownError', 'Unknown error')}`);
        }
      }
      if (!successCount) {
        throw new Error(failedRows[0] || tt('hr.message.saveFailed', 'Save failed'));
      }
      if (failedRows.length) {
        showNotification(
          tt(
            'hr.salary.batch.partial',
            `Created ${successCount} records; ${failedRows.length} failed. Check data and retry.`
          ),
          'warning'
        );
      } else {
        showNotification(tt('hr.salary.batch.created', 'Batch salary records created successfully.'), 'success');
      }
      setBatchSalaryModalOpen(false);
      await loadData();
    } catch (error: any) {
      showNotification(error?.message || tt('hr.message.saveFailed', 'Save failed'), 'error');
    } finally {
      setBatchSalarySaving(false);
    }
  };

  return {
    currentYear,
    batchSalaryModalOpen,
    setBatchSalaryModalOpen,
    batchSalarySaving,
    batchSalaryMonth,
    setBatchSalaryMonth,
    batchMonthOptions,
    batchSalaryPreviewRows,
    openBatchSalaryModal,
    handleBatchCreateSalary
  };
};
