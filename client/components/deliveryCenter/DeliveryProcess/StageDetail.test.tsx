import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import StageDetail from './StageDetail';
import { deliveryProcessApi, DeliveryPhaseFull } from '../api/deliveryProcessApi';

jest.mock('../api/deliveryProcessApi', () => ({
  deliveryProcessApi: {
    updateStageOutput: jest.fn(),
    updateChecklist: jest.fn(),
    advanceStage: jest.fn(),
    completePhase: jest.fn(),
    exportMarkdown: jest.fn(),
  },
}));

// Mock useLanguage to return translation keys as values (for testing with actual rendered text)
jest.mock('../../../contexts/useLanguage', () => ({
  useLanguage: () => ({ t: (key: string) => key }),
}));

jest.mock('../../../contexts/useNotification', () => ({
  useNotification: () => ({
    showNotification: jest.fn(),
  }),
}));

jest.mock('./StageOutputEditor', () => ({
  __esModule: true,
  default: ({ stage, content, submittedAt, readOnly, onSave }: any) => (
    <div data-testid="stage-output-editor">
      <span data-testid="output-stage">{stage}</span>
      <span data-testid="output-content">{content || 'No content'}</span>
      <button onClick={() => onSave('saved content')}>Save Output</button>
    </div>
  ),
}));

jest.mock('./StageChecklist', () => ({
  __esModule: true,
  StageChecklist: ({ items, readOnly, onUpdate }: any) => (
    <div data-testid="stage-checklist">
      <span data-testid="checklist-count">{items.length}</span>
      <button onClick={() => onUpdate(items)}>Update Checklist</button>
    </div>
  ),
}));

jest.mock('./StageArtifactSection', () => ({
  __esModule: true,
  default: ({ projectId, stage, currentStage, outputs, attachments, isLocked }: any) => (
    <div data-testid="stage-artifact-section">
      <span data-testid="artifact-project">{projectId}</span>
      <span data-testid="artifact-stage">{stage}</span>
      <span data-testid="artifact-locked">{isLocked ? 'yes' : 'no'}</span>
    </div>
  ),
}));

const mockDeliveryProcessApi = deliveryProcessApi as jest.Mocked<typeof deliveryProcessApi>;

