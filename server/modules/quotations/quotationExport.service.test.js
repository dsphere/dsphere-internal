import { jest } from '@jest/globals';

const mockPrisma = {
  quotations: {
    findUnique: jest.fn()
  }
};

jest.unstable_mockModule('../../utils/prisma.js', () => ({ default: mockPrisma }));

const { getQuotationForExport, exportQuotationToPdf } = await import('./quotationExport.service.js');

describe('quotationExport.service', () => {
  beforeEach(() => jest.clearAllMocks());

  it('getQuotationForExport returns null when not found', async () => {
    mockPrisma.quotations.findUnique.mockResolvedValue(null);
    const out = await getQuotationForExport(999);
    expect(out).toBeNull();
  });
  it('getQuotationForExport returns quotation with relations', async () => {
    const q = { id: 1, customers: { company_name: 'Acme' }, quotation_lines: [] };
    mockPrisma.quotations.findUnique.mockResolvedValue(q);
    const out = await getQuotationForExport(1);
    expect(out.id).toBe(1);
    expect(out.customers.company_name).toBe('Acme');
  });
  it('exportQuotationToPdf returns null when quotation not found', async () => {
    mockPrisma.quotations.findUnique.mockResolvedValue(null);
    const out = await exportQuotationToPdf(999);
    expect(out).toBeNull();
  });
  it('exportQuotationToPdf returns buffer and filename', async () => {
    mockPrisma.quotations.findUnique.mockResolvedValue({
      id: 1,
      customers: { company_name: 'Acme' },
      quotation_delivery_modes: { name: 'SaaS' },
      quotation_templates: { name: 'T1' },
      quotation_lines: [],
      status: 'draft'
    });
    const out = await exportQuotationToPdf(1);
    expect(out).not.toBeNull();
    expect(out.filename).toBe('quotation-1.pdf');
    expect(Buffer.isBuffer(out.buffer)).toBe(true);
  });
});
