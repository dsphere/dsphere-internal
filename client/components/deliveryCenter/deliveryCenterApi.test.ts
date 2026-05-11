/**
 * Unit tests for Delivery Center API client.
 * Tests URL building and response unwrapping logic.
 */

import { deliveryCenterApi } from './api/deliveryCenterApi';

jest.mock('@/services/api', () => ({
  api: {
    request: jest.fn((url: string, options?: any) => Promise.resolve({ code: 0, data: {} })),
    post: jest.fn((url: string, data: any) => Promise.resolve({ code: 0, data: {} })),
    put: jest.fn((url: string, data: any) => Promise.resolve({ code: 0, data: {} })),
  }
}));

jest.mock('@/utils/auth', () => ({
  getAuthHeaders: jest.fn(() => ({ 'Content-Type': 'application/json' })),
}));

import { api } from '@/services/api';

const mockApiRequest = api.request as jest.MockedFunction<typeof api.request>;
const mockApiPost = api.post as jest.MockedFunction<typeof api.post>;
const mockApiPut = api.put as jest.MockedFunction<typeof api.put>;

describe('deliveryCenterApi', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockApiRequest.mockResolvedValue({ code: 0, data: {} });
    mockApiPost.mockResolvedValue({ code: 0, data: {} });
    mockApiPut.mockResolvedValue({ code: 0, data: {} });
  });

  describe('URL building', () => {
    it('should build dashboard URL without product line', async () => {
      await deliveryCenterApi.getDashboard(null);

      expect(mockApiRequest).toHaveBeenCalledWith('/delivery-center/dashboard');
    });

    it('should build dashboard URL with product line', async () => {
      await deliveryCenterApi.getDashboard('product-line-123');

      expect(mockApiRequest).toHaveBeenCalledWith(expect.stringContaining('/delivery-center/dashboard'));
      expect(mockApiRequest).toHaveBeenCalledWith(expect.stringContaining('product_line_id=product-line-123'));
    });

    it('should build pending items URL with product line', async () => {
      await deliveryCenterApi.getPendingItems('pl-456');

      expect(mockApiRequest).toHaveBeenCalledWith(expect.stringContaining('/delivery-center/pending-items'));
      expect(mockApiRequest).toHaveBeenCalledWith(expect.stringContaining('product_line_id=pl-456'));
    });

    it('should build licenses URL with product line and project', async () => {
      await deliveryCenterApi.getLicenses(123, 'pl-789');

      expect(mockApiRequest).toHaveBeenCalledWith(expect.stringContaining('/delivery-center/licenses'));
      expect(mockApiRequest).toHaveBeenCalledWith(expect.stringContaining('product_line_id=pl-789'));
      expect(mockApiRequest).toHaveBeenCalledWith(expect.stringContaining('project_id=123'));
    });

    it('should build licenses URL without project', async () => {
      await deliveryCenterApi.getLicenses(undefined, 'pl-789');

      expect(mockApiRequest).toHaveBeenCalledWith(expect.stringContaining('/delivery-center/licenses'));
      expect(mockApiRequest).toHaveBeenCalledWith(expect.stringContaining('product_line_id=pl-789'));
    });

    it('should build acceptance records URL', async () => {
      await deliveryCenterApi.getAcceptanceRecords(456, 'pl-abc');

      expect(mockApiRequest).toHaveBeenCalledWith(expect.stringContaining('/delivery-center/projects/456/acceptance-records'));
      expect(mockApiRequest).toHaveBeenCalledWith(expect.stringContaining('product_line_id=pl-abc'));
    });

    it('should build deployment templates URL with environment filter', async () => {
      await deliveryCenterApi.getDeploymentTemplates('pl-xyz', { environment: 'PRE' });

      expect(mockApiRequest).toHaveBeenCalledWith(expect.stringContaining('/delivery-center/deployment-templates'));
      expect(mockApiRequest).toHaveBeenCalledWith(expect.stringContaining('product_line_id=pl-xyz'));
      expect(mockApiRequest).toHaveBeenCalledWith(expect.stringContaining('environment=PRE'));
    });
  });

  describe('Response unwrapping', () => {
    it('should unwrap { code: 0, data: ... } response', async () => {
      const mockData = { stats: { poc_in_progress: 5 } };
      mockApiRequest.mockResolvedValue({ code: 0, data: mockData });

      const result = await deliveryCenterApi.getDashboard('pl-1');

      expect(result).toEqual(mockData);
    });

    it('should handle array responses', async () => {
      const mockLicenses = [{ id: 1 }, { id: 2 }];
      mockApiRequest.mockResolvedValue({ code: 0, data: mockLicenses });

      const result = await deliveryCenterApi.getLicenses(undefined, 'pl-1');

      expect(result).toEqual(mockLicenses);
    });

    it('should handle null data in response', async () => {
      mockApiRequest.mockResolvedValue({ code: 0, data: null });

      const result = await deliveryCenterApi.getDashboard('pl-1');

      // unwrap returns response?.data ?? response, so {code:0, data:null}?.data is null, which falls back to the object
      // This test verifies current behavior
      expect(result).toBeNull();
    });

    it('should handle flat response without unwrapping', async () => {
      const flatData = { status: 'ok' };
      mockApiRequest.mockResolvedValue(flatData);

      const result = await deliveryCenterApi.getDashboard('pl-1');

      expect(result).toEqual(flatData);
    });
  });

  describe('HTTP methods', () => {
    it('should use POST for syncStats', async () => {
      mockApiRequest.mockResolvedValue({ code: 0, data: {} });

      await deliveryCenterApi.syncStats('pl-1');

      expect(mockApiRequest).toHaveBeenCalledWith(
        expect.stringContaining('/delivery-center/dashboard/sync'),
        expect.objectContaining({ method: 'POST' })
      );
    });

    it('should use PUT for updateDeliveryStage', async () => {
      mockApiRequest.mockResolvedValue({ code: 0, data: {} });

      await deliveryCenterApi.updateDeliveryStage(123, 'prod', 'pl-1');

      expect(mockApiRequest).toHaveBeenCalledWith(
        expect.stringContaining('/delivery-center/projects/123/stage'),
        expect.objectContaining({ method: 'PUT' })
      );
    });

    it('should use POST for createAcceptanceRecord', async () => {
      mockApiRequest.mockResolvedValue({ code: 0, data: {} });

      await deliveryCenterApi.createAcceptanceRecord({ title: 'Test' }, 'pl-1');

      expect(mockApiRequest).toHaveBeenCalledWith(
        expect.stringContaining('/delivery-center/acceptance-records'),
        expect.objectContaining({ method: 'POST' })
      );
    });

    it('should use POST for applyCapacityToDeployment', async () => {
      mockApiRequest.mockResolvedValue({ code: 0, data: {} });

      await deliveryCenterApi.applyCapacityToDeployment(1, 2, 'pl-1');

      expect(mockApiRequest).toHaveBeenCalledWith(
        expect.stringContaining('/delivery-center/capacity/apply-to-deployment'),
        expect.objectContaining({ method: 'POST' })
      );
    });
  });

  describe('Request body serialization', () => {
    it('should stringify body for POST requests', async () => {
      mockApiRequest.mockResolvedValue({ code: 0, data: {} });

      const body = { acceptance_type: 'poc_final', title: 'Test Acceptance' };
      await deliveryCenterApi.createAcceptanceRecord(body, 'pl-1');

      expect(mockApiRequest).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          body: JSON.stringify(body)
        })
      );
    });

    it('should include stage in body for updateDeliveryStage', async () => {
      mockApiRequest.mockResolvedValue({ code: 0, data: {} });

      await deliveryCenterApi.updateDeliveryStage(123, 'prod', 'pl-1');

      expect(mockApiRequest).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          body: JSON.stringify({ stage: 'prod' })
        })
      );
    });
  });

  describe('New API methods', () => {
    it('should call getLicense with correct URL', async () => {
      mockApiRequest.mockResolvedValue({ code: 0, data: { id: '1' } });

      await deliveryCenterApi.getLicense('1');

      expect(mockApiRequest).toHaveBeenCalledWith('/delivery-center/licenses/1');
    });

    it('should call createLicense with POST method', async () => {
      mockApiRequest.mockResolvedValue({ code: 0, data: {} });

      await deliveryCenterApi.createLicense({ customerName: 'Test' }, 'pl-1');

      expect(mockApiRequest).toHaveBeenCalledWith(
        expect.stringContaining('/delivery-center/licenses'),
        expect.objectContaining({ method: 'POST' })
      );
    });

    it('should call updateLicense with PUT method', async () => {
      mockApiRequest.mockResolvedValue({ code: 0, data: {} });

      await deliveryCenterApi.updateLicense('1', { maxUsers: 100 }, 'pl-1');

      expect(mockApiRequest).toHaveBeenCalledWith(
        expect.stringContaining('/delivery-center/licenses/1'),
        expect.objectContaining({ method: 'PUT' })
      );
    });

    it('should call deleteLicense with DELETE method', async () => {
      mockApiRequest.mockResolvedValue({ code: 0, data: {} });

      await deliveryCenterApi.deleteLicense('1', 'pl-1');

      expect(mockApiRequest).toHaveBeenCalledWith(
        expect.stringContaining('/delivery-center/licenses/1'),
        expect.objectContaining({ method: 'DELETE' })
      );
    });

    it('should call extendLicense with POST method', async () => {
      mockApiRequest.mockResolvedValue({ code: 0, data: {} });

      await deliveryCenterApi.extendLicense('1', '2027-12-31', 'pl-1');

      expect(mockApiRequest).toHaveBeenCalledWith(
        expect.stringContaining('/delivery-center/licenses/1/extend'),
        expect.objectContaining({ method: 'POST', body: JSON.stringify({ valid_until: '2027-12-31' }) })
      );
    });

    it('should call importLicenseTxt with POST method', async () => {
      mockApiRequest.mockResolvedValue({ code: 0, data: {} });

      await deliveryCenterApi.importLicenseTxt('txt content', 'pl-1');

      expect(mockApiRequest).toHaveBeenCalledWith(
        expect.stringContaining('/delivery-center/licenses/import-txt'),
        expect.objectContaining({ method: 'POST', body: JSON.stringify({ content: 'txt content' }) })
      );
    });

    it('should call getLicenseResources with correct URL', async () => {
      mockApiRequest.mockResolvedValue({ code: 0, data: [] });

      await deliveryCenterApi.getLicenseResources('pl-1');

      expect(mockApiRequest).toHaveBeenCalledWith(expect.stringContaining('/delivery-center/licenses/resources'));
      expect(mockApiRequest).toHaveBeenCalledWith(expect.stringContaining('product_line_id=pl-1'));
    });

    it('should call getLicenseResourceVersion with correct URL', async () => {
      mockApiRequest.mockResolvedValue({ code: 0, data: {} });

      await deliveryCenterApi.getLicenseResourceVersion('rv-1', 'pl-1');

      expect(mockApiRequest).toHaveBeenCalledWith(expect.stringContaining('/delivery-center/licenses/resources/rv-1'));
    });

    it('should call importLicenseResource with POST method', async () => {
      mockApiRequest.mockResolvedValue({ code: 0, data: {} });

      await deliveryCenterApi.importLicenseResource('pl-1', { version: 'v1.0.0' });

      expect(mockApiRequest).toHaveBeenCalledWith(
        expect.stringContaining('/delivery-center/licenses/resources'),
        expect.objectContaining({ method: 'POST' })
      );
    });

    it('should call getLicensePresets with correct URL', async () => {
      mockApiRequest.mockResolvedValue({ code: 0, data: [] });

      await deliveryCenterApi.getLicensePresets('pl-1');

      expect(mockApiRequest).toHaveBeenCalledWith(expect.stringContaining('/delivery-center/licenses/presets'));
    });

    it('should call createLicensePreset with POST method', async () => {
      mockApiRequest.mockResolvedValue({ code: 0, data: {} });

      await deliveryCenterApi.createLicensePreset({ name: 'Preset' }, 'pl-1');

      expect(mockApiRequest).toHaveBeenCalledWith(
        expect.stringContaining('/delivery-center/licenses/presets'),
        expect.objectContaining({ method: 'POST' })
      );
    });

    it('should call updateLicensePreset with PUT method', async () => {
      mockApiRequest.mockResolvedValue({ code: 0, data: {} });

      await deliveryCenterApi.updateLicensePreset('1', { name: 'Updated' }, 'pl-1');

      expect(mockApiRequest).toHaveBeenCalledWith(
        expect.stringContaining('/delivery-center/licenses/presets/1'),
        expect.objectContaining({ method: 'PUT' })
      );
    });

    it('should call deleteLicensePreset with DELETE method', async () => {
      mockApiRequest.mockResolvedValue({ code: 0, data: {} });

      await deliveryCenterApi.deleteLicensePreset('1', 'pl-1');

      expect(mockApiRequest).toHaveBeenCalledWith(
        expect.stringContaining('/delivery-center/licenses/presets/1'),
        expect.objectContaining({ method: 'DELETE' })
      );
    });

    it('should call deleteAcceptanceRecord with DELETE method', async () => {
      mockApiRequest.mockResolvedValue({ code: 0, data: {} });

      await deliveryCenterApi.deleteAcceptanceRecord(1, 'pl-1');

      expect(mockApiRequest).toHaveBeenCalledWith(
        expect.stringContaining('/delivery-center/acceptance-records/1'),
        expect.objectContaining({ method: 'DELETE' })
      );
    });

    it('should call createDeploymentTemplate with POST method', async () => {
      await deliveryCenterApi.createDeploymentTemplate({ name: 'Template' }, 'pl-1');

      expect(mockApiPost).toHaveBeenCalledWith(
        expect.stringContaining('/delivery-center/deployment-templates'),
        { name: 'Template' }
      );
    });

    it('should call updateDeploymentTemplate with PUT method', async () => {
      await deliveryCenterApi.updateDeploymentTemplate(1, { name: 'Updated' }, 'pl-1');

      expect(mockApiPut).toHaveBeenCalledWith(
        expect.stringContaining('/delivery-center/deployment-templates/1'),
        { name: 'Updated' }
      );
    });

    it('should call deleteDeploymentTemplate with DELETE method', async () => {
      mockApiRequest.mockResolvedValue({ code: 0, data: {} });

      await deliveryCenterApi.deleteDeploymentTemplate(1, 'pl-1');

      expect(mockApiRequest).toHaveBeenCalledWith(
        expect.stringContaining('/delivery-center/deployment-templates/1'),
        expect.objectContaining({ method: 'DELETE' })
      );
    });

    it('should call getProjectList with correct URL', async () => {
      mockApiRequest.mockResolvedValue({ code: 0, data: [] });

      await deliveryCenterApi.getProjectList('pl-1');

      expect(mockApiRequest).toHaveBeenCalledWith(expect.stringContaining('/delivery-center/projects'));
    });

    it('should call getDeploymentTemplates without filters', async () => {
      mockApiRequest.mockResolvedValue({ code: 0, data: [] });

      await deliveryCenterApi.getDeploymentTemplates('pl-1');

      expect(mockApiRequest).toHaveBeenCalledWith(expect.stringContaining('/delivery-center/deployment-templates'));
    });
  });

  describe('snakeToCamel conversion', () => {
    it('should convert snake_case keys to camelCase in license data', async () => {
      const snakeData = { id: 1, customer_name: 'Test', valid_until: '2027-01-01', max_users: 100 };
      mockApiRequest.mockResolvedValue({ code: 0, data: [snakeData] });

      const result = await deliveryCenterApi.getLicenses(undefined, 'pl-1');

      expect(result[0]).toHaveProperty('customerName', 'Test');
      expect(result[0]).toHaveProperty('validUntil', '2027-01-01');
      expect(result[0]).toHaveProperty('maxUsers', 100);
    });

    it('should handle empty array response for licenses', async () => {
      mockApiRequest.mockResolvedValue({ code: 0, data: [] });

      const result = await deliveryCenterApi.getLicenses(undefined, 'pl-1');

      expect(result).toEqual([]);
    });

    it('should handle non-array response for licenses', async () => {
      mockApiRequest.mockResolvedValue({ code: 0, data: null });

      const result = await deliveryCenterApi.getLicenses(undefined, 'pl-1');

      expect(result).toEqual([]);
    });
  });

  describe('getLicenses with filters', () => {
    it('should call getLicenses with customerName filter', async () => {
      mockApiRequest.mockResolvedValue({ code: 0, data: [] });

      await deliveryCenterApi.getLicenses(undefined, 'pl-1', { customerName: 'Acme' });

      const callUrl = mockApiRequest.mock.calls[0][0] as string;
      expect(callUrl).toContain('/delivery-center/licenses');
      expect(callUrl).toContain('customer_name=Acme');
    });

    it('should call getLicenses with type filter', async () => {
      mockApiRequest.mockResolvedValue({ code: 0, data: [] });

      await deliveryCenterApi.getLicenses(undefined, 'pl-1', { type: 'Production' });

      const callUrl = mockApiRequest.mock.calls[0][0] as string;
      expect(callUrl).toContain('type=Production');
    });

    it('should call getLicenses with both customerName and type filters', async () => {
      mockApiRequest.mockResolvedValue({ code: 0, data: [] });

      await deliveryCenterApi.getLicenses(123, 'pl-1', { customerName: 'Beta', type: 'Trial' });

      const callUrl = mockApiRequest.mock.calls[0][0] as string;
      expect(callUrl).toContain('customer_name=Beta');
      expect(callUrl).toContain('type=Trial');
      expect(callUrl).toContain('project_id=123');
    });

    it('should call getLicenses without filters when params not provided', async () => {
      mockApiRequest.mockResolvedValue({ code: 0, data: [] });

      await deliveryCenterApi.getLicenses(undefined, 'pl-1');

      const callUrl = mockApiRequest.mock.calls[0][0] as string;
      expect(callUrl).toContain('/delivery-center/licenses');
      expect(callUrl).not.toContain('customer_name');
      expect(callUrl).not.toContain('type=');
    });
  });
});
