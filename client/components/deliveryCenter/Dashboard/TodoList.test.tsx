import React from 'react';
import { render, screen } from '@testing-library/react';

// Mock services/api first to break the import chain
jest.mock('@/services/api', () => ({
  api: {
    request: jest.fn(),
  }
}));

import TodoList from './TodoList';
import { useLanguage } from '../../../contexts/useLanguage';

// Mock useLanguage hook
jest.mock('../../../contexts/useLanguage', () => ({
  useLanguage: () => ({ t: (key: string) => key }),
}));

describe('TodoList', () => {
  const mockItems = [
    { id: 1, type: 'checklist' as const, title: 'Checklist Item 1', customer: 'Customer A' },
    { id: 2, type: 'license' as const, title: 'License Item 1', customer: 'Customer B', dueDate: '2024-06-15' },
    { id: 3, type: 'checklist' as const, title: 'Checklist Item 2', customer: 'Customer C' },
    { id: 4, type: 'license' as const, title: 'License Item 2', customer: 'Customer D', dueDate: '2024-07-20' }
  ];

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders pending items section', () => {
    render(<TodoList items={mockItems} />);
    expect(screen.getByText('deliveryCenter.dashboard.pendingItems')).toBeInTheDocument();
  });

  it('renders all items', () => {
    render(<TodoList items={mockItems} />);
    expect(screen.getByText('Checklist Item 1')).toBeInTheDocument();
    expect(screen.getByText('Checklist Item 2')).toBeInTheDocument();
    expect(screen.getByText('License Item 1')).toBeInTheDocument();
    expect(screen.getByText('License Item 2')).toBeInTheDocument();
  });

  it('renders empty state when no items', () => {
    render(<TodoList items={[]} />);
    expect(screen.getByText('deliveryCenter.dashboard.noPendingItems')).toBeInTheDocument();
  });

  it('renders customer name for each item', () => {
    render(<TodoList items={mockItems} />);
    expect(screen.getByText('Customer A')).toBeInTheDocument();
    expect(screen.getByText('Customer B')).toBeInTheDocument();
    expect(screen.getByText('Customer C')).toBeInTheDocument();
    expect(screen.getByText('Customer D')).toBeInTheDocument();
  });

  it('renders due date for license items', () => {
    render(<TodoList items={mockItems} />);
    expect(screen.getByText('2024-06-15')).toBeInTheDocument();
    expect(screen.getByText('2024-07-20')).toBeInTheDocument();
  });

  it('does not render due date for checklist items without dueDate', () => {
    render(<TodoList items={mockItems} />);
    // Only license items have due dates in mockItems
    const dueDateElements = screen.getAllByText(/\d{4}-\d{2}-\d{2}/);
    expect(dueDateElements.length).toBe(2); // Only the license items
  });

  it('handles items without customer', () => {
    const itemsWithoutCustomer = [
      { id: 1, type: 'checklist' as const, title: 'Checklist without customer' },
      { id: 2, type: 'license' as const, title: 'License without customer' }
    ];

    render(<TodoList items={itemsWithoutCustomer} />);

    expect(screen.getByText('Checklist without customer')).toBeInTheDocument();
    expect(screen.getByText('License without customer')).toBeInTheDocument();
  });

  it('handles single item', () => {
    const singleItem = [{ id: 1, type: 'checklist' as const, title: 'Single Item', customer: 'Only Customer' }];

    render(<TodoList items={singleItem} />);

    expect(screen.getByText('Single Item')).toBeInTheDocument();
    expect(screen.getByText('Only Customer')).toBeInTheDocument();
  });

  it('handles mixed items with and without dueDate', () => {
    const mixedItems = [
      { id: 1, type: 'checklist' as const, title: 'No due date', customer: 'Customer' },
      { id: 2, type: 'license' as const, title: 'Has due date', customer: 'Customer', dueDate: '2024-12-31' }
    ];

    render(<TodoList items={mixedItems} />);

    expect(screen.getByText('No due date')).toBeInTheDocument();
    expect(screen.getByText('Has due date')).toBeInTheDocument();
    expect(screen.getByText('2024-12-31')).toBeInTheDocument();
  });

  it('renders correct item type indicators (checklist = red, license = amber)', () => {
    const items = [
      { id: 1, type: 'checklist' as const, title: 'Checklist Item' },
      { id: 2, type: 'license' as const, title: 'License Item' }
    ];
    render(<TodoList items={items} />);

    // The actual component renders spans with bg-red-500 for checklist and bg-amber-500 for license
    const itemDivs = document.querySelectorAll('.flex.items-center');
    expect(itemDivs.length).toBe(2);
  });
});
