import { jest } from '@jest/globals';

const mockPrisma = {
  quotation_delivery_modes: { findMany: jest.fn(), create: jest.fn(), update: jest.fn(), delete: jest.fn() },
  quotation_function_items: { count: jest.fn(), findMany: jest.fn(), create: jest.fn(), update: jest.fn(), delete: jest.fn(), findUnique: jest.fn() },
  quotation_templates: { count: jest.fn(), findMany: jest.fn(), findUnique: jest.fn(), create: jest.fn(), update: jest.fn(), delete: jest.fn() },
  quotations: { count: jest.fn() },
  quotation_selling_units: { findMany: jest.fn(), create: jest.fn(), update: jest.fn(), delete: jest.fn() },
  quotation_template_lines: { count: jest.fn(), createMany: jest.fn(), deleteMany: jest.fn() },
  quotation_lines: { count: jest.fn() },
  quotation_function_selections: { count: jest.fn() },
  quotation_function_item_resources: { createMany: jest.fn(), deleteMany: jest.fn() },
  license_resource_versions: { findMany: jest.fn(), findUnique: jest.fn() },
  quotation_amount_rules: { findMany: jest.fn(), update: jest.fn() },
  quotation_tier_rules: { findMany: jest.fn(), deleteMany: jest.fn(), createMany: jest.fn() },
  $transaction: jest.fn((fns) => (Array.isArray(fns) ? Promise.all(fns) : fns(mockPrisma)))
};

jest.unstable_mockModule('../../utils/prisma.js', () => ({ default: mockPrisma }));

const {
  listDeliveryModes,
  createDeliveryMode,
  deleteDeliveryMode,
  DELIVERY_MODE_IN_USE,
  listSellingUnits,
  createSellingUnit,
  deleteSellingUnit,
  listResourceVersions,
  getResourceVersionResources,
  _listFunctionItems,
  createFunctionItem,
  FUNCTION_ITEM_NO_RESOURCE,
  deleteFunctionItem,
  FUNCTION_ITEM_IN_USE,
  listAmountRules,
  updateAmountRule,
  listTierRules,
  replaceTierRules,
  listTemplates,
  createTemplate,
  _updateTemplate,
  deleteTemplate,
  TEMPLATE_IN_USE
} = await import('./quotationConfig.service.js');

