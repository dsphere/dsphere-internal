import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import ProjectDrawerTasks from './ProjectDrawerTasks';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useSearchParams } from 'react-router-dom';

// Mock dependencies
jest.mock('../../utils/reportUsage', () => ({
    reportUsage: jest.fn()
}));
jest.mock('../../services/api');
jest.mock('../../contexts/useLanguage');
jest.mock('react-router-dom', () => ({
    useSearchParams: jest.fn()
}));
jest.mock('../../hooks/useDialog', () => ({
    useDialog: () => ({
        dialogConfig: {},
        showError: jest.fn(),
        showDialog: jest.fn(),
        closeDialog: jest.fn()
    })
}));
jest.mock('../uicontrols/ConfirmDialog', () => ({
    __esModule: true,
    default: () => <div data-testid="confirm-dialog" />
}));
jest.mock('./TaskDrawer', () => ({
    __esModule: true,
    default: ({ isOpen, initialData, initialEditMode, onClose }: any) => (
        <div 
            data-testid="task-drawer" 
            data-is-open={isOpen}
            data-initial-data-id={initialData?.id}
            data-initial-edit-mode={initialEditMode ? 'true' : 'false'}
        >
            {isOpen && <button onClick={onClose}>Close Drawer</button>}
        </div>
    )
}));

