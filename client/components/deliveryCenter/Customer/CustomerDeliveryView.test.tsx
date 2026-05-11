import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import '@testing-library/jest-dom';
import CustomerDeliveryView from './CustomerDeliveryView';
import { deliveryCenterApi } from '../api/deliveryCenterApi';

// Mock API
jest.mock('@/services/api', () => ({
  api: {
    getCustomerById: jest.fn(),
    getProjectsByCustomer: jest.fn(),
  },
}));

jest.mock('../api/deliveryCenterApi', () => ({
  deliveryCenterApi: {
    getProjectList: jest.fn(),
  },
}));

// Mock contexts
jest.mock('../../../contexts/useLanguage', () => ({
  useLanguage: () => ({ t: (key: string) => key }),
}));

jest.mock('../DeliveryCenterContext', () => ({
  useDeliveryCenter: () => ({ selectedProductLineId: null }),
}));

// Mock react-router-dom
const mockNavigate = jest.fn();
jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useParams: jest.fn(),
  useNavigate: () => mockNavigate,
  useSearchParams: jest.fn(),
}));

// Mock StandardCardList
jest.mock('../../uicontrols/StandardCardList', () => ({
  __esModule: true,
  default: ({ title, children }: any) => (
    <div data-testid="standard-card-list">
      <div data-testid="card-list-title">{title}</div>
      <div data-testid="card-list-content">{children}</div>
    </div>
  ),
}));

// Mock lucide-react icons
jest.mock('lucide-react', () => ({
  Building2: () => <span data-testid="icon-building">Building</span>,
  RefreshCw: () => <span data-testid="icon-refresh">Refresh</span>,
  Eye: () => <span data-testid="icon-eye">Eye</span>,
  Loader2: () => <span data-testid="icon-loader">Loader</span>,
}));

const mockApi = require('@/services/api').api as jest.Mocked<typeof api>;
const mockDeliveryCenterApi = require('../api/deliveryCenterApi').deliveryCenterApi as jest.Mocked<typeof deliveryCenterApi>;

