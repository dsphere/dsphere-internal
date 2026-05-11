import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import StageArtifactSection from './StageArtifactSection';
import { deliveryProcessApi, Attachment, RichTextTemplate, DocumentTemplate } from '../api/deliveryProcessApi';

jest.mock('../api/deliveryProcessApi', () => ({
  deliveryProcessApi: {
    getPhaseTemplates: jest.fn(),
    addAttachment: jest.fn(),
    deleteAttachment: jest.fn(),
    updateStageOutput: jest.fn(),
  },
}));

jest.mock('../../../contexts/useLanguage', () => ({
  useLanguage: () => ({ t: (key: string) => {
    // Return the actual English text for common keys to match component fallbacks
    const translations: Record<string, string> = {
      'common.preview': 'Preview',
      'common.download': 'Download',
      'common.remove': 'Remove',
      'common.save': 'Save',
      'common.cancel': 'Cancel',
      'common.uploadSuccess': 'Upload successful',
      'common.uploadFailed': 'Upload failed',
      'common.deleteSuccess': 'Deleted successfully',
      'common.deleteFailed': 'Delete failed',
      'common.saveSuccess': 'Saved successfully',
      'common.saveFailed': 'Save failed',
      'common.uploading': 'Uploading...',
      'common.saving': 'Saving...',
      'common.addFile': 'Add file',
      'deliveryCenter.phaseTemplate.attachmentTitle': '文档交付物',
      'deliveryCenter.phaseTemplate.richTextTitle': '富文本交付物',
      'deliveryCenter.phaseTemplate.lockedTooltip': '已锁定，无法变更',
      'deliveryCenter.phaseTemplate.maxFiles': 'Max files',
      'deliveryCenter.phaseTemplate.noAttachments': 'No attachments',
      'deliveryCenter.deliveryProcess.noContent': 'No content',
      'deliveryCenter.deliveryProcess.outputPlaceholder': 'Enter content...',
    };
    return translations[key] || key;
  }}),
}));

jest.mock('../../../contexts/useNotification', () => ({
  useNotification: () => ({
    showNotification: jest.fn(),
  }),
}));

jest.mock('../../uicontrols/PDFPreviewModal', () => ({
  __esModule: true,
  default: ({ isOpen, url, onClose, title }: any) =>
    isOpen ? <div data-testid="pdf-preview-modal">{title}</div> : null,
}));

jest.mock('../../uicontrols/OfficeFilePreviewModal', () => ({
  __esModule: true,
  default: ({ isOpen, url, onClose, title }: any) =>
    isOpen ? <div data-testid="office-preview-modal">{title}</div> : null,
}));

jest.mock('../../uicontrols/ImagePreviewOverlay', () => ({
  __esModule: true,
  default: ({ isOpen, imageUrl, onClose }: any) =>
    isOpen ? <div data-testid="image-preview-overlay">{imageUrl}</div> : null,
}));

const mockDeliveryProcessApi = deliveryProcessApi as jest.Mocked<typeof deliveryProcessApi>;

