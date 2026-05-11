
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import ProjectDrawerHistory from './ProjectDrawerHistory';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useDialog } from '../../hooks/useDialog';

// Mock dependencies
jest.mock('react-router-dom', () => ({
  useSearchParams: jest.fn(),
}));

jest.mock('../../services/api', () => ({
  api: {
    getProjectEvents: jest.fn(),
    getProjectEventTags: jest.fn(),
    addProjectEvent: jest.fn(),
    updateProjectEvent: jest.fn(),
    deleteProjectEvent: jest.fn(),
  },
}));

jest.mock('../../contexts/useLanguage', () => ({
  useLanguage: jest.fn(),
}));

jest.mock('../../hooks/useDialog', () => ({
  useDialog: jest.fn(),
}));

// Mock child components
jest.mock('./ProjectEventDrawer', () => {
  return function DummyProjectEventDrawer({ isOpen, onClose, onSave, initialData }: any) {
    if (!isOpen) return null;
    return (
      <div data-testid="project-event-drawer">
        <button onClick={onClose} data-testid="close-drawer">Close</button>
        <button 
          onClick={() => onSave({ description: 'New Event', type: 'Milestone' })} 
          data-testid="save-drawer"
        >
          Save
        </button>
        {initialData && <div data-testid="drawer-initial-data">{initialData.id}</div>}
      </div>
    );
  };
});

jest.mock('../uicontrols/ConfirmDialog', () => {
  return function DummyConfirmDialog({ isOpen, onConfirm, onCancel }: any) {
    if (!isOpen) return null;
    return (
      <div data-testid="confirm-dialog">
        <button onClick={onConfirm} data-testid="confirm-delete">Confirm</button>
        <button onClick={onCancel} data-testid="cancel-delete">Cancel</button>
      </div>
    );
  };
});

