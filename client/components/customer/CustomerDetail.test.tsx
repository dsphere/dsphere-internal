import React from 'react';
import { render, screen, waitFor, fireEvent, act } from '@testing-library/react';

// Mock dependencies BEFORE importing the component under test
jest.mock('../../services/api');
jest.mock('../../contexts/useLanguage');
jest.mock('../../contexts/useNotification');
jest.mock('../../contexts/useAuth');
jest.mock('react-router-dom', () => {
  const actual = jest.requireActual('react-router-dom') as any;
  let params = new URLSearchParams([['tab', 'CONTACTS']]);
  const setParams = (updater: any) => {
    if (typeof updater === 'function') {
      const next = updater(params);
      params = next instanceof URLSearchParams ? next : params;
    }
  };
  return {
    ...actual,
    MemoryRouter: actual.MemoryRouter,
    Routes: actual.Routes,
    Route: actual.Route,
    __setTestSearchParams: (newParams: URLSearchParams) => { params = newParams; },
    useSearchParams: () => [params, setParams] as any,
  };
});
jest.mock('lucide-react', () => ({
  ArrowLeft: () => <div data-testid="arrow-left" />,
  Globe: () => <div data-testid="globe" />,
  MapPin: () => <div data-testid="map-pin" />,
  Trash2: () => <div data-testid="trash-2" />,
  Loader2: () => <div data-testid="loader-2" />,
  FileText: () => <div data-testid="file-text" />,
  Users: () => <div data-testid="users" />,
  Calendar: () => <div data-testid="calendar" />,
  FolderOpen: () => <div data-testid="folder-open" />,
  Building2: () => <div data-testid="building-2" />,
  ClipboardList: () => <div data-testid="clipboard-list" />,
  ListTodo: () => <div data-testid="list-todo" />,
  Plus: () => <div data-testid="plus" />,
  Rocket: () => <div data-testid="rocket" />,
  Boxes: () => <div data-testid="boxes" />,
}));

// Mock child components with props inspection capability
jest.mock('./CustomerInfoCard', () => ({ 
  __esModule: true, 
  default: (props: any) => <div data-testid="customer-info-card" data-company={props.customer?.companyName} /> 
}));
jest.mock('./CustomerDetailContacts', () => ({ 
  __esModule: true, 
  default: (props: any) => <div data-testid="customer-detail-contacts" data-count={props.contacts?.length} /> 
}));
jest.mock('./CustomerDetailOrders', () => ({ 
  __esModule: true, 
  default: (props: any) => <div data-testid="customer-detail-orders" data-count={props.orders?.length} /> 
}));
jest.mock('./CustomerDetailContracts', () => ({ 
  __esModule: true, 
  default: () => <div data-testid="customer-detail-contracts" /> 
}));
jest.mock('./CustomerDetailQuotes', () => ({ 
  __esModule: true, 
  default: (props: any) => <div data-testid="customer-detail-quotes" data-count={props.quotes?.length} /> 
}));
jest.mock('./CustomerDetailBankAccounts', () => ({ 
  __esModule: true, 
  default: () => <div data-testid="customer-detail-bank-accounts" /> 
}));
jest.mock('./CustomerDrawer', () => ({ 
  __esModule: true, 
  default: (props: any) => <div data-testid="customer-drawer" data-is-open={props.isOpen} /> 
}));
jest.mock('../uicontrols/ConfirmDialog', () => ({ 
  __esModule: true, 
  default: (props: any) => (
    <div data-testid="confirm-dialog" data-is-open={props.isOpen}>
      {props.isOpen && <button data-testid="confirm-delete-btn" onClick={props.onConfirm}>Confirm</button>}
    </div>
  )
}));
jest.mock('../quote/QuoteDrawer', () => ({ 
  __esModule: true, 
  default: () => <div data-testid="quote-drawer" /> 
}));
jest.mock('../uicontrols/PDFPreviewModal', () => ({ 
  __esModule: true, 
  default: () => <div data-testid="pdf-preview-modal" /> 
}));
jest.mock('./CustomerDetailDeployLogs', () => ({ 
  __esModule: true, 
  default: () => <div data-testid="customer-detail-deploy-logs" /> 
}));

// Import after mocks so they take effect
import CustomerDetail from './CustomerDetail';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { useAuth } from '../../contexts/useAuth';
import { MemoryRouter } from 'react-router-dom';
import { PAGE_CUSTOMERS_TAB_KEY, type CustomerDetailTabId } from '../../constants/permissions';

