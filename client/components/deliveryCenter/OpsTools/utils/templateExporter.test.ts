import { exportTemplateToPdf, exportTemplateToWord } from './templateExporter';

// Mock pdfMake
jest.mock('pdfmake/build/pdfmake', () => ({
  vfs: {},
  createPdf: jest.fn().mockReturnValue({
    download: jest.fn(),
  }),
}));

// Mock pdfFonts
jest.mock('pdfmake/build/vfs_fonts', () => ({
  vfs: {},
}));

// Mock docx
jest.mock('docx', () => ({
  Document: jest.fn().mockImplementation(() => ({})),
  Packer: {
    toBlob: jest.fn().mockResolvedValue(new Blob()),
  },
  Paragraph: jest.fn().mockImplementation(() => ({})),
  Table: jest.fn().mockImplementation(() => ({})),
  TableRow: jest.fn().mockImplementation(() => ({})),
  TableCell: jest.fn().mockImplementation(() => ({})),
  TextRun: jest.fn().mockImplementation(() => ({})),
  HeadingLevel: {
    HEADING_1: 1,
    HEADING_2: 2,
  },
}));

// Mock document.createElement
const mockCreateElement = jest.fn();
const mockClick = jest.fn();
const mockRevokeObjectURL = jest.fn();
const mockCreateObjectURL = jest.fn().mockReturnValue('blob:test-url');

Object.defineProperty(document, 'createElement', {
  value: mockCreateElement,
  writable: true,
});

Object.defineProperty(document, 'createElement', {
  value: () => ({
    href: '',
    download: '',
    click: mockClick,
  }),
  writable: true,
});

describe('templateExporter', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCreateElement.mockReturnValue({
      href: '',
      download: '',
      click: mockClick,
    });
    URL.createObjectURL = mockCreateObjectURL;
    URL.revokeObjectURL = mockRevokeObjectURL;
  });

  describe('exportTemplateToPdf', () => {
    it('should export template to PDF with all modules', () => {
      const template = {
        name: 'Test Template',
        environment: 'PROD',
        user_range: '500-1000',
        middleware: 'K8s',
        modules: [
          {
            moduleKey: 'service-topology',
            description: 'Service topology description',
            resourceItems: [
              {
                resourceTypeId: 'cloud-host',
                fields: {
                  '名称': 'test-server',
                  '规格': '4核8G',
                  '数量': 2,
                  '备注': 'test',
                },
              },
            ],
          },
        ],
      };

      const resourceTypes = [
        {
          id: 'cloud-host',
          name: '云主机',
          fields: [
            { name: '名称', type: 'text' },
            { name: '规格', type: 'enum', enumValues: ['2核4G', '4核8G'] },
            { name: '数量', type: 'number' },
            { name: '备注', type: 'description' },
          ],
        },
      ];

      exportTemplateToPdf(template, resourceTypes);

      const pdfMake = require('pdfmake/build/pdfmake');
      expect(pdfMake.createPdf).toHaveBeenCalled();
      const docDef = pdfMake.createPdf.mock.calls[0][0];
      expect(docDef.content).toBeDefined();
      expect(docDef.styles).toBeDefined();
    });

    it('should handle template without modules', () => {
      const template = {
        name: 'Empty Template',
        environment: 'PREP',
        user_range: '100-500',
        middleware: 'Docker',
        modules: [],
      };

      const resourceTypes: any[] = [];

      exportTemplateToPdf(template, resourceTypes);

      const pdfMake = require('pdfmake/build/pdfmake');
      expect(pdfMake.createPdf).toHaveBeenCalled();
    });

    it('should handle module without resource items', () => {
      const template = {
        name: 'No Resources Template',
        environment: 'PROD',
        modules: [
          {
            moduleKey: 'server-resources',
            description: 'Just description',
            resourceItems: [],
          },
        ],
      };

      const resourceTypes: any[] = [];

      exportTemplateToPdf(template, resourceTypes);

      const pdfMake = require('pdfmake/build/pdfmake');
      expect(pdfMake.createPdf).toHaveBeenCalled();
    });
  });

  describe('exportTemplateToWord', () => {
    it('should export template to Word document', async () => {
      const template = {
        name: 'Word Template',
        environment: 'PROD',
        user_range: '1000+',
        middleware: 'K8s',
        modules: [
          {
            moduleKey: 'server-os',
            description: 'Server OS description',
            resourceItems: [
              {
                resourceTypeId: 'cloud-host',
                fields: {
                  '名称': 'linux-server',
                  '规格': '8核16G',
                  '数量': 5,
                },
              },
            ],
          },
        ],
      };

      const resourceTypes = [
        {
          id: 'cloud-host',
          name: '云主机',
          fields: [
            { name: '名称', type: 'text' },
            { name: '规格', type: 'enum', enumValues: ['4核8G', '8核16G'] },
            { name: '数量', type: 'number' },
          ],
        },
      ];

      await exportTemplateToWord(template, resourceTypes);

      const docx = require('docx');
      expect(docx.Document).toHaveBeenCalled();
      expect(docx.Packer.toBlob).toHaveBeenCalled();
    });

    it('should handle template without modules', async () => {
      const template = {
        name: 'Empty Word Template',
        modules: [],
      };

      await exportTemplateToWord(template, []);

      const docx = require('docx');
      expect(docx.Packer.toBlob).toHaveBeenCalled();
    });

    it('should handle module without resource items', async () => {
      const template = {
        name: 'No Items Template',
        modules: [
          {
            moduleKey: 'desktop-os',
            description: 'Desktop OS only',
            resourceItems: [],
          },
        ],
      };

      await exportTemplateToWord(template, []);

      const docx = require('docx');
      expect(docx.Packer.toBlob).toHaveBeenCalled();
    });
  });
});
