import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import OrderList from './OrderList';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';

// Mock dependencies
jest.mock('../../services/api');
jest.mock('../../contexts/useLanguage');
jest.mock('../../contexts/useNotification');
jest.mock('lucide-react', () => ({
    Search: () => <div data-testid="icon-search" />,
    Plus: () => <div data-testid="icon-plus" />,
}));

// Mock Child Components
jest.mock('./OrderTable', () => ({
    __esModule: true,
    default: ({ orders, onRowClick }: any) => (
        <div data-testid="order-table">
            <div data-testid="order-count">{orders.length}</div>
            {orders.map((o: any) => (
                <div key={o.id} data-testid={`order-row-${o.id}`} onClick={() => onRowClick(o)}>
                    {o.projectName}
                </div>
            ))}
        </div>
    )
}));

jest.mock('./OrderDrawer', () => ({
    __esModule: true,
    default: ({ isOpen, onSave }: any) => (
        isOpen ? <div data-testid="order-drawer">
             <button data-testid="save-order-btn" onClick={() => onSave({ projectName: 'New Order' })}>Save</button>
        </div> : null
    )
}));

jest.mock('../uicontrols/ConfirmDialog', () => ({
    __esModule: true,
    default: ({ isOpen, onConfirm }: any) => (
        isOpen ? <div data-testid="confirm-dialog">
            <button data-testid="confirm-delete-btn" onClick={onConfirm}>Confirm</button>
        </div> : null
    )
}));

jest.mock('../uicontrols/PDFPreviewModal', () => ({
    __esModule: true,
    default: () => <div data-testid="pdf-preview-modal" />
}));

describe('OrderList', () => {
    const mockOrders = [
        { id: '1', projectName: 'Project A', companyName: 'Company A', status: 'Active' },
        { id: '2', projectName: 'Project B', companyName: 'Company B', status: 'Pending' }
    ];

    const mockCustomers = [
        { id: 'c1', companyName: 'Company A' }
    ];

    beforeEach(() => {
        (useLanguage as jest.Mock).mockReturnValue({ t: (key: string) => key });
        (useNotification as jest.Mock).mockReturnValue({ showNotification: jest.fn(), showApiError: jest.fn() });
        (api.getOrders as jest.Mock).mockResolvedValue(mockOrders);
        (api.getCustomers as jest.Mock).mockResolvedValue(mockCustomers);
        (api.createOrder as jest.Mock).mockResolvedValue({ id: '3', projectName: 'New Order' });
    });

    afterEach(() => {
        jest.clearAllMocks();
    });

    it('renders and fetches data on mount', async () => {
        render(<OrderList />);

        expect(screen.getByText('orderList.title')).toBeInTheDocument();
        
        await waitFor(() => {
            expect(screen.getByTestId('order-count')).toHaveTextContent('2');
        });

        expect(screen.getByTestId('order-table')).toBeInTheDocument();
    });

    it('filters orders by search term', async () => {
        render(<OrderList />);

        await waitFor(() => {
            expect(screen.getByTestId('order-count')).toHaveTextContent('2');
        });

        const searchInput = screen.getByPlaceholderText('orderList.searchPlaceholder');
        fireEvent.change(searchInput, { target: { value: 'Project A' } });

        expect(screen.getByTestId('order-count')).toHaveTextContent('1');
        expect(screen.getByText('Project A')).toBeInTheDocument();
        expect(screen.queryByText('Project B')).not.toBeInTheDocument();
    });

    it('opens drawer to add new order', async () => {
        render(<OrderList />);

        const addBtn = screen.getByText('orderList.addOrder').closest('button');
        fireEvent.click(addBtn!);

        expect(screen.getByTestId('order-drawer')).toBeInTheDocument();
        
        fireEvent.click(screen.getByTestId('save-order-btn'));

        await waitFor(() => {
            expect(api.createOrder).toHaveBeenCalled();
        });
    });

    it('opens drawer when row is clicked', async () => {
        render(<OrderList />);

        await waitFor(() => {
            expect(screen.getByTestId('order-row-1')).toBeInTheDocument();
        });

        fireEvent.click(screen.getByTestId('order-row-1'));
        expect(screen.getByTestId('order-drawer')).toBeInTheDocument();
    });
});
