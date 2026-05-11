import { jest } from '@jest/globals';

jest.unstable_mockModule('../../utils/prisma.js', () => ({
  default: {
    $queryRawUnsafe: jest.fn(),
    license_records: {
      create: jest.fn(),
      update: jest.fn(),
      deleteMany: jest.fn(),
    },
    license_resource_versions: {
      create: jest.fn(),
      findFirst: jest.fn(),
    },
    license_presets: {
      create: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      deleteMany: jest.fn(),
    },
    product_lines: {
      findFirst: jest.fn(),
    },
  },
}));

jest.unstable_mockModule('../../utils/tenantScope.js', () => ({
  tenantWhere: jest.fn((tenantId, alias) => ({
    whereClause: `${alias}.tenant_id = ?`,
    params: [tenantId],
  })),
}));

const prisma = (await import('../../utils/prisma.js')).default;
const { licenseService } = await import('../../modules/delivery_center/deliveryCenter.licenseService.js');

describe('licenseService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('list', () => {
    it('should throw if tenantId is missing', async () => {
      await expect(licenseService.list(null, null)).rejects.toThrow('Tenant context is required');
    });

    it('should list all licenses for a tenant', async () => {
      prisma.$queryRawUnsafe.mockResolvedValue([{ id: '1', customer_name: 'Test' }]);

      const result = await licenseService.list('tenant-1', null);
      expect(result).toHaveLength(1);
      expect(prisma.$queryRawUnsafe).toHaveBeenCalledWith(
        expect.stringContaining('lr.tenant_id = ?'),
        'tenant-1'
      );
    });

    it('should validate productLineId belongs to tenant', async () => {
      prisma.product_lines.findFirst.mockResolvedValue(null);

      await expect(licenseService.list('tenant-1', 'pl-1')).rejects.toThrow('Product line not found or access denied');
    });

    it('should filter by productLineId when valid', async () => {
      prisma.product_lines.findFirst.mockResolvedValue({ id: 'pl-1' });
      prisma.$queryRawUnsafe.mockResolvedValue([]);

      await licenseService.list('tenant-1', 'pl-1');
      expect(prisma.$queryRawUnsafe).toHaveBeenCalledWith(
        expect.stringContaining('product_line_id = ?'),
        'tenant-1',
        'pl-1',
        'tenant-1'
      );
    });
  });

  describe('create', () => {
    it('should throw if tenantId is missing', async () => {
      await expect(licenseService.create(null, { customerName: 'Test' })).rejects.toThrow('Tenant context is required');
    });

    it('should throw if customerName is missing', async () => {
      await expect(licenseService.create('tenant-1', { customerName: '' })).rejects.toThrow('customerName is required');
    });

    it('should throw if resource version not found', async () => {
      prisma.$queryRawUnsafe.mockResolvedValue([]);

      await expect(licenseService.create('tenant-1', {
        customerName: 'Test',
        version: 'v1.0.0',
      })).rejects.toThrow('Resource version v1.0.0 not found');
    });

    it('should create license with valid data', async () => {
      prisma.$queryRawUnsafe.mockResolvedValue([{ id: 'rv-1', version: 'v1.0.0' }]);
      prisma.license_records.create.mockResolvedValue({ id: 'lic-1' });

      const result = await licenseService.create('tenant-1', {
        customerName: 'Test Customer',
        version: 'v1.0.0',
        type: 'Production',
        validFrom: '2026-01-01',
        validUntil: '2026-12-31',
        maxUsers: 100,
        maxOrgs: 10,
      });

      expect(result).toHaveProperty('id', 'lic-1');
      expect(prisma.license_records.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            tenant_id: 'tenant-1',
            customer_name: 'Test Customer',
          }),
        })
      );
    });

    it('should handle YYYYMMDD date format from TXT import', async () => {
      prisma.$queryRawUnsafe.mockResolvedValue([{ id: 'rv-1', version: 'v1.0.0' }]);
      prisma.license_records.create.mockResolvedValue({ id: 'lic-2' });

      await licenseService.create('tenant-1', {
        customerName: 'Test',
        version: 'v1.0.0',
        validFrom: '20260101',
        validUntil: '20261231',
      });

      const createCall = prisma.license_records.create.mock.calls[0][0];
      expect(createCall.data.valid_from).toBeInstanceOf(Date);
      expect(createCall.data.valid_until).toBeInstanceOf(Date);
    });

    it('should reject validUntil earlier than validFrom', async () => {
      prisma.$queryRawUnsafe.mockResolvedValue([{ id: 'rv-1', version: 'v1.0.0' }]);

      await expect(licenseService.create('tenant-1', {
        customerName: 'Test',
        version: 'v1.0.0',
        validFrom: '2026-12-31',
        validUntil: '2026-01-01',
      })).rejects.toThrow('validUntil must be after or equal to validFrom');
    });
  });

  describe('update', () => {
    it('should throw if tenantId is missing', async () => {
      await expect(licenseService.update(null, 'id', {})).rejects.toThrow('Tenant context is required');
    });

    it('should throw if license not found', async () => {
      prisma.$queryRawUnsafe.mockResolvedValue([]);

      await expect(licenseService.update('tenant-1', 'nonexistent', { maxUsers: 100 })).rejects.toThrow('License record not found');
    });

    it('should reject negative maxUsers', async () => {
      prisma.$queryRawUnsafe.mockResolvedValue([{ id: 'lic-1' }]);

      await expect(licenseService.update('tenant-1', 'lic-1', { maxUsers: -10 })).rejects.toThrow('maxUsers cannot be negative');
    });

    it('should reject negative maxOrgs', async () => {
      prisma.$queryRawUnsafe.mockResolvedValue([{ id: 'lic-1' }]);

      await expect(licenseService.update('tenant-1', 'lic-1', { maxOrgs: -5 })).rejects.toThrow('maxOrgs cannot be negative');
    });

    it('should update license with valid data', async () => {
      prisma.$queryRawUnsafe.mockResolvedValue([{ id: 'lic-1' }]);
      prisma.license_records.update.mockResolvedValue({ id: 'lic-1', max_users: 200 });

      const result = await licenseService.update('tenant-1', 'lic-1', { maxUsers: 200 });
      expect(result).toHaveProperty('max_users', 200);
      expect(prisma.license_records.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'lic-1', tenant_id: 'tenant-1' },
        })
      );
    });
  });

  describe('delete', () => {
    it('should throw if tenantId is missing', async () => {
      await expect(licenseService.delete(null, 'id')).rejects.toThrow('Tenant context is required');
    });

    it('should throw if license not found', async () => {
      prisma.$queryRawUnsafe.mockResolvedValue([]);

      await expect(licenseService.delete('tenant-1', 'nonexistent')).rejects.toThrow('License record not found');
    });

    it('should delete license with tenant isolation', async () => {
      prisma.$queryRawUnsafe.mockResolvedValue([{ id: 'lic-1' }]);
      prisma.license_records.deleteMany.mockResolvedValue({ count: 1 });

      await licenseService.delete('tenant-1', 'lic-1');
      expect(prisma.license_records.deleteMany).toHaveBeenCalledWith({
        where: { id: 'lic-1', tenant_id: 'tenant-1' },
      });
    });
  });

  describe('extend', () => {
    it('should throw if newValidUntil is missing', async () => {
      await expect(licenseService.extend('tenant-1', 'lic-1', null)).rejects.toThrow('newValidUntil is required');
    });

    it('should throw if tenantId is missing', async () => {
      await expect(licenseService.extend(null, 'lic-1', '2027-12-31')).rejects.toThrow('Tenant context is required');
    });

    it('should throw if license not found', async () => {
      prisma.$queryRawUnsafe.mockResolvedValue([]);

      await expect(licenseService.extend('tenant-1', 'nonexistent', '2027-12-31')).rejects.toThrow('License record not found');
    });

    it('should throw if date is invalid', async () => {
      prisma.$queryRawUnsafe.mockResolvedValue([{ id: 'lic-1' }]);

      await expect(licenseService.extend('tenant-1', 'lic-1', 'not-a-date')).rejects.toThrow('Invalid date format');
    });

    it('should throw if date is in the past', async () => {
      prisma.$queryRawUnsafe.mockResolvedValue([{ id: 'lic-1' }]);

      await expect(licenseService.extend('tenant-1', 'lic-1', '2020-01-01')).rejects.toThrow('newValidUntil cannot be in the past');
    });

    it('should extend license and set status to Active', async () => {
      prisma.$queryRawUnsafe.mockResolvedValue([{ id: 'lic-1' }]);
      prisma.license_records.update.mockResolvedValue({ id: 'lic-1', status: 'Active' });

      const futureDate = new Date();
      futureDate.setFullYear(futureDate.getFullYear() + 1);
      const dateStr = futureDate.toISOString().split('T')[0];

      await licenseService.extend('tenant-1', 'lic-1', dateStr);
      expect(prisma.license_records.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: 'Active' }),
        })
      );
    });
  });

  describe('download', () => {
    it('should throw if tenantId is missing', async () => {
      await expect(licenseService.download(null, 'id')).rejects.toThrow('Tenant context is required');
    });

    it('should throw if license not found', async () => {
      prisma.$queryRawUnsafe.mockResolvedValue([]);

      await expect(licenseService.download('tenant-1', 'nonexistent')).rejects.toThrow('License record not found');
    });

    it('should return formatted license data', async () => {
      prisma.$queryRawUnsafe.mockResolvedValue([{
        id: 'lic-1',
        customer_name: 'Test Corp',
        contract_no: 'CN-001',
        type: 'Production',
        resource_version: 'v1.0.0',
        valid_from: new Date('2026-01-01'),
        valid_until: new Date('2026-12-31'),
        max_users: 100,
        max_orgs: 10,
        license_key: 'KEY-001',
        status: 'Active',
        config_json: '{}',
      }]);

      const result = await licenseService.download('tenant-1', 'lic-1');
      expect(result).toHaveProperty('customerName', 'Test Corp');
      expect(result).toHaveProperty('contractNumber', 'CN-001');
      expect(result).toHaveProperty('type', 'Production');
      expect(result).toHaveProperty('version', 'v1.0.0');
    });
  });

  describe('importTxt', () => {
    it('should throw if txtContent is invalid', async () => {
      await expect(licenseService.importTxt('tenant-1', '')).rejects.toThrow('Invalid TXT content');
      await expect(licenseService.importTxt('tenant-1', null)).rejects.toThrow('Invalid TXT content');
    });

    it('should throw if version is missing in TXT', async () => {
      const txt = 'customer=Test\ntype=Production';
      await expect(licenseService.importTxt('tenant-1', txt)).rejects.toThrow('Version is required for license import');
    });

    it('should parse TXT content and create license', async () => {
      prisma.$queryRawUnsafe.mockResolvedValue([{ id: 'rv-1', version: 'v1.0.0' }]);
      prisma.license_records.create.mockResolvedValue({ id: 'lic-imported' });

      const txt = `customer=Import Test
contract=CN-2026-001
type=Production
version=v1.0.0
valid_from=20260101
valid_until=20261231
max_users=300
max_orgs=30
license_key=IMPORT-KEY
status=Active`;

      await licenseService.importTxt('tenant-1', txt);
      expect(prisma.license_records.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            customer_name: 'Import Test',
            contract_no: 'CN-2026-001',
            type: 'Production',
            max_users: 300,
            max_orgs: 30,
          }),
        })
      );
    });

    it('should handle comments and blank lines', async () => {
      prisma.$queryRawUnsafe.mockResolvedValue([{ id: 'rv-1', version: 'v1.0.0' }]);
      prisma.license_records.create.mockResolvedValue({ id: 'lic-2' });

      const txt = `# This is a comment
customer=Test

version=v1.0.0`;

      await licenseService.importTxt('tenant-1', txt);
      expect(prisma.license_records.create).toHaveBeenCalled();
    });

    it('should support alternative key names', async () => {
      prisma.$queryRawUnsafe.mockResolvedValue([{ id: 'rv-1', version: 'v1.0.0' }]);
      prisma.license_records.create.mockResolvedValue({ id: 'lic-3' });

      const txt = `customer_name=Alt Test
contract_no=ALT-001
resource_version=v1.0.0`;

      await licenseService.importTxt('tenant-1', txt);
      const createCall = prisma.license_records.create.mock.calls[0][0];
      expect(createCall.data.customer_name).toBe('Alt Test');
      expect(createCall.data.contract_no).toBe('ALT-001');
    });
  });

  describe('listResources', () => {
    it('should throw if tenantId is missing', async () => {
      await expect(licenseService.listResources(null, 'pl-1')).rejects.toThrow('Tenant context is required');
    });

    it('should validate productLineId belongs to tenant', async () => {
      prisma.product_lines.findFirst.mockResolvedValue(null);

      await expect(licenseService.listResources('tenant-1', 'pl-1')).rejects.toThrow('Product line not found or access denied');
    });

    it('should return sorted resource versions', async () => {
      prisma.product_lines.findFirst.mockResolvedValue({ id: 'pl-1' });
      prisma.$queryRawUnsafe.mockResolvedValue([
        { id: '1', version: 'v1.0.0', description: 'Old' },
        { id: '2', version: 'v2.0.0', description: 'New' },
      ]);

      const result = await licenseService.listResources('tenant-1', 'pl-1');
      expect(result.length).toBe(2);
      expect(result.map(r => r.version)).toContain('v1.0.0');
      expect(result.map(r => r.version)).toContain('v2.0.0');
    });
  });

  describe('Presets', () => {
    it('should create preset with valid data', async () => {
      prisma.$queryRawUnsafe.mockResolvedValue([{ id: 'rv-1', version: 'v1.0.0' }]);
      prisma.license_presets.create.mockResolvedValue({ id: 'preset-1' });

      const result = await licenseService.createPreset('tenant-1', {
        name: 'Test Preset',
        version: 'v1.0.0',
        configJson: '{"maxUsers": 100}',
      });

      expect(result).toHaveProperty('id', 'preset-1');
    });

    it('should throw when creating preset without tenantId', async () => {
      await expect(licenseService.createPreset(null, { name: 'X', version: 'v1' })).rejects.toThrow('Tenant context is required');
    });

    it('should throw when creating preset with missing version', async () => {
      prisma.$queryRawUnsafe.mockResolvedValue([]);

      await expect(licenseService.createPreset('tenant-1', { name: 'X', version: 'v1.0.0' })).rejects.toThrow('Resource version v1.0.0 not found');
    });

    it('should list presets for a tenant', async () => {
      prisma.$queryRawUnsafe.mockResolvedValue([{ id: 'p1', name: 'Preset 1' }]);

      const result = await licenseService.listPresets('tenant-1');
      expect(result).toHaveLength(1);
    });

    it('should throw when listing presets without tenantId', async () => {
      await expect(licenseService.listPresets(null)).rejects.toThrow('Tenant context is required');
    });

    it('should update preset successfully', async () => {
      prisma.license_presets.findFirst.mockResolvedValue({ id: 'preset-1', resource_version_id: 'rv-1' });
      prisma.$queryRawUnsafe.mockResolvedValue([{ id: 'rv-1' }]);
      prisma.license_presets.update.mockResolvedValue({ id: 'preset-1', name: 'Updated' });

      const result = await licenseService.updatePreset('tenant-1', 'preset-1', { name: 'Updated' });
      expect(result).toHaveProperty('name', 'Updated');
    });

    it('should update preset with new version', async () => {
      prisma.license_presets.findFirst.mockResolvedValue({ id: 'preset-1', resource_version_id: 'rv-1' });
      prisma.$queryRawUnsafe
        .mockResolvedValueOnce([{ id: 'rv-2', version: 'v2.0.0' }])
        .mockResolvedValueOnce([{ id: 'rv-1' }]);
      prisma.license_presets.update.mockResolvedValue({ id: 'preset-1' });

      const result = await licenseService.updatePreset('tenant-1', 'preset-1', { version: 'v2.0.0' });
      expect(result).toBeDefined();
    });

    it('should throw when updating preset with missing version', async () => {
      prisma.$queryRawUnsafe.mockResolvedValue([]);

      await expect(licenseService.updatePreset('tenant-1', 'preset-1', { version: 'v99.0.0' })).rejects.toThrow('Resource version v99.0.0 not found');
    });

    it('should throw when updating preset with invalid RV reference', async () => {
      prisma.license_presets.findFirst.mockResolvedValue({ id: 'preset-1', resource_version_id: 'rv-bad' });
      prisma.$queryRawUnsafe.mockResolvedValue([]);

      await expect(licenseService.updatePreset('tenant-1', 'preset-1', { name: 'X' })).rejects.toThrow('Preset not found');
    });

    it('should throw when updating preset without tenantId', async () => {
      await expect(licenseService.updatePreset(null, 'preset-1', { name: 'X' })).rejects.toThrow('Tenant context is required');
    });

    it('should delete preset successfully', async () => {
      prisma.license_presets.findFirst.mockResolvedValue({ id: 'preset-1', resource_version_id: 'rv-1' });
      prisma.$queryRawUnsafe.mockResolvedValue([{ id: 'rv-1' }]);
      prisma.license_presets.deleteMany.mockResolvedValue({ count: 1 });

      const result = await licenseService.deletePreset('tenant-1', 'preset-1');
      expect(result).toHaveProperty('count', 1);
    });

    it('should throw when deleting preset with invalid RV reference', async () => {
      prisma.license_presets.findFirst.mockResolvedValue({ id: 'preset-1', resource_version_id: 'rv-bad' });
      prisma.$queryRawUnsafe.mockResolvedValue([]);

      await expect(licenseService.deletePreset('tenant-1', 'preset-1')).rejects.toThrow('Preset not found');
    });

    it('should throw when deleting preset without tenantId', async () => {
      await expect(licenseService.deletePreset(null, 'preset-1')).rejects.toThrow('Tenant context is required');
    });
  });

  describe('getResourceVersion', () => {
    it('should throw if tenantId is missing', async () => {
      await expect(licenseService.getResourceVersion(null, 'pl-1', 'rv-1')).rejects.toThrow('Tenant context is required');
    });

    it('should throw if productLineId is missing', async () => {
      await expect(licenseService.getResourceVersion('tenant-1', null, 'rv-1')).rejects.toThrow('product_line_id is required');
    });

    it('should throw if productLineId not found', async () => {
      prisma.product_lines.findFirst.mockResolvedValue(null);

      await expect(licenseService.getResourceVersion('tenant-1', 'pl-1', 'rv-1')).rejects.toThrow('Product line not found or access denied');
    });

    it('should return resource version when found', async () => {
      prisma.product_lines.findFirst.mockResolvedValue({ id: 'pl-1' });
      prisma.$queryRawUnsafe.mockResolvedValue([{ id: 'rv-1', version: 'v1.0.0', description: 'Test' }]);

      const result = await licenseService.getResourceVersion('tenant-1', 'pl-1', 'rv-1');
      expect(result).toHaveProperty('version', 'v1.0.0');
    });

    it('should return null when not found', async () => {
      prisma.product_lines.findFirst.mockResolvedValue({ id: 'pl-1' });
      prisma.$queryRawUnsafe.mockResolvedValue([]);

      const result = await licenseService.getResourceVersion('tenant-1', 'pl-1', 'rv-1');
      expect(result).toBeNull();
    });
  });

  describe('importResource', () => {
    it('should throw if tenantId is missing', async () => {
      await expect(licenseService.importResource(null, 'pl-1', {})).rejects.toThrow('Tenant context is required');
    });

    it('should throw if productLineId not found', async () => {
      prisma.product_lines.findFirst.mockResolvedValue(null);

      await expect(licenseService.importResource('tenant-1', 'pl-1', { version: 'v1.0.0' })).rejects.toThrow('Product line not found or access denied');
    });

    it('should throw if version already exists', async () => {
      prisma.product_lines.findFirst.mockResolvedValue({ id: 'pl-1' });
      prisma.$queryRawUnsafe.mockResolvedValue([{ id: 'existing-rv' }]);

      await expect(licenseService.importResource('tenant-1', 'pl-1', { version: 'v1.0.0' })).rejects.toThrow('Version v1.0.0 already exists');
    });

    it('should import resource successfully', async () => {
      prisma.product_lines.findFirst.mockResolvedValue({ id: 'pl-1' });
      prisma.$queryRawUnsafe.mockResolvedValue([]);
      prisma.license_resource_versions.create.mockResolvedValue({ id: 'rv-new', version: 'v1.0.0' });

      const result = await licenseService.importResource('tenant-1', 'pl-1', {
        version: 'v1.0.0',
        description: 'Test version',
        menu_json: '{}',
      });

      expect(result).toHaveProperty('version', 'v1.0.0');
      expect(prisma.license_resource_versions.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            tenant_id: 'tenant-1',
            product_line_id: 'pl-1',
            version: 'v1.0.0',
          }),
        })
      );
    });
  });

  describe('update with version change', () => {
    it('should update version when valid', async () => {
      prisma.$queryRawUnsafe
        .mockResolvedValueOnce([{ id: 'lic-1' }])
        .mockResolvedValueOnce([{ id: 'rv-2', version: 'v2.0.0' }]);
      prisma.license_records.update.mockResolvedValue({ id: 'lic-1', resource_version: 'v2.0.0' });

      const result = await licenseService.update('tenant-1', 'lic-1', { version: 'v2.0.0' });
      expect(result).toHaveProperty('resource_version', 'v2.0.0');
    });

    it('should throw when updating to non-existent version', async () => {
      prisma.$queryRawUnsafe
        .mockResolvedValueOnce([{ id: 'lic-1' }])
        .mockResolvedValueOnce([]);

      await expect(licenseService.update('tenant-1', 'lic-1', { version: 'v99.0.0' })).rejects.toThrow('Resource version v99.0.0 not found');
    });
  });

  describe('getById', () => {
    it('should return null when tenantId is null', async () => {
      prisma.$queryRawUnsafe.mockResolvedValue([]);

      const result = await licenseService.getById(null, 'id');
      expect(result).toBeNull();
    });

    it('should return null when license not found', async () => {
      prisma.$queryRawUnsafe.mockResolvedValue([]);

      const result = await licenseService.getById('tenant-1', 'nonexistent');
      expect(result).toBeNull();
    });

    it('should return license by id', async () => {
      prisma.$queryRawUnsafe.mockResolvedValue([{
        id: 'lic-1',
        customer_name: 'Test Corp',
        status: 'Active',
      }]);

      const result = await licenseService.getById('tenant-1', 'lic-1');
      expect(result).toHaveProperty('customer_name', 'Test Corp');
    });
  });
});
