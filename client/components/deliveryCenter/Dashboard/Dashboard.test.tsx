import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

// Mock services/api first to break the import chain
jest.mock('@/services/api', () => ({
  api: {
    request: jest.fn(),
  }
}));

import DashboardView from './DashboardView';
import { deliveryCenterApi } from '../api/deliveryCenterApi';
import { useNotification } from '../../../contexts/useNotification';
import { useDeliveryCenter } from '../DeliveryCenterContext';
import { useLanguage } from '../../../contexts/useLanguage';
import StatusCard from './StatusCard';

// Mock dependencies
jest.mock('../api/deliveryCenterApi');
jest.mock('../../../contexts/useNotification');
jest.mock('../../../contexts/useLanguage');
jest.mock('../DeliveryCenterContext');
jest.mock('./StatusCard', () => ({
  __esModule: true,
  default: ({ title, value, type }: any) => (
    <div data-testid="status-card" data-title={title} data-value={value} data-type={type}>
      <span>{title}: {value}</span>
    </div>
  )
}));
jest.mock('./TodoList', () => ({
  __esModule: true,
  default: ({ items }: any) => (
    <div data-testid="todo-list">
      <span data-testid="todo-count">{items.length}</span>
      {items.map((item: any) => (
        <div key={item.id} data-testid={`todo-item-${item.id}`}>
          {item.title}
        </div>
      ))}
    </div>
  )
}));
jest.mock('lucide-react', () => ({
  RefreshCw: ({ className, size }: any) => (
    <div data-testid="refresh-icon" className={className} data-size={size} />
  )
}));

