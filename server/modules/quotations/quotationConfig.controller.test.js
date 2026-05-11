import { jest } from '@jest/globals';

const mockService = {
  listDeliveryModes: jest.fn(),
  createDeliveryMode: jest.fn(),
  updateDeliveryMode: jest.fn(),
  deleteDeliveryMode: jest.fn(),
  listSellingUnits: jest.fn(),
  createSellingUnit: jest.fn(),
  updateSellingUnit: jest.fn(),
  deleteSellingUnit: jest.fn(),
  listResourceVersions: jest.fn(),
  getResourceVersionResources: jest.fn(),
  listFunctionItems: jest.fn(),
  createFunctionItem: jest.fn(),
  updateFunctionItem: jest.fn(),
  deleteFunctionItem: jest.fn(),
  listAmountRules: jest.fn(),
  updateAmountRule: jest.fn(),
  listTierRules: jest.fn(),
  replaceTierRules: jest.fn(),
  listTemplates: jest.fn(),
  createTemplate: jest.fn(),
  updateTemplate: jest.fn(),
  deleteTemplate: jest.fn()
};

jest.unstable_mockModule('./quotationConfig.service.js', () => mockService);

const ctrl = await import('./quotationConfig.controller.js');

describe('quotationConfig.controller', () => {
  let req, res;
  beforeEach(() => {
    jest.clearAllMocks();
    req = { params: {}, query: {}, body: {} };
    res = { json: jest.fn(), status: jest.fn().mockReturnThis(), send: jest.fn() };
  });

  it('getDeliveryModes returns list', async () => {
    mockService.listDeliveryModes.mockResolvedValue([{ id: 1 }]);
    await ctrl.getDeliveryModes(req, res);
    expect(res.json).toHaveBeenCalledWith([{ id: 1 }]);
  });
  it('getDeliveryModes returns 500 on error', async () => {
    mockService.listDeliveryModes.mockRejectedValue(new Error('DB'));
    await ctrl.getDeliveryModes(req, res);
    expect(res.status).toHaveBeenCalledWith(500);
  });
  it('createDeliveryMode returns 201', async () => {
    mockService.createDeliveryMode.mockResolvedValue({ id: 1 });
    await ctrl.createDeliveryMode(req, res);
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith({ id: 1 });
  });
  it('createDeliveryMode returns 409 on P2002', async () => {
    const err = new Error();
    err.code = 'P2002';
    mockService.createDeliveryMode.mockRejectedValue(err);
    await ctrl.createDeliveryMode(req, res);
    expect(res.status).toHaveBeenCalledWith(409);
  });
  it('createDeliveryMode returns 500 on generic error', async () => {
    mockService.createDeliveryMode.mockRejectedValue(new Error('DB'));
    await ctrl.createDeliveryMode(req, res);
    expect(res.status).toHaveBeenCalledWith(500);
  });
  it('deleteDeliveryMode returns 409 when in use', async () => {
    const err = new Error('In use');
    err.code = 'DELIVERY_MODE_IN_USE';
    mockService.deleteDeliveryMode.mockRejectedValue(err);
    req.params.id = '1';
    await ctrl.deleteDeliveryMode(req, res);
    expect(res.status).toHaveBeenCalledWith(409);
  });
  it('getSellingUnits returns list', async () => {
    mockService.listSellingUnits.mockResolvedValue([]);
    await ctrl.getSellingUnits(req, res);
    expect(res.json).toHaveBeenCalledWith([]);
  });
  it('getSellingUnits returns 500 on error', async () => {
    mockService.listSellingUnits.mockRejectedValue(new Error('DB'));
    await ctrl.getSellingUnits(req, res);
    expect(res.status).toHaveBeenCalledWith(500);
  });
  it('createSellingUnit returns 500 on error', async () => {
    mockService.createSellingUnit.mockRejectedValue(new Error('DB'));
    await ctrl.createSellingUnit(req, res);
    expect(res.status).toHaveBeenCalledWith(500);
  });
  it('updateSellingUnit returns 404 on P2025', async () => {
    const err = new Error();
    err.code = 'P2025';
    mockService.updateSellingUnit.mockRejectedValue(err);
    req.params.id = '1';
    await ctrl.updateSellingUnit(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
  });
  it('deleteSellingUnit returns 404 on P2025', async () => {
    const err = new Error();
    err.code = 'P2025';
    mockService.deleteSellingUnit.mockRejectedValue(err);
    req.params.id = '1';
    await ctrl.deleteSellingUnit(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
  });
  it('getResourceVersionResources returns 404 when null', async () => {
    mockService.getResourceVersionResources.mockResolvedValue(null);
    req.params.id = 'x';
    await ctrl.getResourceVersionResources(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
  });
  it('getResourceVersions returns 500 on error', async () => {
    mockService.listResourceVersions.mockRejectedValue(new Error('DB'));
    await ctrl.getResourceVersions(req, res);
    expect(res.status).toHaveBeenCalledWith(500);
  });
  it('getResourceVersionResources returns 500 on error', async () => {
    mockService.getResourceVersionResources.mockRejectedValue(new Error('DB'));
    req.params.id = 'x';
    await ctrl.getResourceVersionResources(req, res);
    expect(res.status).toHaveBeenCalledWith(500);
  });
  it('createFunctionItem returns 400 on FUNCTION_ITEM_NO_RESOURCE', async () => {
    const err = new Error();
    err.code = 'FUNCTION_ITEM_NO_RESOURCE';
    mockService.createFunctionItem.mockRejectedValue(err);
    req.params.deliveryModeId = '1';
    await ctrl.createFunctionItem(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });
  it('createFunctionItem returns 500 on generic error', async () => {
    mockService.createFunctionItem.mockRejectedValue(new Error('DB'));
    req.params.deliveryModeId = '1';
    await ctrl.createFunctionItem(req, res);
    expect(res.status).toHaveBeenCalledWith(500);
  });
  it('getFunctionItems returns 500 on error', async () => {
    mockService.listFunctionItems.mockRejectedValue(new Error('DB'));
    req.params.deliveryModeId = '1';
    await ctrl.getFunctionItems(req, res);
    expect(res.status).toHaveBeenCalledWith(500);
  });
  it('updateFunctionItem returns 404 on P2025', async () => {
    const err = new Error();
    err.code = 'P2025';
    mockService.updateFunctionItem.mockRejectedValue(err);
    req.params.id = '1';
    await ctrl.updateFunctionItem(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
  });
  it('deleteFunctionItem returns 404 on P2025', async () => {
    const err = new Error();
    err.code = 'P2025';
    mockService.deleteFunctionItem.mockRejectedValue(err);
    req.params.id = '1';
    await ctrl.deleteFunctionItem(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
  });
  it('deleteFunctionItem returns 500 on generic error', async () => {
    mockService.deleteFunctionItem.mockRejectedValue(new Error('DB'));
    req.params.id = '1';
    await ctrl.deleteFunctionItem(req, res);
    expect(res.status).toHaveBeenCalledWith(500);
  });
  it('getAmountRules returns 500 on error', async () => {
    mockService.listAmountRules.mockRejectedValue(new Error('DB'));
    await ctrl.getAmountRules(req, res);
    expect(res.status).toHaveBeenCalledWith(500);
  });
  it('updateAmountRule returns 404 on P2025', async () => {
    const err = new Error();
    err.code = 'P2025';
    mockService.updateAmountRule.mockRejectedValue(err);
    req.params.id = '1';
    await ctrl.updateAmountRule(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
  });
  it('updateAmountRule returns 500 on generic error', async () => {
    mockService.updateAmountRule.mockRejectedValue(new Error('DB'));
    req.params.id = '1';
    await ctrl.updateAmountRule(req, res);
    expect(res.status).toHaveBeenCalledWith(500);
  });
  it('getTierRules returns 500 on error', async () => {
    mockService.listTierRules.mockRejectedValue(new Error('DB'));
    req.params.id = '1';
    await ctrl.getTierRules(req, res);
    expect(res.status).toHaveBeenCalledWith(500);
  });
  it('putTierRules returns 500 on error', async () => {
    mockService.replaceTierRules.mockRejectedValue(new Error('DB'));
    req.params.id = '1';
    await ctrl.putTierRules(req, res);
    expect(res.status).toHaveBeenCalledWith(500);
  });
  it('getTemplates returns 500 on error', async () => {
    mockService.listTemplates.mockRejectedValue(new Error('DB'));
    req.params.deliveryModeId = '1';
    await ctrl.getTemplates(req, res);
    expect(res.status).toHaveBeenCalledWith(500);
  });
  it('createTemplate returns 400 on validation error', async () => {
    mockService.createTemplate.mockRejectedValue(new Error('Function item 999 does not belong to this delivery mode'));
    req.params.deliveryModeId = '1';
    req.body = { name: 'T', lines: [{ functionItemId: 999 }] };
    await ctrl.createTemplate(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
  });
  it('updateTemplate returns 500 on generic error', async () => {
    mockService.updateTemplate.mockRejectedValue(new Error('DB'));
    req.params.id = '1';
    await ctrl.updateTemplate(req, res);
    expect(res.status).toHaveBeenCalledWith(500);
  });
  it('deleteTemplate returns 404 on P2025', async () => {
    const err = new Error();
    err.code = 'P2025';
    mockService.deleteTemplate.mockRejectedValue(err);
    req.params.id = '1';
    await ctrl.deleteTemplate(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
  });
  it('deleteTemplate returns 500 on generic error', async () => {
    mockService.deleteTemplate.mockRejectedValue(new Error('DB'));
    req.params.id = '1';
    await ctrl.deleteTemplate(req, res);
    expect(res.status).toHaveBeenCalledWith(500);
  });
  it('deleteTemplate returns 409 when in use', async () => {
    const err = new Error();
    err.code = 'TEMPLATE_IN_USE';
    mockService.deleteTemplate.mockRejectedValue(err);
    req.params.id = '1';
    await ctrl.deleteTemplate(req, res);
    expect(res.status).toHaveBeenCalledWith(409);
  });
  it('updateDeliveryMode returns 200', async () => {
    mockService.updateDeliveryMode.mockResolvedValue({ id: 1 });
    req.params.id = '1';
    req.body = { name: 'Y' };
    await ctrl.updateDeliveryMode(req, res);
    expect(res.json).toHaveBeenCalledWith({ id: 1 });
  });
  it('updateDeliveryMode returns 404 on P2025', async () => {
    const err = new Error();
    err.code = 'P2025';
    mockService.updateDeliveryMode.mockRejectedValue(err);
    req.params.id = '1';
    await ctrl.updateDeliveryMode(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
  });
  it('updateDeliveryMode returns 500 on generic error', async () => {
    mockService.updateDeliveryMode.mockRejectedValue(new Error('DB'));
    req.params.id = '1';
    await ctrl.updateDeliveryMode(req, res);
    expect(res.status).toHaveBeenCalledWith(500);
  });
  it('deleteDeliveryMode returns 404 on P2025', async () => {
    const err = new Error();
    err.code = 'P2025';
    mockService.deleteDeliveryMode.mockRejectedValue(err);
    req.params.id = '1';
    await ctrl.deleteDeliveryMode(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
  });
  it('deleteDeliveryMode returns 500 on generic error', async () => {
    mockService.deleteDeliveryMode.mockRejectedValue(new Error('DB'));
    req.params.id = '1';
    await ctrl.deleteDeliveryMode(req, res);
    expect(res.status).toHaveBeenCalledWith(500);
  });
  it('createSellingUnit returns 201', async () => {
    mockService.createSellingUnit.mockResolvedValue({ id: 1 });
    req.body = { name: 'GB' };
    await ctrl.createSellingUnit(req, res);
    expect(res.status).toHaveBeenCalledWith(201);
  });
  it('updateSellingUnit returns 200', async () => {
    mockService.updateSellingUnit.mockResolvedValue({ id: 1 });
    req.params.id = '1';
    await ctrl.updateSellingUnit(req, res);
    expect(res.json).toHaveBeenCalledWith({ id: 1 });
  });
  it('deleteSellingUnit returns 409 when in use', async () => {
    const err = new Error();
    err.code = 'SELLING_UNIT_IN_USE';
    mockService.deleteSellingUnit.mockRejectedValue(err);
    req.params.id = '1';
    await ctrl.deleteSellingUnit(req, res);
    expect(res.status).toHaveBeenCalledWith(409);
  });
  it('getResourceVersions returns list', async () => {
    mockService.listResourceVersions.mockResolvedValue([{ id: 'u1' }]);
    await ctrl.getResourceVersions(req, res);
    expect(res.json).toHaveBeenCalledWith([{ id: 'u1' }]);
  });
  it('getResourceVersionResources returns data', async () => {
    mockService.getResourceVersionResources.mockResolvedValue({ menus: [] });
    req.params.id = 'u1';
    await ctrl.getResourceVersionResources(req, res);
    expect(res.json).toHaveBeenCalledWith({ menus: [] });
  });
  it('getFunctionItems returns list', async () => {
    mockService.listFunctionItems.mockResolvedValue([]);
    req.params.deliveryModeId = '1';
    await ctrl.getFunctionItems(req, res);
    expect(res.json).toHaveBeenCalledWith([]);
  });
  it('createFunctionItem returns 201', async () => {
    mockService.createFunctionItem.mockResolvedValue({ id: 1 });
    req.params.deliveryModeId = '1';
    req.body = { name: 'F', resourceVersionId: 'v1', resources: [{ resourceType: 'menu', resourceId: 'm1' }] };
    await ctrl.createFunctionItem(req, res);
    expect(res.status).toHaveBeenCalledWith(201);
  });
  it('updateFunctionItem returns 200', async () => {
    mockService.updateFunctionItem.mockResolvedValue({ id: 1 });
    req.params.id = '1';
    await ctrl.updateFunctionItem(req, res);
    expect(res.json).toHaveBeenCalledWith({ id: 1 });
  });
  it('deleteFunctionItem returns 200', async () => {
    mockService.deleteFunctionItem.mockResolvedValue({ message: 'ok' });
    req.params.id = '1';
    await ctrl.deleteFunctionItem(req, res);
    expect(res.json).toHaveBeenCalledWith({ message: 'ok' });
  });
  it('getAmountRules returns list', async () => {
    mockService.listAmountRules.mockResolvedValue([{ id: 1 }]);
    await ctrl.getAmountRules(req, res);
    expect(res.json).toHaveBeenCalledWith([{ id: 1 }]);
  });
  it('updateAmountRule returns 200', async () => {
    mockService.updateAmountRule.mockResolvedValue({ id: 1 });
    req.params.id = '1';
    await ctrl.updateAmountRule(req, res);
    expect(res.json).toHaveBeenCalledWith({ id: 1 });
  });
  it('getTierRules returns list', async () => {
    mockService.listTierRules.mockResolvedValue([]);
    req.params.id = '1';
    await ctrl.getTierRules(req, res);
    expect(res.json).toHaveBeenCalledWith([]);
  });
  it('putTierRules returns list', async () => {
    mockService.replaceTierRules.mockResolvedValue([]);
    req.params.id = '1';
    req.body = { items: [] };
    await ctrl.putTierRules(req, res);
    expect(res.json).toHaveBeenCalledWith([]);
  });
  it('getTemplates returns list', async () => {
    mockService.listTemplates.mockResolvedValue([]);
    req.params.deliveryModeId = '1';
    await ctrl.getTemplates(req, res);
    expect(res.json).toHaveBeenCalledWith([]);
  });
  it('createTemplate returns 201', async () => {
    mockService.createTemplate.mockResolvedValue({ id: 1 });
    req.params.deliveryModeId = '1';
    req.body = { name: 'T1', lines: [] };
    await ctrl.createTemplate(req, res);
    expect(res.status).toHaveBeenCalledWith(201);
  });
  it('updateTemplate returns 404 when null', async () => {
    mockService.updateTemplate.mockResolvedValue(null);
    req.params.id = '999';
    await ctrl.updateTemplate(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
  });
});
