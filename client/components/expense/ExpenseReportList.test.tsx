import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ExpenseReportList from './ExpenseReportList';
import { MemoryRouter } from 'react-router-dom';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { useAuth } from '../../contexts/useAuth';

// Mock dependencies
jest.mock('../../services/api');
jest.mock('../../contexts/useLanguage');
jest.mock('../../contexts/useNotification');
jest.mock('../../contexts/useAuth');
jest.mock('../../utils/formatters', () => ({
  formatCurrency: (val: number) => `$${val}`,
  formatDate: (val: string) => val,
}));
jest.mock('./ExpenseReportDrawer', () => ({
  __esModule: true,
  default: () => <div data-testid="expense-report-drawer" />,
}));
jest.mock('lucide-react', () => ({
  Search: () => <div data-testid="search-icon" />,
  FileText: () => <div data-testid="file-text-icon" />,
  Loader2: () => <div data-testid="loader-icon" />,
  Calendar: () => <div data-testid="calendar-icon" />,
  User: () => <div data-testid="user-icon" />,
  DollarSign: () => <div data-testid="dollar-icon" />,
  CheckCircle2: () => <div data-testid="check-icon" />,
  Clock: () => <div data-testid="clock-icon" />,
  XCircle: () => <div data-testid="x-icon" />,
  AlertCircle: () => <div data-testid="alert-icon" />,
  FileStack: () => <div data-testid="file-stack-icon" />,
  Download: () => <div data-testid="download-icon" />,
}));

describe('ExpenseReportList', () => {
  const mockReports = [
    { id: '1', userId: 'u1', title: 'Report A', description: 'Desc A', status: 'Approved', totalAmount: 100, userName: 'User A', createdAt: '2023-01-01' },
    { id: '2', userId: 'u2', title: 'Report B', description: 'Desc B', status: 'Submitted', totalAmount: 200, userName: 'User B', createdAt: '2023-01-02' },
  ];

  beforeEach(() => {
    (useLanguage as jest.Mock).mockReturnValue({ t: (key: string) => key, language: 'en' });
    (useNotification as jest.Mock).mockReturnValue({ showNotification: jest.fn() });
    (useAuth as jest.Mock).mockReturnValue({ user: { id: 'u1', role: 'Admin' } });
    (api.getExpenseReports as jest.Mock).mockResolvedValue({
      data: [mockReports[0]],
      pagination: {
        page: 1,
        totalPages: 1,
        total: 1,
        pageSize: 20,
      },
      counts: {
        my: 1,
        approval: 0,
      },
    });
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('renders correctly and fetches data', async () => {
    render(
      <MemoryRouter initialEntries={['/expense/reports']}>
        <ExpenseReportList />
      </MemoryRouter>
    );
    
    expect(screen.getByText('expense.reports.title')).toBeInTheDocument();
    expect(await screen.findByText('Report A')).toBeInTheDocument();
    expect(screen.queryByText('Report B')).not.toBeInTheDocument();
    expect(api.getExpenseReports).toHaveBeenCalled();
  });

  it('filters reports based on search term', async () => {
    render(
      <MemoryRouter initialEntries={['/expense/reports']}>
        <ExpenseReportList />
      </MemoryRouter>
    );
    
    await screen.findByText('Report A');
    
    const searchInput = screen.getByPlaceholderText('expense.reports.search');
    fireEvent.change(searchInput, { target: { value: 'Report A' } });
    
    expect(screen.getByText('Report A')).toBeInTheDocument();
    expect(screen.queryByText('Report B')).not.toBeInTheDocument();
  });
});
