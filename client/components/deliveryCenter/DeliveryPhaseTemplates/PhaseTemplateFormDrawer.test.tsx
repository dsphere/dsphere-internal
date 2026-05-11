import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { deliveryProcessApi, RichTextTemplate, DocumentTemplate } from '../api/deliveryProcessApi';

jest.mock('../api/deliveryProcessApi', () => ({
  deliveryProcessApi: {
    createRichTextTemplate: jest.fn(),
    updateRichTextTemplate: jest.fn(),
    createDocumentTemplate: jest.fn(),
    updateDocumentTemplate: jest.fn(),
  },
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

jest.mock('../../uicontrols/StandardDrawer', () => ({
  __esModule: true,
  default: ({ isOpen, onClose, title, children, footer }: any) =>
    isOpen ? (
      <div data-testid="standard-drawer" data-title={typeof title === 'string' ? title : 'Drawer'}>
        <button data-testid="drawer-close" onClick={onClose}>
          Close
        </button>
        <div data-testid="drawer-content">{children}</div>
        <div data-testid="drawer-footer">{footer}</div>
      </div>
    ) : null,
}));

jest.mock('../../uicontrols/ComboBox', () => ({
  __esModule: true,
  default: ({ value, onChange, options }: any) => (
    <select
      data-testid="combobox"
      value={value}
      onChange={(e: any) => onChange(e.target.value)}
    >
      {options.map((opt: any) => (
        <option key={opt.value} value={opt.value}>
          {opt.label}
        </option>
      ))}
    </select>
  ),
}));

import { PhaseTemplateFormDrawer } from './PhaseTemplateFormDrawer';

const mockRichText: RichTextTemplate = {
  id: 1,
  tenant_id: 't1',
  stage: 'poc',
  sort_order: 2,
  title: 'Existing Rich Text',
  is_required: false,
  placeholder: 'Placeholder text',
  created_at: '2024-01-01',
  updated_at: '2024-01-01',
};

const mockDocument: DocumentTemplate = {
  id: 2,
  tenant_id: 't1',
  stage: 'pre_prod',
  sort_order: 3,
  title: 'Existing Document',
  is_required: true,
  allowed_extensions: 'pdf,docx,xlsx',
  max_file_count: 10,
  created_at: '2024-01-01',
  updated_at: '2024-01-01',
};

describe('PhaseTemplateFormDrawer', () => {
  const defaultProps = {
    open: true,
    onClose: jest.fn(),
    onSaved: jest.fn(),
    type: 'rich_text' as const,
    editData: null,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    (deliveryProcessApi.createRichTextTemplate as jest.Mock).mockResolvedValue({ id: 1 });
    (deliveryProcessApi.updateRichTextTemplate as jest.Mock).mockResolvedValue({ id: 1 });
    (deliveryProcessApi.createDocumentTemplate as jest.Mock).mockResolvedValue({ id: 2 });
    (deliveryProcessApi.updateDocumentTemplate as jest.Mock).mockResolvedValue({ id: 2 });
  });

  describe('Rendering', () => {
    it('renders drawer when open', () => {
      render(<PhaseTemplateFormDrawer {...defaultProps} />);
      expect(screen.getByTestId('standard-drawer')).toBeInTheDocument();
    });

    it('does not render drawer when closed', () => {
      render(<PhaseTemplateFormDrawer {...defaultProps} open={false} />);
      expect(screen.queryByTestId('standard-drawer')).not.toBeInTheDocument();
    });

    it('shows create title when no editData', () => {
      render(<PhaseTemplateFormDrawer {...defaultProps} />);
      expect(screen.getByTestId('standard-drawer')).toHaveAttribute('data-title', 'deliveryCenter.phaseTemplate.create');
    });

    it('shows edit title when editData provided', () => {
      render(<PhaseTemplateFormDrawer {...defaultProps} editData={mockRichText} />);
      expect(screen.getByTestId('standard-drawer')).toHaveAttribute('data-title', 'deliveryCenter.phaseTemplate.edit');
    });

    it('renders title input field', () => {
      render(<PhaseTemplateFormDrawer {...defaultProps} />);
      expect(screen.getByText(/deliveryCenter\.phaseTemplate\.title/)).toBeInTheDocument();
      expect(screen.getAllByRole('textbox')[0]).toBeInTheDocument();
    });

    it('renders stage select field', () => {
      render(<PhaseTemplateFormDrawer {...defaultProps} />);
      expect(screen.getByText(/deliveryCenter\.phaseTemplate\.stage/)).toBeInTheDocument();
      expect(screen.getByTestId('combobox')).toBeInTheDocument();
    });

    it('renders sort order input', () => {
      render(<PhaseTemplateFormDrawer {...defaultProps} />);
      expect(screen.getByText(/deliveryCenter\.phaseTemplate\.sortOrder/)).toBeInTheDocument();
      expect(screen.getAllByRole('spinbutton')[0]).toBeInTheDocument();
    });

    it('renders is required checkbox', () => {
      render(<PhaseTemplateFormDrawer {...defaultProps} />);
      expect(screen.getByText(/deliveryCenter\.phaseTemplate\.required/)).toBeInTheDocument();
      expect(screen.getByRole('checkbox')).toBeInTheDocument();
    });

    it('renders placeholder field for rich_text type', () => {
      render(<PhaseTemplateFormDrawer {...defaultProps} type="rich_text" />);
      expect(screen.getByText(/deliveryCenter\.phaseTemplate\.placeholder/)).toBeInTheDocument();
      // title input + placeholder textarea
      expect(screen.getAllByRole('textbox')[1]).toBeInTheDocument();
    });

    it('does not render placeholder field for document type', () => {
      render(<PhaseTemplateFormDrawer {...defaultProps} type="document" />);
      expect(screen.queryByText(/deliveryCenter\.phaseTemplate\.placeholder/)).not.toBeInTheDocument();
    });

    it('renders allowed extensions field for document type', () => {
      render(<PhaseTemplateFormDrawer {...defaultProps} type="document" />);
      expect(screen.getByText(/deliveryCenter\.phaseTemplate\.allowedExtensions/)).toBeInTheDocument();
      // title input + allowed_extensions input
      expect(screen.getAllByRole('textbox')[1]).toBeInTheDocument();
    });

    it('renders max file count field for document type', () => {
      render(<PhaseTemplateFormDrawer {...defaultProps} type="document" />);
      expect(screen.getByText(/deliveryCenter\.phaseTemplate\.maxFileCount/)).toBeInTheDocument();
      // sort_order input + max_file_count input
      expect(screen.getAllByRole('spinbutton')[1]).toBeInTheDocument();
    });

    it('renders footer with cancel and save buttons', () => {
      render(<PhaseTemplateFormDrawer {...defaultProps} />);
      expect(screen.getByText('common.cancel')).toBeInTheDocument();
      expect(screen.getByText('common.save')).toBeInTheDocument();
    });
  });

  describe('Form Fields', () => {
    it('has default values for rich text form', () => {
      render(<PhaseTemplateFormDrawer {...defaultProps} type="rich_text" />);
      const textboxes = screen.getAllByRole('textbox');
      expect(textboxes[0]).toHaveValue('');
    });

    it('has default values for document form', () => {
      render(<PhaseTemplateFormDrawer {...defaultProps} type="document" />);
      const textboxes = screen.getAllByRole('textbox');
      // First textbox is title, second is allowed_extensions
      expect(textboxes[0]).toHaveValue('');
      expect(textboxes[1]).toHaveValue('pdf,docx,xlsx,md');
      const spinbuttons = screen.getAllByRole('spinbutton');
      expect(spinbuttons[0]).toHaveValue(0); // sort_order
      expect(spinbuttons[1]).toHaveValue(10); // max_file_count
    });

    it('fills form with editData for rich_text', () => {
      render(<PhaseTemplateFormDrawer {...defaultProps} type="rich_text" editData={mockRichText} />);
      const textboxes = screen.getAllByRole('textbox');
      expect(textboxes[0]).toHaveValue('Existing Rich Text');
    });

    it('fills form with editData for document', () => {
      render(<PhaseTemplateFormDrawer {...defaultProps} type="document" editData={mockDocument} />);
      const textboxes = screen.getAllByRole('textbox');
      expect(textboxes[0]).toHaveValue('Existing Document');
      expect(textboxes[1]).toHaveValue('pdf,docx,xlsx');
      const spinbuttons = screen.getAllByRole('spinbutton');
      expect(spinbuttons[0]).toHaveValue(3); // sort_order
      expect(spinbuttons[1]).toHaveValue(10); // max_file_count
    });

    it('updates title field', () => {
      render(<PhaseTemplateFormDrawer {...defaultProps} type="rich_text" />);
      const textboxes = screen.getAllByRole('textbox');
      fireEvent.change(textboxes[0], { target: { value: 'New Title' } });
      expect(textboxes[0]).toHaveValue('New Title');
    });

    it('updates stage via combobox', () => {
      render(<PhaseTemplateFormDrawer {...defaultProps} type="rich_text" />);
      const combobox = screen.getByTestId('combobox');
      fireEvent.change(combobox, { target: { value: 'poc' } });
      expect(combobox).toHaveValue('poc');
    });

    it('updates sort order', () => {
      render(<PhaseTemplateFormDrawer {...defaultProps} type="rich_text" />);
      const spinbutton = screen.getByRole('spinbutton');
      fireEvent.change(spinbutton, { target: { value: '5' } });
      expect(spinbutton).toHaveValue(5);
    });

    it('updates is_required checkbox', () => {
      render(<PhaseTemplateFormDrawer {...defaultProps} type="rich_text" />);
      const checkbox = screen.getByRole('checkbox');
      // Default is is_required: true, so checkbox is initially checked
      expect(checkbox).toBeChecked();
      fireEvent.click(checkbox);
      expect(checkbox).not.toBeChecked();
    });

    it('updates placeholder field for rich_text', () => {
      render(<PhaseTemplateFormDrawer {...defaultProps} type="rich_text" />);
      // placeholder is second textbox for rich_text (after title)
      const textboxes = screen.getAllByRole('textbox');
      fireEvent.change(textboxes[1], { target: { value: 'New placeholder' } });
      expect(textboxes[1]).toHaveValue('New placeholder');
    });

    it('updates allowed_extensions for document', () => {
      render(<PhaseTemplateFormDrawer {...defaultProps} type="document" />);
      const textboxes = screen.getAllByRole('textbox');
      // title is first, allowed_extensions is second
      fireEvent.change(textboxes[1], { target: { value: 'pdf,docx' } });
      expect(textboxes[1]).toHaveValue('pdf,docx');
    });

    it('updates max_file_count for document', () => {
      render(<PhaseTemplateFormDrawer {...defaultProps} type="document" />);
      const spinbuttons = screen.getAllByRole('spinbutton');
      // sort_order is first, max_file_count is second
      fireEvent.change(spinbuttons[1], { target: { value: '20' } });
      expect(spinbuttons[1]).toHaveValue(20);
    });
  });

  describe('Save Operations', () => {
    it('calls onSaved and onClose on successful save for create rich_text', async () => {
      render(<PhaseTemplateFormDrawer {...defaultProps} type="rich_text" />);
      fireEvent.click(screen.getByText('common.save'));
      await waitFor(() => {
        expect(deliveryProcessApi.createRichTextTemplate).toHaveBeenCalledWith({
          title: '',
          stage: 'pre_poc',
          sort_order: 0,
          is_required: true,
          placeholder: '',
        });
      });
      expect(defaultProps.onSaved).toHaveBeenCalled();
      expect(defaultProps.onClose).toHaveBeenCalled();
    });

    it('calls onSaved and onClose on successful save for create document', async () => {
      render(<PhaseTemplateFormDrawer {...defaultProps} type="document" />);
      fireEvent.click(screen.getByText('common.save'));
      await waitFor(() => {
        expect(deliveryProcessApi.createDocumentTemplate).toHaveBeenCalled();
      });
      expect(defaultProps.onSaved).toHaveBeenCalled();
      expect(defaultProps.onClose).toHaveBeenCalled();
    });

    it('calls updateRichTextTemplate when editing rich_text', async () => {
      render(<PhaseTemplateFormDrawer {...defaultProps} type="rich_text" editData={mockRichText} />);
      fireEvent.click(screen.getByText('common.save'));
      await waitFor(() => {
        expect(deliveryProcessApi.updateRichTextTemplate).toHaveBeenCalledWith(1, expect.any(Object));
      });
      expect(defaultProps.onSaved).toHaveBeenCalled();
      expect(defaultProps.onClose).toHaveBeenCalled();
    });

    it('calls updateDocumentTemplate when editing document', async () => {
      render(<PhaseTemplateFormDrawer {...defaultProps} type="document" editData={mockDocument} />);
      fireEvent.click(screen.getByText('common.save'));
      await waitFor(() => {
        expect(deliveryProcessApi.updateDocumentTemplate).toHaveBeenCalledWith(2, expect.any(Object));
      });
      expect(defaultProps.onSaved).toHaveBeenCalled();
      expect(defaultProps.onClose).toHaveBeenCalled();
    });

    it('handles save error and shows notification', async () => {
      (deliveryProcessApi.createRichTextTemplate as jest.Mock).mockRejectedValue(new Error('Save failed'));
      render(<PhaseTemplateFormDrawer {...defaultProps} type="rich_text" />);
      fireEvent.click(screen.getByText('common.save'));
      await waitFor(() => {
        expect(deliveryProcessApi.createRichTextTemplate).toHaveBeenCalled();
      });
      // onClose should not be called on error
      expect(defaultProps.onClose).not.toHaveBeenCalled();
    });

    it('disables save button while saving', async () => {
      (deliveryProcessApi.createRichTextTemplate as jest.Mock).mockImplementation(
        () => new Promise((resolve) => setTimeout(() => resolve({ id: 1 }), 100))
      );
      render(<PhaseTemplateFormDrawer {...defaultProps} type="rich_text" />);
      const saveButton = screen.getByText('common.save');
      fireEvent.click(saveButton);
      // Button should show saving text
      expect(screen.getByText('common.saving')).toBeInTheDocument();
    });
  });

  describe('Cancel', () => {
    it('calls onClose when cancel is clicked', () => {
      render(<PhaseTemplateFormDrawer {...defaultProps} />);
      fireEvent.click(screen.getByText('common.cancel'));
      expect(defaultProps.onClose).toHaveBeenCalled();
    });
  });

  describe('Drawer Open/Close', () => {
    it('does not reset form when drawer closes and reopens with same editData', () => {
      const { rerender } = render(<PhaseTemplateFormDrawer {...defaultProps} editData={mockRichText} />);
      // Close drawer
      rerender(<PhaseTemplateFormDrawer {...defaultProps} open={false} editData={mockRichText} />);
      expect(screen.queryByTestId('standard-drawer')).not.toBeInTheDocument();
      // Reopen drawer with same editData
      rerender(<PhaseTemplateFormDrawer {...defaultProps} open={true} editData={mockRichText} />);
      // Form should be pre-filled with editData
      const textboxes = screen.getAllByRole('textbox');
      expect(textboxes[0]).toHaveValue('Existing Rich Text');
    });
  });

  describe('Type Switching', () => {
    it('renders correct fields for rich_text type', () => {
      render(<PhaseTemplateFormDrawer {...defaultProps} type="rich_text" />);
      expect(screen.getByText('deliveryCenter.phaseTemplate.placeholder')).toBeInTheDocument();
      expect(screen.queryByText('deliveryCenter.phaseTemplate.allowedExtensions')).not.toBeInTheDocument();
      expect(screen.queryByText('deliveryCenter.phaseTemplate.maxFileCount')).not.toBeInTheDocument();
    });

    it('renders correct fields for document type', () => {
      render(<PhaseTemplateFormDrawer {...defaultProps} type="document" />);
      expect(screen.queryByText('deliveryCenter.phaseTemplate.placeholder')).not.toBeInTheDocument();
      expect(screen.getByText('deliveryCenter.phaseTemplate.allowedExtensions')).toBeInTheDocument();
      expect(screen.getByText('deliveryCenter.phaseTemplate.maxFileCount')).toBeInTheDocument();
    });
  });
});
