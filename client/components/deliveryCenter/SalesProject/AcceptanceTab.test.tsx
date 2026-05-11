import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import AcceptanceTab from '../SalesProject/AcceptanceTab';

jest.mock('../api/deliveryCenterApi', () => ({
  deliveryCenterApi: {
    getAcceptanceRecords: jest.fn(),
    createAcceptanceRecord: jest.fn(),
    deleteAcceptanceRecord: jest.fn(),
  },
}));

jest.mock('../DeliveryCenterContext', () => ({
  useDeliveryCenter: () => ({
    selectedProductLineId: 'pl-1',
  }),
}));

jest.mock('../../../contexts/useLanguage', () => ({
  useLanguage: () => ({ t: (key: string) => key }),
}));

jest.mock('../../../contexts/useNotification', () => ({
  useNotification: () => ({
    showNotification: jest.fn(),
  }),
}));

jest.mock('../../uicontrols/StandardCardList', () => ({
  __esModule: true,
  default: ({ children, title, headerActions }: any) => (
    <div data-testid="card-list">
      <div>{title}</div>
      <div>{headerActions}</div>
      {children}
    </div>
  ),
  STANDARD_CARD_LIST_STYLES: {
    listWrapper: 'list-wrapper',
    listTable: 'list-table',
    listHeadRow: 'list-head-row',
    listHeadCell: 'list-head-cell',
    listRow: 'list-row',
    listCell: 'list-cell',
    headerActionButtonPrimary: 'btn-primary',
  },
}));

jest.mock('../../uicontrols/StandardDrawer', () => ({
  __esModule: true,
  default: ({ isOpen, onClose, title, children, footerRightActions }: any) => {
    if (!isOpen) return null;
    return (
      <div data-testid="drawer" aria-label={title}>
        <button data-testid="drawer-close" onClick={onClose}>Close</button>
        <div>{title}</div>
        {children}
        {footerRightActions && footerRightActions.map((a: any) => (
          <button key={a.id} data-testid={`drawer-action-${a.id}`} onClick={a.onClick} disabled={a.disabled}>
            {a.label}
          </button>
        ))}
      </div>
    );
  },
}));

import { deliveryCenterApi } from '../api/deliveryCenterApi';

const mockGetRecords = deliveryCenterApi.getAcceptanceRecords as jest.MockedFunction<typeof deliveryCenterApi.getAcceptanceRecords>;
const mockCreateRecord = deliveryCenterApi.createAcceptanceRecord as jest.MockedFunction<typeof deliveryCenterApi.createAcceptanceRecord>;
const mockDeleteRecord = deliveryCenterApi.deleteAcceptanceRecord as jest.MockedFunction<typeof deliveryCenterApi.deleteAcceptanceRecord>;

