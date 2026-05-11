import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ProjectList from './ProjectList';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { useAuth } from '../../contexts/useAuth';

// Mock dependencies
jest.mock('../services/api');
jest.mock('../contexts/useLanguage');
jest.mock('../contexts/useNotification');
jest.mock('../contexts/useAuth');
jest.mock('react-router-dom', () => {
  const actual = jest.requireActual('react-router-dom') as any;
  return {
    ...actual,
    useNavigate: jest.fn(() => jest.fn()),
    useSearchParams: jest.fn(() => [new URLSearchParams(), jest.fn()]),
  };
});
jest.mock('./project/ProjectDrawer', () => ({
  __esModule: true,
  default: ({ isOpen, onSave, onClose }: any) => (
    isOpen ? (
      <div data-testid="project-drawer">
        <button onClick={() => onSave({ id: 'new-project', name: 'New Project' })}>Save</button>
        <button onClick={onClose}>Close</button>
      </div>
    ) : null
  ),
}));
jest.mock('./customer/CustomerHoverPopup', () => ({
  __esModule: true,
  default: () => <div data-testid="customer-hover-popup" />,
}));
jest.mock('lucide-react', () => ({
  Search: () => <div data-testid="search-icon" />,
  Plus: () => <div data-testid="plus-icon" />,
  FolderKanban: () => <div data-testid="folder-icon" />,
  Calendar: () => <div data-testid="calendar-icon" />,
  Users: () => <div data-testid="users-icon" />,
  CheckCircle2: () => <div data-testid="check-icon" />,
  Clock: () => <div data-testid="clock-icon" />,
  AlertCircle: () => <div data-testid="alert-icon" />,
  MessageSquare: () => <div data-testid="message-icon" />,
  Trash2: () => <div data-testid="trash-icon" />,
  Server: () => <div data-testid="server-icon" />,
  Award: () => <div data-testid="award-icon" />,
  Filter: () => <div data-testid="filter-icon" />,
  ChevronDown: () => <div data-testid="chevron-down-icon" />,
}));

describe('ProjectList', () => {
  const mockProjects = [
    { id: '1', name: 'Project A', customerName: 'Company A', status: 'In Progress', description: 'Desc A', members: ['m1'] },
    { id: '2', name: 'Project B', customerName: 'Company B', status: 'Completed', description: 'Desc B', members: [] },
  ];
  const mockMembers = [{ id: 'm1', name: 'Member 1' }];
  const mockCustomers = [{ id: 'c1', companyName: 'Company A' }];

  beforeEach(() => {
    (useLanguage as jest.Mock).mockReturnValue({ t: (key: string) => key });
    (useNotification as jest.Mock).mockReturnValue({ showNotification: jest.fn(), showApiError: jest.fn() });
    (useAuth as jest.Mock).mockReturnValue({ user: { id: 'u1', role: 'Admin' } });
    (api.getProjects as jest.Mock).mockResolvedValue(mockProjects);
    (api.getMembers as jest.Mock).mockResolvedValue(mockMembers);
    (api.getCustomers as jest.Mock).mockResolvedValue(mockCustomers);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  const waitForDataLoad = async () => {
    await waitFor(() => {
      expect(api.getProjects).toHaveBeenCalled();
      expect(api.getMembers).toHaveBeenCalled();
      expect(api.getCustomers).toHaveBeenCalled();
    });
    // Wait for the UI to reflect the data
    await screen.findByText('Project A');
    // Also wait for members to be processed (ensuring setMembers ran)
    await screen.findByTitle('Member 1');
  };

  it('renders correctly and fetches data', async () => {
    render(<ProjectList />);
    
    await waitForDataLoad();
    
    expect(screen.getAllByText('sidebar.projects')[0]).toBeInTheDocument();
    expect(screen.getByText('Project A')).toBeInTheDocument();
    expect(screen.getByText('Project B')).toBeInTheDocument();
  });

  it('filters projects based on search term', async () => {
    render(<ProjectList />);
    
    await waitForDataLoad();
    
    const searchInput = screen.getByPlaceholderText('project.list.search');
    fireEvent.change(searchInput, { target: { value: 'Project A' } });
    
    expect(screen.getByText('Project A')).toBeInTheDocument();
    expect(screen.queryByText('Project B')).not.toBeInTheDocument();
  });

  it('opens drawer to add new project', async () => {
    render(<ProjectList />);
    
    await waitForDataLoad();

    const addButton = screen.getByText('project.list.create');
    fireEvent.click(addButton);
    
    expect(screen.getByTestId('project-drawer')).toBeInTheDocument();
  });
});
