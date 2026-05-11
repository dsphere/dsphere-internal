import { jest } from '@jest/globals';

const mockQuotation = { id: 1, head_count: null, total_discount_rate: 1, quotation_lines: [{ id: 1, quantity: 1, unit_price: 10, line_discount_rate: 1 }], quotation_templates: { tiered_rule_id: null } };
const mockPrisma = {
  quotation_tier_rules: { findMany: jest.fn() },
  quotations: {
    findUnique: jest.fn(),
    update: jest.fn(),
    create: jest.fn(),
    findMany: jest.fn(),
    count: jest.fn()
  },
  quotation_lines: { update: jest.fn(), createMany: jest.fn(), deleteMany: jest.fn(), create: jest.fn() },
  quotation_function_selections: { createMany: jest.fn(), deleteMany: jest.fn() },
  quotation_templates: { findUnique: jest.fn() },
  customers: { findUnique: jest.fn() }
};

jest.unstable_mockModule('../../utils/prisma.js', () => ({ default: mockPrisma }));

const quotationService = await import('./quotation.service.js');

describe('quotation.service', () => {
  beforeEach(() => jest.clearAllMocks());

  it('createQuotation throws when customer not found', async () => {
    mockPrisma.customers.findUnique.mockResolvedValue(null);
    mockPrisma.quotation_templates.findUnique.mockResolvedValue({ id: 1, delivery_mode_id: 1, quotation_template_lines: [] });
    await expect(quotationService.createQuotation({ customerId: 1, deliveryModeId: 1, templateId: 1 })).rejects.toThrow('Customer not found');
  });
  it('createQuotation throws when template not found', async () => {
    mockPrisma.customers.findUnique.mockResolvedValue({ id: 1 });
    mockPrisma.quotation_templates.findUnique.mockResolvedValue(null);
    await expect(quotationService.createQuotation({ customerId: 1, deliveryModeId: 1, templateId: 1 })).rejects.toThrow('Template not found');
  });
  it('createQuotation throws when template delivery mode mismatch', async () => {
    mockPrisma.customers.findUnique.mockResolvedValue({ id: 1 });
    mockPrisma.quotation_templates.findUnique.mockResolvedValue({
      id: 1,
      delivery_mode_id: 2,
      quotation_template_lines: []
    });
    await expect(quotationService.createQuotation({ customerId: 1, deliveryModeId: 1, templateId: 1 })).rejects.toThrow(
      'Template does not belong to this delivery mode'
    );
  });
  it('listQuotations returns items and total', async () => {
    mockPrisma.quotations.findMany.mockResolvedValue([{ id: 1 }]);
    mockPrisma.quotations.count.mockResolvedValue(1);
    const out = await quotationService.listQuotations({}, { page: 1, pageSize: 10 });
    expect(out.items).toHaveLength(1);
    expect(out.total).toBe(1);
  });
  it('getQuotationById returns null when not found', async () => {
    mockPrisma.quotations.findUnique.mockResolvedValue(null);
    const out = await quotationService.getQuotationById(999);
    expect(out).toBeNull();
  });
  it('recalculateQuotationAmounts returns null when quotation not found', async () => {
    mockPrisma.quotations.findUnique.mockResolvedValue(null);
    const out = await quotationService.recalculateQuotationAmounts(999);
    expect(out).toBeNull();
  });
  it('recalculateQuotationAmounts updates lines and total', async () => {
    mockPrisma.quotations.findUnique
      .mockResolvedValueOnce(mockQuotation)
      .mockResolvedValueOnce({ id: 1, quotation_lines: [], quotation_function_selections: [], quotation_templates: {}, quotation_delivery_modes: {}, customers: {} });
    mockPrisma.quotation_lines.update.mockResolvedValue({});
    mockPrisma.quotations.update.mockResolvedValue({});
    const out = await quotationService.recalculateQuotationAmounts(1);
    expect(mockPrisma.quotation_lines.update).toHaveBeenCalled();
    expect(mockPrisma.quotations.update).toHaveBeenCalled();
    expect(out).not.toBeNull();
  });
  it('createQuotation success creates and recalculates', async () => {
    mockPrisma.customers.findUnique.mockResolvedValue({ id: 1 });
    mockPrisma.quotation_templates.findUnique.mockResolvedValue({
      id: 1,
      delivery_mode_id: 1,
      quotation_template_lines: [{ function_item_id: 1, selling_unit_id: 1, default_quantity: 1, unit_price: 100, sort_order: 0 }]
    });
    mockPrisma.quotations.create.mockResolvedValue({ id: 10 });
    mockPrisma.quotation_lines.createMany.mockResolvedValue({});
    mockPrisma.quotation_function_selections.createMany.mockResolvedValue({});
    mockPrisma.quotations.findUnique
      .mockResolvedValueOnce(mockQuotation)
      .mockResolvedValueOnce({ id: 10, quotation_lines: [], quotation_function_selections: [], quotation_templates: {}, quotation_delivery_modes: {}, customers: {} });
    mockPrisma.quotation_lines.update.mockResolvedValue({});
    mockPrisma.quotations.update.mockResolvedValue({});
    const out = await quotationService.createQuotation({ customerId: 1, deliveryModeId: 1, templateId: 1 });
    expect(out).not.toBeNull();
    expect(mockPrisma.quotations.create).toHaveBeenCalled();
    expect(mockPrisma.quotation_lines.createMany).toHaveBeenCalled();
  });
  it('updateQuotation returns null when not found', async () => {
    mockPrisma.quotations.findUnique.mockResolvedValue(null);
    const out = await quotationService.updateQuotation(999, {});
    expect(out).toBeNull();
  });
  it('updateQuotation updates and recalculates', async () => {
    mockPrisma.quotations.findUnique
      .mockResolvedValueOnce({ id: 1, delivery_mode_id: 1 })
      .mockResolvedValueOnce(mockQuotation)
      .mockResolvedValueOnce({ id: 1, quotation_lines: [], quotation_function_selections: [], quotation_templates: {}, quotation_delivery_modes: {}, customers: {} });
    mockPrisma.quotation_lines.deleteMany.mockResolvedValue({});
    mockPrisma.quotation_lines.update.mockResolvedValue({});
    mockPrisma.quotations.update.mockResolvedValue({});
    const out = await quotationService.updateQuotation(1, { headCount: 10 });
    expect(out).not.toBeNull();
  });
});
