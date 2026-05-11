import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import CustomerList from './CustomerList';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { useAuth } from '../../contexts/useAuth';

// Mock dependencies
jest.mock('../../services/api');
jest.mock('../../contexts/useLanguage');
jest.mock('../../contexts/useNotification');
jest.mock('../../contexts/useAuth');
jest.mock('lucide-react', () => ({
    Users: () => <div data-testid="icon-users" />,
    Building2: () => <div data-testid="icon-building" />,
    Handshake: () => <div data-testid="icon-handshake" />,
    ChevronLeft: () => <div data-testid="icon-chevron-left" />,
    ChevronRight: () => <div data-testid="icon-chevron-right" />,
}));

// Mock Child Components
jest.mock('./CustomerListToolbar', () => ({
    __esModule: true,
    default: ({ onSearchChange, onViewFilterChange = () => { }, onAdd }: any) => (
        <div data-testid="customer-list-toolbar">
            <input data-testid="search-input" onChange={(e) => onSearchChange(e.target.value)} />
            <select
                data-testid="status-filter"
                onChange={(e) => {
                    const value = e.target.value;
                    const view = value === 'Active' ? 'active' : 'all';
                    onViewFilterChange(view);
                }}
            >
                <option value="All">All</option>
                <option value="Active">Active</option>
            </select>
            <button data-testid="add-btn" onClick={onAdd}>Add</button>
        </div>
    )
}));

jest.mock('./CustomerListTable', () => ({
    __esModule: true,
    default: ({ customers, agencies, activeTab, onRowClick }: any) => (
        <div data-testid="customer-list-table">
            <span data-testid="active-tab">{activeTab}</span>
            <div data-testid="list-count">
                {activeTab === 'CUSTOMERS' ? customers.length : agencies.length}
            </div>
            {activeTab === 'CUSTOMERS' && customers.map((c: any) => (
                <div key={c.id} data-testid={`customer-row-${c.id}`} onClick={() => onRowClick(c)}>
                    {c.companyName}
                </div>
            ))}
            {activeTab === 'AGENCIES' && agencies.map((a: any) => (
                <div key={a.id} data-testid={`agency-row-${a.id}`} onClick={() => onRowClick(a)}>
                    {a.agencyName || a.companyName}
                </div>
            ))}
        </div>
    )
}));

jest.mock('./CustomerDrawer', () => ({
    __esModule: true,
    default: ({ isOpen, onSave }: any) => (
        isOpen ? <div data-testid="customer-drawer">
            <button data-testid="save-customer-btn" onClick={() => onSave({ companyName: 'New Customer' })}>Save</button>
        </div> : null
    )
}));

jest.mock('../order/OrderDrawer', () => ({
    __esModule: true,
    default: () => <div data-testid="order-drawer" />
}));

jest.mock('./CustomerImportModal', () => ({
    __esModule: true,
    default: () => <div data-testid="customer-import-modal" />
}));

jest.mock('./ContactImportModal', () => ({
    __esModule: true,
    default: () => <div data-testid="contact-import-modal" />
}));

jest.mock('./CustomerHoverPopup', () => ({
    __esModule: true,
    default: () => <div data-testid="customer-hover-popup" />
}));

