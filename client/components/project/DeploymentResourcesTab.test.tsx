import React from 'react';
import { render, screen, waitFor, fireEvent, act } from '@testing-library/react';
import DeploymentResourcesTab from './DeploymentResourcesTab';
import { api } from '../../services/api';
import { useNotification } from '../../contexts/useNotification';
import { useLanguage } from '../../contexts/useLanguage';

// Mock dependencies
jest.mock('../../services/api');
jest.mock('../../contexts/useNotification');
jest.mock('../../contexts/useLanguage');

// Mock child components
jest.mock('./DeploymentResourceDrawer', () => {
    return function MockDeploymentResourceDrawer({ isOpen, onSave, onClose, initialData }: any) {
        if (!isOpen) return null;
        return (
            <div data-testid="resource-drawer">
                <button data-testid="drawer-save-btn" onClick={() => onSave({ resourceName: 'New Resource' })}>
                    Save
                </button>
                <button data-testid="drawer-close-btn" onClick={onClose}>
                    Close
                </button>
            </div>
        );
    };
});

jest.mock('../uicontrols/ConfirmDialog', () => {
    return function MockConfirmDialog({ isOpen, onConfirm, onCancel, title, message }: any) {
        if (!isOpen) return null;
        return (
            <div data-testid="confirm-dialog">
                <div data-testid="dialog-title">{title}</div>
                <div data-testid="dialog-message">{message}</div>
                <button data-testid="dialog-confirm-btn" onClick={onConfirm}>
                    Confirm
                </button>
                <button data-testid="dialog-cancel-btn" onClick={onCancel}>
                    Cancel
                </button>
            </div>
        );
    };
});

