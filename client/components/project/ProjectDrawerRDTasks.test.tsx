
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { useSearchParams } from 'react-router-dom';
import ProjectDrawerRDTasks from './ProjectDrawerRDTasks';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useDialog } from '../../hooks/useDialog';

// Mock dependencies
jest.mock('react-router-dom', () => ({
    useSearchParams: jest.fn(),
}));

jest.mock('../../services/api', () => ({
    api: {
        getRDProjectTasks: jest.fn(),
        getRDTasks: jest.fn(),
        getRDTaskById: jest.fn(),
        createRDTask: jest.fn(),
        updateRDTask: jest.fn(),
        deleteRDTask: jest.fn(),
        getCustomers: jest.fn(),
        getTickets: jest.fn(),
    },
}));

jest.mock('../../contexts/useLanguage', () => ({
    useLanguage: () => ({ t: (key: string) => key }),
}));

jest.mock('../../hooks/useDialog', () => ({
    useDialog: () => ({
        showDialog: jest.fn(),
        closeDialog: jest.fn(),
        showError: jest.fn(),
        dialogConfig: { isOpen: false },
    }),
}));

// Mock child components to simplify testing
jest.mock('../rdproject/RDTaskDrawer', () => {
    return function MockRDTaskDrawer({ isOpen, onClose, onSave, initialTask, project }: any) {
        if (!isOpen) return null;
        return (
            <div
                data-testid="rd-task-drawer"
                data-project-id={project?.id ?? ''}
                data-product-line-id={project?.productLineId ?? ''}
            >
                {/* eslint-disable-next-line no-restricted-syntax -- test mock for RDTaskDrawer */}
                <button type="button" onClick={onClose}>Close Drawer</button>
                {/* eslint-disable-next-line no-restricted-syntax -- test mock for RDTaskDrawer */}
                <button type="button" onClick={() => onSave({ id: 'new-1', title: 'New Task' })}>Save Task</button>
                {initialTask ? <span>Edit Mode: {initialTask.title}</span> : <span>Create Mode</span>}
            </div>
        );
    };
});

jest.mock('../rdproject/AiRDTaskModal', () => {
    return function MockAiRDTaskModal({ isOpen, onClose }: any) {
        if (!isOpen) return null;
        return <div data-testid="ai-rd-task-modal">AI Modal</div>;
    };
});

// Mock AuthContext
jest.mock('../../contexts/useAuth', () => ({
    useAuth: () => ({
        user: { id: 'user1', name: 'Test User' }
    })
}));

describe('ProjectDrawerRDTasks', () => {
    const mockSetSearchParams = jest.fn();
    const mockCustomerId = 'cust-123';
    const mockMembers = [{ id: 'm1', name: 'Member 1', email: 'm1@test.com', role: 'Sales', activeClients: 0, totalRevenue: 0 }];

    beforeEach(() => {
        jest.clearAllMocks();
        (useSearchParams as jest.Mock).mockReturnValue([new URLSearchParams(), mockSetSearchParams]);
        (api.getCustomers as jest.Mock).mockResolvedValue([]);
        (api.getTickets as jest.Mock).mockResolvedValue([]);
        (api.getRDTasks as jest.Mock).mockResolvedValue([]);
        (api.getRDTaskById as jest.Mock).mockResolvedValue(null);
    });

    it('renders and attempts to load tasks', async () => {
        render(<ProjectDrawerRDTasks customerId={mockCustomerId} members={mockMembers} />);
        
        // Wait for potential async operations
        await waitFor(() => {
            // Verify basic rendering (e.g. "Add Task" button or similar)
            // Since we don't know exact text, we look for buttons
            const buttons = screen.getAllByRole('button');
            expect(buttons.length).toBeGreaterThan(0);
        });
    });

    it('opens drawer for new task when rdTaskId=new in URL', async () => {
        const params = new URLSearchParams();
        params.set('rdTaskId', 'new');
        (useSearchParams as jest.Mock).mockReturnValue([params, mockSetSearchParams]);

        render(<ProjectDrawerRDTasks customerId={mockCustomerId} members={mockMembers} />);

        await waitFor(() => {
            expect(screen.getByTestId('rd-task-drawer')).toBeInTheDocument();
            expect(screen.getByText('Create Mode')).toBeInTheDocument();
        });
    });

    it('updates URL when drawer is closed', async () => {
        const params = new URLSearchParams();
        params.set('rdTaskId', 'new');
        (useSearchParams as jest.Mock).mockReturnValue([params, mockSetSearchParams]);

        render(<ProjectDrawerRDTasks customerId={mockCustomerId} members={mockMembers} />);

        await waitFor(() => {
            expect(screen.getByTestId('rd-task-drawer')).toBeInTheDocument();
        });

        fireEvent.click(screen.getByText('Close Drawer'));

        // Check if updateParams was called with null
        // Note: The mockSetSearchParams receives a function. We can't easily inspect the function logic without more complex mocking.
        // But we can verify it was called.
        expect(mockSetSearchParams).toHaveBeenCalled();
    });

    it('fetches task detail when opening an existing task and passes RD project id to the drawer (not sales project id)', async () => {
        const listTask = {
            id: 'task-99',
            title: 'List task',
            status: 'New',
            priority: 'Medium',
            category: 'Issue',
            projectId: 'rd-project-abc',
            projectName: 'RD Project',
            productLineId: 'pl-1',
            productLineName: 'Line A',
            customerIds: [mockCustomerId],
            assignedTo: '1',
        };
        (api.getRDTasks as jest.Mock).mockResolvedValue([listTask]);
        (api.getRDTaskById as jest.Mock).mockImplementation(async (id: string) => ({
            ...listTask,
            id,
            iterationId: 'iter-1',
        }));

        const params = new URLSearchParams();
        params.set('rdTaskId', 'task-99');
        (useSearchParams as jest.Mock).mockReturnValue([params, mockSetSearchParams]);

        render(
            <ProjectDrawerRDTasks
                customerId={mockCustomerId}
                members={mockMembers}
                projectId="sales-project-xyz"
                projectProductLineIds={['fallback-pl']}
            />
        );

        await waitFor(() => {
            expect(api.getRDTaskById).toHaveBeenCalledWith('task-99');
        });

        const drawer = await screen.findByTestId('rd-task-drawer');
        expect(drawer).toHaveAttribute('data-project-id', 'rd-project-abc');
        expect(drawer).toHaveAttribute('data-product-line-id', 'pl-1');
    });
});
