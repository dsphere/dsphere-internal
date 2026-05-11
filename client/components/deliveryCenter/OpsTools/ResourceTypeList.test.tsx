import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import '@testing-library/jest-dom';
import ResourceTypeList from './ResourceTypeList';
import { deliveryCenterApi } from '../api/deliveryCenterApi';
import { useLanguage } from '../../../contexts/useLanguage';
import { useNotification } from '../../../contexts/useNotification';

// Mock API
jest.mock('../api/deliveryCenterApi', () => ({
  deliveryCenterApi: {
    getResourceTypes: jest.fn(),
    deleteResourceType: jest.fn(),
    createResourceType: jest.fn(),
    updateResourceType: jest.fn(),
  },
}));

// Mock contexts
jest.mock('../../../contexts/useLanguage', () => ({
  useLanguage: () => ({ t: (key: string) => key }),
}));
jest.mock('../../../contexts/useNotification', () => ({
  useNotification: () => ({ showNotification: jest.fn(), showApiError: jest.fn() }),
}));

// Mock StandardCardList
jest.mock('../../uicontrols/StandardCardList', () => ({
  __esModule: true,
  default: ({ title, headerActions, children }: any) => (
    <div data-testid="standard-card-list">
      <div data-testid="card-list-title">{title}</div>
      <div data-testid="card-list-header-actions">{headerActions}</div>
      <div data-testid="card-list-content">{children}</div>
    </div>
  ),
  STANDARD_CARD_LIST_STYLES: {
    listWrapper: 'list-wrapper',
    listTable: 'list-table',
    listHeadRow: 'list-head-row',
    listHeadCell: 'list-head-cell',
    listRow: 'list-row',
    listCell: 'list-cell',
  },
}));

// Mock ResourceTypeEditor
jest.mock('./ResourceTypeEditor', () => ({
  __esModule: true,
  default: ({ isOpen, onClose, onSaved, editing }: any) =>
    isOpen ? (
      <div data-testid="resource-type-editor">
        <div data-testid="editor-editing">{editing ? editing.id : 'null'}</div>
        <button data-testid="editor-close" onClick={onClose}>Close</button>
        <button data-testid="editor-saved" onClick={onSaved}>Saved</button>
      </div>
    ) : null,
}));

// Mock lucide-react icons
jest.mock('lucide-react', () => ({
  Plus: () => <span data-testid="icon-plus">Plus</span>,
  Edit2: () => <span data-testid="icon-edit">Edit</span>,
  Trash2: () => <span data-testid="icon-trash">Trash</span>,
  RefreshCw: () => <span data-testid="icon-refresh">Refresh</span>,
  FolderOpen: () => <span data-testid="icon-folder">Folder</span>,
}));

const mockApi = deliveryCenterApi as jest.Mocked<typeof deliveryCenterApi>;