describe('CustomerDeliveryView', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  const waitForDataLoad = async () => {
    await waitFor(() => {
      const called = mockApi.getCustomerById.mock.calls.length > 0 ||
                     mockDeliveryCenterApi.getProjectList.mock.calls.length > 0;
      expect(called).toBe(true);
    });
  };

  describe('without customerId (project list mode)', () => {
    it('renders loading state initially', async () => {
      mockDeliveryCenterApi.getProjectList.mockImplementation(
        () => new Promise((resolve) => setTimeout(() => resolve([]), 100))
      );
      require('react-router-dom').useParams.mockReturnValue({ customerId: undefined });
      require('react-router-dom').useSearchParams.mockReturnValue([new URLSearchParams()]);

      render(<CustomerDeliveryView />);

      expect(screen.getByTestId('icon-loader')).toBeInTheDocument();
    });

    it('loads projects via getProjectList when no customerId', async () => {
      mockDeliveryCenterApi.getProjectList.mockResolvedValue([
        {
          id: 1,
          name: 'Test Project',
          current_stage: 'poc',
          deployment_mode: 'cloud',
          customer_name: 'Test Customer',
        },
      ]);
      require('react-router-dom').useParams.mockReturnValue({ customerId: undefined });
      require('react-router-dom').useSearchParams.mockReturnValue([new URLSearchParams()]);

      render(<CustomerDeliveryView />);
      await waitForDataLoad();

      expect(mockDeliveryCenterApi.getProjectList).toHaveBeenCalledWith(null);
      await screen.findByText('Test Project');
    });

    it('renders table with customer column when no customerId', async () => {
      mockDeliveryCenterApi.getProjectList.mockResolvedValue([
        {
          id: 1,
          name: 'Project A',
          current_stage: 'prod',
          deployment_mode: 'hybrid',
          customer_name: 'Customer A',
        },
      ]);
      require('react-router-dom').useParams.mockReturnValue({ customerId: undefined });
      require('react-router-dom').useSearchParams.mockReturnValue([new URLSearchParams()]);

      render(<CustomerDeliveryView />);
      await waitForDataLoad();

      await screen.findByText('Customer A');
      expect(screen.getByText('Project A')).toBeInTheDocument();
    });

    it('renders empty state when no projects', async () => {
      mockDeliveryCenterApi.getProjectList.mockResolvedValue([]);
      require('react-router-dom').useParams.mockReturnValue({ customerId: undefined });
      require('react-router-dom').useSearchParams.mockReturnValue([new URLSearchParams()]);

      render(<CustomerDeliveryView />);
      await waitForDataLoad();

      await screen.findByText(/noProjectData/);
    });

    it('handles API error gracefully when loading projects', async () => {
      mockDeliveryCenterApi.getProjectList.mockRejectedValue(new Error('API Error'));
      require('react-router-dom').useParams.mockReturnValue({ customerId: undefined });
      require('react-router-dom').useSearchParams.mockReturnValue([new URLSearchParams()]);

      render(<CustomerDeliveryView />);
      await waitForDataLoad();

      await screen.findByText(/noProjectData/);
    });
  });

  describe('with customerId', () => {
    it('loads customer and projects data via API', async () => {
      mockApi.getCustomerById.mockResolvedValue({
        id: '123',
        companyName: 'Test Company',
        shortName: 'TC',
      });
      mockApi.getProjectsByCustomer.mockResolvedValue([
        {
          id: 1,
          name: 'Customer Project',
          current_stage: 'pre_prod',
          deployment_mode: 'on-prem',
        },
      ]);
      require('react-router-dom').useParams.mockReturnValue({ customerId: '123' });
      require('react-router-dom').useSearchParams.mockReturnValue([new URLSearchParams()]);

      render(<CustomerDeliveryView />);
      await waitForDataLoad();

      expect(mockApi.getCustomerById).toHaveBeenCalledWith('123');
      expect(mockApi.getProjectsByCustomer).toHaveBeenCalledWith('123');
      await screen.findByText('Customer Project');
    });

    it('hides customer column when customerId is present', async () => {
      mockApi.getCustomerById.mockResolvedValue({
        id: '123',
        companyName: 'Test Company',
      });
      mockApi.getProjectsByCustomer.mockResolvedValue([
        {
          id: 1,
          name: 'Project',
          current_stage: 'poc',
          deployment_mode: 'cloud',
        },
      ]);
      require('react-router-dom').useParams.mockReturnValue({ customerId: '123' });
      require('react-router-dom').useSearchParams.mockReturnValue([new URLSearchParams()]);

      render(<CustomerDeliveryView />);
      await waitForDataLoad();

      // Customer column should not be present
      expect(screen.queryByText('Test Company')).not.toBeInTheDocument();
    });

    it('handles API errors gracefully', async () => {
      mockApi.getCustomerById.mockRejectedValue(new Error('Customer API Error'));
      mockApi.getProjectsByCustomer.mockResolvedValue([]);
      require('react-router-dom').useParams.mockReturnValue({ customerId: '123' });
      require('react-router-dom').useSearchParams.mockReturnValue([new URLSearchParams()]);

      render(<CustomerDeliveryView />);
      await waitForDataLoad();

      await screen.findByText(/noProjectData/);
    });

    it('handles partial API errors (customer fails, projects succeed)', async () => {
      mockApi.getCustomerById.mockRejectedValue(new Error('Customer API Error'));
      mockApi.getProjectsByCustomer.mockResolvedValue([
        {
          id: 1,
          name: 'Project X',
          current_stage: 'prod',
          deployment_mode: 'cloud',
        },
      ]);
      require('react-router-dom').useParams.mockReturnValue({ customerId: '123' });
      require('react-router-dom').useSearchParams.mockReturnValue([new URLSearchParams()]);

      render(<CustomerDeliveryView />);
      await waitForDataLoad();

      await screen.findByText('Project X');
    });
  });

  describe('refresh functionality', () => {
    it('refreshes data when refresh button is clicked', async () => {
      mockDeliveryCenterApi.getProjectList
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([
          {
            id: 1,
            name: 'Refreshed Project',
            current_stage: 'prod',
            deployment_mode: 'cloud',
          },
        ]);
      require('react-router-dom').useParams.mockReturnValue({ customerId: undefined });
      require('react-router-dom').useSearchParams.mockReturnValue([new URLSearchParams()]);

      render(<CustomerDeliveryView />);
      await waitForDataLoad();

      // First load shows empty
      await screen.findByText(/noProjectData/);

      // Click refresh
      const refreshButton = screen.getByTestId('icon-refresh').closest('button');
      fireEvent.click(refreshButton!);

      // After refresh, should show new data
      await waitFor(() => {
        expect(screen.getByText('Refreshed Project')).toBeInTheDocument();
      });
    });

    it('disables refresh button while loading', async () => {
      mockDeliveryCenterApi.getProjectList.mockImplementation(
        () => new Promise((resolve) => setTimeout(() => resolve([]), 200))
      );
      require('react-router-dom').useParams.mockReturnValue({ customerId: undefined });
      require('react-router-dom').useSearchParams.mockReturnValue([new URLSearchParams()]);

      render(<CustomerDeliveryView />);

      const refreshButton = screen.getByTestId('icon-refresh').closest('button');
      expect(refreshButton).toBeDisabled();
    });
  });

  describe('navigation', () => {
    it('navigates to project detail when row is clicked', async () => {
      const projectsData = [
        {
          id: 42,
          name: 'Clickable Project',
          current_stage: 'poc',
          deployment_mode: 'cloud',
        },
      ];
      mockDeliveryCenterApi.getProjectList.mockResolvedValue(projectsData);
      require('react-router-dom').useParams.mockReturnValue({ customerId: undefined });
      require('react-router-dom').useSearchParams.mockReturnValue([new URLSearchParams()]);

      render(<CustomerDeliveryView />);
      await waitForDataLoad();

      // Wait for projects to render
      await waitFor(() => {
        expect(screen.queryByText('Clickable Project')).toBeInTheDocument();
      });

      // The project name is in a td, its parent is tr
      const projectText = screen.getByText('Clickable Project');
      const tdElement = projectText.closest('td');
      const trElement = tdElement?.closest('tr');

      if (trElement) {
        fireEvent.click(trElement);
      }

      expect(mockNavigate).toHaveBeenCalledWith(
        '/delivery-center/projects/42?tab=delivery-process'
      );
    });

    it('navigates with productLineId when present', async () => {
      const projectsData = [
        {
          id: 99,
          name: 'Product Line Project',
          current_stage: 'prod',
          deployment_mode: 'cloud',
        },
      ];
      mockDeliveryCenterApi.getProjectList.mockResolvedValue(projectsData);
      require('react-router-dom').useParams.mockReturnValue({ customerId: undefined });
      require('react-router-dom').useSearchParams.mockReturnValue([new URLSearchParams('productLineId=PL001')]);

      render(<CustomerDeliveryView />);
      await waitForDataLoad();

      // Wait for projects to render
      await waitFor(() => {
        expect(screen.queryByText('Product Line Project')).toBeInTheDocument();
      });

      // The project name is in a td, its parent is tr
      const projectText = screen.getByText('Product Line Project');
      const tdElement = projectText.closest('td');
      const trElement = tdElement?.closest('tr');

      if (trElement) {
        fireEvent.click(trElement);
      }

      expect(mockNavigate).toHaveBeenCalledWith(
        '/delivery-center/projects/99?productLineId=PL001&tab=delivery-process'
      );
    });

    it('navigates to detail when view button is clicked', async () => {
      mockDeliveryCenterApi.getProjectList.mockResolvedValue([
        {
          id: 77,
          name: 'View Button Project',
          current_stage: 'pre_prod',
          deployment_mode: 'hybrid',
        },
      ]);
      require('react-router-dom').useParams.mockReturnValue({ customerId: undefined });
      require('react-router-dom').useSearchParams.mockReturnValue([new URLSearchParams()]);

      render(<CustomerDeliveryView />);
      await waitForDataLoad();

      // Wait for project to render
      await waitFor(() => {
        expect(screen.queryByText('View Button Project')).toBeInTheDocument();
      });

      // Find the view button - it's in the DOM but has opacity-0
      const viewButton = screen.getByTestId('icon-eye').closest('button');
      fireEvent.click(viewButton!);

      expect(mockNavigate).toHaveBeenCalledWith(
        '/delivery-center/projects/77?tab=delivery-process'
      );
    });
  });

  describe('stage rendering', () => {
    it('renders stage badges with correct colors', async () => {
      mockDeliveryCenterApi.getProjectList.mockResolvedValue([
        { id: 1, name: 'Stage Test', current_stage: 'poc', deployment_mode: 'cloud' },
        { id: 2, name: 'Stage Test 2', current_stage: 'prod', deployment_mode: 'cloud' },
      ]);
      require('react-router-dom').useParams.mockReturnValue({ customerId: undefined });
      require('react-router-dom').useSearchParams.mockReturnValue([new URLSearchParams()]);

      render(<CustomerDeliveryView />);
      await waitForDataLoad();

      // Wait for projects to render
      await waitFor(() => {
        expect(screen.queryByText('Stage Test')).toBeInTheDocument();
      });

      const pocBadge = screen.getByText('deliveryCenter.stage.poc').closest('span');
      const prodBadge = screen.getByText('deliveryCenter.stage.prod').closest('span');

      expect(pocBadge).toHaveClass('bg-blue-100', 'text-blue-700');
      expect(prodBadge).toHaveClass('bg-green-100', 'text-green-700');
    });

    it('renders unknown stage with default style', async () => {
      mockDeliveryCenterApi.getProjectList.mockResolvedValue([
        { id: 1, name: 'Unknown Stage', current_stage: 'unknown_stage', deployment_mode: 'cloud' },
      ]);
      require('react-router-dom').useParams.mockReturnValue({ customerId: undefined });
      require('react-router-dom').useSearchParams.mockReturnValue([new URLSearchParams()]);

      render(<CustomerDeliveryView />);
      await waitForDataLoad();

      // Wait for project to render
      await waitFor(() => {
        expect(screen.queryByText('Unknown Stage')).toBeInTheDocument();
      });

      const badge = screen.getByText('unknown_stage').closest('span');
      expect(badge).toHaveClass('bg-gray-100', 'text-gray-600');
    });
  });
});
