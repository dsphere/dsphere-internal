import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import HRManagement from './HRManagement';
import { useLanguage } from '../../contexts/useLanguage';
import { useAuth } from '../../contexts/useAuth';
import { useNotification } from '../../contexts/useNotification';
import { api } from '../../services/api';
import { PAGE_HR } from '../../constants/permissions';

jest.mock('../../contexts/useAuth');
jest.mock('../../contexts/useLanguage');
jest.mock('../../contexts/useNotification');
jest.mock('../../services/api', () => ({
  api: {
    leave: {
      getLeaveBalances: jest.fn(),
      getLeaveTypes: jest.fn()
    },
    getHRSickLeave: jest.fn(),
    getHRMySalary: jest.fn(),
    getHRSalary: jest.fn(),
    getHRSalaryBase: jest.fn(),
    getHREmployeeAssurance: jest.fn(),
    getHREmployeeSalaryHistory: jest.fn(),
    getMembers: jest.fn(),
    getTeams: jest.fn(),
    getRoles: jest.fn(),
    createHRSickLeave: jest.fn(),
    createHRSalary: jest.fn(),
    updateHRSalary: jest.fn(),
    approveHRSickLeave: jest.fn(),
    rejectHRSickLeave: jest.fn()
  }
}));

const hrMasterUserPermissions = [
  'API_HR_READ',
  'API_HR_EDIT',
  PAGE_HR.TAB_PEOPLE,
  PAGE_HR.TAB_LEAVE,
  PAGE_HR.TAB_SALARY,
  PAGE_HR.TAB_ASSETS,
];

describe('HRManagement', () => {
  const showNotification = jest.fn();

  const renderHr = (initialPath = '/hr?tab=people') =>
    render(
      <MemoryRouter initialEntries={[initialPath]}>
        <HRManagement />
      </MemoryRouter>
    );

  beforeEach(() => {
    jest.clearAllMocks();
    (useLanguage as jest.Mock).mockReturnValue({ t: (key: string) => key });
    (useNotification as jest.Mock).mockReturnValue({ showNotification });
    (api.getHRSickLeave as jest.Mock).mockResolvedValue({ data: [] });
    (api.leave.getLeaveBalances as jest.Mock).mockResolvedValue({ data: [] });
    (api.leave.getLeaveTypes as jest.Mock).mockResolvedValue({ data: [] });
    (api.getHRMySalary as jest.Mock).mockResolvedValue(null);
    (api.getHRSalary as jest.Mock).mockResolvedValue({ data: [] });
    (api.getHRSalaryBase as jest.Mock).mockResolvedValue({ data: [] });
    (api.getHREmployeeAssurance as jest.Mock).mockResolvedValue({ data: [] });
    (api.getHREmployeeSalaryHistory as jest.Mock).mockResolvedValue({ data: [] });
    (api.getMembers as jest.Mock).mockResolvedValue([{ id: 21, name: 'Emp 21' }]);
    (api.getTeams as jest.Mock).mockResolvedValue([]);
    (api.getRoles as jest.Mock).mockResolvedValue([]);
    (api.createHRSickLeave as jest.Mock).mockResolvedValue({ id: 'leave-1' });
    (api.createHRSalary as jest.Mock).mockResolvedValue({ id: 'salary-1' });
    (api.updateHRSalary as jest.Mock).mockResolvedValue({ id: 'salary-1' });
    (api.approveHRSickLeave as jest.Mock).mockResolvedValue({ id: 'leave-1', status: 'Approved' });
    (api.rejectHRSickLeave as jest.Mock).mockResolvedValue({ id: 'leave-1', status: 'Rejected' });
  });

  test('loads employee-scoped data and renders tabs', async () => {
    (useAuth as jest.Mock).mockReturnValue({
      user: {
        id: 11,
        role: 'LoggedInUser',
        permissions: [
          PAGE_HR.TAB_PEOPLE,
          PAGE_HR.TAB_LEAVE,
          PAGE_HR.TAB_SALARY,
          PAGE_HR.TAB_ASSETS,
        ],
      }
    });

    renderHr('/hr?tab=leave&section=overview');

    expect(await screen.findByText('Human Resource Management')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Leaves Policy' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Salary' })).toBeInTheDocument();

    await waitFor(() => {
      expect(api.leave.getLeaveBalances).toHaveBeenCalled();
      expect(api.getHRMySalary).toHaveBeenCalled();
      expect(api.getHREmployeeSalaryHistory).not.toHaveBeenCalled();
    });
  });

  test('admin can create salary record through drawer', async () => {
    (useAuth as jest.Mock).mockReturnValue({
      user: { id: 1, role: 'Admin', permissions: hrMasterUserPermissions }
    });

    renderHr();

    fireEvent.click(await screen.findByRole('button', { name: 'Salary' }));
    fireEvent.click(screen.getByRole('button', { name: 'New Salary Record' }));

    const employeeSelectBtn = screen.getByRole('button', { name: 'Employee ID' });
    const baseSalaryInput = screen.getByLabelText('Base Salary');
    const bonusInput = screen.getByLabelText('Bonus');
    const allowanceInput = screen.getByLabelText('Allowance');
    const deductionInput = screen.getByLabelText('Other Deduction');

    fireEvent.click(employeeSelectBtn);
    fireEvent.click(await screen.findByText('Emp 21'));
    fireEvent.change(baseSalaryInput, { target: { value: '10000' } });
    fireEvent.change(bonusInput, { target: { value: '1000' } });
    fireEvent.change(allowanceInput, { target: { value: '500' } });
    fireEvent.change(deductionInput, { target: { value: '100' } });

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(api.createHRSalary).toHaveBeenCalledWith(
        expect.objectContaining({
          employeeId: 21,
          baseSalary: 10000,
          bonus: 1000,
          allowance: 500,
          otherDeduction: 100
        })
      );
    });
  });

  test('sick leave module no longer renders employee leave table', async () => {
    (useAuth as jest.Mock).mockReturnValue({
      user: { id: 1, role: 'Admin', permissions: hrMasterUserPermissions }
    });
    (api.leave.getLeaveBalances as jest.Mock).mockResolvedValue({
      data: [
        {
          user_id: 21,
          valid_from: '2026-01-01',
          total_amount: 5,
          used_amount: 0,
          frozen_amount: 0,
          leave_type: { name: 'Sick Leave' },
          user: { name: 'Emp 21' }
        }
      ]
    });

    renderHr('/hr?tab=leave&section=overview');

    await waitFor(() => {
      expect(api.leave.getLeaveBalances).toHaveBeenCalled();
    });
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();
  });

  test('employee salary view masks non-self compensation fields', async () => {
    (useAuth as jest.Mock).mockReturnValue({
      user: {
        id: 11,
        role: 'LoggedInUser',
        permissions: [
          PAGE_HR.TAB_PEOPLE,
          PAGE_HR.TAB_LEAVE,
          PAGE_HR.TAB_SALARY,
          PAGE_HR.TAB_ASSETS,
        ],
      }
    });
    (api.getHRMySalary as jest.Mock).mockResolvedValue({
      id: 'salary-1',
      employeeId: 99,
      employeeName: 'Other Employee',
      effectiveDate: '2026-03-01',
      currency: 'CNY',
      baseSalary: 10000,
      bonus: 1200,
      totalComp: 11200
    });

    renderHr();
    fireEvent.click(await screen.findByRole('button', { name: 'Salary' }));

    expect(await screen.findAllByText('CNY ***')).toHaveLength(3);
    expect(screen.queryByText('CNY 10000')).not.toBeInTheDocument();
  });

});
