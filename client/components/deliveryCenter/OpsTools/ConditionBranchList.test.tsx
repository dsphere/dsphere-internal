import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import '@testing-library/jest-dom';
import ConditionBranchList from './ConditionBranchList';
import { deliveryCenterApi } from '../api/deliveryCenterApi';

// Mock API
jest.mock('../api/deliveryCenterApi', () => ({
  deliveryCenterApi: {
    getCapacityAdminBranches: jest.fn(),
    deleteCapacityAdminBranch: jest.fn(),
  },
}));

// Mock contexts
jest.mock('../../../contexts/useLanguage', () => ({
  useLanguage: () => ({ t: (key: string) => key }),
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

// Mock lucide-react icons
jest.mock('lucide-react', () => ({
  Plus: () => <span data-testid="icon-plus">Plus</span>,
  Edit2: () => <span data-testid="icon-edit">Edit</span>,
  Trash2: () => <span data-testid="icon-trash">Trash</span>,
  RefreshCw: () => <span data-testid="icon-refresh">Refresh</span>,
  Settings: () => <span data-testid="icon-settings">Settings</span>,
}));

// Mock ConditionBranchEditor
jest.mock('./ConditionBranchEditor', () => ({
  __esModule: true,
  default: ({ isOpen }: any) => (isOpen ? <div data-testid="condition-branch-editor">Editor</div> : null),
}));

const mockApi = deliveryCenterApi as jest.Mocked<typeof deliveryCenterApi>;

describe('ConditionBranchList', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  const waitForDataLoad = async () => {
    await waitFor(() => {
      expect(mockApi.getCapacityAdminBranches).toHaveBeenCalled();
    });
  };

  it('renders loading state then shows branch list', async () => {
    mockApi.getCapacityAdminBranches.mockResolvedValue([
      {
        id: '1',
        code: 'middleware_mode',
        name: '中间件模式',
        options: [{ key: 'k8s' }, { key: 'docker' }],
        is_required: true,
        is_enabled: true,
      },
    ]);

    render(<ConditionBranchList />);
    await waitForDataLoad();
    await screen.findByText('中间件模式');
  });

  it('displays branch code and name', async () => {
    mockApi.getCapacityAdminBranches.mockResolvedValue([
      {
        id: '1',
        code: 'deployment_type',
        name: '部署类型',
        options: [{ key: 'ha' }, { key: 'standard' }],
        is_required: false,
        is_enabled: true,
      },
    ]);

    render(<ConditionBranchList />);
    await waitForDataLoad();
    await screen.findByText('部署类型');
    expect(screen.getByText('deployment_type')).toBeInTheDocument();
  });

  it('displays options as tags', async () => {
    mockApi.getCapacityAdminBranches.mockResolvedValue([
      {
        id: '1',
        code: 'os_type',
        name: '操作系统类型',
        options: [{ key: 'linux' }, { key: 'windows' }, { key: 'macos' }],
        is_required: true,
        is_enabled: true,
      },
    ]);

    render(<ConditionBranchList />);
    await waitForDataLoad();
    await screen.findByText('linux');
    expect(screen.getByText('windows')).toBeInTheDocument();
    expect(screen.getByText('macos')).toBeInTheDocument();
  });

  it('shows +N indicator when more than 3 options', async () => {
    mockApi.getCapacityAdminBranches.mockResolvedValue([
      {
        id: '1',
        code: 'software',
        name: '软件选项',
        options: [{ key: 'a' }, { key: 'b' }, { key: 'c' }, { key: 'd' }, { key: 'e' }],
        is_required: true,
        is_enabled: true,
      },
    ]);

    render(<ConditionBranchList />);
    await waitForDataLoad();
    expect(screen.getByText('+2')).toBeInTheDocument();
  });

  it('shows required badge correctly', async () => {
    mockApi.getCapacityAdminBranches.mockResolvedValue([
      {
        id: '1',
        code: 'required_branch',
        name: '必填分支',
        options: [{ key: 'opt1' }],
        is_required: true,
        is_enabled: true,
      },
    ]);

    render(<ConditionBranchList />);
    await waitForDataLoad();
    // Should show red badge for required
    const badge = screen.getByText('deliveryCenter.ops.yes');
    expect(badge).toBeInTheDocument();
  });

  it('shows enabled/disabled status correctly', async () => {
    mockApi.getCapacityAdminBranches.mockResolvedValue([
      {
        id: '1',
        code: 'disabled_branch',
        name: '已禁用分支',
        options: [],
        is_required: false,
        is_enabled: false,
      },
      {
        id: '2',
        code: 'enabled_branch',
        name: '已启用分支',
        options: [],
        is_required: false,
        is_enabled: true,
      },
    ]);

    render(<ConditionBranchList />);
    await waitForDataLoad();
    // Both statuses should be visible
    expect(screen.getByText('deliveryCenter.ops.disabled')).toBeInTheDocument();
    expect(screen.getByText('deliveryCenter.ops.enabled')).toBeInTheDocument();
  });

  it('renders empty state when no branches', async () => {
    mockApi.getCapacityAdminBranches.mockResolvedValue([]);

    render(<ConditionBranchList />);
    await waitForDataLoad();
    await screen.findByText(/暂无数据|noData/);
  });

  it('handles API error gracefully', async () => {
    mockApi.getCapacityAdminBranches.mockRejectedValue(new Error('API Error'));

    render(<ConditionBranchList />);
    await waitForDataLoad();
    // Should not throw, should show empty
    await screen.findByText(/暂无数据|noData/);
  });

  it('opens editor when create button is clicked', async () => {
    mockApi.getCapacityAdminBranches.mockResolvedValue([]);

    render(<ConditionBranchList />);
    await waitForDataLoad();

    const createButton = screen.getByText('Plus').closest('button');
    fireEvent.click(createButton!);

    await waitFor(() => {
      expect(screen.queryByTestId('condition-branch-editor')).toBeInTheDocument();
    });
  });

  it('opens editor when edit button is clicked', async () => {
    mockApi.getCapacityAdminBranches.mockResolvedValue([
      {
        id: '1',
        code: 'test_branch',
        name: '测试分支',
        options: [],
        is_required: false,
        is_enabled: true,
      },
    ]);

    render(<ConditionBranchList />);
    await waitForDataLoad();
    await screen.findByText('测试分支');

    const editButton = screen.getByTestId('icon-edit').closest('button');
    fireEvent.click(editButton!);

    await waitFor(() => {
      expect(screen.queryByTestId('condition-branch-editor')).toBeInTheDocument();
    });
  });
});