describe('CustomerList', () => {
    const mockCustomers = [
        { id: '1', companyName: 'Acme Corp', status: 'Active', updatedAt: '2023-01-01' },
        { id: '2', companyName: 'Beta Inc', status: 'Inactive', updatedAt: '2023-01-02' }
    ];

    const mockAgencies = [
        { id: 'a1', agencyName: 'Agency One', status: 'Active' }
    ];

    const renderWithClient = (ui: React.ReactElement) => {
        const client = new QueryClient();
        return render(
            <QueryClientProvider client={client}>
                {ui}
            </QueryClientProvider>
        );
    };

    beforeEach(() => {
        (useLanguage as jest.Mock).mockReturnValue({ t: (key: string) => key });
        (useNotification as jest.Mock).mockReturnValue({ showNotification: jest.fn() });
        (useAuth as jest.Mock).mockReturnValue({ user: { id: 'u1', role: 'Admin', name: 'Admin User' } });
        (api.getAgencies as jest.Mock).mockResolvedValue(mockAgencies);
        (api.createCustomer as jest.Mock).mockResolvedValue({ id: '3', companyName: 'New Customer' });
        (api.getCustomers as jest.Mock).mockImplementation(({ search }: any = {}) => {
            const term = (search || '').toLowerCase();
            const filtered = term
                ? mockCustomers.filter(c => c.companyName.toLowerCase().includes(term))
                : mockCustomers;
            return Promise.resolve({
                data: filtered,
                pagination: { total: filtered.length, page: 1, limit: 10, totalPages: 1 },
            });
        });
    });

    afterEach(() => {
        jest.clearAllMocks();
    });

    it('renders customer list by default', async () => {
        renderWithClient(
            <CustomerList
                customers={mockCustomers as any[]}
                onSelectCustomer={jest.fn()}
                onAddCustomer={jest.fn()}
                onUpdateCustomer={jest.fn()}
                onDeleteCustomer={jest.fn()}
            />
        );

        expect(await screen.findByTestId('customer-list-table')).toBeInTheDocument();
        expect(screen.getByTestId('active-tab')).toHaveTextContent('CUSTOMERS');
        expect(screen.getByTestId('list-count')).toHaveTextContent('2');
    });

    it('filters customers by search term', async () => {
        renderWithClient(
            <CustomerList
                customers={mockCustomers as any[]}
                onSelectCustomer={jest.fn()}
                onAddCustomer={jest.fn()}
                onUpdateCustomer={jest.fn()}
                onDeleteCustomer={jest.fn()}
            />
        );

        const searchInput = await screen.findByTestId('search-input');
        fireEvent.change(searchInput, { target: { value: 'Acme' } });

        await waitFor(() => {
            expect(screen.getByTestId('list-count')).toHaveTextContent('2');
        });
        expect(screen.getByText('Acme Corp')).toBeInTheDocument();
    });

    it('filters customers by status', async () => {
        renderWithClient(
            <CustomerList
                customers={mockCustomers as any[]}
                onSelectCustomer={jest.fn()}
                onAddCustomer={jest.fn()}
                onUpdateCustomer={jest.fn()}
                onDeleteCustomer={jest.fn()}
            />
        );

        const statusSelect = await screen.findByTestId('status-filter');
        fireEvent.change(statusSelect, { target: { value: 'Active' } });

        await waitFor(() => {
            expect(screen.getByTestId('list-count')).toHaveTextContent('2');
        });
        expect(screen.getByText('Acme Corp')).toBeInTheDocument();
    });

    it('switches to agencies tab and fetches data', async () => {
        renderWithClient(
            <CustomerList
                customers={mockCustomers as any[]}
                onSelectCustomer={jest.fn()}
                onAddCustomer={jest.fn()}
                onUpdateCustomer={jest.fn()}
                onDeleteCustomer={jest.fn()}
            />
        );

        const agenciesTab = screen.getByText('agency.title');
        fireEvent.click(agenciesTab);

        await waitFor(() => {
            expect(api.getAgencies).toHaveBeenCalled();
        });

        expect(screen.getByTestId('active-tab')).toHaveTextContent('AGENCIES');
        expect(screen.getByTestId('list-count')).toHaveTextContent('1');
        expect(screen.getByText('Agency One')).toBeInTheDocument();
    });

    it('calls onSelectCustomer when a customer row is clicked', async () => {
        const onSelect = jest.fn();
        renderWithClient(
            <CustomerList
                customers={mockCustomers as any[]}
                onSelectCustomer={onSelect}
                onAddCustomer={jest.fn()}
                onUpdateCustomer={jest.fn()}
                onDeleteCustomer={jest.fn()}
            />
        );

        fireEvent.click(await screen.findByTestId('customer-row-1'));
        expect(onSelect).toHaveBeenCalledWith('1');
    });

    it('shows multiple page buttons when backend returns larger total', async () => {
        const pageData = Array.from({ length: 10 }, (_, idx) => ({
            id: String(idx + 1),
            companyName: `Customer ${idx + 1}`,
            status: 'Active',
            updatedAt: '2023-01-01'
        }));

        (api.getCustomers as jest.Mock).mockResolvedValue({
            data: pageData,
            pagination: { total: 25, page: 1, limit: 10, totalPages: 3 }
        });

        renderWithClient(
            <CustomerList
                customers={pageData as any[]}
                onSelectCustomer={jest.fn()}
                onAddCustomer={jest.fn()}
                onUpdateCustomer={jest.fn()}
                onDeleteCustomer={jest.fn()}
            />
        );

        expect(await screen.findByTestId('customer-list-table')).toBeInTheDocument();
        expect(await screen.findByRole('button', { name: '2' })).toBeInTheDocument();
    });

    it('keeps full first page size in default view', async () => {
        const pageData = Array.from({ length: 10 }, (_, idx) => ({
            id: String(idx + 1),
            companyName: `Customer ${idx + 1}`,
            status: idx < 4 ? 'Churned' : 'Active',
            updatedAt: '2023-01-01'
        }));

        (api.getCustomers as jest.Mock).mockResolvedValue({
            data: pageData,
            pagination: { total: 30, page: 1, limit: 10, totalPages: 3 }
        });

        renderWithClient(
            <CustomerList
                customers={pageData as any[]}
                onSelectCustomer={jest.fn()}
                onAddCustomer={jest.fn()}
                onUpdateCustomer={jest.fn()}
                onDeleteCustomer={jest.fn()}
            />
        );

        expect(await screen.findByTestId('customer-list-table')).toBeInTheDocument();
        await waitFor(() => {
            expect(screen.getByTestId('list-count')).toHaveTextContent('10');
        });
        expect(screen.getByText('Customer 1')).toBeInTheDocument();
        expect(screen.getByText('Customer 10')).toBeInTheDocument();
    });

    it('opens drawer and adds new customer', async () => {
        const onAdd = jest.fn();
        renderWithClient(
            <CustomerList
                customers={mockCustomers as any[]}
                onSelectCustomer={jest.fn()}
                onAddCustomer={onAdd}
                onUpdateCustomer={jest.fn()}
                onDeleteCustomer={jest.fn()}
            />
        );

        fireEvent.click(screen.getByTestId('add-btn'));
        expect(screen.getByTestId('customer-drawer')).toBeInTheDocument();

        fireEvent.click(screen.getByTestId('save-customer-btn'));

        await waitFor(() => {
            expect(api.createCustomer).toHaveBeenCalled();
            expect(onAdd).toHaveBeenCalled();
        });
    });
});