describe('StageDetail', () => {
  const createMockPhase = (overrides: Partial<DeliveryPhaseFull> = {}): DeliveryPhaseFull => ({
    id: 1,
    projectId: 1,
    currentStage: 'poc',
    stages: {
      pre_poc: { enteredAt: '2026-01-01', completedAt: null },
      poc: { enteredAt: '2026-01-02', completedAt: null },
      pre_prod: { enteredAt: null, completedAt: null },
      prod: { enteredAt: null, completedAt: null },
      maintenance: { enteredAt: null, completedAt: null },
    },
    outputs: {
      poc: { markdown_doc: '# POC Output', template_id: null },
    },
    checklists: {
      poc: [
        { id: 1, text: 'Item 1', completed: false, isRequired: true },
        { id: 2, text: 'Item 2', completed: true, isRequired: false },
      ],
    },
    attachments: [],
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    ...overrides,
  });

  const defaultProps = {
    projectId: 1,
    viewingStage: 'poc' as keyof DeliveryPhaseFull['stages'],
    onRefresh: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockDeliveryProcessApi.updateStageOutput.mockResolvedValue({ success: true });
    mockDeliveryProcessApi.updateChecklist.mockResolvedValue({ success: true });
    mockDeliveryProcessApi.advanceStage.mockResolvedValue({ currentStage: 'pre_prod' });
    mockDeliveryProcessApi.completePhase.mockResolvedValue({ success: true });
    mockDeliveryProcessApi.exportMarkdown.mockResolvedValue('# Exported Markdown');
  });

  describe('Rendering', () => {
    it('should render StageOutputEditor', () => {
      const phase = createMockPhase();
      render(<StageDetail {...defaultProps} phase={phase} />);

      expect(screen.getByTestId('stage-output-editor')).toBeInTheDocument();
    });

    it('should render StageChecklist', () => {
      const phase = createMockPhase();
      render(<StageDetail {...defaultProps} phase={phase} />);

      expect(screen.getByTestId('stage-checklist')).toBeInTheDocument();
    });

    it('should render StageArtifactSection', () => {
      const phase = createMockPhase();
      render(<StageDetail {...defaultProps} phase={phase} />);

      expect(screen.getByTestId('stage-artifact-section')).toBeInTheDocument();
    });

    it('should show enteredAt date when stage has been entered', () => {
      const phase = createMockPhase();
      render(<StageDetail {...defaultProps} phase={phase} />);

      expect(screen.getByText(/2026\/1\/2/)).toBeInTheDocument();
    });

    it('should not show enteredAt when stage has not been entered', () => {
      const phase = createMockPhase({
        stages: {
          pre_poc: { enteredAt: null, completedAt: null },
          poc: { enteredAt: null, completedAt: null },
          pre_prod: { enteredAt: null, completedAt: null },
          prod: { enteredAt: null, completedAt: null },
          maintenance: { enteredAt: null, completedAt: null },
        },
      });
      render(<StageDetail {...defaultProps} phase={phase} viewingStage="pre_poc" />);

      expect(screen.queryByText(/enteredAt/)).not.toBeInTheDocument();
    });
  });

  describe('Stage switching', () => {
    it('should render artifact section with correct stage via testid', () => {
      const phase = createMockPhase();
      render(<StageDetail {...defaultProps} phase={phase} viewingStage="pre_poc" />);

      expect(screen.getByTestId('stage-artifact-section')).toBeInTheDocument();
      expect(screen.getByTestId('artifact-project')).toHaveTextContent('1');
      expect(screen.getByTestId('artifact-stage')).toHaveTextContent('pre_poc');
    });

    it('should set isLocked to true for non-current stages', () => {
      const phase = createMockPhase({ currentStage: 'poc' });
      render(<StageDetail {...defaultProps} phase={phase} viewingStage="pre_poc" />);

      expect(screen.getByTestId('artifact-locked')).toHaveTextContent('yes');
    });

    it('should set isLocked to false for current stage', () => {
      const phase = createMockPhase({ currentStage: 'poc' });
      render(<StageDetail {...defaultProps} phase={phase} viewingStage="poc" />);

      expect(screen.getByTestId('artifact-locked')).toHaveTextContent('no');
    });
  });

  describe('Action buttons', () => {
    it('should show export button text when current stage', () => {
      const phase = createMockPhase({ currentStage: 'poc' });
      render(<StageDetail {...defaultProps} phase={phase} viewingStage="poc" />);

      // Use regex to match the translation key
      expect(screen.getByText(/deliveryCenter\.deliveryProcess\.export/)).toBeInTheDocument();
    });

    it('should not show export button when not current stage', () => {
      const phase = createMockPhase({ currentStage: 'pre_prod' });
      render(<StageDetail {...defaultProps} phase={phase} viewingStage="poc" />);

      expect(screen.queryByText(/deliveryCenter\.deliveryProcess\.export/)).not.toBeInTheDocument();
    });

    it('should show advance button when has next stage', () => {
      const phase = createMockPhase({ currentStage: 'poc' });
      render(<StageDetail {...defaultProps} phase={phase} viewingStage="poc" />);

      expect(screen.getByText(/deliveryCenter\.deliveryProcess\.advanceTo/)).toBeInTheDocument();
    });

    it('should not show advance button on last stage', () => {
      const phase = createMockPhase({ currentStage: 'maintenance' });
      render(<StageDetail {...defaultProps} phase={phase} viewingStage="maintenance" />);

      expect(screen.queryByText(/deliveryCenter\.deliveryProcess\.advanceTo/)).not.toBeInTheDocument();
    });

    it('should show complete phase button on prod stage', () => {
      const phase = createMockPhase({ currentStage: 'prod' });
      render(<StageDetail {...defaultProps} phase={phase} viewingStage="prod" />);

      expect(screen.getByText(/deliveryCenter\.deliveryProcess\.completePhase/)).toBeInTheDocument();
    });

    it('should not show complete phase button on non-prod stage', () => {
      const phase = createMockPhase({ currentStage: 'poc' });
      render(<StageDetail {...defaultProps} phase={phase} viewingStage="poc" />);

      expect(screen.queryByText(/deliveryCenter\.deliveryProcess\.completePhase/)).not.toBeInTheDocument();
    });
  });

  describe('Advance stage confirmation', () => {
    it('should show confirmation dialog when advance is clicked', () => {
      const phase = createMockPhase({ currentStage: 'poc' });
      render(<StageDetail {...defaultProps} phase={phase} viewingStage="poc" />);

      const advanceButton = screen.getByText(/deliveryCenter\.deliveryProcess\.advanceTo/);
      fireEvent.click(advanceButton);

      expect(screen.getByText(/deliveryCenter\.deliveryProcess\.advanceConfirmTitle/)).toBeInTheDocument();
    });

    it('should call advanceStage when confirm is clicked', async () => {
      const phase = createMockPhase({ currentStage: 'poc' });
      render(<StageDetail {...defaultProps} phase={phase} viewingStage="poc" />);

      const advanceButton = screen.getByText(/deliveryCenter\.deliveryProcess\.advanceTo/);
      fireEvent.click(advanceButton);

      const confirmButton = screen.getByText(/deliveryCenter\.deliveryProcess\.confirmAdvance/);
      fireEvent.click(confirmButton);

      await waitFor(() => {
        expect(mockDeliveryProcessApi.advanceStage).toHaveBeenCalledWith(1, 'pre_prod');
      });
    });

    it('should hide confirmation when cancel is clicked', () => {
      const phase = createMockPhase({ currentStage: 'poc' });
      render(<StageDetail {...defaultProps} phase={phase} viewingStage="poc" />);

      const advanceButton = screen.getByText(/deliveryCenter\.deliveryProcess\.advanceTo/);
      fireEvent.click(advanceButton);

      expect(screen.getByText(/deliveryCenter\.deliveryProcess\.advanceConfirmTitle/)).toBeInTheDocument();

      const cancelButton = screen.getByText(/common\.cancel/);
      fireEvent.click(cancelButton);

      expect(screen.queryByText(/deliveryCenter\.deliveryProcess\.advanceConfirmTitle/)).not.toBeInTheDocument();
    });

    it('should show warning when checklist items are unchecked', () => {
      const phase = createMockPhase({
        currentStage: 'poc',
        checklists: {
          poc: [
            { id: 1, text: 'Required Item', completed: false, isRequired: true },
          ],
        },
      });
      render(<StageDetail {...defaultProps} phase={phase} viewingStage="poc" />);

      const advanceButton = screen.getByText(/deliveryCenter\.deliveryProcess\.advanceTo/);
      fireEvent.click(advanceButton);

      expect(screen.getByText(/deliveryCenter\.deliveryProcess\.uncheckedItemsWarning/)).toBeInTheDocument();
    });
  });

  describe('Export', () => {
    it('should call exportMarkdown when export button is clicked', async () => {
      const phase = createMockPhase({ currentStage: 'poc' });
      render(<StageDetail {...defaultProps} phase={phase} viewingStage="poc" />);

      const exportButton = screen.getByText(/deliveryCenter\.deliveryProcess\.export/);
      fireEvent.click(exportButton);

      await waitFor(() => {
        expect(mockDeliveryProcessApi.exportMarkdown).toHaveBeenCalledWith(1, 'poc');
      });
    });
  });

  describe('Complete phase', () => {
    it('should call completePhase when complete button is clicked', async () => {
      const phase = createMockPhase({ currentStage: 'prod' });
      render(<StageDetail {...defaultProps} phase={phase} viewingStage="prod" />);

      const completeButton = screen.getByText(/deliveryCenter\.deliveryProcess\.completePhase/);
      fireEvent.click(completeButton);

      await waitFor(() => {
        expect(mockDeliveryProcessApi.completePhase).toHaveBeenCalledWith(1);
      });
    });
  });

  describe('Error handling', () => {
    it('should handle output save error', async () => {
      mockDeliveryProcessApi.updateStageOutput.mockRejectedValueOnce(new Error('Save failed'));

      const phase = createMockPhase();
      render(<StageDetail {...defaultProps} phase={phase} />);

      // The output editor has a save button that we can click through the mock
      // Since the mock triggers onSave callback, we need to call it directly
      const saveButton = screen.getByText('Save Output');
      fireEvent.click(saveButton);

      await waitFor(() => {
        expect(mockDeliveryProcessApi.updateStageOutput).toHaveBeenCalled();
      });
    });

    it('should handle checklist update error', async () => {
      mockDeliveryProcessApi.updateChecklist.mockRejectedValueOnce(new Error('Update failed'));

      const phase = createMockPhase();
      render(<StageDetail {...defaultProps} phase={phase} />);

      // Click the update button in the mocked checklist
      const updateButton = screen.getByText('Update Checklist');
      fireEvent.click(updateButton);

      await waitFor(() => {
        expect(mockDeliveryProcessApi.updateChecklist).toHaveBeenCalled();
      });
    });

    it('should handle advance stage error', async () => {
      mockDeliveryProcessApi.advanceStage.mockRejectedValueOnce(new Error('Advance failed'));

      const phase = createMockPhase({ currentStage: 'poc' });
      render(<StageDetail {...defaultProps} phase={phase} viewingStage="poc" />);

      const advanceButton = screen.getByText(/deliveryCenter\.deliveryProcess\.advanceTo/);
      fireEvent.click(advanceButton);

      const confirmButton = screen.getByText(/deliveryCenter\.deliveryProcess\.confirmAdvance/);
      fireEvent.click(confirmButton);

      await waitFor(() => {
        expect(mockDeliveryProcessApi.advanceStage).toHaveBeenCalled();
      });
    });
  });
});
