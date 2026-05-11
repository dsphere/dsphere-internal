import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import QuoteList from './QuoteList';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { useAuth } from '../../contexts/useAuth';
import { PAGE_SALES_FINANCE } from '../../constants/permissions';

// Mock dependencies
jest.mock('../../services/api');
jest.mock('../../contexts/useLanguage');
jest.mock('../../contexts/useNotification');
jest.mock('../../contexts/useAuth');
jest.mock('../../utils/reportUsage', () => ({
    reportUsage: jest.fn(),
}));
jest.mock('lucide-react', () => ({
    Search: () => <div data-testid="icon-search" />,
    Plus: () => <div data-testid="icon-plus" />,
    Percent: () => <div data-testid="icon-percent" />,
    Box: () => <div data-testid="icon-box" />,
    Download: () => <div data-testid="icon-download" />,
    Trash2: () => <div data-testid="icon-trash" />,
    Copy: () => <div data-testid="icon-copy" />,
    Loader2: () => <div data-testid="icon-loader" />,
    FileText: () => <div data-testid="icon-file-text" />,
    Edit: () => <div data-testid="icon-edit" />,
    Building2: () => <div data-testid="icon-building" />,
    Server: () => <div data-testid="icon-server" />,
    Cloud: () => <div data-testid="icon-cloud" />,
    Database: () => <div data-testid="icon-database" />,
    Filter: () => <div data-testid="icon-filter" />,
    CheckCircle2: () => <div data-testid="icon-check-circle" />,
}));

// Mock Child Components
jest.mock('./QuoteDrawer', () => ({
    __esModule: true,
    default: ({ isOpen, onSave }: any) => (
        isOpen ? <div data-testid="quote-drawer">
            <button data-testid="save-quote-btn" onClick={() => onSave({ title: 'New Quote' })}>Save</button>
        </div> : null
    )
}));

jest.mock('./QuoteSettingsModal', () => ({
    __esModule: true,
    default: ({ isOpen }: any) => (isOpen ? <div data-testid="quote-settings-modal" /> : null)
}));

jest.mock('../uicontrols/PriceRulesModal', () => ({
    __esModule: true,
    default: ({ isOpen }: any) => (isOpen ? <div data-testid="price-rules-modal" /> : null)
}));

jest.mock('../uicontrols/ConfirmDialog', () => ({
    __esModule: true,
    default: ({ isOpen, onConfirm }: any) => (
        isOpen ? <div data-testid="confirm-dialog">
            <button data-testid="confirm-delete-btn" onClick={onConfirm}>Confirm</button>
        </div> : null
    )
}));

jest.mock('../customer/CustomerHoverPopup', () => ({
    __esModule: true,
    default: () => <div data-testid="customer-hover-popup" />
}));

describe('QuoteList', () => {
    const mockQuotes = [
        { id: '1', quoteNumber: 'Q-001', title: 'Quote A', customerName: 'Company A', status: 'Sent', totalAmount: 100 },
        { id: '2', quoteNumber: 'Q-002', title: 'Quote B', customerName: 'Company B', status: 'Draft', totalAmount: 200 }
    ];

    const mockCustomers = [
        { id: 'c1', companyName: 'Company A' }
    ];

    beforeEach(() => {
        (useLanguage as jest.Mock).mockReturnValue({ t: (key: string) => key });
        (useNotification as jest.Mock).mockReturnValue({ showNotification: jest.fn(), showApiError: jest.fn() });
        (useAuth as jest.Mock).mockReturnValue({
            user: {
                id: '1',
                name: 'Tester',
                email: 't@example.com',
                role: 'Admin',
                pageAccess: [PAGE_SALES_FINANCE.PRICE_RULES, PAGE_SALES_FINANCE.FEATURES],
                permissions: [],
            },
        });
        (api.getQuotes as jest.Mock).mockResolvedValue(mockQuotes);
        (api.getCustomers as jest.Mock).mockResolvedValue(mockCustomers);
        (api.createQuote as jest.Mock).mockResolvedValue({ id: '3', title: 'New Quote' });
        (api.deleteQuote as jest.Mock).mockResolvedValue({});
    });

    afterEach(() => {
        jest.clearAllMocks();
    });

    const waitForDataLoad = async () => {
        await waitFor(() => {
            expect(api.getQuotes).toHaveBeenCalled();
            expect(api.getCustomers).toHaveBeenCalled();
        });
        await screen.findByText('Q-001');
        await act(async () => {
            await new Promise(resolve => setTimeout(resolve, 0));
        });
    };

    it('renders and fetches data on mount', async () => {
        render(<QuoteList />);

        await waitForDataLoad();

        expect(screen.getByText('sidebar.quotes')).toBeInTheDocument();
        expect(screen.getByText('Q-002')).toBeInTheDocument();
    });

    it('filters quotes by search term', async () => {
        render(<QuoteList />);

        await waitForDataLoad();

        const searchInput = screen.getByPlaceholderText('Search quotes...');
        fireEvent.change(searchInput, { target: { value: 'Q-001' } });

        expect(screen.getByText('Q-001')).toBeInTheDocument();
        expect(screen.queryByText('Q-002')).not.toBeInTheDocument();
    });

    it('opens drawer to add new quote', async () => {
        render(<QuoteList />);

        await waitForDataLoad();

        const addBtn = screen.getByText('Create Quote').closest('button');
        fireEvent.click(addBtn!);

        expect(screen.getByTestId('quote-drawer')).toBeInTheDocument();
        
        fireEvent.click(screen.getByTestId('save-quote-btn'));

        await waitFor(() => {
            expect(api.createQuote).toHaveBeenCalled();
        });
    });

    it('opens settings modals', async () => {
        render(<QuoteList />);

        await waitForDataLoad();

        const priceRulesBtn = screen.getByText('Price Rules').closest('button');
        fireEvent.click(priceRulesBtn!);
        expect(screen.getByTestId('price-rules-modal')).toBeInTheDocument();

        const featuresBtn = screen.getByTitle('settings.modules.title').closest('button');
        fireEvent.click(featuresBtn!);
        expect(screen.getByTestId('quote-settings-modal')).toBeInTheDocument();
    });

    it('handles delete flow', async () => {
        render(<QuoteList />);

        await waitFor(() => {
            expect(screen.getByText('Q-001')).toBeInTheDocument();
        });

        const deleteBtns = screen.getAllByTitle('Delete');
        fireEvent.click(deleteBtns[0]);

        expect(screen.getByTestId('confirm-dialog')).toBeInTheDocument();

        fireEvent.click(screen.getByTestId('confirm-delete-btn'));

        await waitFor(() => {
            expect(api.deleteQuote).toHaveBeenCalledWith('1');
        });
    });
});
