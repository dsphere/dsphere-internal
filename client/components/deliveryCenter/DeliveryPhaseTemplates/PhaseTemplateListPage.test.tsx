import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { deliveryProcessApi, RichTextTemplate, DocumentTemplate } from '../api/deliveryProcessApi';

jest.mock('../api/deliveryProcessApi', () => ({
  deliveryProcessApi: {
    getPhaseTemplates: jest.fn(),
    deleteRichTextTemplate: jest.fn(),
    deleteDocumentTemplate: jest.fn(),
  },
}));

jest.mock('lucide-react', () => ({
  Plus: () => <div data-testid="icon-plus">Plus</div>,
  Edit2: () => <div data-testid="icon-edit">Edit2</div>,
  Trash2: () => <div data-testid="icon-trash">Trash2</div>,
  Loader2: () => <div data-testid="icon-loader">Loader2</div>,
}));

jest.mock('../../../contexts/useLanguage', () => ({
  useLanguage: () => ({ t: (key: string) => key }),
}));

jest.mock('../../../contexts/useNotification', () => ({
  useNotification: () => ({ showNotification: jest.fn() }),
}));

jest.mock('../DeliveryProcess/stageConstants', () => ({
  STAGE_ORDER: ['pre_poc', 'poc', 'pre_prod', 'prod', 'maintenance'],
  STAGE_LABELS: {
    pre_poc: 'Pre-POC',
    poc: 'POC',
    pre_prod: 'Pre-Production',
    prod: 'Production',
    maintenance: 'Maintenance',
  },
}));

jest.mock('./PhaseTemplateFormDrawer', () => ({
  PhaseTemplateFormDrawer: ({ open, onClose, onSaved, type, editData }: any) =>
    open ? (
      <div data-testid="phase-template-drawer" data-type={type} data-editid={editData?.id}>
        <button data-testid="drawer-close" onClick={onClose}>
          Close
        </button>
        <button
          data-testid="drawer-save"
          onClick={() => {
            onSaved();
            onClose();
          }}
        >
          Save
        </button>
      </div>
    ) : null,
}));

import PhaseTemplateListPage from './PhaseTemplateListPage';

const mockRichTemplates: RichTextTemplate[] = [
  {
    id: 1,
    tenant_id: 't1',
    stage: 'pre_poc',
    sort_order: 1,
    title: 'Rich Text Template 1',
    is_required: true,
    placeholder: 'Enter text...',
    created_at: '2024-01-01',
    updated_at: '2024-01-01',
  },
  {
    id: 2,
    tenant_id: 't1',
    stage: 'poc',
    sort_order: 2,
    title: 'Rich Text Template 2',
    is_required: false,
    placeholder: null,
    created_at: '2024-01-02',
    updated_at: '2024-01-02',
  },
];

const mockDocTemplates: DocumentTemplate[] = [
  {
    id: 1,
    tenant_id: 't1',
    stage: 'pre_poc',
    sort_order: 1,
    title: 'Document Template 1',
    is_required: true,
    allowed_extensions: 'pdf,docx',
    max_file_count: 5,
    created_at: '2024-01-01',
    updated_at: '2024-01-01',
  },
];

