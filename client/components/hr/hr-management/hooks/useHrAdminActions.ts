import { useState } from 'react';
import { api } from '../../../../services/api';
import { reportUsage } from '../../../../utils/reportUsage';

type TranslateFn = (key: string, fallback: string) => string;
type NotifyFn = (message: string, type: 'success' | 'warning' | 'error') => void;

type UseHrAdminActionsParams = {
  isHrmAdmin: boolean;
  effectiveHrmEmployees: any[];
  tt: TranslateFn;
  showNotification: NotifyFn;
  loadData: () => Promise<void>;
};

export const useHrAdminActions = ({
  isHrmAdmin,
  effectiveHrmEmployees,
  tt,
  showNotification,
  loadData
}: UseHrAdminActionsParams) => {
  const [quickActionSaving, setQuickActionSaving] = useState(false);

  const runQuickAction = async (runner: () => Promise<void>, successMessage: string) => {
    try {
      setQuickActionSaving(true);
      await runner();
      showNotification(successMessage, 'success');
      await loadData();
    } catch (error: any) {
      showNotification(error?.message || tt('common.operationFailed', 'Operation failed'), 'error');
    } finally {
      setQuickActionSaving(false);
    }
  };

  const createCompChangeForFirstEmployee = async () => {
    if (!isHrmAdmin || typeof (api as any).createHRMCompensationChange !== 'function') return;
    const employeeProfileId = effectiveHrmEmployees[0]?.id;
    if (!employeeProfileId) {
      showNotification(tt('hr.message.employeeProfileRequired', 'Need at least one employee profile'), 'warning');
      return;
    }
    await runQuickAction(
      async () => {
        await (api as any).createHRMCompensationChange({
          teamMemberId: employeeProfileId,
          effectiveDate: new Date().toISOString().slice(0, 10),
          currency: 'CNY',
          currentTotal: 10000,
          proposedTotal: 10800,
          changeType: 'ADJUSTMENT',
          reason: tt('hr.default.reason.annualAdjustment', 'Annual adjustment')
        });
        reportUsage('HR', 'create');
      },
      tt('hr.message.compensationChangeCreated', 'Compensation change created')
    );
  };

  const createPayrollSnapshotQuick = async () => {
    if (!isHrmAdmin || typeof (api as any).createHRMPayrollInputBatch !== 'function') return;
    const date = new Date();
    const periodMonth = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    await runQuickAction(
      async () => {
        await (api as any).createHRMPayrollInputBatch({ periodMonth });
        reportUsage('HR', 'create');
      },
      tt('hr.message.payrollSnapshotCreated', 'Payroll snapshot created')
    );
  };

  const reviewCompensationChange = async (id: string, action: 'approve' | 'reject') => {
    if (!isHrmAdmin) return;
    if (action === 'approve' && typeof (api as any).approveHRMCompensationChange === 'function') {
      await runQuickAction(() => (api as any).approveHRMCompensationChange(id), tt('hr.message.compensationChangeApproved', 'Compensation change approved'));
    }
    if (action === 'reject' && typeof (api as any).rejectHRMCompensationChange === 'function') {
      await runQuickAction(() => (api as any).rejectHRMCompensationChange(id), tt('hr.message.compensationChangeRejected', 'Compensation change rejected'));
    }
  };

  return {
    quickActionSaving,
    createCompChangeForFirstEmployee,
    createPayrollSnapshotQuick,
    reviewCompensationChange
  };
};
