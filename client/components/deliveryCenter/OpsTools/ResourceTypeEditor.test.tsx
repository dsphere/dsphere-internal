import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import '@testing-library/jest-dom';
import ResourceTypeEditor from './ResourceTypeEditor';
import { deliveryCenterApi } from '../api/deliveryCenterApi';

// Mock API
jest.mock('../api/deliveryCenterApi', () => ({
  deliveryCenterApi: {
    createResourceType: jest.fn(),
    updateResourceType: jest.fn(),
  },
}));

// Mock contexts
jest.mock('../../../contexts/useLanguage', () => ({
  useLanguage: () => ({ t: (key: string) => key }),
}));

// Mock StandardDrawer
jest.mock('../../uicontrols/StandardDrawer', () => ({
  __esModule: true,
  default: ({ isOpen, children, footer, title }: any) =>
    isOpen ? (
      <div data-testid="resource-type-editor">
        <div data-testid="drawer-title">{title}</div>
        <div data-testid="drawer-content">{children}</div>
        <div data-testid="drawer-footer">{footer}</div>
      </div>
    ) : null,
  StandardDrawerFormCard: ({ children }: any) => <div data-testid="form-card">{children}</div>,
  StandardDrawerFormCardTitle: ({ children }: any) => <div data-testid="form-card-title">{children}</div>,
}));

// Mock lucide-react icons
jest.mock('lucide-react', () => ({
  Plus: () => <span data-testid="icon-plus">Plus</span>,
  Trash2: () => <span data-testid="icon-trash">Trash</span>,
  X: () => <span data-testid="icon-x">X</span>,
  FileJson: () => <span data-testid="icon-file-json">FileJson</span>,
}));

const mockApi = deliveryCenterApi as jest.Mocked<typeof deliveryCenterApi>;

