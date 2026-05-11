import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ProjectLicenseTab from '../SalesProject/ProjectLicenseTab';

jest.mock('../api/deliveryCenterApi', () => ({
  deliveryCenterApi: {
    getLicenses: jest.fn(),
  },
}));

jest.mock('../DeliveryCenterContext', () => ({
  useDeliveryCenter: () => ({
    selectedProductLineId: 'pl-1',
  }),
}));

jest.mock('../../../contexts/useLanguage', () => ({
  useLanguage: () => ({ t: (key: string) => key }),
}));

jest.mock('../../uicontrols/StatusBadge', () => ({
  __esModule: true,
  default: ({ status }: any) => <span data-testid="status-badge">{status}</span>,
}));

import { deliveryCenterApi } from '../api/deliveryCenterApi';

const mockGetLicenses = deliveryCenterApi.getLicenses as jest.MockedFunction<typeof deliveryCenterApi.getLicenses>;

describe('ProjectLicenseTab', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should show loading state initially', async () => {
    mockGetLicenses.mockReturnValue(new Promise(() => {}));
    render(<ProjectLicenseTab projectId={1} />);

    expect(screen.getByText('deliveryCenter.loading')).toBeInTheDocument();
  });

  it('should load and display licenses', async () => {
    const futureDate = new Date();
    futureDate.setFullYear(futureDate.getFullYear() + 1);
    const futureStr = futureDate.toISOString().split('T')[0];

    const pastDate = new Date();
    pastDate.setFullYear(pastDate.getFullYear() - 1);
    const pastStr = pastDate.toISOString().split('T')[0];

    mockGetLicenses.mockResolvedValue([
      {
        id: 1,
        contractNo: 'CN-001',
        customerName: 'Test Corp',
        validFrom: pastStr,
        validUntil: futureStr,
        maxUsers: 100,
      },
    ]);

    render(<ProjectLicenseTab projectId={1} />);

    await waitFor(() => {
      expect(screen.getByText('CN-001')).toBeInTheDocument();
    });
    expect(screen.getByText('Test Corp')).toBeInTheDocument();
    expect(screen.getByText('100')).toBeInTheDocument();
  });

  it('should show empty state when no licenses', async () => {
    mockGetLicenses.mockResolvedValue([]);

    render(<ProjectLicenseTab projectId={1} />);

    await waitFor(() => {
      expect(screen.getByText('deliveryCenter.projectLicense.noLicenses')).toBeInTheDocument();
    });
  });

  it('should compute Active status for valid license', async () => {
    const pastDate = new Date();
    pastDate.setFullYear(pastDate.getFullYear() - 1);
    const futureDate = new Date();
    futureDate.setFullYear(futureDate.getFullYear() + 1);

    mockGetLicenses.mockResolvedValue([
      {
        id: 1,
        contractNo: 'CN-ACTIVE',
        validFrom: pastDate.toISOString().split('T')[0],
        validUntil: futureDate.toISOString().split('T')[0],
      },
    ]);

    render(<ProjectLicenseTab projectId={1} />);

    await waitFor(() => {
      const badge = screen.getByTestId('status-badge');
      expect(badge).toHaveTextContent('Completed');
    });
  });

  it('should compute Expired status for past license', async () => {
    const pastStart = new Date();
    pastStart.setFullYear(pastStart.getFullYear() - 2);
    const pastEnd = new Date();
    pastEnd.setFullYear(pastEnd.getFullYear() - 1);

    mockGetLicenses.mockResolvedValue([
      {
        id: 1,
        contractNo: 'CN-EXPIRED',
        validFrom: pastStart.toISOString().split('T')[0],
        validUntil: pastEnd.toISOString().split('T')[0],
      },
    ]);

    render(<ProjectLicenseTab projectId={1} />);

    await waitFor(() => {
      const badge = screen.getByTestId('status-badge');
      expect(badge).toHaveTextContent('Canceled');
    });
  });

  it('should compute Pending status for future license', async () => {
    const futureStart = new Date();
    futureStart.setFullYear(futureStart.getFullYear() + 1);
    const futureEnd = new Date();
    futureEnd.setFullYear(futureEnd.getFullYear() + 2);

    mockGetLicenses.mockResolvedValue([
      {
        id: 1,
        contractNo: 'CN-PENDING',
        validFrom: futureStart.toISOString().split('T')[0],
        validUntil: futureEnd.toISOString().split('T')[0],
      },
    ]);

    render(<ProjectLicenseTab projectId={1} />);

    await waitFor(() => {
      const badge = screen.getByTestId('status-badge');
      expect(badge).toHaveTextContent('NotStarted');
    });
  });

  it('should compute Expiring status for license expiring within 30 days', async () => {
    const pastStart = new Date();
    pastStart.setFullYear(pastStart.getFullYear() - 1);
    const nearEnd = new Date();
    nearEnd.setDate(nearEnd.getDate() + 15);

    mockGetLicenses.mockResolvedValue([
      {
        id: 1,
        contractNo: 'CN-EXPIRING',
        validFrom: pastStart.toISOString().split('T')[0],
        validUntil: nearEnd.toISOString().split('T')[0],
      },
    ]);

    render(<ProjectLicenseTab projectId={1} />);

    await waitFor(() => {
      const badge = screen.getByTestId('status-badge');
      expect(badge).toHaveTextContent('InProgress');
    });
  });

  it('should handle snake_case field names', async () => {
    const pastDate = new Date();
    pastDate.setFullYear(pastDate.getFullYear() - 1);
    const futureDate = new Date();
    futureDate.setFullYear(futureDate.getFullYear() + 1);

    mockGetLicenses.mockResolvedValue([
      {
        id: 2,
        contract_no: 'CN-SNAKE',
        customer_name: 'Snake Corp',
        valid_from: pastDate.toISOString().split('T')[0],
        valid_until: futureDate.toISOString().split('T')[0],
        max_users: 50,
      },
    ]);

    render(<ProjectLicenseTab projectId={1} />);

    await waitFor(() => {
      expect(screen.getByText('CN-SNAKE')).toBeInTheDocument();
    });
    expect(screen.getByText('Snake Corp')).toBeInTheDocument();
    expect(screen.getByText('50')).toBeInTheDocument();
  });

  it('should handle missing dates as Expired', async () => {
    mockGetLicenses.mockResolvedValue([
      { id: 3, contractNo: 'CN-NODATE' },
    ]);

    render(<ProjectLicenseTab projectId={1} />);

    await waitFor(() => {
      const badge = screen.getByTestId('status-badge');
      expect(badge).toHaveTextContent('Canceled');
    });
  });

  it('should handle load error gracefully', async () => {
    mockGetLicenses.mockRejectedValue(new Error('Network error'));

    render(<ProjectLicenseTab projectId={1} />);

    await waitFor(() => {
      expect(screen.getByText('deliveryCenter.projectLicense.noLicenses')).toBeInTheDocument();
    });
  });

  it('should display License #id when no contract number', async () => {
    const pastDate = new Date();
    pastDate.setFullYear(pastDate.getFullYear() - 1);
    const futureDate = new Date();
    futureDate.setFullYear(futureDate.getFullYear() + 1);

    mockGetLicenses.mockResolvedValue([
      {
        id: 42,
        validFrom: pastDate.toISOString().split('T')[0],
        validUntil: futureDate.toISOString().split('T')[0],
      },
    ]);

    render(<ProjectLicenseTab projectId={1} />);

    await waitFor(() => {
      expect(screen.getByText('License #42')).toBeInTheDocument();
    });
  });
});