const ALL_CUSTOMER_DETAIL_TAB_PERM_KEYS = (Object.keys(PAGE_CUSTOMERS_TAB_KEY) as CustomerDetailTabId[]).map(
  (id) => PAGE_CUSTOMERS_TAB_KEY[id],
);
describe('CustomerDetail', () => {
  const mockCustomer = {
    id: '1',
    companyName: 'Test Company',
    website: 'example.com',
    location: 'New York',
    contacts: [],
    interactions: [],
    bankAccounts: []
  };

  const mockFullCustomer = {
    ...mockCustomer,
    contacts: [{ id: 'c1', name: 'John Doe' }],
    interactions: [{ id: 'i1', type: 'Call' }],
    bankAccounts: [{ id: 'b1', accountNumber: '123' }]
  };

  const mockOrders = [{ id: 'o1', customerId: '1', total: 100 }];
  const mockQuotes = [{ id: 'q1', customerId: '1', total: 200, issueDate: '2023-01-01' }];

  const waitForDataLoad = async () => {
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 0));
    });
  };

  beforeEach(() => {
    (useLanguage as jest.Mock).mockReturnValue({ t: (key: string) => key });
    (useNotification as jest.Mock).mockReturnValue({ showNotification: jest.fn() });
    (useAuth as jest.Mock).mockReturnValue({
      user: {
        id: '1',
        role: 'Admin',
        email: 'admin@example.com',
        pageAccess: [],
        permissions: [...ALL_CUSTOMER_DETAIL_TAB_PERM_KEYS, 'API_CUSTOMERS_READ', 'API_CUSTOMERS_EDIT'],
      },
    });
    (api.getCustomerById as jest.Mock).mockResolvedValue(mockFullCustomer);
    (api.getOrders as jest.Mock).mockResolvedValue(mockOrders);
    (api.getQuotes as jest.Mock).mockResolvedValue(mockQuotes);
    (api.getMembers as jest.Mock).mockResolvedValue([]);
    (api.getProductLines as jest.Mock).mockResolvedValue([]);
    (api.getProjectsByCustomer as jest.Mock).mockResolvedValue([]);
    (api.getTicketsByCustomer as jest.Mock).mockResolvedValue([]);
    (api.getRDProjects as jest.Mock).mockResolvedValue([]);
    (api.getRDProjectTasks as jest.Mock).mockResolvedValue({ data: [] });
    const rrd = require('react-router-dom');
    rrd.__setTestSearchParams(new URLSearchParams([['tab', 'CONTACTS']]));
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('renders correctly and fetches full details', async () => {
    render(
      <MemoryRouter>
        <CustomerDetail
          customer={mockCustomer as any}
          onBack={jest.fn()}
          onUpdateCustomer={jest.fn()}
          onDeleteCustomer={jest.fn()}
        />
      </MemoryRouter>
    );

    // Initial render checks
    expect(screen.getByText('Test Company')).toBeInTheDocument();
    // In Contacts tab by default in tests; header should be present

    // Verify fetching full details and wait for all effects
    await waitForDataLoad();
    
    expect(api.getCustomerById).toHaveBeenCalledWith('1');
    expect(api.getOrders).toHaveBeenCalled();
    expect(api.getQuotes).toHaveBeenCalled();
  });

  it('handles tab switching correctly', async () => {
    const { rerender } = render(
      <MemoryRouter>
        <CustomerDetail
          customer={mockCustomer as any}
          onBack={jest.fn()}
          onUpdateCustomer={jest.fn()}
          onDeleteCustomer={jest.fn()}
        />
      </MemoryRouter>
    );

    // Wait for initial data load to prevent act() warnings
    await waitForDataLoad();

    // Default tab is Contacts
    expect(screen.getByTestId('customer-detail-contacts')).toBeInTheDocument();
    expect(screen.queryByTestId('customer-detail-orders')).not.toBeInTheDocument();

    // Programmatically switch to Orders via search params and rerender
    const rrd = require('react-router-dom');
    rrd.__setTestSearchParams(new URLSearchParams([['tab', 'ORDERS']]));
    rerender(
      <MemoryRouter>
        <CustomerDetail
          customer={mockCustomer as any}
          onBack={jest.fn()}
          onUpdateCustomer={jest.fn()}
          onDeleteCustomer={jest.fn()}
        />
      </MemoryRouter>
    );
    expect(screen.getByTestId('customer-detail-orders')).toBeInTheDocument();
    expect(screen.queryByTestId('customer-detail-contacts')).not.toBeInTheDocument();

    // Programmatically switch to Quotes
    rrd.__setTestSearchParams(new URLSearchParams([['tab', 'QUOTES']]));
    rerender(
      <MemoryRouter>
        <CustomerDetail
          customer={mockCustomer as any}
          onBack={jest.fn()}
          onUpdateCustomer={jest.fn()}
          onDeleteCustomer={jest.fn()}
        />
      </MemoryRouter>
    );
    expect(screen.getByTestId('customer-detail-quotes')).toBeInTheDocument();
  });

  it('opens edit drawer when edit button is clicked', async () => {
    const { rerender } = render(
      <MemoryRouter>
        <CustomerDetail
          customer={mockCustomer as any}
          onBack={jest.fn()}
          onUpdateCustomer={jest.fn()}
          onDeleteCustomer={jest.fn()}
        />
      </MemoryRouter>
    );

    // Wait for initial data load
    await waitForDataLoad();

    // Simulate edit mode via search params and rerender
    const rrd = require('react-router-dom');
    rrd.__setTestSearchParams(new URLSearchParams([['tab', 'DETAILS'], ['editMode', 'true']]));
    rerender(
      <MemoryRouter>
        <CustomerDetail
          customer={mockCustomer as any}
          onBack={jest.fn()}
          onUpdateCustomer={jest.fn()}
          onDeleteCustomer={jest.fn()}
        />
      </MemoryRouter>
    );

    const drawer = screen.getByTestId('customer-drawer');
    expect(drawer).toHaveAttribute('data-is-open', 'true');
  });

  it('shows delete confirmation dialog when delete button is clicked', async () => {
    const onDelete = jest.fn();
    const { rerender } = render(
      <MemoryRouter>
        <CustomerDetail
          customer={mockCustomer as any}
          onBack={jest.fn()}
          onUpdateCustomer={jest.fn()}
          onDeleteCustomer={onDelete}
        />
      </MemoryRouter>
    );

    // Wait for initial data load
    await waitForDataLoad();

    // Simulate delete verification via search params and rerender
    const rrd = require('react-router-dom');
    rrd.__setTestSearchParams(new URLSearchParams([['tab', 'DETAILS'], ['action', 'verify-delete']]));
    rerender(
      <MemoryRouter>
        <CustomerDetail
          customer={mockCustomer as any}
          onBack={jest.fn()}
          onUpdateCustomer={jest.fn()}
          onDeleteCustomer={onDelete}
        />
      </MemoryRouter>
    );

    // Verification modal should be visible
    expect(screen.getByText('customer.delete.verificationTitle')).toBeInTheDocument();
    // Enter code and confirm
    (api.verifyActionCode as jest.Mock).mockResolvedValue({});
    const codeInput = screen.getByPlaceholderText('verification.codePlaceholder') as HTMLInputElement;
    fireEvent.change(codeInput, { target: { value: '123456' } });
    const confirmButton = screen.getByText('verification.confirmDelete');
    fireEvent.click(confirmButton);
    await waitFor(() => {
      expect(api.verifyActionCode).toHaveBeenCalledWith('admin@example.com', '123456');
    });
    await waitFor(() => {
      expect(onDelete).toHaveBeenCalledWith('1');
    });
  });

  it('calls onBack when back button is clicked', async () => {
    const onBack = jest.fn();
    render(
      <MemoryRouter>
        <CustomerDetail
          customer={mockCustomer as any}
          onBack={onBack}
          onUpdateCustomer={jest.fn()}
          onDeleteCustomer={jest.fn()}
        />
      </MemoryRouter>
    );

    // Wait for initial data load
    await waitForDataLoad();

    const backBtn = screen.getByTestId('arrow-left').closest('button');
    fireEvent.click(backBtn!);
    expect(onBack).toHaveBeenCalled();
  });

  it('preserves data when initialCustomer prop updates with sparse data', async () => {
    const { rerender } = render(
      <MemoryRouter>
        <CustomerDetail
          customer={mockFullCustomer as any}
          onBack={jest.fn()}
          onUpdateCustomer={jest.fn()}
          onDeleteCustomer={jest.fn()}
        />
      </MemoryRouter>
    );

    // Wait for initial data load
    await waitForDataLoad();

    // Switch to Contacts tab and check initial count
    fireEvent.click(screen.getByText('detail.tab.contacts'));
    expect(screen.getByTestId('customer-detail-contacts')).toHaveAttribute('data-count', '1');
    
    // Simulate prop update from parent (e.g. list refresh) which might be sparse (missing contacts)
    const sparseUpdate = { ...mockCustomer, contacts: [] };
    
    rerender(
      <MemoryRouter>
        <CustomerDetail
          customer={sparseUpdate as any}
          onBack={jest.fn()}
          onUpdateCustomer={jest.fn()}
          onDeleteCustomer={jest.fn()}
        />
      </MemoryRouter>
    );

    // Should still have 1 contact because of our preservation logic
    expect(screen.getByTestId('customer-detail-contacts')).toHaveAttribute('data-count', '1');
  });
});
