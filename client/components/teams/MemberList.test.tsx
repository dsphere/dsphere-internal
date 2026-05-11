import React from 'react';
import { render, screen, waitFor, fireEvent, act } from '@testing-library/react';
import MemberList from './MemberList';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { useAuth } from '../../contexts/useAuth';

// Mock the API
jest.mock('../../services/api', () => ({
  api: {
    getMembers: jest.fn(),
    getTeams: jest.fn(),
    getRoles: jest.fn(),
    getSubscription: jest.fn(),
    deleteMember: jest.fn(),
    createMember: jest.fn(),
    updateMember: jest.fn(),
  }
}));

jest.mock('../../utils/reportUsage', () => ({
  reportUsage: jest.fn(),
}));

jest.mock('../../contexts/useLanguage');
jest.mock('../../contexts/useNotification');
jest.mock('../../contexts/useAuth');

// Mock the components used in MemberList
jest.mock('../uicontrols/PageLayout', () => ({
  __esModule: true,
  default: ({ title, action, children }: any) => (
    <div data-testid="page-layout">
      <h1>{title}</h1>
      {action}
      {children}
    </div>
  ),
}));

jest.mock('./MemberDrawer', () => ({
  __esModule: true,
  default: ({ isOpen, onClose, onSave, onDelete }: any) => (
    isOpen ? (
      <div data-testid="member-drawer">
        <h2>Member Drawer</h2>
        <button onClick={onClose}>Close</button>
        <button onClick={() => onSave({ name: 'New Member' })}>Save</button>
        <button onClick={() => onDelete && onDelete('1')}>Delete</button>
      </div>
    ) : null
  ),
}));

jest.mock('../uicontrols/TabSelector', () => ({
  __esModule: true,
  default: ({ tabs, activeTab, onTabChange }: any) => (
    <div data-testid="tab-selector">
      {tabs.map((tab: any) => (
        <button key={tab.id} onClick={() => onTabChange(tab.id)}>
          {tab.label}
        </button>
      ))}
    </div>
  ),
}));


describe('MemberList', () => {
  const mockMembers = [
    { id: '1', name: 'Alice', email: 'alice@example.com', role: 'admin', teamId: 't1' },
    { id: '2', name: 'Bob', email: 'bob@example.com', role: 'member', teamId: 't2' },
  ];

  const mockTeams = [
    { id: 't1', name: 'Team Alpha' },
    { id: 't2', name: 'Team Beta' },
  ];

  const mockRoles = [
    { id: 'r1', name: 'admin' },
    { id: 'r2', name: 'member' },
  ];

  beforeEach(() => {
    jest.clearAllMocks();
    (useLanguage as jest.Mock).mockReturnValue({ t: (key: string) => key });
    (useNotification as jest.Mock).mockReturnValue({ showNotification: jest.fn() });
    (useAuth as jest.Mock).mockReturnValue({
      user: {
        id: 'u1',
        role: 'Admin',
        permissions: ['UI_NAV_MEMBERS', 'API_MEMBERS_EDIT', 'PAGE_MEMBERS_TAB_MEMBERS', 'PAGE_MEMBERS_TAB_ROLES'],
      },
    });
    (api.getMembers as jest.Mock).mockImplementation(() => {
      // console.log('Mock getMembers called');
      return Promise.resolve(mockMembers);
    });
    (api.getTeams as jest.Mock).mockResolvedValue(mockTeams);
    (api.getRoles as jest.Mock).mockResolvedValue(mockRoles);
    (api.getSubscription as jest.Mock).mockResolvedValue({
      memberCount: 2,
      subscription: { seatCount: 10 },
    });
  });

  it('renders correctly and fetches data', async () => {
    render(<MemberList />);

    expect(api.getMembers).toHaveBeenCalledTimes(1);
    expect(api.getTeams).toHaveBeenCalledTimes(1);
    expect(api.getRoles).toHaveBeenCalledTimes(2);
    expect(api.getSubscription).toHaveBeenCalledTimes(1);

    await waitFor(() => {
      expect(screen.getByText('Alice')).toBeInTheDocument();
      expect(screen.getByText('Bob')).toBeInTheDocument();
    });
  });

  it('filters members by search term', async () => {
    await act(async () => {
      render(<MemberList />);
    });

    await waitFor(() => {
      expect(screen.getByText('Alice')).toBeInTheDocument();
    });

    const searchInput = screen.getByPlaceholderText('common.search.members');
    fireEvent.change(searchInput, { target: { value: 'Alice' } });

    expect(screen.getByText('Alice')).toBeInTheDocument();
    expect(screen.queryByText('Bob')).not.toBeInTheDocument();
  });

  it('filters members by team', async () => {
    await act(async () => {
      render(<MemberList />);
    });

    await waitFor(() => {
      expect(screen.getByText('Alice')).toBeInTheDocument();
    });

    // Find the team select dropdown (assuming it renders standard select options or similar)
    // The component code implementation of team filter needs to be checked.
    // Looking at the code:
    // <div className="flex flex-col gap-2">
    //   {teams.map(team => (
    //     <button ... onClick={() => setSelectedTeamId(selectedTeamId === team.id ? null : team.id)} ... >
    //       {team.name}
    //     </button>
    //   ))}
    // </div>
    
    const teamButton = screen.getByText('Team Alpha');
    fireEvent.click(teamButton);

    expect(screen.getByText('Alice')).toBeInTheDocument();
    expect(screen.queryByText('Bob')).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('hr.people.allTeams'));
    expect(screen.getByText('Alice')).toBeInTheDocument();
    expect(screen.getByText('Bob')).toBeInTheDocument();
  });

  it('opens drawer to add new member', async () => {
    await act(async () => {
      render(<MemberList />);
    });

    const addButton = screen.getByText('common.add');
    fireEvent.click(addButton);

    expect(screen.getByTestId('member-drawer')).toBeInTheDocument();
  });
});