describe('quotationConfig.service', () => {
  beforeEach(() => jest.clearAllMocks());

  describe('delivery modes', () => {
    it('listDeliveryModes returns list', async () => {
      mockPrisma.quotation_delivery_modes.findMany.mockResolvedValue([{ id: 1, code: 'SaaS', name: 'SaaS' }]);
      const list = await listDeliveryModes();
      expect(list).toHaveLength(1);
      expect(list[0].code).toBe('SaaS');
    });
    it('listDeliveryModes with is_active filter', async () => {
      mockPrisma.quotation_delivery_modes.findMany.mockResolvedValue([]);
      await listDeliveryModes({ is_active: true });
      expect(mockPrisma.quotation_delivery_modes.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { is_active: true } })
      );
    });
    it('createDeliveryMode creates with defaults', async () => {
      mockPrisma.quotation_delivery_modes.create.mockResolvedValue({ id: 1, code: 'x', name: 'X' });
      const out = await createDeliveryMode({ code: 'x', name: 'X' });
      expect(out.code).toBe('x');
      expect(mockPrisma.quotation_delivery_modes.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ sort_order: 0, is_active: true }) })
      );
    });
    it('deleteDeliveryMode throws DELIVERY_MODE_IN_USE when referenced', async () => {
      mockPrisma.quotation_function_items.count.mockResolvedValue(1);
      mockPrisma.quotation_templates.count.mockResolvedValue(0);
      mockPrisma.quotations.count.mockResolvedValue(0);
      await expect(deleteDeliveryMode(1)).rejects.toMatchObject({ code: DELIVERY_MODE_IN_USE });
      expect(mockPrisma.quotation_delivery_modes.delete).not.toHaveBeenCalled();
    });
    it('deleteDeliveryMode deletes when not referenced', async () => {
      mockPrisma.quotation_function_items.count.mockResolvedValue(0);
      mockPrisma.quotation_templates.count.mockResolvedValue(0);
      mockPrisma.quotations.count.mockResolvedValue(0);
      mockPrisma.quotation_delivery_modes.delete.mockResolvedValue({});
      const out = await deleteDeliveryMode(1);
      expect(out).toEqual({ message: 'Delivery mode deleted successfully' });
    });
  });

  describe('selling units', () => {
    it('listSellingUnits returns list', async () => {
      mockPrisma.quotation_selling_units.findMany.mockResolvedValue([{ id: 1, name: 'User' }]);
      const list = await listSellingUnits();
      expect(list).toHaveLength(1);
    });
    it('createSellingUnit creates', async () => {
      mockPrisma.quotation_selling_units.create.mockResolvedValue({ id: 1, name: 'GB' });
      const out = await createSellingUnit({ name: 'GB' });
      expect(out.name).toBe('GB');
    });
    it('deleteSellingUnit throws when in use', async () => {
      mockPrisma.quotation_template_lines.count.mockResolvedValue(1);
      mockPrisma.quotation_lines.count.mockResolvedValue(0);
      await expect(deleteSellingUnit(1)).rejects.toMatchObject({ code: 'SELLING_UNIT_IN_USE' });
    });
  });

  describe('resource versions', () => {
    it('listResourceVersions returns list', async () => {
      mockPrisma.license_resource_versions.findMany.mockResolvedValue([{ id: 'u1', version: 'v1' }]);
      const list = await listResourceVersions();
      expect(list).toHaveLength(1);
      expect(list[0].version).toBe('v1');
    });
    it('getResourceVersionResources returns parsed JSON', async () => {
      mockPrisma.license_resource_versions.findUnique.mockResolvedValue({
        menu_json: { items: [] },
        strategy_json: null,
        feature_json: []
      });
      const out = await getResourceVersionResources('u1');
      expect(out.menus).toEqual({ items: [] });
      expect(out.features).toEqual([]);
    });
    it('getResourceVersionResources returns null when not found', async () => {
      mockPrisma.license_resource_versions.findUnique.mockResolvedValue(null);
      const out = await getResourceVersionResources('none');
      expect(out).toBeNull();
    });
  });

  describe('function items', () => {
    it('createFunctionItem throws FUNCTION_ITEM_NO_RESOURCE when resources empty', async () => {
      await expect(createFunctionItem(1, { resourceVersionId: 'v1', name: 'F', resources: [] })).rejects.toMatchObject({
        code: FUNCTION_ITEM_NO_RESOURCE
      });
    });
    it('createFunctionItem creates item and resources', async () => {
      mockPrisma.quotation_function_items.create.mockResolvedValue({ id: 10 });
      mockPrisma.quotation_function_item_resources.createMany.mockResolvedValue({});
      mockPrisma.quotation_function_items.findUnique.mockResolvedValue({ id: 10 });
      const out = await createFunctionItem(1, {
        resourceVersionId: 'v1',
        name: 'F',
        resources: [{ resourceType: 'menu', resourceId: 'm1' }]
      });
      expect(out.id).toBe(10);
      expect(mockPrisma.quotation_function_item_resources.createMany).toHaveBeenCalled();
    });
    it('deleteFunctionItem throws when in use', async () => {
      mockPrisma.quotation_template_lines.count.mockResolvedValue(0);
      mockPrisma.quotation_lines.count.mockResolvedValue(1);
      mockPrisma.quotation_function_selections.count.mockResolvedValue(0);
      await expect(deleteFunctionItem(1)).rejects.toMatchObject({ code: FUNCTION_ITEM_IN_USE });
    });
  });

  describe('amount rules', () => {
    it('listAmountRules returns list', async () => {
      mockPrisma.quotation_amount_rules.findMany.mockResolvedValue([{ id: 1, code: 'tiered' }]);
      const list = await listAmountRules();
      expect(list).toHaveLength(1);
    });
    it('updateAmountRule updates payload', async () => {
      mockPrisma.quotation_amount_rules.update.mockResolvedValue({ id: 1, name: 'New' });
      const out = await updateAmountRule(1, { name: 'New' });
      expect(out.name).toBe('New');
    });
    it('listTierRules returns list', async () => {
      mockPrisma.quotation_tier_rules.findMany.mockResolvedValue([{ id: 1, min_count: 0, max_count: 10 }]);
      const list = await listTierRules(1);
      expect(list).toHaveLength(1);
    });
    it('replaceTierRules deletes and creates', async () => {
      mockPrisma.quotation_tier_rules.deleteMany.mockResolvedValue({});
      mockPrisma.quotation_tier_rules.createMany.mockResolvedValue({});
      mockPrisma.quotation_tier_rules.findMany.mockResolvedValue([]);
      await replaceTierRules(1, [{ minCount: 0, maxCount: 100, unitPrice: 10 }]);
      expect(mockPrisma.quotation_tier_rules.createMany).toHaveBeenCalled();
    });
  });

  describe('templates', () => {
    it('listTemplates returns list', async () => {
      mockPrisma.quotation_templates.findMany.mockResolvedValue([{ id: 1, name: 'T1' }]);
      const list = await listTemplates(1);
      expect(list).toHaveLength(1);
    });
    it('createTemplate validates and creates', async () => {
      mockPrisma.quotation_function_items.findMany.mockResolvedValue([{ id: 1 }]);
      mockPrisma.quotation_selling_units.findMany.mockResolvedValue([{ id: 1 }]);
      mockPrisma.quotation_templates.create.mockResolvedValue({ id: 5 });
      mockPrisma.quotation_template_lines.createMany.mockResolvedValue({});
      mockPrisma.quotation_templates.findUnique.mockResolvedValue({ id: 5 });
      const out = await createTemplate(1, {
        name: 'T1',
        lines: [{ functionItemId: 1, sellingUnitId: 1, defaultQuantity: 1, unitPrice: 100 }]
      });
      expect(out.id).toBe(5);
    });
    it('deleteTemplate throws TEMPLATE_IN_USE when quotations use it', async () => {
      mockPrisma.quotations.count.mockResolvedValue(1);
      await expect(deleteTemplate(1)).rejects.toMatchObject({ code: TEMPLATE_IN_USE });
    });
  });
});
