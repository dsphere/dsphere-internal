
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import DeploymentHistoryList from './DeploymentHistoryList';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { api } from '../../services/api';
import { useNavigate } from 'react-router-dom';

// Mock dependencies
jest.mock('../../contexts/useLanguage');
jest.mock('../../contexts/useNotification');
jest.mock('../../services/api');
jest.mock('react-router-dom', () => ({
  useNavigate: jest.fn(),
}));

jest.mock('./DeploymentHistoryDrawer', () => ({
  __esModule: true,
  default: () => <div data-testid="deployment-history-drawer" />,
}));

jest.mock('./DeploymentResourcesTab', () => ({
  __esModule: true,
  default: ({ activeTab, onTabChange }: any) => (
    <div data-testid="deployment-resources-tab">
      <button onClick={() => onTabChange('HISTORY')}>Back to History</button>
    </div>
  ),
}));

jest.mock('../uicontrols/ConfirmDialog', () => ({
  __esModule: true,
  default: () => <div data-testid="confirm-dialog" />,
}));

jest.mock('../uicontrols/StatusBadge', () => ({
  __esModule: true,
  default: () => <div data-testid="status-badge" />,
}));

jest.mock('xlsx', () => ({
  utils: {
    book_new: jest.fn(),
    aoa_to_sheet: jest.fn(),
    book_append_sheet: jest.fn(),
  },
  writeFile: jest.fn(),
}));

describe('DeploymentHistoryList Capacity Assessment', () => {
  const mockCustomers = [{ id: 'c1', companyName: 'Customer A' }];
  const mockMembers = [{ id: 'm1', name: 'Member 1' }];
  const mockProductLines = [{ id: 'pl1', name: 'Product Line 1' }];

  beforeEach(() => {
    (useLanguage as jest.Mock).mockReturnValue({ t: (key: string) => key });
    (useNotification as jest.Mock).mockReturnValue({ showNotification: jest.fn(), showApiError: jest.fn() });
    (useNavigate as jest.Mock).mockReturnValue(jest.fn());
    (api.getDeploymentHistories as jest.Mock).mockResolvedValue([]);
    (api.getDeploymentResources as jest.Mock).mockResolvedValue([]);
    (api.getProjects as jest.Mock).mockResolvedValue([]);
  });

  it('renders capacity tab and switches to it', async () => {
    render(
      <DeploymentHistoryList
        customers={mockCustomers}
        members={mockMembers}
        productLines={mockProductLines}
      />
    );

    await waitFor(() => expect(api.getDeploymentHistories).toHaveBeenCalled());

    const capacityTab = screen.getByText('project.deployment.capacity.tab');
    fireEvent.click(capacityTab);

    expect(screen.getByText('project.deployment.capacity.intro.title')).toBeInTheDocument();
    expect(screen.getByText('project.deployment.capacity.column.role')).toBeInTheDocument();
    // Expect Count column header
    expect(screen.getByText('project.deployment.capacity.column.count')).toBeInTheDocument();
  });

  it('uses manual estimated cores and final config fields (no client-side engine math)', async () => {
    render(
      <DeploymentHistoryList
        customers={mockCustomers}
        members={mockMembers}
        productLines={mockProductLines}
      />
    );

    await waitFor(() => expect(api.getDeploymentHistories).toHaveBeenCalled());
    fireEvent.click(screen.getByText('project.deployment.capacity.tab'));

    const estimatedInputs = screen.getAllByLabelText('project.deployment.capacity.column.estimatedCores');
    const finalInputs = screen.getAllByLabelText('project.deployment.capacity.column.finalConfig');

    fireEvent.change(estimatedInputs[0], { target: { value: '12.5' } });
    fireEvent.change(finalInputs[0], { target: { value: 'CPU 8 cores, 32 GB' } });

    expect(estimatedInputs[0]).toHaveValue('12.5');
    expect(finalInputs[0]).toHaveValue('CPU 8 cores, 32 GB');
  });

  it('updates count column', async () => {
    render(
        <DeploymentHistoryList
          customers={mockCustomers}
          members={mockMembers}
          productLines={mockProductLines}
        />
      );
  
      await waitFor(() => expect(api.getDeploymentHistories).toHaveBeenCalled());
      fireEvent.click(screen.getByText('project.deployment.capacity.tab'));

      const inputs = screen.getAllByRole('spinbutton');
      const countInput = inputs[3]; // Assuming 4th number input is count

      fireEvent.change(countInput, { target: { value: '5' } });
      
      expect(countInput).toHaveValue(5);
  });
});
