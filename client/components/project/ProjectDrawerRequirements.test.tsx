
import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import ProjectDrawerRequirements from './ProjectDrawerRequirements';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useSearchParams } from 'react-router-dom';

// Mock dependencies
jest.mock('../../services/api');
jest.mock('../../contexts/useLanguage');
jest.mock('../../contexts/useNotification', () => ({
    useNotification: () => ({ showNotification: jest.fn() })
}));
jest.mock('react-router-dom', () => ({
    useSearchParams: jest.fn(),
    useNavigate: jest.fn(() => jest.fn()),
}));

// Mock child components to avoid complex rendering in tests
jest.mock('../uicontrols/RichTextEditor', () => ({ value, onChange }: any) => (
    <textarea data-testid="rich-text-editor" value={value} onChange={e => onChange(e.target.value)} />
));
jest.mock('../uicontrols/CustomerSelect', () => () => <div data-testid="customer-select" />);
jest.mock('../uicontrols/DatePicker', () => () => <div data-testid="date-picker" />);
jest.mock('../uicontrols/ProductLineMultiSelect', () => () => <div data-testid="product-line-select" />);
jest.mock('../uicontrols/ProductRequirementMultiSelect', () => () => <div data-testid="product-req-select" />);
jest.mock('../uicontrols/ConfirmDialog', () => ({ isOpen }: any) => isOpen ? <div data-testid="confirm-dialog" /> : null);

describe('ProjectDrawerRequirements', () => {
    const mockSetSearchParams = jest.fn();
    const mockProjectId = 'project-123';
    const mockRequirements = [
        { 
            id: 'req-1', 
            title: 'CUSREQ - Requirement 1', 
            description: 'Desc 1', 
            priority: 'High', 
            status: 'Pending', 
            createdAt: new Date().toISOString() 
        },
        { 
            id: 'req-2', 
            title: 'CUSREQ - Requirement 2', 
            description: 'Desc 2', 
            priority: 'Medium', 
            status: 'In Progress', 
            createdAt: new Date().toISOString() 
        }
    ];

    beforeEach(() => {
        jest.clearAllMocks();
        (useLanguage as jest.Mock).mockReturnValue({ t: (key: string) => key });
        (api.getProjectRequirements as jest.Mock).mockResolvedValue(mockRequirements);
        (api.getCustomers as jest.Mock).mockResolvedValue([]);
        (api.getProjects as jest.Mock).mockResolvedValue([{ id: mockProjectId, customerId: 1, productLineIds: [1] }]);
        (api.getProductLines as jest.Mock).mockResolvedValue([]);
        (api.getProductRequirements as jest.Mock).mockResolvedValue([]);
        (useSearchParams as jest.Mock).mockReturnValue([new URLSearchParams(), mockSetSearchParams]);
    });

    it('renders requirements list', async () => {
        render(<ProjectDrawerRequirements projectId={mockProjectId} />);

        await waitFor(() => {
            expect(screen.getByText('CUSREQ - Requirement 1')).toBeInTheDocument();
            expect(screen.getByText('CUSREQ - Requirement 2')).toBeInTheDocument();
        });
    });

    it('opens drawer for new requirement when requirementId=new in URL', async () => {
        const params = new URLSearchParams();
        params.set('requirementId', 'new');
        (useSearchParams as jest.Mock).mockReturnValue([params, mockSetSearchParams]);

        render(<ProjectDrawerRequirements projectId={mockProjectId} />);

        await waitFor(() => {
            expect(screen.getByText('requirement.newRequirement')).toBeInTheDocument();
        });
    });

    it('opens drawer for editing when requirementId=req-1 in URL', async () => {
        const params = new URLSearchParams();
        params.set('requirementId', 'req-1');
        (useSearchParams as jest.Mock).mockReturnValue([params, mockSetSearchParams]);

        render(<ProjectDrawerRequirements projectId={mockProjectId} />);

        await waitFor(() => {
            expect(screen.getByText('requirement.editRequirement')).toBeInTheDocument();
            // Check if title is populated (without prefix)
            expect(screen.getByDisplayValue('Requirement 1')).toBeInTheDocument();
        });
    });

    it('updates URL when Add button is clicked', async () => {
        // Start with empty requirements to show empty state add button, or mock render to show main add button if it existed (it doesn't in list view unless empty? Wait, ProjectDetail has the add button for the tab)
        // Actually ProjectDrawerRequirements has an "Add First" button if empty.
        (api.getProjectRequirements as jest.Mock).mockResolvedValue([]);
        
        render(<ProjectDrawerRequirements projectId={mockProjectId} />);

        await waitFor(() => {
            expect(screen.getByText('requirement.addFirst')).toBeInTheDocument();
        });

        fireEvent.click(screen.getByText('requirement.addFirst'));
        
        expect(mockSetSearchParams).toHaveBeenCalledWith(expect.any(Function), { replace: true });
        // Verify the function passed to setSearchParams sets requirementId=new
        const updateFn = mockSetSearchParams.mock.calls[0][0];
        const nextParams = updateFn(new URLSearchParams());
        expect(nextParams.get('requirementId')).toBe('new');
    });

    it('updates URL when Edit button is clicked', async () => {
        render(<ProjectDrawerRequirements projectId={mockProjectId} />);

        await waitFor(() => {
            expect(screen.getByText('CUSREQ - Requirement 1')).toBeInTheDocument();
        });

        const editButtons = screen.getAllByText('requirement.edit');
        fireEvent.click(editButtons[0]);

        expect(mockSetSearchParams).toHaveBeenCalledWith(expect.any(Function), { replace: true });
        const updateFn = mockSetSearchParams.mock.calls[0][0];
        const nextParams = updateFn(new URLSearchParams());
        expect(nextParams.get('requirementId')).toBe('req-1');
    });
});
