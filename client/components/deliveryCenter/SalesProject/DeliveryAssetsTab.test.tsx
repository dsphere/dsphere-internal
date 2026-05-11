import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import DeliveryAssetsTab from '../SalesProject/DeliveryAssetsTab';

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

jest.mock('lucide-react', () => ({
  Package: () => <span data-testid="icon-package" />,
  Monitor: () => <span data-testid="icon-monitor" />,
  Code: () => <span data-testid="icon-code" />,
  Plus: () => <span data-testid="icon-plus" />,
  Trash2: (props: any) => <button data-testid="icon-trash" onClick={props.onClick} />,
  Edit2: (props: any) => <button data-testid="icon-edit" onClick={props.onClick} />,
  Save: () => <span data-testid="icon-save" />,
  X: () => <span data-testid="icon-x" />,
}));

const mockFetch = jest.fn();
global.fetch = mockFetch as any;

function mockFetchResponse(data: any) {
  mockFetch.mockResolvedValue({
    ok: true,
    json: async () => data,
  });
}

function mockFetchWithAssets(assets: any[]) {
  mockFetchResponse({
    code: 0,
    data: {
      currentStage: 'poc',
      outputs: {
        delivery_assets: { assets },
      },
    },
  });
}

describe('DeliveryAssetsTab', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should show loading state initially', async () => {
    mockFetch.mockReturnValue(new Promise(() => {}));
    render(<DeliveryAssetsTab projectId={1} />);

    expect(screen.getByText('deliveryCenter.loading')).toBeInTheDocument();
  });

  it('should load and display assets grouped by type', async () => {
    mockFetchWithAssets([
      { id: 1, type: 'image', name: 'Docker Image A', version: 'v1.0' },
      { id: 2, type: 'client', name: 'Client Package B', version: 'v2.0' },
      { id: 3, type: 'code', name: 'Code Branch C', version: 'v3.0' },
    ]);

    render(<DeliveryAssetsTab projectId={1} />);

    await waitFor(() => {
      expect(screen.getByText('Docker Image A')).toBeInTheDocument();
    });
    expect(screen.getByText('Client Package B')).toBeInTheDocument();
    expect(screen.getByText('Code Branch C')).toBeInTheDocument();
  });

  it('should show empty state when no assets', async () => {
    mockFetchWithAssets([]);

    render(<DeliveryAssetsTab projectId={1} />);

    await waitFor(() => {
      const noDataElements = screen.getAllByText('deliveryCenter.assets.noData');
      expect(noDataElements.length).toBe(3);
    });
  });

  it('should handle missing phase data', async () => {
    mockFetchResponse({ code: 0, data: null });

    render(<DeliveryAssetsTab projectId={1} />);

    await waitFor(() => {
      expect(screen.getByText('deliveryCenter.assets.title')).toBeInTheDocument();
    });
  });

  it('should handle load error', async () => {
    mockFetch.mockRejectedValue(new Error('Network error'));

    render(<DeliveryAssetsTab projectId={1} />);

    await waitFor(() => {
      expect(screen.getByText('deliveryCenter.assets.title')).toBeInTheDocument();
    });
  });

  it('should open add form on button click', async () => {
    mockFetchWithAssets([]);

    render(<DeliveryAssetsTab projectId={1} />);

    await waitFor(() => {
      expect(screen.getByText('deliveryCenter.assets.add')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('deliveryCenter.assets.add'));

    await waitFor(() => {
      expect(screen.getByText('deliveryCenter.assets.type')).toBeInTheDocument();
    });
  });

  it('should add a new asset', async () => {
    mockFetchWithAssets([]);

    render(<DeliveryAssetsTab projectId={1} />);

    await waitFor(() => {
      expect(screen.getByText('deliveryCenter.assets.add')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('deliveryCenter.assets.add'));

    await waitFor(() => {
      expect(screen.getByText('deliveryCenter.assets.type')).toBeInTheDocument();
    });

    const nameInput = screen.getByPlaceholderText('deliveryCenter.assets.namePlaceholder');
    fireEvent.change(nameInput, { target: { value: 'New Asset' } });

    const saveButtons = screen.getAllByText('common.save');
    fireEvent.click(saveButtons[saveButtons.length - 1]);

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/delivery-phase/output'),
        expect.objectContaining({ method: 'PUT' })
      );
    });
  });

  it('should warn when adding asset without name', async () => {
    mockFetchWithAssets([]);

    render(<DeliveryAssetsTab projectId={1} />);

    await waitFor(() => {
      expect(screen.getByText('deliveryCenter.assets.add')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('deliveryCenter.assets.add'));

    await waitFor(() => {
      expect(screen.getByText('deliveryCenter.assets.type')).toBeInTheDocument();
    });

    const saveButtons = screen.getAllByText('common.save');
    fireEvent.click(saveButtons[saveButtons.length - 1]);

    expect(mockFetch).not.toHaveBeenCalledWith(
      expect.stringContaining('/delivery-phase/output'),
      expect.any(Object)
    );
  });

  it('should display asset version when available', async () => {
    mockFetchWithAssets([
      { id: 1, type: 'image', name: 'Versioned Asset', version: 'v2.1.0', description: 'Test desc' },
    ]);

    render(<DeliveryAssetsTab projectId={1} />);

    await waitFor(() => {
      expect(screen.getByText('Versioned Asset')).toBeInTheDocument();
    });
    expect(screen.getByText(/v2.1.0/)).toBeInTheDocument();
    expect(screen.getByText('Test desc')).toBeInTheDocument();
  });

  it('should cancel form', async () => {
    mockFetchWithAssets([]);

    render(<DeliveryAssetsTab projectId={1} />);

    await waitFor(() => {
      expect(screen.getByText('deliveryCenter.assets.add')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('deliveryCenter.assets.add'));

    await waitFor(() => {
      expect(screen.getByText('deliveryCenter.assets.type')).toBeInTheDocument();
    });

    const cancelButtons = screen.getAllByText('common.cancel');
    fireEvent.click(cancelButtons[cancelButtons.length - 1]);

    expect(mockFetch).not.toHaveBeenCalledWith(
      expect.stringContaining('/delivery-phase/output'),
      expect.any(Object)
    );
  });

  it('should edit an existing asset', async () => {
    mockFetchWithAssets([
      { id: 1, type: 'image', name: 'Edit Me', version: 'v1.0', description: 'Original' },
    ]);

    render(<DeliveryAssetsTab projectId={1} />);

    await waitFor(() => {
      expect(screen.getByText('Edit Me')).toBeInTheDocument();
    });

    const editIcons = screen.getAllByTestId('icon-edit');
    fireEvent.click(editIcons[0]);

    await waitFor(() => {
      const nameInput = screen.getByDisplayValue('Edit Me');
      expect(nameInput).toBeInTheDocument();
    });

    fireEvent.change(screen.getByDisplayValue('Edit Me'), { target: { value: 'Updated Name' } });

    const saveButtons = screen.getAllByText('common.save');
    fireEvent.click(saveButtons[saveButtons.length - 1]);

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/delivery-phase/output'),
        expect.objectContaining({ method: 'PUT' })
      );
    });
  });

  it('should delete an asset', async () => {
    mockFetchWithAssets([
      { id: 1, type: 'image', name: 'Delete Me', version: 'v1.0' },
    ]);

    render(<DeliveryAssetsTab projectId={1} />);

    await waitFor(() => {
      expect(screen.getByText('Delete Me')).toBeInTheDocument();
    });

    const deleteIcons = screen.getAllByTestId('icon-trash');
    fireEvent.click(deleteIcons[0]);

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/delivery-phase/output'),
        expect.objectContaining({ method: 'PUT' })
      );
    });
  });

  it('should handle save error', async () => {
    mockFetchWithAssets([]);

    render(<DeliveryAssetsTab projectId={1} />);

    await waitFor(() => {
      expect(screen.getByText('deliveryCenter.assets.add')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('deliveryCenter.assets.add'));

    await waitFor(() => {
      expect(screen.getByText('deliveryCenter.assets.type')).toBeInTheDocument();
    });

    const nameInput = screen.getByPlaceholderText('deliveryCenter.assets.namePlaceholder');
    fireEvent.change(nameInput, { target: { value: 'New Asset' } });

    mockFetch.mockRejectedValueOnce(new Error('Save failed'));

    const saveButtons = screen.getAllByText('common.save');
    fireEvent.click(saveButtons[saveButtons.length - 1]);

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/delivery-phase/output'),
        expect.any(Object)
      );
    });
  });

  it('should handle delete error', async () => {
    mockFetchWithAssets([
      { id: 1, type: 'image', name: 'Delete Fail', version: 'v1.0' },
    ]);

    render(<DeliveryAssetsTab projectId={1} />);

    await waitFor(() => {
      expect(screen.getByText('Delete Fail')).toBeInTheDocument();
    });

    mockFetch.mockRejectedValueOnce(new Error('Delete failed'));

    const deleteIcons = screen.getAllByTestId('icon-trash');
    fireEvent.click(deleteIcons[0]);

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalled();
    });
  });

  it('should change asset type in form', async () => {
    mockFetchWithAssets([]);

    render(<DeliveryAssetsTab projectId={1} />);

    await waitFor(() => {
      expect(screen.getByText('deliveryCenter.assets.add')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('deliveryCenter.assets.add'));

    await waitFor(() => {
      expect(screen.getByText('deliveryCenter.assets.type')).toBeInTheDocument();
    });

    const typeSelect = screen.getByRole('combobox');
    fireEvent.change(typeSelect, { target: { value: 'client' } });

    expect(typeSelect).toHaveValue('client');
  });

  it('should fill version field', async () => {
    mockFetchWithAssets([]);

    render(<DeliveryAssetsTab projectId={1} />);

    await waitFor(() => {
      expect(screen.getByText('deliveryCenter.assets.add')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('deliveryCenter.assets.add'));

    await waitFor(() => {
      expect(screen.getByPlaceholderText('v1.0.0')).toBeInTheDocument();
    });

    const versionInput = screen.getByPlaceholderText('v1.0.0');
    fireEvent.change(versionInput, { target: { value: 'v2.0.0' } });

    expect(versionInput).toHaveValue('v2.0.0');
  });

  it('should display asset count per type', async () => {
    mockFetchWithAssets([
      { id: 1, type: 'image', name: 'Image 1' },
      { id: 2, type: 'image', name: 'Image 2' },
      { id: 3, type: 'client', name: 'Client 1' },
    ]);

    render(<DeliveryAssetsTab projectId={1} />);

    await waitFor(() => {
      expect(screen.getByText('(2)')).toBeInTheDocument();
      expect(screen.getByText('(1)')).toBeInTheDocument();
    });
  });
});