describe('ProjectDrawerTasks', () => {
    const mockSetSearchParams = jest.fn();
    const mockProjectId = 'project-123';
    const mockTasks = [
        { id: 'task-1', title: 'Task 1', status: 'Pending' },
        { id: 'task-2', title: 'Task 2', status: 'Completed' }
    ];

    beforeEach(() => {
        jest.clearAllMocks();
        (useLanguage as jest.Mock).mockReturnValue({ t: (key: string) => key });
        (api.getTodos as jest.Mock).mockResolvedValue(mockTasks);
        (useSearchParams as jest.Mock).mockReturnValue([new URLSearchParams(), mockSetSearchParams]);
    });

    it('renders tasks list', async () => {
        render(<ProjectDrawerTasks projectId={mockProjectId} />);

        await waitFor(() => {
            expect(screen.getByText('Task 1')).toBeInTheDocument();
            expect(screen.getByText('Task 2')).toBeInTheDocument();
        });
    });

    it('opens drawer for new task when taskId=new in URL', async () => {
        const params = new URLSearchParams();
        params.set('taskId', 'new');
        (useSearchParams as jest.Mock).mockReturnValue([params, mockSetSearchParams]);

        render(<ProjectDrawerTasks projectId={mockProjectId} />);

        // Wait for tasks to load to avoid act() warning
        await waitFor(() => {
            expect(screen.getByText('Task 1')).toBeInTheDocument();
        });

        await waitFor(() => {
            const drawer = screen.getByTestId('task-drawer');
            expect(drawer).toHaveAttribute('data-is-open', 'true');
            expect(drawer).not.toHaveAttribute('data-initial-data-id');
        });
    });

    it('opens drawer for editing task when taskId=ID in URL', async () => {
        const params = new URLSearchParams();
        params.set('taskId', 'task-1');
        (useSearchParams as jest.Mock).mockReturnValue([params, mockSetSearchParams]);

        render(<ProjectDrawerTasks projectId={mockProjectId} />);

        // Wait for tasks to load so we can find the task to edit
        await waitFor(() => {
            expect(screen.getByText('Task 1')).toBeInTheDocument();
        });

        const drawer = screen.getByTestId('task-drawer');
        expect(drawer).toHaveAttribute('data-is-open', 'true');
        expect(drawer).toHaveAttribute('data-initial-data-id', 'task-1');
        expect(drawer).toHaveAttribute('data-initial-edit-mode', 'false');
    });

    it('passes initialEditMode when taskEdit=1 in URL', async () => {
        const params = new URLSearchParams();
        params.set('taskId', 'task-1');
        params.set('taskEdit', '1');
        (useSearchParams as jest.Mock).mockReturnValue([params, mockSetSearchParams]);

        render(<ProjectDrawerTasks projectId={mockProjectId} />);

        await waitFor(() => {
            expect(screen.getByText('Task 1')).toBeInTheDocument();
        });

        const drawer = screen.getByTestId('task-drawer');
        expect(drawer).toHaveAttribute('data-initial-edit-mode', 'true');
    });

    it('opens drawer for editing when task id is numeric but URL id is string', async () => {
        const numericTasks = [
            { id: 101, title: 'Numeric Task', status: 'Pending' }
        ];
        (api.getTodos as jest.Mock).mockResolvedValue(numericTasks);

        const params = new URLSearchParams();
        params.set('taskId', '101');
        (useSearchParams as jest.Mock).mockReturnValue([params, mockSetSearchParams]);

        render(<ProjectDrawerTasks projectId={mockProjectId} />);

        await waitFor(() => {
            expect(screen.getByText('Numeric Task')).toBeInTheDocument();
        });

        const drawer = screen.getByTestId('task-drawer');
        expect(drawer).toHaveAttribute('data-is-open', 'true');
        expect(drawer).toHaveAttribute('data-initial-data-id', '101');
    });

    it('updates URL params when edit button is clicked', async () => {
        render(<ProjectDrawerTasks projectId={mockProjectId} />);

        await waitFor(() => {
            expect(screen.getByText('Task 1')).toBeInTheDocument();
        });

        // Find edit button (using text or icon) - implementation detail: current code uses "common.edit" text
        const editButtons = screen.getAllByText('common.edit');
        fireEvent.click(editButtons[0]);

        expect(mockSetSearchParams).toHaveBeenCalled();
        // Check if the callback function handles existing params correctly
        const updateFn = mockSetSearchParams.mock.calls[0][0];
        const nextParams = updateFn(new URLSearchParams());
        expect(nextParams.get('taskId')).toBe('task-1');
        expect(nextParams.get('taskEdit')).toBe('1');
    });

    it('opens task from row without taskEdit (read-only intent)', async () => {
        render(<ProjectDrawerTasks projectId={mockProjectId} />);

        await waitFor(() => {
            expect(screen.getByText('Task 1')).toBeInTheDocument();
        });

        fireEvent.click(screen.getByText('Task 1'));

        expect(mockSetSearchParams).toHaveBeenCalled();
        const updateFn = mockSetSearchParams.mock.calls[0][0];
        const nextParams = updateFn(new URLSearchParams());
        expect(nextParams.get('taskId')).toBe('task-1');
        expect(nextParams.get('taskEdit')).toBeNull();
    });

    it('clears URL params when drawer is closed', async () => {
        const params = new URLSearchParams();
        params.set('taskId', 'new');
        (useSearchParams as jest.Mock).mockReturnValue([params, mockSetSearchParams]);

        render(<ProjectDrawerTasks projectId={mockProjectId} />);

        // Wait for tasks to load to avoid act() warning
        await waitFor(() => {
            expect(screen.getByText('Task 1')).toBeInTheDocument();
        });

        const closeButton = screen.getByText('Close Drawer');
        fireEvent.click(closeButton);

        expect(mockSetSearchParams).toHaveBeenCalled();
        const updateFn = mockSetSearchParams.mock.calls[0][0];
        const nextParams = updateFn(params); // Passing existing params
        expect(nextParams.get('taskId')).toBeNull();
    });

    it('renders empty state with Add Task button when no tasks', async () => {
        (api.getTodos as jest.Mock).mockResolvedValue([]);
        
        render(<ProjectDrawerTasks projectId={mockProjectId} />);
        
        await waitFor(() => {
            expect(screen.getByText('project.tasks.empty')).toBeInTheDocument();
        });

        const addButton = screen.getByText('project.tasks.add');
        expect(addButton).toBeInTheDocument();
        
        fireEvent.click(addButton);
        
        expect(mockSetSearchParams).toHaveBeenCalled();
        const updateFn = mockSetSearchParams.mock.calls[0][0];
        const nextParams = updateFn(new URLSearchParams());
        expect(nextParams.get('taskId')).toBe('new');
    });
});
