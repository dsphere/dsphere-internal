import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import SalesManagement from './SalesManagement';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import QuoteList from '../quote/QuoteList';
import OrderList from '../order/OrderList';
import DunPaymentList from './DunPaymentList';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useAuth } from '../../contexts/useAuth';

// Mock dependencies
jest.mock('../../services/api');
jest.mock('../../contexts/useLanguage');
jest.mock('../../contexts/useAuth');
jest.mock('../quote/QuoteList', () => ({
  __esModule: true,
  default: () => <div data-testid="quote-list" />,
}));
jest.mock('../order/OrderList', () => ({
  __esModule: true,
  default: () => <div data-testid="order-list" />,
}));
jest.mock('./DunPaymentList', () => ({
  __esModule: true,
  default: () => <div data-testid="dun-payment-list" />,
}));
jest.mock('../uicontrols/TabSelector', () => ({
  __esModule: true,
  default: ({ activeTab, onTabChange, tabs }: any) => (
    <div data-testid="tab-selector">
      {tabs.map((tab: any) => (
        <button
          key={tab.id}
          onClick={() => onTabChange(tab.id)}
          data-testid={`tab-${tab.id}`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  ),
}));
jest.mock('lucide-react', () => ({
  Barcode: () => <div data-testid="barcode-icon" />,
  ShoppingCart: () => <div data-testid="cart-icon" />,
  Wallet: () => <div data-testid="wallet-icon" />,
  Layers: () => <div data-testid="layers-icon" />,
}));

describe('SalesManagement', () => {
  const mockOrders = [
    { id: '1', totalPrice: 100, receivedPayment: 50, paymentSchedule: [] },
  ];
  const mockUser = {
    role: 'Admin',
    pageAccess: ['QUOTES', 'ORDERS', 'DUN_PAYMENT'],
  };

  beforeEach(() => {
    (useLanguage as jest.Mock).mockReturnValue({ t: (key: string) => key });
    (useAuth as jest.Mock).mockReturnValue({ user: mockUser });
    (api.getOrders as jest.Mock).mockResolvedValue(mockOrders);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('renders correctly and loads dun count', async () => {
    render(
      <MemoryRouter initialEntries={['/sales/quotes']}>
        <Routes>
          <Route path="/sales/*" element={<SalesManagement />}>
            <Route path="quotes" element={<QuoteList />} />
            <Route path="orders" element={<OrderList />} />
            <Route path="dun" element={<DunPaymentList />} />
          </Route>
        </Routes>
      </MemoryRouter>
    );
    
    expect(screen.getByText('sidebar.sales')).toBeInTheDocument();
    expect(await screen.findByTestId('quote-list')).toBeInTheDocument();
    expect(api.getOrders).toHaveBeenCalled();
  });

  it('switches tabs correctly', async () => {
    render(
      <MemoryRouter initialEntries={['/sales/quotes']}>
        <Routes>
          <Route path="/sales/*" element={<SalesManagement />}>
            <Route path="quotes" element={<QuoteList />} />
            <Route path="orders" element={<OrderList />} />
            <Route path="dun" element={<DunPaymentList />} />
          </Route>
        </Routes>
      </MemoryRouter>
    );
    
    await screen.findByTestId('quote-list');
    
    const ordersTab = screen.getByTestId('tab-ORDERS');
    fireEvent.click(ordersTab);
    expect(screen.getByTestId('order-list')).toBeInTheDocument();
    
    const dunTab = screen.getByTestId('tab-DUN_PAYMENT');
    fireEvent.click(dunTab);
    expect(screen.getByTestId('dun-payment-list')).toBeInTheDocument();
  });
});