describe('DeploymentResourcesTab', () => {
    const mockShowNotification = jest.fn();
    const mockOnTabChange = jest.fn();
    const mockT = jest.fn((key) => {
        if (key === 'project.deployment.deleteResourceMessage') return 'Delete {name}?';
        return key;
    });

    const mockCustomers = [{ id: '1', name: 'Customer 1' }];
    const mockProductLines = [{ id: '1', name: 'Product Line 1' }];

    const mockResources = [
        {
            id: '1',
            resourceName: 'Resource 1',
            resourceCategory: 'Server',
            requiredLevel: 'Required',
            categoryPurpose: 'App Server',
            resourceType: 'VM',
            quantity: 2,
            configuration: '4CPU 8GB',
            usageDescription: 'Main App',
            itemNo: '1',
            updatedAt: '2023-01-01',
        },
        {
            id: '2',
            resourceName: 'Resource 2',
            resourceCategory: 'Database',
            requiredLevel: 'Optional',
            categoryPurpose: 'DB Server',
            resourceType: 'RDS',
            quantity: 1,
            configuration: '8CPU 16GB',
            usageDescription: 'Main DB',
            itemNo: '2',
            updatedAt: '2023-01-02',
        },
    ];

    beforeEach(() => {
        jest.clearAllMocks();
        (useNotification as jest.Mock).mockReturnValue({ showNotification: mockShowNotification });
        (useLanguage as jest.Mock).mockReturnValue({ t: mockT });
        (api.getDeploymentResources as jest.Mock).mockImplementation(async () => {
            return mockResources;
        });
        (api.deleteDeploymentResource as jest.Mock).mockResolvedValue({});
        (api.createDeploymentResource as jest.Mock).mockResolvedValue({ id: '3', resourceName: 'New Resource' });
        (api.updateDeploymentResource as jest.Mock).mockResolvedValue({ id: '1', resourceName: 'Updated Resource' });
    });

    it('renders correctly and loads data', async () => {
        await act(async () => {
            render(
                <DeploymentResourcesTab
                    customers={mockCustomers as any}
                    productLines={mockProductLines as any}
                    activeTab="RESOURCES"
                    onTabChange={mockOnTabChange}
                    historyCount={5}
                />
            );
        });

        // Check if data is rendered
        await waitFor(() => {
             // Check if rows are rendered by looking for delete buttons
             expect(screen.getAllByText('common.delete')[0]).toBeInTheDocument();
        });

        expect(screen.getByText('Server')).toBeInTheDocument();
        expect(screen.getByText('Database')).toBeInTheDocument();
        expect(screen.getByText('App Server')).toBeInTheDocument();
        expect(screen.getByText('VM')).toBeInTheDocument();
        expect(screen.getAllByText('2')[0]).toBeInTheDocument(); // Quantity or badge
        expect(screen.getByText('4CPU 8GB')).toBeInTheDocument();
        expect(screen.getByText('Main App')).toBeInTheDocument();
    });

    it('handles tab switching', async () => {
        await act(async () => {
            render(
                <DeploymentResourcesTab
                    customers={mockCustomers as any}
                    productLines={mockProductLines as any}
                    activeTab="RESOURCES"
                    onTabChange={mockOnTabChange}
                    historyCount={5}
                />
            );
        });

        const historyTab = screen.getByText(/project.deployment.tabDeployment/);
        fireEvent.click(historyTab);
        expect(mockOnTabChange).toHaveBeenCalledWith('HISTORY');

        const capacityTab = screen.getByText(/project.deployment.capacity.tab/);
        fireEvent.click(capacityTab);
        expect(mockOnTabChange).toHaveBeenCalledWith('CAPACITY');
    });

    it('opens drawer for creating new resource', async () => {
        await act(async () => {
            render(
                <DeploymentResourcesTab
                    customers={mockCustomers as any}
                    productLines={mockProductLines as any}
                    activeTab="RESOURCES"
                    onTabChange={mockOnTabChange}
                    historyCount={5}
                />
            );
        });

        const newResourceBtn = screen.getByText(/project.deployment.newResource/);
        fireEvent.click(newResourceBtn);

        expect(screen.getByTestId('resource-drawer')).toBeInTheDocument();

        // Test save
        const saveBtn = screen.getByTestId('drawer-save-btn');
        await act(async () => {
            fireEvent.click(saveBtn);
        });

        expect(api.createDeploymentResource).toHaveBeenCalled();
        expect(mockShowNotification).toHaveBeenCalledWith(expect.stringContaining('resourceCreated'), 'success');
    });

    it('opens drawer for editing existing resource', async () => {
        await act(async () => {
            render(
                <DeploymentResourcesTab
                    customers={mockCustomers as any}
                    productLines={mockProductLines as any}
                    activeTab="RESOURCES"
                    onTabChange={mockOnTabChange}
                    historyCount={5}
                />
            );
        });

        await waitFor(() => {
            expect(screen.getAllByText('common.edit')[0]).toBeInTheDocument();
        });

        const editBtns = screen.getAllByText('common.edit');
        fireEvent.click(editBtns[0]);

        expect(screen.getByTestId('resource-drawer')).toBeInTheDocument();

        // Test save (update)
        const saveBtn = screen.getByTestId('drawer-save-btn');
        await act(async () => {
            fireEvent.click(saveBtn);
        });

        expect(api.updateDeploymentResource).toHaveBeenCalled();
        expect(mockShowNotification).toHaveBeenCalledWith(expect.stringContaining('resourceUpdated'), 'success');
    });

    it('handles resource deletion', async () => {
        await act(async () => {
            render(
                <DeploymentResourcesTab
                    customers={mockCustomers as any}
                    productLines={mockProductLines as any}
                    activeTab="RESOURCES"
                    onTabChange={mockOnTabChange}
                    historyCount={5}
                />
            );
        });

        await waitFor(() => {
            expect(screen.getAllByText('common.delete')[0]).toBeInTheDocument();
        });

        const deleteBtns = screen.getAllByText('common.delete');
        fireEvent.click(deleteBtns[0]);

        // Check confirm dialog
        expect(screen.getByTestId('confirm-dialog')).toBeInTheDocument();
        // The message replacement logic in component: .replace('{name}', String(deleteRecord?.resourceName || ''))
        // Mock resource 2 has name "Resource 2" (because of sorting, itemNo 2 is first)
        expect(screen.getByTestId('dialog-message')).toHaveTextContent('Resource 2');

        // Confirm delete
        const confirmBtn = screen.getByTestId('dialog-confirm-btn');
        await act(async () => {
            fireEvent.click(confirmBtn);
        });

        expect(api.deleteDeploymentResource).toHaveBeenCalledWith('2');
        expect(mockShowNotification).toHaveBeenCalledWith(expect.stringContaining('resourceDeleted'), 'success');
    });
});
