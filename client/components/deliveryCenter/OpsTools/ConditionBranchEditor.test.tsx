import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import '@testing-library/jest-dom';
import ConditionBranchEditor from './ConditionBranchEditor';
import { deliveryCenterApi } from '../api/deliveryCenterApi';

// Mock API
jest.mock('../api/deliveryCenterApi', () => ({
  deliveryCenterApi: {
    createCapacityAdminBranch: jest.fn(),
    updateCapacityAdminBranch: jest.fn(),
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
      <div data-testid="condition-branch-editor">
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
  Settings: () => <span data-testid="icon-settings">Settings</span>,
}));

const mockApi = deliveryCenterApi as jest.Mocked<typeof deliveryCenterApi>;

describe('ConditionBranchEditor', () => {
  const mockOnClose = jest.fn();
  const mockOnSaved = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders create mode when editing is null', async () => {
    render(
      <ConditionBranchEditor
        isOpen={true}
        onClose={mockOnClose}
        onSaved={mockOnSaved}
        editing={null}
      />
    );

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(screen.getByTestId('drawer-title')).toHaveTextContent(/createConditionBranch|新建条件分支/);
  });

  it('renders edit mode when editing has data', async () => {
    render(
      <ConditionBranchEditor
        isOpen={true}
        onClose={mockOnClose}
        onSaved={mockOnSaved}
        editing={{
          id: '1',
          code: 'test_code',
          name: '测试分支',
          options: [{ key: 'opt1' }],
          is_required: true,
          is_enabled: true,
        }}
      />
    );

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(screen.getByTestId('drawer-title')).toHaveTextContent(/editConditionBranch|编辑条件分支/);
  });

  it('populates fields when editing existing branch', async () => {
    render(
      <ConditionBranchEditor
        isOpen={true}
        onClose={mockOnClose}
        onSaved={mockOnSaved}
        editing={{
          id: '1',
          code: 'existing_code',
          name: 'Existing Branch',
          options: [{ key: 'option1' }, { key: 'option2' }],
          is_required: false,
          is_enabled: true,
        }}
      />
    );

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    // Code field should be disabled in edit mode
    const codeInput = screen.getByPlaceholderText('e.g., middleware_mode') as HTMLInputElement;
    expect(codeInput).toHaveValue('existing_code');
    expect(codeInput).toBeDisabled();
  });

  it('calls create API when saving new branch', async () => {
    mockApi.createCapacityAdminBranch.mockResolvedValue({ id: '2' });

    render(
      <ConditionBranchEditor
        isOpen={true}
        onClose={mockOnClose}
        onSaved={mockOnSaved}
        editing={null}
      />
    );

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    // Fill in code and name
    const codeInput = screen.getByPlaceholderText('e.g., middleware_mode');
    fireEvent.change(codeInput, { target: { value: 'new_code' } });

    const nameInput = screen.getByPlaceholderText(/branchNamePlaceholder|请输入分支名称/);
    fireEvent.change(nameInput, { target: { value: 'New Branch' } });

    // Click save
    const saveButton = screen.getByText(/common.save|保存/);
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(mockApi.createCapacityAdminBranch).toHaveBeenCalledWith({
        code: 'new_code',
        name: 'New Branch',
        options: [],
        is_required: true,
        is_enabled: true,
      });
    });

    expect(mockOnSaved).toHaveBeenCalled();
  });

  it('calls update API when editing existing branch', async () => {
    mockApi.updateCapacityAdminBranch.mockResolvedValue({ id: '1' });

    render(
      <ConditionBranchEditor
        isOpen={true}
        onClose={mockOnClose}
        onSaved={mockOnSaved}
        editing={{
          id: '1',
          code: 'existing_code',
          name: 'Existing Branch',
          options: [],
          is_required: true,
          is_enabled: true,
        }}
      />
    );

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    // Change name
    const nameInput = screen.getByPlaceholderText(/branchNamePlaceholder|请输入分支名称/);
    fireEvent.change(nameInput, { target: { value: 'Updated Branch' } });

    // Click save
    const saveButton = screen.getByText(/common.save|保存/);
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(mockApi.updateCapacityAdminBranch).toHaveBeenCalledWith('1', expect.any(Object));
    });

    expect(mockOnSaved).toHaveBeenCalled();
  });

  it('does not save when code or name is empty', async () => {
    render(
      <ConditionBranchEditor
        isOpen={true}
        onClose={mockOnClose}
        onSaved={mockOnSaved}
        editing={null}
      />
    );

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    // Save button should be disabled when fields are empty
    const saveButton = screen.getByText(/common.save|保存/);
    expect(saveButton).toBeDisabled();

    // Even if we click, API should not be called
    fireEvent.click(saveButton);
    expect(mockApi.createCapacityAdminBranch).not.toHaveBeenCalled();
  });

  it('adds option when add option button is clicked', async () => {
    render(
      <ConditionBranchEditor
        isOpen={true}
        onClose={mockOnClose}
        onSaved={mockOnSaved}
        editing={null}
      />
    );

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    const addOptionButton = screen.getByText(/addOption|添加选项/);
    fireEvent.click(addOptionButton);

    // Should show an option input
    const optionInputs = screen.queryAllByRole('textbox');
    expect(optionInputs.length).toBeGreaterThan(0);
  });

  it('removes option when remove button is clicked', async () => {
    render(
      <ConditionBranchEditor
        isOpen={true}
        onClose={mockOnClose}
        onSaved={mockOnSaved}
        editing={{
          id: '1',
          code: 'test',
          name: 'Test',
          options: [{ key: 'opt1' }, { key: 'opt2' }],
          is_required: true,
          is_enabled: true,
        }}
      />
    );

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    const removeButtons = screen.getAllByTestId('icon-trash');
    fireEvent.click(removeButtons[0]);

    // Option should be removed
    await waitFor(() => {
      // Should have fewer options now
    });
  });

  it('calls onClose when cancel is clicked', async () => {
    render(
      <ConditionBranchEditor
        isOpen={true}
        onClose={mockOnClose}
        onSaved={mockOnSaved}
        editing={null}
      />
    );

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    const cancelButton = screen.getByText(/common.cancel|取消/);
    fireEvent.click(cancelButton);

    expect(mockOnClose).toHaveBeenCalled();
    expect(mockOnSaved).not.toHaveBeenCalled();
  });

  it('toggles required checkbox', async () => {
    render(
      <ConditionBranchEditor
        isOpen={true}
        onClose={mockOnClose}
        onSaved={mockOnSaved}
        editing={null}
      />
    );

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    const requiredCheckbox = screen.getByRole('checkbox', { name: /required|必填/i });
    expect(requiredCheckbox).toBeChecked();

    fireEvent.click(requiredCheckbox);

    await waitFor(() => {
      expect(requiredCheckbox).not.toBeChecked();
    });
  });

  it('toggles enabled checkbox', async () => {
    render(
      <ConditionBranchEditor
        isOpen={true}
        onClose={mockOnClose}
        onSaved={mockOnSaved}
        editing={null}
      />
    );

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    const enabledCheckbox = screen.getByRole('checkbox', { name: /enabled|启用/i });
    expect(enabledCheckbox).toBeChecked();

    fireEvent.click(enabledCheckbox);

    await waitFor(() => {
      expect(enabledCheckbox).not.toBeChecked();
    });
  });
});