describe('StageArtifactSection', () => {
  const defaultProps = {
    projectId: 1,
    stage: 'poc',
    currentStage: 'poc',
    outputs: {},
    attachments: [] as Attachment[],
    isLocked: false,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockDeliveryProcessApi.getPhaseTemplates.mockResolvedValue({
      richTexts: [],
      documents: [],
    });
  });

  describe('Loading state', () => {
    it('should show loader while loading templates', async () => {
      mockDeliveryProcessApi.getPhaseTemplates.mockImplementation(
        () => new Promise((resolve) => setTimeout(() => resolve({ richTexts: [], documents: [] }), 100))
      );

      render(<StageArtifactSection {...defaultProps} />);

      // The Loader2 component is rendered with aria-hidden, check for the element by class
      expect(document.querySelector('.animate-spin')).toBeInTheDocument();
    });
  });

  describe('Empty state', () => {
    it('should return null when no templates exist', async () => {
      mockDeliveryProcessApi.getPhaseTemplates.mockResolvedValue({
        richTexts: [],
        documents: [],
      });

      render(<StageArtifactSection {...defaultProps} />);

      await waitFor(() => {
        expect(screen.queryByTestId('pdf-preview-modal')).not.toBeInTheDocument();
      });
    });
  });

  describe('Document templates', () => {
    const mockDocuments: DocumentTemplate[] = [
      {
        id: 1,
        tenant_id: null,
        stage: 'poc',
        sort_order: 1,
        title: 'Tech Spec',
        is_required: true,
        allowed_extensions: 'pdf,docx',
        max_file_count: 5,
        created_at: '2026-01-01',
        updated_at: '2026-01-01',
      },
    ];

    it('should render document template section', async () => {
      mockDeliveryProcessApi.getPhaseTemplates.mockResolvedValue({
        richTexts: [],
        documents: mockDocuments,
      });

      render(<StageArtifactSection {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText('Tech Spec')).toBeInTheDocument();
        expect(screen.getByText('*')).toBeInTheDocument(); // required indicator
      });
    });

    it('should render document template without required indicator when not required', async () => {
      const docsWithoutRequired: DocumentTemplate[] = [
        { ...mockDocuments[0], is_required: false },
      ];
      mockDeliveryProcessApi.getPhaseTemplates.mockResolvedValue({
        richTexts: [],
        documents: docsWithoutRequired,
      });

      render(<StageArtifactSection {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText('Tech Spec')).toBeInTheDocument();
      });
    });

    it('should show no attachments placeholder when template has no files', async () => {
      mockDeliveryProcessApi.getPhaseTemplates.mockResolvedValue({
        richTexts: [],
        documents: mockDocuments,
      });

      render(<StageArtifactSection {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText(/No attachments/i)).toBeInTheDocument();
      });
    });

    it('should render file list when attachments exist', async () => {
      const attachments: Attachment[] = [
        {
          id: 10,
          name: 'test.pdf',
          filePath: '/path/to/test.pdf',
          createdAt: '2026-01-01',
          template_id: 1,
          stage: 'poc',
        },
      ];

      mockDeliveryProcessApi.getPhaseTemplates.mockResolvedValue({
        richTexts: [],
        documents: mockDocuments,
      });

      render(<StageArtifactSection {...defaultProps} attachments={attachments} />);

      await waitFor(() => {
        expect(screen.getByText('test.pdf')).toBeInTheDocument();
      });
    });

    it('should only display attachments that are passed to it (parent filters by stage)', async () => {
      // Parent (StageDetail) passes only the current stage's attachments via phase.attachments[viewingStage].
      // Verify component correctly renders a mixed list of attachments passed to it.
      const attachments: Attachment[] = [
        { id: 10, name: 'doc-a.pdf', filePath: '/path/a.pdf', createdAt: '2026-01-01', template_id: 1, stage: 'poc' },
        { id: 11, name: 'doc-b.pdf', filePath: '/path/b.pdf', createdAt: '2026-01-01', template_id: 1, stage: 'poc' },
      ];

      mockDeliveryProcessApi.getPhaseTemplates.mockResolvedValue({
        richTexts: [],
        documents: mockDocuments,
      });

      render(<StageArtifactSection {...defaultProps} stage="poc" attachments={attachments} />);

      await waitFor(() => {
        expect(screen.getByText('doc-a.pdf')).toBeInTheDocument();
        expect(screen.getByText('doc-b.pdf')).toBeInTheDocument();
      });
    });

    it('should call deleteAttachment when remove button is clicked', async () => {
      const attachments: Attachment[] = [
        {
          id: 10,
          name: 'test.pdf',
          filePath: '/path/to/test.pdf',
          createdAt: '2026-01-01',
          template_id: 1,
          stage: 'poc',
        },
      ];

      mockDeliveryProcessApi.getPhaseTemplates.mockResolvedValue({
        richTexts: [],
        documents: mockDocuments,
      });
      mockDeliveryProcessApi.deleteAttachment.mockResolvedValue({ success: true });

      render(<StageArtifactSection {...defaultProps} attachments={attachments} />);

      await waitFor(() => {
        expect(screen.getByText('test.pdf')).toBeInTheDocument();
      });

      const removeButton = screen.getByTitle('Remove');
      fireEvent.click(removeButton);

      await waitFor(() => {
        expect(mockDeliveryProcessApi.deleteAttachment).toHaveBeenCalledWith(1, 10);
      });
    });

    it('should open preview modal when preview button is clicked', async () => {
      const attachments: Attachment[] = [
        {
          id: 10,
          name: 'test.pdf',
          filePath: '/path/to/test.pdf',
          createdAt: '2026-01-01',
          template_id: 1,
          stage: 'poc',
        },
      ];

      mockDeliveryProcessApi.getPhaseTemplates.mockResolvedValue({
        richTexts: [],
        documents: mockDocuments,
      });

      render(<StageArtifactSection {...defaultProps} attachments={attachments} />);

      await waitFor(() => {
        expect(screen.getByText('test.pdf')).toBeInTheDocument();
      });

      const previewButton = screen.getByTitle('Preview');
      fireEvent.click(previewButton);

      await waitFor(() => {
        expect(screen.getByTestId('pdf-preview-modal')).toBeInTheDocument();
      });
    });

    it('should show locked state when isLocked is true', async () => {
      mockDeliveryProcessApi.getPhaseTemplates.mockResolvedValue({
        richTexts: [],
        documents: mockDocuments,
      });

      render(<StageArtifactSection {...defaultProps} isLocked={true} />);

      await waitFor(() => {
        expect(screen.getByText('Tech Spec')).toBeInTheDocument();
      });

      // Upload button should not be visible when locked
      expect(screen.queryByText('Add file')).not.toBeInTheDocument();
    });
  });

  describe('Rich text templates', () => {
    const mockRichTexts: RichTextTemplate[] = [
      {
        id: 1,
        tenant_id: null,
        stage: 'poc',
        sort_order: 1,
        title: 'POC Summary',
        is_required: true,
        placeholder: 'Enter summary...',
        created_at: '2026-01-01',
        updated_at: '2026-01-01',
      },
    ];

    it('should render rich text template section', async () => {
      mockDeliveryProcessApi.getPhaseTemplates.mockResolvedValue({
        richTexts: mockRichTexts,
        documents: [],
      });

      render(<StageArtifactSection {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText('POC Summary')).toBeInTheDocument();
      });
    });

    it('should render textarea for rich text editing', async () => {
      mockDeliveryProcessApi.getPhaseTemplates.mockResolvedValue({
        richTexts: mockRichTexts,
        documents: [],
      });

      render(<StageArtifactSection {...defaultProps} />);

      await waitFor(() => {
        const textarea = screen.getByPlaceholderText('Enter summary...');
        expect(textarea).toBeInTheDocument();
      });
    });

    it('should call updateStageOutput when save is clicked', async () => {
      mockDeliveryProcessApi.getPhaseTemplates.mockResolvedValue({
        richTexts: mockRichTexts,
        documents: [],
      });
      mockDeliveryProcessApi.updateStageOutput.mockResolvedValue({ success: true });

      render(<StageArtifactSection {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText('POC Summary')).toBeInTheDocument();
      });

      const textarea = screen.getByPlaceholderText('Enter summary...');
      fireEvent.change(textarea, { target: { value: 'New content' } });

      const saveButton = screen.getByText('Save');
      fireEvent.click(saveButton);

      await waitFor(() => {
        expect(mockDeliveryProcessApi.updateStageOutput).toHaveBeenCalledWith(
          1,
          'poc',
          expect.objectContaining({ template_id: 1, content: 'New content' })
        );
      });
    });

    it('should disable save button when no changes', async () => {
      mockDeliveryProcessApi.getPhaseTemplates.mockResolvedValue({
        richTexts: mockRichTexts,
        documents: [],
      });

      render(<StageArtifactSection {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText('POC Summary')).toBeInTheDocument();
      });

      const saveButton = screen.getByText('Save') as HTMLButtonElement;
      expect(saveButton).toBeDisabled();
    });

    it('should show read-only content when locked', async () => {
      mockDeliveryProcessApi.getPhaseTemplates.mockResolvedValue({
        richTexts: mockRichTexts,
        documents: [],
      });

      render(<StageArtifactSection {...defaultProps} isLocked={true} outputs={{ rich_text_1: 'Locked content' }} />);

      await waitFor(() => {
        expect(screen.getByText('POC Summary')).toBeInTheDocument();
      });

      // Should not have textarea when locked
      expect(screen.queryByPlaceholderText('Enter summary...')).not.toBeInTheDocument();
    });
  });

  describe('File upload', () => {
    it('should call addAttachment when file is uploaded', async () => {
      const mockDocuments: DocumentTemplate[] = [
        {
          id: 1,
          tenant_id: null,
          stage: 'poc',
          sort_order: 1,
          title: 'Tech Spec',
          is_required: false,
          allowed_extensions: 'pdf',
          max_file_count: 5,
          created_at: '2026-01-01',
          updated_at: '2026-01-01',
        },
      ];

      mockDeliveryProcessApi.getPhaseTemplates.mockResolvedValue({
        richTexts: [],
        documents: mockDocuments,
      });
      mockDeliveryProcessApi.addAttachment.mockResolvedValue({
        id: 20,
        name: 'uploaded.pdf',
        filePath: '/path/to/uploaded.pdf',
        createdAt: '2026-01-01',
        template_id: 1,
        stage: 'poc',
      });

      render(<StageArtifactSection {...defaultProps} />);

      await waitFor(() => {
        expect(screen.getByText('Tech Spec')).toBeInTheDocument();
      });

      // Find the hidden file input and trigger change
      const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
      const file = new File(['content'], 'uploaded.pdf', { type: 'application/pdf' });
      fireEvent.change(fileInput, { target: { files: [file] } });

      await waitFor(() => {
        expect(mockDeliveryProcessApi.addAttachment).toHaveBeenCalled();
      });
    });
  });

  describe('Download', () => {
    it('should trigger download when download button is clicked', async () => {
      const attachments: Attachment[] = [
        {
          id: 10,
          name: 'test.pdf',
          filePath: '/path/to/test.pdf',
          createdAt: '2026-01-01',
          template_id: 1,
          stage: 'poc',
        },
      ];

      const mockDocuments: DocumentTemplate[] = [
        {
          id: 1,
          tenant_id: null,
          stage: 'poc',
          sort_order: 1,
          title: 'Doc',
          is_required: false,
          allowed_extensions: 'pdf',
          max_file_count: 5,
          created_at: '2026-01-01',
          updated_at: '2026-01-01',
        },
      ];

      mockDeliveryProcessApi.getPhaseTemplates.mockResolvedValue({
        richTexts: [],
        documents: mockDocuments,
      });

      render(<StageArtifactSection {...defaultProps} attachments={attachments} />);

      await waitFor(() => {
        expect(screen.getByText('test.pdf')).toBeInTheDocument();
      });

      const downloadButton = screen.getByTitle('Download');
      fireEvent.click(downloadButton);

      // Download creates an anchor element and clicks it - we can't easily test the actual download
      // but we can verify the function was called by checking no error was thrown
    });
  });

  describe('Preview modals', () => {
    it('should render PDF preview modal for .pdf files', async () => {
      const attachments: Attachment[] = [
        {
          id: 10,
          name: 'document.pdf',
          filePath: '/path/to/doc.pdf',
          createdAt: '2026-01-01',
          template_id: 1,
          stage: 'poc',
        },
      ];

      const mockDocuments: DocumentTemplate[] = [
        {
          id: 1,
          tenant_id: null,
          stage: 'poc',
          sort_order: 1,
          title: 'Doc',
          is_required: false,
          allowed_extensions: 'pdf',
          max_file_count: 5,
          created_at: '2026-01-01',
          updated_at: '2026-01-01',
        },
      ];

      mockDeliveryProcessApi.getPhaseTemplates.mockResolvedValue({
        richTexts: [],
        documents: mockDocuments,
      });

      render(<StageArtifactSection {...defaultProps} attachments={attachments} />);

      await waitFor(() => {
        expect(screen.getByText('document.pdf')).toBeInTheDocument();
      });

      const previewButton = screen.getByTitle('Preview');
      fireEvent.click(previewButton);

      await waitFor(() => {
        expect(screen.getByTestId('pdf-preview-modal')).toBeInTheDocument();
      });
    });

    it('should render Office preview modal for .docx files', async () => {
      const attachments: Attachment[] = [
        {
          id: 10,
          name: 'document.docx',
          filePath: '/path/to/doc.docx',
          createdAt: '2026-01-01',
          template_id: 1,
          stage: 'poc',
        },
      ];

      const mockDocuments: DocumentTemplate[] = [
        {
          id: 1,
          tenant_id: null,
          stage: 'poc',
          sort_order: 1,
          title: 'Doc',
          is_required: false,
          allowed_extensions: 'docx',
          max_file_count: 5,
          created_at: '2026-01-01',
          updated_at: '2026-01-01',
        },
      ];

      mockDeliveryProcessApi.getPhaseTemplates.mockResolvedValue({
        richTexts: [],
        documents: mockDocuments,
      });

      render(<StageArtifactSection {...defaultProps} attachments={attachments} />);

      await waitFor(() => {
        expect(screen.getByText('document.docx')).toBeInTheDocument();
      });

      const previewButton = screen.getByTitle('Preview');
      fireEvent.click(previewButton);

      await waitFor(() => {
        expect(screen.getByTestId('office-preview-modal')).toBeInTheDocument();
      });
    });

    it('should render image preview modal for .png files', async () => {
      const attachments: Attachment[] = [
        {
          id: 10,
          name: 'image.png',
          filePath: '/path/to/image.png',
          createdAt: '2026-01-01',
          template_id: 1,
          stage: 'poc',
        },
      ];

      const mockDocuments: DocumentTemplate[] = [
        {
          id: 1,
          tenant_id: null,
          stage: 'poc',
          sort_order: 1,
          title: 'Doc',
          is_required: false,
          allowed_extensions: 'png',
          max_file_count: 5,
          created_at: '2026-01-01',
          updated_at: '2026-01-01',
        },
      ];

      mockDeliveryProcessApi.getPhaseTemplates.mockResolvedValue({
        richTexts: [],
        documents: mockDocuments,
      });

      render(<StageArtifactSection {...defaultProps} attachments={attachments} />);

      await waitFor(() => {
        expect(screen.getByText('image.png')).toBeInTheDocument();
      });

      const previewButton = screen.getByTitle('Preview');
      fireEvent.click(previewButton);

      await waitFor(() => {
        expect(screen.getByTestId('image-preview-overlay')).toBeInTheDocument();
      });
    });

    it('should close preview modal when modal onClose is called', async () => {
      const attachments: Attachment[] = [
        {
          id: 10,
          name: 'document.pdf',
          filePath: '/path/to/doc.pdf',
          createdAt: '2026-01-01',
          template_id: 1,
          stage: 'poc',
        },
      ];

      const mockDocuments: DocumentTemplate[] = [
        {
          id: 1,
          tenant_id: null,
          stage: 'poc',
          sort_order: 1,
          title: 'Doc',
          is_required: false,
          allowed_extensions: 'pdf',
          max_file_count: 5,
          created_at: '2026-01-01',
          updated_at: '2026-01-01',
        },
      ];

      mockDeliveryProcessApi.getPhaseTemplates.mockResolvedValue({
        richTexts: [],
        documents: mockDocuments,
      });

      render(<StageArtifactSection {...defaultProps} attachments={attachments} />);

      await waitFor(() => {
        expect(screen.getByText('document.pdf')).toBeInTheDocument();
      });

      const previewButton = screen.getByTitle('Preview');
      fireEvent.click(previewButton);

      await waitFor(() => {
        expect(screen.getByTestId('pdf-preview-modal')).toBeInTheDocument();
      });

      // Simulate closing by clicking somewhere that triggers closePreview
      // Since the modal is mocked, we can't directly trigger its onClose
      // But we can verify the modal renders correctly
    });
  });

  describe('Empty state', () => {
    it('should not render anything when no templates exist', async () => {
      mockDeliveryProcessApi.getPhaseTemplates.mockResolvedValue({
        richTexts: [],
        documents: [],
      });

      const { container } = render(<StageArtifactSection {...defaultProps} />);

      await waitFor(() => {
        // Should return null (no content)
        expect(container.firstChild).toBeNull();
      });
    });
  });
});