describe('AcceptanceTab', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should load and display acceptance records', async () => {
    mockGetRecords.mockResolvedValue([
      {
        id: 1,
        acceptance_type: 'poc_final',
        title: 'POC Acceptance',
        content: 'Test content',
        signed_by: 'John',
        signed_at: '2026-05-01',
        created_at: '2026-05-01T10:00:00Z',
        status: 'completed',
      },
    ]);

    render(<AcceptanceTab projectId={1} />);

    await waitFor(() => {
      expect(screen.getByText('POC Acceptance')).toBeInTheDocument();
    });
    expect(screen.getByText('John')).toBeInTheDocument();
  });

  it('should show empty state when no records', async () => {
    mockGetRecords.mockResolvedValue([]);

    render(<AcceptanceTab projectId={1} />);

    await waitFor(() => {
      expect(screen.getByText('deliveryCenter.acceptance.noRecords')).toBeInTheDocument();
    });
  });

  it('should show loading state when data is loading', async () => {
    mockGetRecords.mockReturnValue(new Promise(() => {}));

    render(<AcceptanceTab projectId={1} />);

    await waitFor(() => {
      expect(screen.getByText('deliveryCenter.loading')).toBeInTheDocument();
    });
  });

  it('should open create drawer on button click', async () => {
    mockGetRecords.mockResolvedValue([]);

    render(<AcceptanceTab projectId={1} />);

    await waitFor(() => {
      expect(screen.getByText('deliveryCenter.acceptance.create')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('deliveryCenter.acceptance.create'));

    await waitFor(() => {
      expect(screen.getByTestId('drawer')).toBeInTheDocument();
    });
  });

  it('should create a new acceptance record', async () => {
    mockGetRecords.mockResolvedValue([]);
    mockCreateRecord.mockResolvedValue({ id: 2 });

    render(<AcceptanceTab projectId={1} />);

    await waitFor(() => {
      expect(screen.getByText('deliveryCenter.acceptance.create')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('deliveryCenter.acceptance.create'));

    await waitFor(() => {
      expect(screen.getByTestId('drawer')).toBeInTheDocument();
    });

    const typeSelect = screen.getByRole('combobox');
    fireEvent.change(typeSelect, { target: { value: 'poc_final' } });

    const titleInput = screen.getByPlaceholderText('deliveryCenter.acceptance.pleaseEnterTitle');
    fireEvent.change(titleInput, { target: { value: 'New Record' } });

    const saveButton = screen.getByTestId('drawer-action-save');
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(mockCreateRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          acceptance_type: 'poc_final',
          title: 'New Record',
          project_id: 1,
        }),
        'pl-1'
      );
    });
  });

  it('should warn when creating without required fields', async () => {
    mockGetRecords.mockResolvedValue([]);

    render(<AcceptanceTab projectId={1} />);

    await waitFor(() => {
      expect(screen.getByText('deliveryCenter.acceptance.create')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('deliveryCenter.acceptance.create'));

    await waitFor(() => {
      expect(screen.getByTestId('drawer-action-save')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('drawer-action-save'));

    expect(mockCreateRecord).not.toHaveBeenCalled();
  });

  it('should show delete confirmation on delete click', async () => {
    mockGetRecords.mockResolvedValue([
      {
        id: 1,
        acceptance_type: 'poc_final',
        title: 'Delete Me',
        created_at: '2026-05-01T10:00:00Z',
        status: 'completed',
      },
    ]);

    render(<AcceptanceTab projectId={1} />);

    await waitFor(() => {
      expect(screen.getByText('Delete Me')).toBeInTheDocument();
    });

    const deleteButtons = screen.getAllByTitle('common.delete');
    fireEvent.click(deleteButtons[0]);

    await waitFor(() => {
      expect(screen.getByText('deliveryCenter.ops.confirmDelete')).toBeInTheDocument();
    });
  });

  it('should delete record after confirmation', async () => {
    mockGetRecords.mockResolvedValue([
      {
        id: 1,
        acceptance_type: 'poc_final',
        title: 'Delete Me',
        created_at: '2026-05-01T10:00:00Z',
        status: 'completed',
      },
    ]);
    mockDeleteRecord.mockResolvedValue({ deleted: true });

    render(<AcceptanceTab projectId={1} />);

    await waitFor(() => {
      expect(screen.getByText('Delete Me')).toBeInTheDocument();
    });

    const deleteButtons = screen.getAllByTitle('common.delete');
    fireEvent.click(deleteButtons[0]);

    await waitFor(() => {
      expect(screen.getByText('deliveryCenter.ops.confirmDelete')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('deliveryCenter.ops.confirmDelete'));

    await waitFor(() => {
      expect(mockDeleteRecord).toHaveBeenCalledWith(1, 'pl-1');
    });
  });

  it('should open detail drawer on view click', async () => {
    mockGetRecords.mockResolvedValue([
      {
        id: 1,
        acceptance_type: 'poc_final',
        title: 'View Me',
        content: 'Detailed content',
        signed_by: 'Jane',
        signed_at: '2026-05-01',
        created_at: '2026-05-01T10:00:00Z',
        created_by: 'admin',
        status: 'completed',
      },
    ]);

    render(<AcceptanceTab projectId={1} />);

    await waitFor(() => {
      expect(screen.getByText('View Me')).toBeInTheDocument();
    });

    const viewButtons = screen.getAllByTitle('deliveryCenter.acceptance.viewDetail');
    fireEvent.click(viewButtons[0]);

    await waitFor(() => {
      expect(screen.getByText('deliveryCenter.acceptance.detailTitle')).toBeInTheDocument();
    });
  });

  it('should handle load error', async () => {
    mockGetRecords.mockRejectedValue(new Error('Network error'));

    render(<AcceptanceTab projectId={1} />);

    await waitFor(() => {
      expect(mockGetRecords).toHaveBeenCalled();
    });
  });

  it('should handle create error', async () => {
    mockGetRecords.mockResolvedValue([]);
    mockCreateRecord.mockRejectedValue(new Error('Create failed'));

    render(<AcceptanceTab projectId={1} />);

    await waitFor(() => {
      expect(screen.getByText('deliveryCenter.acceptance.create')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('deliveryCenter.acceptance.create'));

    await waitFor(() => {
      expect(screen.getByTestId('drawer-action-save')).toBeInTheDocument();
    });

    const typeSelect = screen.getByRole('combobox');
    fireEvent.change(typeSelect, { target: { value: 'poc_final' } });

    const titleInput = screen.getByPlaceholderText('deliveryCenter.acceptance.pleaseEnterTitle');
    fireEvent.change(titleInput, { target: { value: 'Test' } });

    fireEvent.click(screen.getByTestId('drawer-action-save'));

    await waitFor(() => {
      expect(mockCreateRecord).toHaveBeenCalled();
    });
  });
});