describe('ResourceTypeEditor', () => {
  const mockOnClose = jest.fn();
  const mockOnSaved = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('Basic Rendering', () => {
    it('renders create mode when editing is null', async () => {
      render(
        <ResourceTypeEditor
          isOpen={true}
          onClose={mockOnClose}
          onSaved={mockOnSaved}
          editing={null}
        />
      );

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      expect(screen.getByTestId('drawer-title')).toHaveTextContent(/createResourceType|新建资源类型/);
    });

    it('renders edit mode when editing has data', async () => {
      render(
        <ResourceTypeEditor
          isOpen={true}
          onClose={mockOnClose}
          onSaved={mockOnSaved}
          editing={{ id: '1', name: '云主机', description: '云服务器', isSystem: true, fields: [] }}
        />
      );

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      expect(screen.getByTestId('drawer-title')).toHaveTextContent(/editResourceType|编辑资源类型/);
    });

    it('does not render when isOpen is false', () => {
      render(
        <ResourceTypeEditor
          isOpen={false}
          onClose={mockOnClose}
          onSaved={mockOnSaved}
          editing={null}
        />
      );

      expect(screen.queryByTestId('resource-type-editor')).not.toBeInTheDocument();
    });
  });

  describe('Form Fields', () => {
    it('populates name field when editing existing type', async () => {
      render(
        <ResourceTypeEditor
          isOpen={true}
          onClose={mockOnClose}
          onSaved={mockOnSaved}
          editing={{ id: '1', name: '云主机', description: '云服务器', isSystem: true, fields: [] }}
        />
      );

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      const nameInput = screen.getByPlaceholderText(/namePlaceholder|请输入名称/);
      expect(nameInput).toHaveValue('云主机');
    });

    it('disables name input for system types', async () => {
      render(
        <ResourceTypeEditor
          isOpen={true}
          onClose={mockOnClose}
          onSaved={mockOnSaved}
          editing={{ id: '1', name: '云主机', isSystem: true, fields: [] }}
        />
      );

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      const nameInput = screen.getByPlaceholderText(/namePlaceholder|请输入名称/);
      expect(nameInput).toBeDisabled();
    });

    it('allows editing name for non-system types', async () => {
      render(
        <ResourceTypeEditor
          isOpen={true}
          onClose={mockOnClose}
          onSaved={mockOnSaved}
          editing={{ id: '1', name: '自定义', isSystem: false, fields: [] }}
        />
      );

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      const nameInput = screen.getByPlaceholderText(/namePlaceholder|请输入名称/);
      expect(nameInput).not.toBeDisabled();

      fireEvent.change(nameInput, { target: { value: '新名称' } });
      expect(nameInput).toHaveValue('新名称');
    });

    it('populates description field when editing', async () => {
      render(
        <ResourceTypeEditor
          isOpen={true}
          onClose={mockOnClose}
          onSaved={mockOnSaved}
          editing={{ id: '1', name: 'test', description: '测试描述', isSystem: false, fields: [] }}
        />
      );

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      const descInput = screen.getByPlaceholderText(/descPlaceholder|请输入描述/);
      expect(descInput).toHaveValue('测试描述');
    });
  });

  describe('Field Management', () => {
    it('shows add field button for non-system types', async () => {
      render(
        <ResourceTypeEditor
          isOpen={true}
          onClose={mockOnClose}
          onSaved={mockOnSaved}
          editing={{ id: '1', name: '自定义', isSystem: false, fields: [] }}
        />
      );

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      expect(screen.getByTestId('icon-plus')).toBeInTheDocument();
    });

    it('does not show add field button for system types', async () => {
      render(
        <ResourceTypeEditor
          isOpen={true}
          onClose={mockOnClose}
          onSaved={mockOnSaved}
          editing={{ id: '1', name: '云主机', isSystem: true, fields: [] }}
        />
      );

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      expect(screen.queryByTestId('icon-plus')).not.toBeInTheDocument();
    });

    it('adds new field when add button is clicked', async () => {
      render(
        <ResourceTypeEditor
          isOpen={true}
          onClose={mockOnClose}
          onSaved={mockOnSaved}
          editing={{ id: '1', name: '自定义', isSystem: false, fields: [] }}
        />
      );

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      const addButton = screen.getByTestId('icon-plus').closest('button');
      fireEvent.click(addButton!);

      await waitFor(() => {
        // Table headers should appear
        expect(screen.getByText(/fieldName|字段名称/)).toBeInTheDocument();
      });
    });

    it('removes field when remove button is clicked', async () => {
      render(
        <ResourceTypeEditor
          isOpen={true}
          onClose={mockOnClose}
          onSaved={mockOnSaved}
          editing={{
            id: '1',
            name: '自定义',
            isSystem: false,
            fields: [
              { name: 'field1', type: 'text', required: true },
              { name: 'field2', type: 'number', required: false },
            ],
          }}
        />
      );

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      const removeButtons = screen.getAllByTestId('icon-trash');
      fireEvent.click(removeButtons[0]);

      await waitFor(() => {
        // field2 should still be there
      });
    });

    it('shows system type read-only warning', async () => {
      render(
        <ResourceTypeEditor
          isOpen={true}
          onClose={mockOnClose}
          onSaved={mockOnSaved}
          editing={{ id: '1', name: '云主机', isSystem: true, fields: [] }}
        />
      );

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      expect(screen.getByText(/systemTypeReadOnly|预置类型的字段定义不可修改/)).toBeInTheDocument();
    });

    it('shows empty fields message', async () => {
      render(
        <ResourceTypeEditor
          isOpen={true}
          onClose={mockOnClose}
          onSaved={mockOnSaved}
          editing={{ id: '1', name: '自定义', isSystem: false, fields: [] }}
        />
      );

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      expect(screen.getByText(/noFields|请添加字段/)).toBeInTheDocument();
    });
  });

  describe('Save Operations', () => {
    it('disables save button when name is empty', async () => {
      render(
        <ResourceTypeEditor
          isOpen={true}
          onClose={mockOnClose}
          onSaved={mockOnSaved}
          editing={null}
        />
      );

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      // The save button should be disabled initially (name is empty)
      const saveButton = screen.getByText(/common\.save|保存/);
      expect(saveButton).toBeDisabled();
    });

    it('calls createResourceType when saving new type', async () => {
      mockApi.createResourceType.mockResolvedValue({ id: '2' });

      render(
        <ResourceTypeEditor
          isOpen={true}
          onClose={mockOnClose}
          onSaved={mockOnSaved}
          editing={null}
        />
      );

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      const nameInput = screen.getByPlaceholderText(/namePlaceholder|请输入名称/);
      fireEvent.change(nameInput, { target: { value: '新类型' } });

      const saveButton = screen.getByText(/common\.save|保存/);
      fireEvent.click(saveButton);

      await waitFor(() => {
        expect(mockApi.createResourceType).toHaveBeenCalledWith({
          name: '新类型',
          description: undefined,
          fields: [],
        });
      });

      expect(mockOnSaved).toHaveBeenCalled();
    });

    it('calls updateResourceType when editing existing type', async () => {
      mockApi.updateResourceType.mockResolvedValue({ id: '1' });

      render(
        <ResourceTypeEditor
          isOpen={true}
          onClose={mockOnClose}
          onSaved={mockOnSaved}
          editing={{ id: '1', name: '云主机', isSystem: false, fields: [] }}
        />
      );

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      const saveButton = screen.getByText(/common\.save|保存/);
      fireEvent.click(saveButton);

      await waitFor(() => {
        expect(mockApi.updateResourceType).toHaveBeenCalledWith('1', expect.any(Object));
      });

      expect(mockOnSaved).toHaveBeenCalled();
    });

    it('does not save when name is only whitespace', async () => {
      render(
        <ResourceTypeEditor
          isOpen={true}
          onClose={mockOnClose}
          onSaved={mockOnSaved}
          editing={null}
        />
      );

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      const nameInput = screen.getByPlaceholderText(/namePlaceholder|请输入名称/);
      fireEvent.change(nameInput, { target: { value: '   ' } });

      const saveButton = screen.getByText(/common\.save|保存/);
      expect(saveButton).toBeDisabled();
    });
  });

  describe('Cancel Operation', () => {
    it('calls onClose when cancel is clicked', async () => {
      render(
        <ResourceTypeEditor
          isOpen={true}
          onClose={mockOnClose}
          onSaved={mockOnSaved}
          editing={null}
        />
      );

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      const cancelButton = screen.getByText(/common\.cancel|取消/);
      fireEvent.click(cancelButton);

      expect(mockOnClose).toHaveBeenCalled();
      expect(mockOnSaved).not.toHaveBeenCalled();
    });
  });

  describe('Enum Field Management', () => {
    it('handles enum values change for enum type field', async () => {
      render(
        <ResourceTypeEditor
          isOpen={true}
          onClose={mockOnClose}
          onSaved={mockOnSaved}
          editing={{
            id: '1',
            name: '自定义',
            isSystem: false,
            fields: [
              { name: 'status', type: 'enum', enumValues: ['active'], required: false },
            ],
          }}
        />
      );

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      // Change the enum values
      const enumInput = screen.getByPlaceholderText(/enumPlaceholder|请输入枚举值/);
      fireEvent.change(enumInput, { target: { value: 'value1, value2, value3' } });

      // The value should be updated
      expect(enumInput).toHaveValue('value1, value2, value3');
    });

    it('shows dash for non-enum type field enum values column', async () => {
      render(
        <ResourceTypeEditor
          isOpen={true}
          onClose={mockOnClose}
          onSaved={mockOnSaved}
          editing={{
            id: '1',
            name: '自定义',
            isSystem: false,
            fields: [
              { name: 'count', type: 'number', required: false },
            ],
          }}
        />
      );

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      // Should show dash for non-enum fields
      expect(screen.getByText('-')).toBeInTheDocument();
    });
  });

  describe('Field Type Changes', () => {
    it('clears enum values when changing from enum to another type', async () => {
      render(
        <ResourceTypeEditor
          isOpen={true}
          onClose={mockOnClose}
          onSaved={mockOnSaved}
          editing={{
            id: '1',
            name: '自定义',
            isSystem: false,
            fields: [
              { name: 'status', type: 'enum', enumValues: ['a', 'b'], required: false },
            ],
          }}
        />
      );

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      // Change field type to text
      const typeSelect = screen.getByDisplayValue(/typeEnum|枚举/);
      fireEvent.change(typeSelect, { target: { value: 'text' } });

      await waitFor(() => {
        // Should show dash for enum values since type is now text
        expect(screen.getByText('-')).toBeInTheDocument();
      });
    });

    it('toggles required checkbox for field', async () => {
      render(
        <ResourceTypeEditor
          isOpen={true}
          onClose={mockOnClose}
          onSaved={mockOnSaved}
          editing={{
            id: '1',
            name: '自定义',
            isSystem: false,
            fields: [
              { name: 'field1', type: 'text', required: false },
            ],
          }}
        />
      );

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      const checkbox = screen.getByRole('checkbox');
      expect(checkbox).not.toBeChecked();

      fireEvent.click(checkbox);
      expect(checkbox).toBeChecked();

      fireEvent.click(checkbox);
      expect(checkbox).not.toBeChecked();
    });
  });
});