describe('PhaseTemplateListPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (deliveryProcessApi.getPhaseTemplates as jest.Mock).mockResolvedValue({
      richTexts: mockRichTemplates,
      documents: mockDocTemplates,
    });
    (deliveryProcessApi.deleteRichTextTemplate as jest.Mock).mockResolvedValue(undefined);
    (deliveryProcessApi.deleteDocumentTemplate as jest.Mock).mockResolvedValue(undefined);
  });

  describe('Rendering', () => {
    it('renders page title', async () => {
      render(<PhaseTemplateListPage />);
      expect(screen.getByText('deliveryCenter.phaseTemplate.pageTitle')).toBeInTheDocument();
    });

    it('renders create button', async () => {
      render(<PhaseTemplateListPage />);
      expect(screen.getByTestId('icon-plus')).toBeInTheDocument();
      expect(screen.getByText('deliveryCenter.phaseTemplate.create')).toBeInTheDocument();
    });

    it('renders tabs', async () => {
      render(<PhaseTemplateListPage />);
      expect(screen.getByText('deliveryCenter.phaseTemplate.richTextTab')).toBeInTheDocument();
      expect(screen.getByText('deliveryCenter.phaseTemplate.documentTab')).toBeInTheDocument();
    });

    it('renders search input', async () => {
      render(<PhaseTemplateListPage />);
      expect(screen.getByPlaceholderText('deliveryCenter.phaseTemplate.search')).toBeInTheDocument();
    });

    it('renders stage filter select', async () => {
      render(<PhaseTemplateListPage />);
      expect(screen.getByText(/deliveryCenter\.phaseTemplate\.filterStage/)).toBeInTheDocument();
      const select = screen.getByRole('combobox');
      expect(select).toBeInTheDocument();
    });

    it('shows loading state initially', async () => {
      render(<PhaseTemplateListPage />);
      expect(screen.getByTestId('icon-loader')).toBeInTheDocument();
    });

    it('renders table headers', async () => {
      render(<PhaseTemplateListPage />);
      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.phaseTemplate.colStage')).toBeInTheDocument();
        expect(screen.getByText('deliveryCenter.phaseTemplate.colTitle')).toBeInTheDocument();
        expect(screen.getByText('deliveryCenter.phaseTemplate.colSort')).toBeInTheDocument();
        expect(screen.getByText('deliveryCenter.phaseTemplate.colRequired')).toBeInTheDocument();
        expect(screen.getByText('deliveryCenter.phaseTemplate.colActions')).toBeInTheDocument();
      });
    });
  });

  describe('Data Loading', () => {
    it('loads templates on mount', async () => {
      render(<PhaseTemplateListPage />);
      await waitFor(() => {
        expect(deliveryProcessApi.getPhaseTemplates).toHaveBeenCalled();
      });
    });

    it('displays rich text templates in table', async () => {
      render(<PhaseTemplateListPage />);
      await waitFor(() => {
        expect(screen.getByText('Rich Text Template 1')).toBeInTheDocument();
        expect(screen.getByText('Rich Text Template 2')).toBeInTheDocument();
      });
    });

    it('displays stage labels', async () => {
      render(<PhaseTemplateListPage />);
      await waitFor(() => {
        expect(screen.getByText('Pre-POC')).toBeInTheDocument();
        expect(screen.getByText('POC')).toBeInTheDocument();
      });
    });

    it('displays required marker for required templates', async () => {
      render(<PhaseTemplateListPage />);
      await waitFor(() => {
        const requiredMarker = screen.getAllByText('*')[0];
        expect(requiredMarker).toBeInTheDocument();
      });
    });

    it('handles empty state when no templates', async () => {
      (deliveryProcessApi.getPhaseTemplates as jest.Mock).mockResolvedValue({
        richTexts: [],
        documents: [],
      });
      render(<PhaseTemplateListPage />);
      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.phaseTemplate.empty')).toBeInTheDocument();
      });
    });

    it('handles API error gracefully', async () => {
      (deliveryProcessApi.getPhaseTemplates as jest.Mock).mockRejectedValue(new Error('API Error'));
      render(<PhaseTemplateListPage />);
      await waitFor(() => {
        // Should show empty state or no crash
        expect(screen.getByText('deliveryCenter.phaseTemplate.pageTitle')).toBeInTheDocument();
      });
    });
  });

  describe('Tab Navigation', () => {
    it('switches to document tab', async () => {
      render(<PhaseTemplateListPage />);
      await waitFor(() => {
        expect(screen.getByText('Rich Text Template 1')).toBeInTheDocument();
      });
      fireEvent.click(screen.getByText('deliveryCenter.phaseTemplate.documentTab'));
      await waitFor(() => {
        expect(screen.getByText('Document Template 1')).toBeInTheDocument();
      });
    });

    it('shows rich text tab as active by default', async () => {
      render(<PhaseTemplateListPage />);
      const richTextTab = screen.getByText('deliveryCenter.phaseTemplate.richTextTab');
      expect(richTextTab.closest('button')).toHaveClass('border-blue-600');
    });
  });

  describe('Search', () => {
    it('filters templates by search term', async () => {
      render(<PhaseTemplateListPage />);
      await waitFor(() => {
        expect(screen.getByText('Rich Text Template 1')).toBeInTheDocument();
        expect(screen.getByText('Rich Text Template 2')).toBeInTheDocument();
      });
      const searchInput = screen.getByPlaceholderText('deliveryCenter.phaseTemplate.search');
      fireEvent.change(searchInput, { target: { value: 'Template 1' } });
      await waitFor(() => {
        expect(screen.getByText('Rich Text Template 1')).toBeInTheDocument();
        expect(screen.queryByText('Rich Text Template 2')).not.toBeInTheDocument();
      });
    });

    it('shows empty state when search matches nothing', async () => {
      render(<PhaseTemplateListPage />);
      await waitFor(() => {
        expect(screen.getByText('Rich Text Template 1')).toBeInTheDocument();
      });
      const searchInput = screen.getByPlaceholderText('deliveryCenter.phaseTemplate.search');
      fireEvent.change(searchInput, { target: { value: 'NonExistent' } });
      await waitFor(() => {
        expect(screen.getByText('deliveryCenter.phaseTemplate.empty')).toBeInTheDocument();
      });
    });
  });

  describe('Stage Filter', () => {
    it('filters templates by stage', async () => {
      render(<PhaseTemplateListPage />);
      await waitFor(() => {
        expect(screen.getByText('Rich Text Template 1')).toBeInTheDocument();
        expect(screen.getByText('Rich Text Template 2')).toBeInTheDocument();
      });
      const select = screen.getByRole('combobox');
      fireEvent.change(select, { target: { value: 'poc' } });
      await waitFor(() => {
        expect(screen.getByText('Rich Text Template 2')).toBeInTheDocument();
        expect(screen.queryByText('Rich Text Template 1')).not.toBeInTheDocument();
      });
    });
  });

  describe('Create Template', () => {
    it('opens drawer when clicking create button', async () => {
      render(<PhaseTemplateListPage />);
      await waitFor(() => {
        expect(screen.getByText('Rich Text Template 1')).toBeInTheDocument();
      });
      fireEvent.click(screen.getByText('deliveryCenter.phaseTemplate.create'));
      expect(screen.getByTestId('phase-template-drawer')).toBeInTheDocument();
      expect(screen.getByTestId('phase-template-drawer')).toHaveAttribute('data-type', 'rich_text');
    });
  });

  describe('Edit Template', () => {
    it('opens drawer with edit data when clicking edit button', async () => {
      render(<PhaseTemplateListPage />);
      await waitFor(() => {
        expect(screen.getByText('Rich Text Template 1')).toBeInTheDocument();
      });
      const editButtons = screen.getAllByTestId('icon-edit');
      fireEvent.click(editButtons[0]);
      expect(screen.getByTestId('phase-template-drawer')).toBeInTheDocument();
      expect(screen.getByTestId('phase-template-drawer')).toHaveAttribute('data-editid', '1');
    });
  });

  describe('Delete Template', () => {
    it('shows delete confirmation dialog', async () => {
      render(<PhaseTemplateListPage />);
      await waitFor(() => {
        expect(screen.getByText('Rich Text Template 1')).toBeInTheDocument();
      });
      const deleteButtons = screen.getAllByTestId('icon-trash');
      fireEvent.click(deleteButtons[0]);
      expect(screen.getByText('deliveryCenter.phaseTemplate.confirmDelete')).toBeInTheDocument();
      expect(screen.getByText(/deleteConfirmMsg/)).toBeInTheDocument();
    });

    it('closes delete confirmation on cancel', async () => {
      render(<PhaseTemplateListPage />);
      await waitFor(() => {
        expect(screen.getByText('Rich Text Template 1')).toBeInTheDocument();
      });
      const deleteButtons = screen.getAllByTestId('icon-trash');
      fireEvent.click(deleteButtons[0]);
      expect(screen.getByText('deliveryCenter.phaseTemplate.confirmDelete')).toBeInTheDocument();
      fireEvent.click(screen.getByText('common.cancel'));
      expect(screen.queryByText('deliveryCenter.phaseTemplate.confirmDelete')).not.toBeInTheDocument();
    });

    it('deletes rich text template when confirmed', async () => {
      render(<PhaseTemplateListPage />);
      await waitFor(() => {
        expect(screen.getByText('Rich Text Template 1')).toBeInTheDocument();
      });
      const deleteButtons = screen.getAllByTestId('icon-trash');
      fireEvent.click(deleteButtons[0]);
      expect(screen.getByText('deliveryCenter.phaseTemplate.confirmDelete')).toBeInTheDocument();
      fireEvent.click(screen.getByText('common.delete'));
      await waitFor(() => {
        expect(deliveryProcessApi.deleteRichTextTemplate).toHaveBeenCalledWith(1);
      });
    });

    it('deletes document template when confirmed', async () => {
      render(<PhaseTemplateListPage />);
      await waitFor(() => {
        expect(screen.getByText('Rich Text Template 1')).toBeInTheDocument();
      });
      // Switch to document tab
      fireEvent.click(screen.getByText('deliveryCenter.phaseTemplate.documentTab'));
      await waitFor(() => {
        expect(screen.getByText('Document Template 1')).toBeInTheDocument();
      });
      const deleteButtons = screen.getAllByTestId('icon-trash');
      fireEvent.click(deleteButtons[0]);
      expect(screen.getByText('deliveryCenter.phaseTemplate.confirmDelete')).toBeInTheDocument();
      fireEvent.click(screen.getByText('common.delete'));
      await waitFor(() => {
        expect(deliveryProcessApi.deleteDocumentTemplate).toHaveBeenCalledWith(1);
      });
    });

    it('handles delete error', async () => {
      (deliveryProcessApi.deleteRichTextTemplate as jest.Mock).mockRejectedValue(new Error('TEMPLATE_IN_USE'));
      render(<PhaseTemplateListPage />);
      await waitFor(() => {
        expect(screen.getByText('Rich Text Template 1')).toBeInTheDocument();
      });
      const deleteButtons = screen.getAllByTestId('icon-trash');
      fireEvent.click(deleteButtons[0]);
      fireEvent.click(screen.getByText('common.delete'));
      await waitFor(() => {
        expect(deliveryProcessApi.deleteRichTextTemplate).toHaveBeenCalled();
      });
    });
  });

  describe('Drawer Integration', () => {
    it('calls onSaved to reload templates after save', async () => {
      render(<PhaseTemplateListPage />);
      await waitFor(() => {
        expect(screen.getByText('Rich Text Template 1')).toBeInTheDocument();
      });
      fireEvent.click(screen.getByText('deliveryCenter.phaseTemplate.create'));
      expect(screen.getByTestId('phase-template-drawer')).toBeInTheDocument();
      // Click save in drawer which triggers onSaved
      fireEvent.click(screen.getByTestId('drawer-save'));
      await waitFor(() => {
        expect(deliveryProcessApi.getPhaseTemplates).toHaveBeenCalledTimes(2);
      });
    });

    it('closes drawer on drawer close', async () => {
      render(<PhaseTemplateListPage />);
      await waitFor(() => {
        expect(screen.getByText('Rich Text Template 1')).toBeInTheDocument();
      });
      fireEvent.click(screen.getByText('deliveryCenter.phaseTemplate.create'));
      expect(screen.getByTestId('phase-template-drawer')).toBeInTheDocument();
      fireEvent.click(screen.getByTestId('drawer-close'));
      expect(screen.queryByTestId('phase-template-drawer')).not.toBeInTheDocument();
    });
  });
});