describe('ResourceTypeList', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  const waitForDataLoad = async () => {
    await waitFor(() => {
      expect(mockApi.getResourceTypes).toHaveBeenCalled();
    });
  };

  it('renders loading then shows resource type list', async () => {
    mockApi.getResourceTypes.mockResolvedValue([
      { id: '1', name: '云主机', description: '云服务器', isSystem: true, fields: [] },
      { id: '2', name: '数据库', description: '数据库服务', isSystem: false, fields: [] },
    ]);

    render(<ResourceTypeList />);

    // Initially may show loading state
    await waitForDataLoad();

    // Should display the resource types
    await screen.findByText('云主机');
    expect(screen.getByText('数据库')).toBeInTheDocument();
  });

  it('shows system types without delete button', async () => {
    mockApi.getResourceTypes.mockResolvedValue([
      { id: '1', name: '云主机', isSystem: true, description: '', fields: [] },
    ]);

    render(<ResourceTypeList />);

    await waitForDataLoad();
    await screen.findByText('云主机');

    // System type should show edit button but not delete
    const editButtons = screen.getAllByTitle(/common.edit/i);
    expect(editButtons.length).toBeGreaterThan(0);

    // No delete button for system types
    const deleteButtons = screen.queryAllByTitle(/common.delete/i);
    expect(deleteButtons.length).toBe(0);
  });

  it('shows delete button for non-system types', async () => {
    mockApi.getResourceTypes.mockResolvedValue([
      { id: '2', name: '自定义类型', isSystem: false, description: '', fields: [] },
    ]);

    render(<ResourceTypeList />);

    await waitForDataLoad();
    await screen.findByText('自定义类型');

    // Non-system type should have both edit and delete buttons
    expect(screen.getByTitle(/common.edit/i)).toBeInTheDocument();
    expect(screen.getByTitle(/common.delete/i)).toBeInTheDocument();
  });

  it('calls delete API when delete is clicked and confirmed', async () => {
    // Mock window.confirm to return true
    const originalConfirm = window.confirm;
    window.confirm = jest.fn().mockReturnValue(true);

    mockApi.getResourceTypes.mockResolvedValue([
      { id: '2', name: '自定义类型', isSystem: false, description: '', fields: [] },
    ]);
    mockApi.deleteResourceType.mockResolvedValue({});

    render(<ResourceTypeList />);

    await waitForDataLoad();
    await screen.findByText('自定义类型');

    // Click delete button
    fireEvent.click(screen.getByTitle(/common.delete/i));

    // Confirm dialog should have been called
    expect(window.confirm).toHaveBeenCalled();

    // Delete API should have been called
    await waitFor(() => {
      expect(mockApi.deleteResourceType).toHaveBeenCalledWith('2');
    });

    // Restore original confirm
    window.confirm = originalConfirm;
  });

  it('does not call delete API when confirm is cancelled', async () => {
    // Mock window.confirm to return false
    const originalConfirm = window.confirm;
    window.confirm = jest.fn().mockReturnValue(false);

    mockApi.getResourceTypes.mockResolvedValue([
      { id: '2', name: '自定义类型', isSystem: false, description: '', fields: [] },
    ]);

    render(<ResourceTypeList />);

    await waitForDataLoad();
    await screen.findByText('自定义类型');

    // Click delete button
    fireEvent.click(screen.getByTitle(/common.delete/i));

    // Confirm should have been called but returned false
    expect(window.confirm).toHaveBeenCalled();
    expect(mockApi.deleteResourceType).not.toHaveBeenCalled();

    // Restore original confirm
    window.confirm = originalConfirm;
  });

  it('renders empty state when no resource types', async () => {
    mockApi.getResourceTypes.mockResolvedValue([]);

    render(<ResourceTypeList />);

    await waitForDataLoad();

    // Should show no data message
    await screen.findByText(/暂无数据|noData/);
  });

  it('refreshes data when refresh button is clicked', async () => {
    mockApi.getResourceTypes.mockResolvedValue([]);

    render(<ResourceTypeList />);

    await waitForDataLoad();

    // Click refresh button
    fireEvent.click(screen.getByText('Refresh').closest('button')!);

    // getResourceTypes should have been called again
    await waitFor(() => {
      expect(mockApi.getResourceTypes).toHaveBeenCalledTimes(2);
    });
  });

  describe('Editor Integration', () => {
    it('opens editor in create mode when create button is clicked', async () => {
      mockApi.getResourceTypes.mockResolvedValue([]);

      render(<ResourceTypeList />);

      await waitForDataLoad();

      // Click create button
      fireEvent.click(screen.getByTestId('icon-plus').closest('button')!);

      // Editor should open in create mode (null editing)
      await waitFor(() => {
        expect(screen.getByTestId('editor-editing')).toHaveTextContent('null');
      });
    });

    it('opens editor in edit mode when edit button is clicked', async () => {
      mockApi.getResourceTypes.mockResolvedValue([
        { id: '2', name: '自定义类型', isSystem: false, description: '', fields: [] },
      ]);

      render(<ResourceTypeList />);

      await waitForDataLoad();
      await screen.findByText('自定义类型');

      // Click edit button
      fireEvent.click(screen.getByTitle(/common.edit/i));

      // Editor should open with editing set to the item
      await waitFor(() => {
        expect(screen.getByTestId('editor-editing')).toHaveTextContent('2');
      });
    });

    it('closes editor and reloads data when saved', async () => {
      mockApi.getResourceTypes.mockResolvedValue([]);
      mockApi.getResourceTypes.mockResolvedValueOnce([]).mockResolvedValueOnce([
        { id: '2', name: '新类型', isSystem: false, description: '', fields: [] },
      ]);

      render(<ResourceTypeList />);

      await waitForDataLoad();

      // Open editor
      fireEvent.click(screen.getByTestId('icon-plus').closest('button')!);
      await waitFor(() => {
        expect(screen.getByTestId('resource-type-editor')).toBeInTheDocument();
      });

      // Click saved button (simulating editor save)
      fireEvent.click(screen.getByTestId('editor-saved'));

      // Editor should close
      await waitFor(() => {
        expect(screen.queryByTestId('resource-type-editor')).not.toBeInTheDocument();
      });

      // Data should reload
      expect(mockApi.getResourceTypes).toHaveBeenCalled();
    });

    it('closes editor when close is clicked', async () => {
      mockApi.getResourceTypes.mockResolvedValue([]);

      render(<ResourceTypeList />);

      await waitForDataLoad();

      // Open editor
      fireEvent.click(screen.getByTestId('icon-plus').closest('button')!);
      await waitFor(() => {
        expect(screen.getByTestId('resource-type-editor')).toBeInTheDocument();
      });

      // Click close button
      fireEvent.click(screen.getByTestId('editor-close'));

      // Editor should close
      await waitFor(() => {
        expect(screen.queryByTestId('resource-type-editor')).not.toBeInTheDocument();
      });
    });
  });

  describe('Load Edge Cases', () => {
    it('handles non-array response during load', async () => {
      mockApi.getResourceTypes.mockResolvedValue(null as any);

      render(<ResourceTypeList />);

      await waitForDataLoad();

      // Should handle null and show empty state
      await screen.findByText(/暂无数据|noData/);
    });

    it('handles loading state correctly', async () => {
      // First call takes time, second returns empty
      mockApi.getResourceTypes.mockImplementation(() => new Promise(resolve => setTimeout(() => resolve([]), 100)));

      render(<ResourceTypeList />);

      // Initially shows loading
      expect(screen.queryByText(/暂无数据|noData/)).not.toBeInTheDocument();

      // Wait for load to complete
      await waitForDataLoad();
      await screen.findByText(/暂无数据|noData/);
    });
  });
});