describe('DashboardView', () => {
  const mockStats = {
    poc_in_progress: 5,
    delivering: 10,
    pending_count: 3,
    completed: 25,
    maintenance: 2,
    license_expiring: 8
  };

  const mockPendingItems = {
    pendingChecklists: [
      { id: 1, title: 'Checklist 1', projects: { company_name: 'Company A' } },
      { id: 2, title: 'Checklist 2', projects: { company_name: 'Company B' } }
    ],
    expiringLicenses: [
      { id: 101, contract_no: 'CON-001', customer_name: 'Customer X', valid_until: '2024-06-15' },
      { id: 102, contract_no: 'CON-002', customer_name: 'Customer Y', valid_until: '2024-07-20' }
    ]
  };

  const mockShowNotification = jest.fn();
  const mockT = (key: string) => key;

  beforeEach(() => {
    jest.clearAllMocks();
    (useLanguage as jest.Mock).mockReturnValue({ t: mockT });
    (useNotification as jest.Mock).mockReturnValue({ showNotification: mockShowNotification });
    (useDeliveryCenter as jest.Mock).mockReturnValue({ selectedProductLineId: 'pl-123' });
    (deliveryCenterApi.getDashboard as jest.Mock).mockResolvedValue(mockStats);
    (deliveryCenterApi.getPendingItems as jest.Mock).mockResolvedValue(mockPendingItems);
    (deliveryCenterApi.syncStats as jest.Mock).mockResolvedValue({ success: true });
  });

  it('renders loading state initially', () => {
    (deliveryCenterApi.getDashboard as jest.Mock).mockImplementation(
      () => new Promise(() => {}) // Never resolves
    );
    (deliveryCenterApi.getPendingItems as jest.Mock).mockImplementation(
      () => new Promise(() => {}) // Never resolves
    );

    render(<DashboardView />);

    expect(screen.getByText('deliveryCenter.loading')).toBeInTheDocument();
  });

  it('renders dashboard with stats and pending items', async () => {
    render(<DashboardView />);

    await waitFor(() => {
      expect(screen.getByText('deliveryCenter.dashboard.title')).toBeInTheDocument();
    });

    // Check stats cards are rendered
    const cards = screen.getAllByTestId('status-card');
    expect(cards.length).toBe(6); // 6 status cards

    // Check todo list is rendered
    expect(screen.getByTestId('todo-list')).toBeInTheDocument();
  });

  it('renders correct stat values', async () => {
    render(<DashboardView />);

    await waitFor(() => {
      expect(screen.getAllByTestId('status-card').length).toBe(6);
    });

    // Check specific stat values
    const cards = screen.getAllByTestId('status-card');
    const cardMap = cards.map(c => ({
      title: c.getAttribute('data-title'),
      value: parseInt(c.getAttribute('data-value') || '0', 10)
    }));

    expect(cardMap.find(c => c.title === 'deliveryCenter.dashboard.pocInProgress')?.value).toBe(5);
    expect(cardMap.find(c => c.title === 'deliveryCenter.dashboard.delivering')?.value).toBe(10);
    expect(cardMap.find(c => c.title === 'deliveryCenter.dashboard.pending')?.value).toBe(3);
    expect(cardMap.find(c => c.title === 'deliveryCenter.dashboard.completed')?.value).toBe(25);
    expect(cardMap.find(c => c.title === 'deliveryCenter.dashboard.maintenance')?.value).toBe(2);
    expect(cardMap.find(c => c.title === 'deliveryCenter.dashboard.licenseExpiring')?.value).toBe(8);
  });

  it('handles sync button click', async () => {
    render(<DashboardView />);

    await waitFor(() => {
      expect(screen.getAllByTestId('status-card').length).toBe(6);
    });

    const syncButton = screen.getByRole('button', { name: 'common.refresh' });
    fireEvent.click(syncButton);

    await waitFor(() => {
      expect(deliveryCenterApi.syncStats).toHaveBeenCalledWith('pl-123');
    });

    expect(mockShowNotification).toHaveBeenCalledWith('deliveryCenter.dashboard.syncSuccess', 'success');
  });

  it('disables sync button while syncing', async () => {
    (deliveryCenterApi.syncStats as jest.Mock).mockImplementation(
      () => new Promise(resolve => setTimeout(resolve, 100))
    );

    render(<DashboardView />);

    await waitFor(() => {
      expect(screen.getAllByTestId('status-card').length).toBe(6);
    });

    const syncButton = screen.getByRole('button', { name: 'common.refresh' });
    fireEvent.click(syncButton);

    // Button should be disabled during sync
    expect(screen.getByRole('button', { name: 'common.saving' })).toBeDisabled();
  });

  it('handles API error on loadData', async () => {
    (deliveryCenterApi.getDashboard as jest.Mock).mockRejectedValue(new Error('API Error'));
    (deliveryCenterApi.getPendingItems as jest.Mock).mockResolvedValue({ pendingChecklists: [], expiringLicenses: [] });

    render(<DashboardView />);

    await waitFor(() => {
      expect(screen.getByText('deliveryCenter.dashboard.title')).toBeInTheDocument();
    });

    expect(mockShowNotification).toHaveBeenCalledWith('deliveryCenter.loadFailed', 'error');
  });

  it('handles API error on sync', async () => {
    (deliveryCenterApi.syncStats as jest.Mock).mockRejectedValue(new Error('Sync Error'));

    render(<DashboardView />);

    await waitFor(() => {
      expect(screen.getAllByTestId('status-card').length).toBe(6);
    });

    const syncButton = screen.getByRole('button', { name: 'common.refresh' });
    fireEvent.click(syncButton);

    await waitFor(() => {
      expect(mockShowNotification).toHaveBeenCalledWith('deliveryCenter.loadFailed', 'error');
    });
  });

  it('handles null stats from API', async () => {
    (deliveryCenterApi.getDashboard as jest.Mock).mockResolvedValue(null);

    render(<DashboardView />);

    await waitFor(() => {
      expect(screen.getAllByTestId('status-card').length).toBe(6);
    });

    // Should render with default 0 values
    const cards = screen.getAllByTestId('status-card');
    const cardMap = cards.map(c => ({
      title: c.getAttribute('data-title'),
      value: parseInt(c.getAttribute('data-value') || '0', 10)
    }));

    expect(cardMap.find(c => c.title === 'deliveryCenter.dashboard.pocInProgress')?.value).toBe(0);
  });

  it('handles empty pending items', async () => {
    (deliveryCenterApi.getPendingItems as jest.Mock).mockResolvedValue({});

    render(<DashboardView />);

    await waitFor(() => {
      expect(screen.getByTestId('todo-list')).toBeInTheDocument();
    });

    expect(screen.getByTestId('todo-count')).toHaveTextContent('0');
  });

  it('handles null pending items', async () => {
    (deliveryCenterApi.getPendingItems as jest.Mock).mockResolvedValue(null);

    render(<DashboardView />);

    await waitFor(() => {
      expect(screen.getByTestId('todo-list')).toBeInTheDocument();
    });

    expect(screen.getByTestId('todo-count')).toHaveTextContent('0');
  });

  it('renders refresh icon with animation class when syncing', async () => {
    (deliveryCenterApi.syncStats as jest.Mock).mockImplementation(
      () => new Promise(resolve => setTimeout(resolve, 100))
    );

    render(<DashboardView />);

    await waitFor(() => {
      expect(screen.getAllByTestId('status-card').length).toBe(6);
    });

    const syncButton = screen.getByRole('button', { name: 'common.refresh' });
    fireEvent.click(syncButton);

    // Check for animate-spin class on the refresh icon
    const refreshIcon = screen.getByTestId('refresh-icon');
    expect(refreshIcon.className).toContain('animate-spin');
  });

  it('limits pending items to first 10', async () => {
    const manyItems = {
      pendingChecklists: Array.from({ length: 15 }, (_, i) => ({
        id: i + 1,
        title: `Checklist ${i + 1}`,
        projects: { company_name: `Company ${i + 1}` }
      })),
      expiringLicenses: []
    };
    (deliveryCenterApi.getPendingItems as jest.Mock).mockResolvedValue(manyItems);

    render(<DashboardView />);

    await waitFor(() => {
      expect(screen.getByTestId('todo-list')).toBeInTheDocument();
    });

    // Should only show 10 items (first 10 from slice)
    expect(screen.getByTestId('todo-count')).toHaveTextContent('10');
  });
});