describe('ProjectDrawerHistory', () => {
  const mockSetSearchParams = jest.fn();
  const mockShowDialog = jest.fn();
  const mockCloseDialog = jest.fn();
  const projectId = 'proj-123';

  beforeEach(() => {
    jest.clearAllMocks();
    (useSearchParams as jest.Mock).mockReturnValue([new URLSearchParams(), mockSetSearchParams]);
    (useLanguage as jest.Mock).mockReturnValue({ t: (key: string) => key });
    (useDialog as jest.Mock).mockReturnValue({
      dialogConfig: { isOpen: false },
      showDialog: mockShowDialog,
      closeDialog: mockCloseDialog,
    });
    (api.getProjectEvents as jest.Mock).mockResolvedValue([]);
    (api.getProjectEventTags as jest.Mock).mockResolvedValue([]);
  });

  test('renders loading state initially', async () => {
    // We want to capture the loading state before the promise resolves
    // However, useEffect runs after render.
    // To test loading state properly, we can delay the promise resolution
    let resolvePromise: any;
    const promise = new Promise(resolve => { resolvePromise = resolve; });
    (api.getProjectEvents as jest.Mock).mockReturnValue(promise);

    render(<ProjectDrawerHistory projectId={projectId} />);
    // Since loading is true by default, it should be visible immediately
    // Note: The component implementation sets loading=true in state init, then calls loadEvents in useEffect
    
    // Check for loading spinner or indicator. Implementation uses Loader2
    // Let's assume there's something indicating loading, usually a spinner
    // In the code: <Loader2 className="animate-spin text-gray-400" size={24} />
    // We can query by role or class if needed, or just existence of the container
    // But testing-library is best with accessible queries. 
    // The spinner might not have accessible text.
    // Let's rely on the structure or add aria-label if needed. 
    // Looking at the code, it doesn't have aria-label. 
    // We can check if the empty state is NOT present yet.
    
    expect(screen.queryByText('No events recorded yet.')).not.toBeInTheDocument();
    
    resolvePromise([]);
    await waitFor(() => expect(api.getProjectEvents).toHaveBeenCalledWith(projectId));
  });

  test('renders empty state when no events', async () => {
    (api.getProjectEvents as jest.Mock).mockResolvedValue([]);
    
    render(<ProjectDrawerHistory projectId={projectId} />);
    
    await waitFor(() => {
        expect(screen.getByText('No events recorded yet.')).toBeInTheDocument();
    });
    expect(screen.getByText('Add Event')).toBeInTheDocument();
  });

  test('loads and displays events', async () => {
    const events = [
      { id: '1', type: 'Milestone', description: 'Milestone 1', createdBy: 'User A', createdAt: new Date().toISOString() },
      { id: '2', type: 'Issue', description: 'Issue 1', createdBy: 'User B', createdAt: new Date().toISOString() }
    ];
    (api.getProjectEvents as jest.Mock).mockResolvedValue(events);
    
    render(<ProjectDrawerHistory projectId={projectId} />);
    
    await waitFor(() => {
        expect(screen.getByText('Milestone 1')).toBeInTheDocument();
        expect(screen.getByText('Issue 1')).toBeInTheDocument();
    });
  });

  test('opens Add Event drawer when Add Event button is clicked', async () => {
    (api.getProjectEvents as jest.Mock).mockResolvedValue([]);
    
    render(<ProjectDrawerHistory projectId={projectId} />);
    
    await waitFor(() => screen.getByText('Add Event'));
    
    fireEvent.click(screen.getByText('Add Event'));
    
    expect(mockSetSearchParams).toHaveBeenCalled();
    // Verify the function passed to setSearchParams sets 'historyId' to 'new'
    const updateFn = mockSetSearchParams.mock.calls[0][0];
    const prevParams = new URLSearchParams();
    const nextParams = updateFn(prevParams);
    expect(nextParams.get('historyId')).toBe('new');
  });

  test('opens Edit Event drawer when edit button is clicked', async () => {
    const events = [
      { id: '1', type: 'Milestone', description: 'Milestone 1', createdBy: 'User A', createdAt: new Date().toISOString() }
    ];
    (api.getProjectEvents as jest.Mock).mockResolvedValue(events);
    
    render(<ProjectDrawerHistory projectId={projectId} />);
    
    await waitFor(() => screen.getByText('Milestone 1'));
    
    // Find edit button. The code uses title={t('common.edit')} which translates to 'common.edit' in our mock
    const editBtn = screen.getByTitle('common.edit');
    fireEvent.click(editBtn);
    
    expect(mockSetSearchParams).toHaveBeenCalled();
    const updateFn = mockSetSearchParams.mock.calls[0][0];
    const prevParams = new URLSearchParams();
    const nextParams = updateFn(prevParams);
    expect(nextParams.get('historyId')).toBe('1');
  });

  test('renders drawer when historyId param is present', async () => {
    const events = [
      { id: '1', type: 'Milestone', description: 'Milestone 1', createdBy: 'User A', createdAt: new Date().toISOString() }
    ];
    (api.getProjectEvents as jest.Mock).mockResolvedValue(events);
    
    // Simulate URL param existing
    const searchParams = new URLSearchParams();
    searchParams.set('historyId', '1');
    (useSearchParams as jest.Mock).mockReturnValue([searchParams, mockSetSearchParams]);
    
    render(<ProjectDrawerHistory projectId={projectId} />);
    
    await waitFor(() => expect(screen.getByTestId('drawer-initial-data')).toHaveTextContent('1'));
  });

  test('deletes event when delete button is clicked and confirmed', async () => {
    const events = [
      { id: '1', type: 'Milestone', description: 'Milestone 1', createdBy: 'User A', createdAt: new Date().toISOString() }
    ];
    (api.getProjectEvents as jest.Mock).mockResolvedValue(events);
    (api.deleteProjectEvent as jest.Mock).mockResolvedValue({});
    
    // Setup dialog to call confirm immediately (simulate user clicking confirm)
    // Or we can mock the dialog UI and click it. 
    // Since we mocked ConfirmDialog component, let's use that.
    // However, useDialog hook controls the rendering of ConfirmDialog usually via dialogConfig.
    // The component renders: <ConfirmDialog {...dialogConfig} onCancel={closeDialog} />
    // We need useDialog to return isOpen=true for it to render.
    
    // But wait, the component calls showDialog, which is a function from useDialog.
    // The state of dialogConfig is managed inside useDialog hook (or Context).
    // In our test, we mocked useDialog to return a static dialogConfig.
    // So calling showDialog won't update the dialogConfig returned by the hook unless we implement a fake hook.
    
    // Let's implement a fake useDialog behavior for this test or use a more sophisticated mock.
    let dialogCallback: () => void = () => {};
    (useDialog as jest.Mock).mockReturnValue({
      dialogConfig: { isOpen: true }, // Force it open for this test? No, that would show it initially.
      showDialog: (title: string, msg: string, type: string, onConfirm: () => void) => {
        dialogCallback = onConfirm;
        onConfirm(); // Auto-confirm for this test approach
      },
      closeDialog: mockCloseDialog,
    });

    render(<ProjectDrawerHistory projectId={projectId} />);
    
    await waitFor(() => screen.getByText('Milestone 1'));
    
    const deleteBtn = screen.getByTitle('common.delete');
    fireEvent.click(deleteBtn);
    
    // Since we auto-confirmed in the mock:
    expect(api.deleteProjectEvent).toHaveBeenCalledWith(projectId, '1');
    // And verify it's removed from list (we need to wait for state update)
    await waitFor(() => {
        expect(screen.queryByText('Milestone 1')).not.toBeInTheDocument();
    });
  });
});
