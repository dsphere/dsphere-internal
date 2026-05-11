import { jest } from '@jest/globals';

const mockExpenseReportService = {
  getReports: jest.fn(),
  createReport: jest.fn(),
  updateReport: jest.fn(),
  withdrawReport: jest.fn(),
  submitReport: jest.fn(),
  approveReport: jest.fn(),
  rejectReport: jest.fn(),
  getReportInvoices: jest.fn(),
  getReportApprovalActors: jest.fn(),
  getReportBankAccount: jest.fn(),
};

jest.unstable_mockModule('../../modules/expense_reports/expenseReport.service.js', () => mockExpenseReportService);

const expenseReportHandlers = await import('./expenseReportsHandlers.js');

describe('expenseReportsHandlers', () => {
  const baseCtx = {
    tenantId: 'tenant-a',
    userId: '7',
    userName: 'Tester',
    pageAccess: ['API_EXPENSE_CLAIM_READ', 'API_EXPENSE_CLAIM_EDIT'],
    userRoles: ['Accountant'],
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('expense_reports_list_reports calls service with scoped args', async () => {
    mockExpenseReportService.getReports.mockResolvedValueOnce({ data: [], pagination: { total: 0 } });
    const result = await expenseReportHandlers.expense_reports_list_reports({ page: 2, tab: 'my' }, baseCtx);
    expect(mockExpenseReportService.getReports).toHaveBeenCalledWith(
      7,
      ['Accountant'],
      expect.objectContaining({ page: 2, tab: 'my' }),
      'tenant-a'
    );
    expect(result.data).toBeTruthy();
  });

  test('expense_reports_update_report validates reportId', async () => {
    await expect(
      expenseReportHandlers.expense_reports_update_report({ reportId: 'abc' }, baseCtx)
    ).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
  });

  test('expense_reports_create_report passes payload to service', async () => {
    mockExpenseReportService.createReport.mockResolvedValueOnce({ id: '11' });
    await expenseReportHandlers.expense_reports_create_report(
      { title: 'Trip', description: 'Travel', claimIds: [1], invoiceIds: [2] },
      baseCtx
    );
    expect(mockExpenseReportService.createReport).toHaveBeenCalledWith(
      7,
      'Tester',
      expect.objectContaining({ title: 'Trip', claimIds: [1], invoiceIds: [2] }),
      'tenant-a'
    );
  });

  test('expense_reports_approve_report passes actor roles and scope override', async () => {
    mockExpenseReportService.approveReport.mockResolvedValueOnce({ message: 'ok' });
    await expenseReportHandlers.expense_reports_approve_report({ reportId: 22 }, baseCtx);
    expect(mockExpenseReportService.approveReport).toHaveBeenCalledWith(
      22,
      7,
      ['Accountant'],
      'Tester',
      true,
      'tenant-a'
    );
  });

  test('expense_reports_generate_report_pdf returns direct download endpoint', async () => {
    const result = await expenseReportHandlers.expense_reports_generate_report_pdf({ reportId: 55 }, baseCtx);
    expect(result.data.path).toBe('/api/expense-reports/55/pdf');
  });
});
