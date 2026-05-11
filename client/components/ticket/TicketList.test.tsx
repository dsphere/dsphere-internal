import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useNavigate, useLocation, useSearchParams } from 'react-router-dom';

// Mock dependencies
jest.mock('../../services/api');
jest.mock('../../contexts/useLanguage');
jest.mock('../../hooks/useDialog', () => ({
  useDialog: () => ({
    dialogConfig: { isOpen: false, title: '', message: '', variant: 'info', onConfirm: jest.fn() },
    showDialog: jest.fn(),
    showError: jest.fn(),
    showWarning: jest.fn(),
    showInfo: jest.fn(),
    showSuccess: jest.fn(),
    closeDialog: jest.fn(),
  }),
}));

jest.mock('react-router-dom', () => {
  const actual = jest.requireActual('react-router-dom') as any;
  return {
    ...actual,
    useNavigate: jest.fn(() => jest.fn()),
    useLocation: jest.fn(() => ({ pathname: '/', search: '' })),
    useSearchParams: jest.fn(() => [new URLSearchParams(), jest.fn()]),
  };
});

jest.mock('./TicketDrawer', () => ({
  __esModule: true,
  default: () => <div data-testid="ticket-drawer" />,
}));
jest.mock('./AiTicketModal', () => ({
  __esModule: true,
  default: () => <div data-testid="ai-ticket-modal" />,
}));
jest.mock('lucide-react', () => ({
  Search: () => <div data-testid="search-icon" />,
  Plus: () => <div data-testid="plus-icon" />,
  AlertCircle: () => <div data-testid="alert-icon" />,
  Clock: () => <div data-testid="clock-icon" />,
  CheckCircle2: () => <div data-testid="check-icon" />,
  XCircle: () => <div data-testid="x-icon" />,
  Loader2: () => <div data-testid="loader-icon" />,
  ChevronDown: () => <div data-testid="chevron-down-icon" />,
  Sparkles: () => <div data-testid="sparkles-icon" />,
  ArrowRight: () => <div data-testid="arrow-right-icon" />,
  Building2: () => <div data-testid="building-icon" />,
  Filter: () => <div data-testid="filter-icon" />,
  MessageSquarePlus: () => <div data-testid="message-square-plus-icon" />,
  ArrowDown: () => <div data-testid="arrow-down-icon" />,
  ArrowUp: () => <div data-testid="arrow-up-icon" />,
  ArrowUpDown: () => <div data-testid="arrow-up-down-icon" />,
}));

// Import component under test after mocks
import TicketList from './TicketList';

describe('TicketList', () => {
  const mockTickets = [
    { id: '1', title: 'Ticket A', description: 'Desc A', status: 'Open', priority: 'High', customerName: 'Customer A' },
    { id: '2', title: 'Ticket B', description: 'Desc B', status: 'Closed', priority: 'Low', customerName: 'Customer B' },
  ];
  const mockCustomers = [{ id: 'c1', companyName: 'Customer A' }];
  const mockMembers = [{ id: 'm1', name: 'Member 1' }];

  beforeEach(() => {
    (useLanguage as jest.Mock).mockReturnValue({ t: (key: string) => key });
    (api.getTickets as jest.Mock).mockResolvedValue(mockTickets);
    (api.getCustomers as jest.Mock).mockResolvedValue(mockCustomers);
    (api.getMembers as jest.Mock).mockResolvedValue(mockMembers);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('renders correctly and fetches data', async () => {
    render(<TicketList />);
    
    expect(await screen.findByText('Ticket A')).toBeInTheDocument();
    expect(screen.getByText('ticket.list.title')).toBeInTheDocument();
    expect(screen.getByText('Ticket B')).toBeInTheDocument();
    expect(api.getTickets).toHaveBeenCalled();
  });

  it('filters tickets based on search term', async () => {
    render(<TicketList />);
    
    await screen.findByText('Ticket A');
    
    const searchInput = screen.getByPlaceholderText('ticket.list.search');
    fireEvent.change(searchInput, { target: { value: 'Ticket A' } });

    expect(screen.getByText('Ticket A')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText('Ticket B')).not.toBeInTheDocument();
    });
  });
});
