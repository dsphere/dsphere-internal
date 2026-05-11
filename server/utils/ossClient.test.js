import { jest } from '@jest/globals';

describe('ossClient', () => {
  beforeEach(() => {
    jest.resetModules();
  });

  const mockTenantOss = (clientFactory) => {
    jest.unstable_mockModule('../modules/tenants/tenantPrimaryOss.service.js', () => ({
      getOSSClientForTenant: jest.fn(async (tenantId) => {
        if (!tenantId) return null;
        return clientFactory();
      })
    }));
  };

  const mockOSSConstructor = (methods = {}) => {
    const OSSCtor = jest.fn(function (opts) {
      this.options = opts;
      this.put = methods.put || jest.fn().mockResolvedValue({ url: 'https://example.com/file.png' });
      this.signatureUrl = methods.signatureUrl || jest.fn().mockReturnValue('https://oss.signed.url');
      this.getBucketInfo = methods.getBucketInfo || jest.fn().mockResolvedValue({ bucket: 'info' });
      this.getBucketACL = methods.getBucketACL || jest.fn().mockResolvedValue({ acl: 'private' });
      this.delete = methods.delete || jest.fn().mockResolvedValue(true);
    });
    jest.unstable_mockModule('ali-oss', () => ({ default: OSSCtor }));
    return OSSCtor;
  };

  it('getOSSClient resolves primary OSS via tenant (custom settings path)', async () => {
    const OSSCtor = mockOSSConstructor();
    const mockPool = {
      execute: jest.fn()
        .mockResolvedValueOnce([[
          {
            region: 'oss-cn-hangzhou',
            endpoint: null,
            bucket: 'bucket',
            access_key_id_ciphertext: 'id',
            access_key_secret_ciphertext: 'secret',
          },
        ]]),
    };
    jest.unstable_mockModule('../db.js', () => ({
      default: mockPool
    }));
    jest.unstable_mockModule('../utils/prisma.js', () => ({
      default: {
        tenant_oss_settings: {
          findUnique: jest.fn().mockResolvedValue({
            oss_storage_mode: 'custom',
            oss_platform_bucket_id: null,
          }),
        },
      },
    }));
    jest.unstable_mockModule('../encryption.js', () => ({ decrypt: (v) => v }));

    const tenantMod = await import('../modules/tenants/tenantPrimaryOss.service.js');
    const client = await tenantMod.getOSSClientForTenant('t1');
    expect(OSSCtor).toHaveBeenCalledWith(expect.objectContaining({
      region: 'oss-cn-hangzhou',
      accessKeyId: 'id',
      accessKeySecret: 'secret',
      bucket: 'bucket',
      secure: true
    }));
    expect(client.options.bucket).toBe('bucket');
  });

  it('uploadToOSS replaces http with https and returns path', async () => {
    const OSSCtor = mockOSSConstructor({
      put: jest.fn().mockResolvedValue({ url: 'http://example.com/file.png' })
    });
    mockTenantOss(() => new OSSCtor());
    jest.unstable_mockModule('../db.js', () => ({ default: { query: jest.fn() } }));
    jest.unstable_mockModule('../encryption.js', () => ({ decrypt: (v) => v }));

    const mod = await import('./ossClient.js');
    const result = await mod.uploadToOSS(Buffer.from('x'), 'a.png', 'folder', 'tenant-1');
    expect(OSSCtor).toHaveBeenCalled();
    expect(result.url).toBe('https://example.com/file.png');
    expect(result.path).toMatch(/^folder\/\d+-a\.png$/);
  });

  it('signUrl encodes filename and sets inline disposition', async () => {
    const OSSCtor = mockOSSConstructor({
      signatureUrl: jest.fn().mockImplementation((path, options) => {
        expect(options.expires).toBe(3600);
        expect(options.response['content-disposition']).toMatch(/^inline; filename=/);
        return `https://oss/${path}`;
      })
    });
    mockTenantOss(() => new OSSCtor());
    jest.unstable_mockModule('../db.js', () => ({ default: { query: jest.fn() } }));
    jest.unstable_mockModule('../encryption.js', () => ({ decrypt: (v) => v }));

    const mod = await import('./ossClient.js');
    const url = await mod.signUrl('path/to/file 资料.pdf', '文件 资料.pdf', 3600, 'tenant-1');
    expect(url).toBe('https://oss/path/to/file 资料.pdf');
    expect(OSSCtor).toHaveBeenCalled();
  });

  // ============ getTempOSSClient tests ============

  it('getTempOSSClient returns null when tenantId is invalid', async () => {
    mockTenantOss(() => null);
    jest.unstable_mockModule('../db.js', () => ({
      default: {
        query: jest.fn().mockResolvedValue([[]])
      }
    }));
    jest.unstable_mockModule('../utils/prisma.js', () => ({
      default: {
        tenant_oss_settings: {
          findUnique: jest.fn()
        }
      }
    }));
    jest.unstable_mockModule('../encryption.js', () => ({ decrypt: (v) => v }));

    const mod = await import('./ossClient.js');
    const client = await mod.getTempOSSClient('  ');
    expect(client).toBeNull();
  });

  it('getTempOSSClient queries for first tenant when tenantId not provided', async () => {
    mockTenantOss(() => null);
    const mockQuery = jest.fn().mockResolvedValue([[{ tenant_id: 'tenant-123' }]]);
    jest.unstable_mockModule('../db.js', () => ({
      default: { query: mockQuery }
    }));
    jest.unstable_mockModule('../utils/prisma.js', () => ({
      default: {
        tenant_oss_settings: {
          findUnique: jest.fn().mockResolvedValue({
            temp_oss_access_key_id: 'akid',
            temp_oss_access_key_secret: 'aksecret',
            temp_oss_bucket: 'bucket',
            temp_oss_region: 'oss-cn-hangzhou',
            temp_oss_endpoint: null
          })
        }
      }
    }));
    jest.unstable_mockModule('../encryption.js', () => ({ decrypt: (v) => v }));

    const mod = await import('./ossClient.js');
    await mod.getTempOSSClient(null);
    expect(mockQuery).toHaveBeenCalledWith(
      'SELECT `tenant_id` FROM `tenant_oss_settings` WHERE `tenant_id` IS NOT NULL LIMIT 1'
    );
  });

  it('getTempOSSClient returns null when findUnique returns null', async () => {
    mockTenantOss(() => null);
    jest.unstable_mockModule('../db.js', () => ({
      default: { query: jest.fn().mockResolvedValue([[{ tenant_id: 't1' }]]) }
    }));
    jest.unstable_mockModule('../utils/prisma.js', () => ({
      default: {
        tenant_oss_settings: {
          findUnique: jest.fn().mockResolvedValue(null)
        }
      }
    }));
    jest.unstable_mockModule('../encryption.js', () => ({ decrypt: (v) => v }));

    const mod = await import('./ossClient.js');
    const client = await mod.getTempOSSClient('t1');
    expect(client).toBeNull();
  });

  it('getTempOSSClient returns null when required fields are missing', async () => {
    mockTenantOss(() => null);
    jest.unstable_mockModule('../db.js', () => ({
      default: { query: jest.fn().mockResolvedValue([[{ tenant_id: 't1' }]]) }
    }));
    jest.unstable_mockModule('../utils/prisma.js', () => ({
      default: {
        tenant_oss_settings: {
          findUnique: jest.fn().mockResolvedValue({
            temp_oss_access_key_id: '',
            temp_oss_access_key_secret: 'secret',
            temp_oss_bucket: 'bucket',
            temp_oss_region: 'oss-cn-hangzhou',
            temp_oss_endpoint: null
          })
        }
      }
    }));
    jest.unstable_mockModule('../encryption.js', () => ({ decrypt: (v) => v }));

    const mod = await import('./ossClient.js');
    const client = await mod.getTempOSSClient('t1');
    expect(client).toBeNull();
  });

  it('getTempOSSClient uses endpoint when provided', async () => {
    let constructedConfig;
    mockOSSConstructor();
    // Override the constructor to capture config
    jest.unstable_mockModule('ali-oss', () => ({
      default: jest.fn(function (opts) {
        constructedConfig = opts;
        this.options = opts;
        this.put = jest.fn();
      })
    }));
    mockTenantOss(() => null);
    jest.unstable_mockModule('../db.js', () => ({
      default: { query: jest.fn().mockResolvedValue([[{ tenant_id: 't1' }]]) }
    }));
    jest.unstable_mockModule('../utils/prisma.js', () => ({
      default: {
        tenant_oss_settings: {
          findUnique: jest.fn().mockResolvedValue({
            temp_oss_access_key_id: 'akid',
            temp_oss_access_key_secret: 'aksecret',
            temp_oss_bucket: 'bucket',
            temp_oss_region: 'oss-cn-hangzhou',
            temp_oss_endpoint: 'custom.endpoint.com'
          })
        }
      }
    }));
    jest.unstable_mockModule('../encryption.js', () => ({ decrypt: (v) => v }));

    const mod = await import('./ossClient.js');
    await mod.getTempOSSClient('t1');
    expect(constructedConfig.endpoint).toBe('custom.endpoint.com');
  });

  it('getTempOSSClient returns null on database error', async () => {
    mockTenantOss(() => null);
    jest.unstable_mockModule('../db.js', () => ({
      default: {
        query: jest.fn().mockRejectedValue(new Error('DB connection failed'))
      }
    }));
    jest.unstable_mockModule('../utils/prisma.js', () => ({
      default: {
        tenant_oss_settings: {
          findUnique: jest.fn()
        }
      }
    }));
    jest.unstable_mockModule('../encryption.js', () => ({ decrypt: (v) => v }));

    const mod = await import('./ossClient.js');
    const client = await mod.getTempOSSClient('t1');
    expect(client).toBeNull();
  });

  // ============ checkBucketACL tests ============

  it('checkBucketACL returns null when client is not configured', async () => {
    jest.unstable_mockModule('../modules/tenants/tenantPrimaryOss.service.js', () => ({
      getOSSClientForTenant: jest.fn(async () => null)
    }));
    jest.unstable_mockModule('../db.js', () => ({ default: { query: jest.fn() } }));
    jest.unstable_mockModule('../encryption.js', () => ({ decrypt: (v) => v }));

    const mod = await import('./ossClient.js');
    const result = await mod.checkBucketACL('t1');
    expect(result).toBeNull();
  });

  it('checkBucketACL handles getBucketInfo error gracefully', async () => {
    const mockClient = {
      options: { region: 'oss-cn-hangzhou', bucket: 'test-bucket', secure: true },
      getBucketInfo: jest.fn().mockRejectedValue(new Error('Info failed')),
      getBucketACL: jest.fn().mockResolvedValue({ acl: 'private', owner: 'me', accessControlList: [] })
    };
    jest.unstable_mockModule('../modules/tenants/tenantPrimaryOss.service.js', () => ({
      getOSSClientForTenant: jest.fn(async () => mockClient)
    }));
    jest.unstable_mockModule('../db.js', () => ({ default: { query: jest.fn() } }));
    jest.unstable_mockModule('../encryption.js', () => ({ decrypt: (v) => v }));

    const mod = await import('./ossClient.js');
    const result = await mod.checkBucketACL('t1');
    expect(result).toEqual({ acl: 'private', owner: 'me', accessControlList: [] });
  });

  it('checkBucketACL returns ACL result on success', async () => {
    const mockClient = {
      options: { region: 'oss-cn-hangzhou', bucket: 'test-bucket', secure: true },
      getBucketInfo: jest.fn().mockResolvedValue({ bucket: 'info' }),
      getBucketACL: jest.fn().mockResolvedValue({ acl: 'public-read', owner: 'owner', accessControlList: ['public-read'] })
    };
    jest.unstable_mockModule('../modules/tenants/tenantPrimaryOss.service.js', () => ({
      getOSSClientForTenant: jest.fn(async () => mockClient)
    }));
    jest.unstable_mockModule('../db.js', () => ({ default: { query: jest.fn() } }));
    jest.unstable_mockModule('../encryption.js', () => ({ decrypt: (v) => v }));

    const mod = await import('./ossClient.js');
    const result = await mod.checkBucketACL('t1');
    expect(result.acl).toBe('public-read');
  });

  it('checkBucketACL returns null on error', async () => {
    const mockClient = {
      options: { region: 'oss-cn-hangzhou', bucket: 'test-bucket', secure: true },
      getBucketInfo: jest.fn().mockRejectedValue(new Error('Info error')),
      getBucketACL: jest.fn().mockRejectedValue(new Error('ACL error'))
    };
    jest.unstable_mockModule('../modules/tenants/tenantPrimaryOss.service.js', () => ({
      getOSSClientForTenant: jest.fn(async () => mockClient)
    }));
    jest.unstable_mockModule('../db.js', () => ({ default: { query: jest.fn() } }));
    jest.unstable_mockModule('../encryption.js', () => ({ decrypt: (v) => v }));

    const mod = await import('./ossClient.js');
    const result = await mod.checkBucketACL('t1');
    expect(result).toBeNull();
  });

  // ============ uploadToOSS error handling tests ============

  it('uploadToOSS throws error when client not configured and not in test env', async () => {
    // Set NODE_ENV to something other than test
    process.env.NODE_ENV = 'development';
    mockTenantOss(() => null);
    jest.unstable_mockModule('../db.js', () => ({ default: { query: jest.fn() } }));
    jest.unstable_mockModule('../encryption.js', () => ({ decrypt: (v) => v }));

    const mod = await import('./ossClient.js');
    await expect(mod.uploadToOSS(Buffer.from('x'), 'a.png', 'folder', 'tenant-1'))
      .rejects.toThrow('OSS client not configured');
    process.env.NODE_ENV = 'test';
  });

  it('uploadToOSS returns fake path in test environment when client not configured', async () => {
    process.env.NODE_ENV = 'test';
    mockTenantOss(() => null);
    jest.unstable_mockModule('../db.js', () => ({ default: { query: jest.fn() } }));
    jest.unstable_mockModule('../encryption.js', () => ({ decrypt: (v) => v }));

    const mod = await import('./ossClient.js');
    const result = await mod.uploadToOSS(Buffer.from('x'), 'a.png', 'folder', 'tenant-1');
    expect(result.url).toMatch(/^https:\/\/fake-oss\.test\//);
    expect(result.path).toMatch(/^folder\/\d+-a\.png$/);
  });

  it('uploadToOSS sanitizes special characters in folder and filename', async () => {
    const OSSCtor = mockOSSConstructor({
      put: jest.fn().mockResolvedValue({ url: 'http://example.com/file.png' })
    });
    mockTenantOss(() => new OSSCtor());
    jest.unstable_mockModule('../db.js', () => ({ default: { query: jest.fn() } }));
    jest.unstable_mockModule('../encryption.js', () => ({ decrypt: (v) => v }));

    const mod = await import('./ossClient.js');
    const result = await mod.uploadToOSS(Buffer.from('x'), 'a file.png', 'folder/special', 'tenant-1');
    // folder/special keeps the slash, but spaces in filename are removed: 'a file' -> 'afile'
    expect(result.path).toMatch(/^folder\/special\/\d+-afile\.png$/);
  });

  it('uploadToOSS throws error when OSS put fails', async () => {
    const OSSCtor = mockOSSConstructor({
      put: jest.fn().mockRejectedValue(new Error('Upload failed'))
    });
    mockTenantOss(() => new OSSCtor());
    jest.unstable_mockModule('../db.js', () => ({ default: { query: jest.fn() } }));
    jest.unstable_mockModule('../encryption.js', () => ({ decrypt: (v) => v }));

    const mod = await import('./ossClient.js');
    await expect(mod.uploadToOSS(Buffer.from('x'), 'a.png', 'folder', 'tenant-1'))
      .rejects.toThrow('Failed to upload to OSS');
  });

  // ============ uploadToTempOSS tests ============

  it('uploadToTempOSS throws error when client not configured', async () => {
    mockTenantOss(() => null);
    jest.unstable_mockModule('../db.js', () => ({
      default: {
        query: jest.fn().mockResolvedValue([[]])
      }
    }));
    jest.unstable_mockModule('../utils/prisma.js', () => ({
      default: {
        tenant_oss_settings: {
          findUnique: jest.fn().mockResolvedValue(null)
        }
      }
    }));
    jest.unstable_mockModule('../encryption.js', () => ({ decrypt: (v) => v }));

    const mod = await import('./ossClient.js');
    await expect(mod.uploadToTempOSS(Buffer.from('x'), 'invoice.pdf', 't1'))
      .rejects.toThrow('Temp OSS not configured');
  });

  it('uploadToTempOSS uploads successfully with https URL', async () => {
    mockOSSConstructor({
      put: jest.fn().mockResolvedValue({ url: 'http://oss.com/invoices/123.pdf', name: 'invoice.pdf' })
    });
    mockTenantOss(() => null);
    jest.unstable_mockModule('../db.js', () => ({
      default: { query: jest.fn().mockResolvedValue([[{ tenant_id: 't1' }]]) }
    }));
    jest.unstable_mockModule('../utils/prisma.js', () => ({
      default: {
        tenant_oss_settings: {
          findUnique: jest.fn().mockResolvedValue({
            temp_oss_access_key_id: 'akid',
            temp_oss_access_key_secret: 'aksecret',
            temp_oss_bucket: 'bucket',
            temp_oss_region: 'oss-cn-hangzhou',
            temp_oss_endpoint: null
          })
        }
      }
    }));
    jest.unstable_mockModule('../encryption.js', () => ({ decrypt: (v) => v }));

    const mod = await import('./ossClient.js');
    const result = await mod.uploadToTempOSS(Buffer.from('x'), 'invoice.pdf', 't1');
    expect(result.url).toBe('https://oss.com/invoices/123.pdf');
    expect(result.key).toMatch(/^invoices\/\d+_invoice\.pdf$/);
  });

  it('uploadToTempOSS throws error when upload fails', async () => {
    const OSSCtor = mockOSSConstructor({
      put: jest.fn().mockRejectedValue(new Error('Put failed'))
    });
    // Override constructor
    jest.unstable_mockModule('ali-oss', () => ({
      default: jest.fn(function (opts) {
        this.options = opts;
        this.put = OSSCtor.prototype.put;
      })
    }));
    mockTenantOss(() => null);
    jest.unstable_mockModule('../db.js', () => ({
      default: { query: jest.fn().mockResolvedValue([[{ tenant_id: 't1' }]]) }
    }));
    jest.unstable_mockModule('../utils/prisma.js', () => ({
      default: {
        tenant_oss_settings: {
          findUnique: jest.fn().mockResolvedValue({
            temp_oss_access_key_id: 'akid',
            temp_oss_access_key_secret: 'aksecret',
            temp_oss_bucket: 'bucket',
            temp_oss_region: 'oss-cn-hangzhou',
            temp_oss_endpoint: null
          })
        }
      }
    }));
    jest.unstable_mockModule('../encryption.js', () => ({ decrypt: (v) => v }));

    const mod = await import('./ossClient.js');
    await expect(mod.uploadToTempOSS(Buffer.from('x'), 'invoice.pdf', 't1'))
      .rejects.toThrow('Failed to upload file to Temp OSS');
  });

  // ============ deleteFromTempOSS tests ============

  it('deleteFromTempOSS returns early when client not configured', async () => {
    mockTenantOss(() => null);
    jest.unstable_mockModule('../db.js', () => ({
      default: { query: jest.fn().mockResolvedValue([[]]) }
    }));
    jest.unstable_mockModule('../utils/prisma.js', () => ({
      default: {
        tenant_oss_settings: {
          findUnique: jest.fn().mockResolvedValue(null)
        }
      }
    }));
    jest.unstable_mockModule('../encryption.js', () => ({ decrypt: (v) => v }));

    const mod = await import('./ossClient.js');
    await expect(mod.deleteFromTempOSS('invoices/123.pdf', 't1')).resolves.not.toThrow();
  });

  it('deleteFromTempOSS deletes successfully', async () => {
    const deleteMock = jest.fn().mockResolvedValue(true);
    mockOSSConstructor({ delete: deleteMock });
    mockTenantOss(() => null);
    jest.unstable_mockModule('../db.js', () => ({
      default: { query: jest.fn().mockResolvedValue([[{ tenant_id: 't1' }]]) }
    }));
    jest.unstable_mockModule('../utils/prisma.js', () => ({
      default: {
        tenant_oss_settings: {
          findUnique: jest.fn().mockResolvedValue({
            temp_oss_access_key_id: 'akid',
            temp_oss_access_key_secret: 'aksecret',
            temp_oss_bucket: 'bucket',
            temp_oss_region: 'oss-cn-hangzhou',
            temp_oss_endpoint: null
          })
        }
      }
    }));
    jest.unstable_mockModule('../encryption.js', () => ({ decrypt: (v) => v }));

    const mod = await import('./ossClient.js');
    await mod.deleteFromTempOSS('invoices/123.pdf', 't1');
    expect(deleteMock).toHaveBeenCalledWith('invoices/123.pdf');
  });

  it('deleteFromTempOSS handles delete error gracefully', async () => {
    mockOSSConstructor({
      delete: jest.fn().mockRejectedValue(new Error('Delete failed'))
    });
    mockTenantOss(() => null);
    jest.unstable_mockModule('../db.js', () => ({
      default: { query: jest.fn().mockResolvedValue([[{ tenant_id: 't1' }]]) }
    }));
    jest.unstable_mockModule('../utils/prisma.js', () => ({
      default: {
        tenant_oss_settings: {
          findUnique: jest.fn().mockResolvedValue({
            temp_oss_access_key_id: 'akid',
            temp_oss_access_key_secret: 'aksecret',
            temp_oss_bucket: 'bucket',
            temp_oss_region: 'oss-cn-hangzhou',
            temp_oss_endpoint: null
          })
        }
      }
    }));
    jest.unstable_mockModule('../encryption.js', () => ({ decrypt: (v) => v }));

    const mod = await import('./ossClient.js');
    await expect(mod.deleteFromTempOSS('invoices/123.pdf', 't1')).resolves.not.toThrow();
  });

  // ============ isTempOSSConfigured tests ============

  it('isTempOSSConfigured returns false when client is null', async () => {
    mockTenantOss(() => null);
    jest.unstable_mockModule('../db.js', () => ({
      default: { query: jest.fn().mockResolvedValue([[]]) }
    }));
    jest.unstable_mockModule('../utils/prisma.js', () => ({
      default: {
        tenant_oss_settings: {
          findUnique: jest.fn().mockResolvedValue(null)
        }
      }
    }));
    jest.unstable_mockModule('../encryption.js', () => ({ decrypt: (v) => v }));

    const mod = await import('./ossClient.js');
    const result = await mod.isTempOSSConfigured('t1');
    expect(result).toBe(false);
  });

  it('isTempOSSConfigured returns true when client is configured', async () => {
    mockOSSConstructor();
    mockTenantOss(() => null);
    jest.unstable_mockModule('../db.js', () => ({
      default: { query: jest.fn().mockResolvedValue([[{ tenant_id: 't1' }]]) }
    }));
    jest.unstable_mockModule('../utils/prisma.js', () => ({
      default: {
        tenant_oss_settings: {
          findUnique: jest.fn().mockResolvedValue({
            temp_oss_access_key_id: 'akid',
            temp_oss_access_key_secret: 'aksecret',
            temp_oss_bucket: 'bucket',
            temp_oss_region: 'oss-cn-hangzhou',
            temp_oss_endpoint: null
          })
        }
      }
    }));
    jest.unstable_mockModule('../encryption.js', () => ({ decrypt: (v) => v }));

    const mod = await import('./ossClient.js');
    const result = await mod.isTempOSSConfigured('t1');
    expect(result).toBe(true);
  });

  // ============ signUrl tests ============

  it('signUrl returns null when client not configured', async () => {
    mockTenantOss(() => null);
    jest.unstable_mockModule('../db.js', () => ({ default: { query: jest.fn() } }));
    jest.unstable_mockModule('../encryption.js', () => ({ decrypt: (v) => v }));

    const mod = await import('./ossClient.js');
    const url = await mod.signUrl('path/to/file.pdf', null, 3600, 't1');
    expect(url).toBeNull();
  });

  it('signUrl uses path basename when filename not provided', async () => {
    const signatureUrlMock = jest.fn().mockReturnValue('https://oss.signed.url');
    const OSSCtor = mockOSSConstructor({ signatureUrl: signatureUrlMock });
    mockTenantOss(() => new OSSCtor());
    jest.unstable_mockModule('../db.js', () => ({ default: { query: jest.fn() } }));
    jest.unstable_mockModule('../encryption.js', () => ({ decrypt: (v) => v }));

    const mod = await import('./ossClient.js');
    await mod.signUrl('path/to/file.pdf', null, 3600, 't1');
    expect(signatureUrlMock).toHaveBeenCalledWith('path/to/file.pdf', expect.objectContaining({
      response: expect.objectContaining({
        'content-disposition': expect.stringContaining('file.pdf')
      })
    }));
  });

  it('signUrl sets attachment disposition', async () => {
    const signatureUrlMock = jest.fn().mockReturnValue('https://oss.signed.url');
    const OSSCtor = mockOSSConstructor({ signatureUrl: signatureUrlMock });
    mockTenantOss(() => new OSSCtor());
    jest.unstable_mockModule('../db.js', () => ({ default: { query: jest.fn() } }));
    jest.unstable_mockModule('../encryption.js', () => ({ decrypt: (v) => v }));

    const mod = await import('./ossClient.js');
    await mod.signUrl('path/to/file.pdf', 'document.pdf', 3600, 't1', 'attachment');
    expect(signatureUrlMock).toHaveBeenCalledWith('path/to/file.pdf', expect.objectContaining({
      response: expect.objectContaining({
        'content-disposition': expect.stringMatching(/^attachment; filename=/)
      })
    }));
  });

  it('signUrl uses disposition only when no filename/path', async () => {
    const signatureUrlMock = jest.fn().mockReturnValue('https://oss.signed.url');
    const OSSCtor = mockOSSConstructor({ signatureUrl: signatureUrlMock });
    mockTenantOss(() => new OSSCtor());
    jest.unstable_mockModule('../db.js', () => ({ default: { query: jest.fn() } }));
    jest.unstable_mockModule('../encryption.js', () => ({ decrypt: (v) => v }));

    const mod = await import('./ossClient.js');
    await mod.signUrl('', null, 3600, 't1', 'inline');
    expect(signatureUrlMock).toHaveBeenCalledWith('', expect.objectContaining({
      response: expect.objectContaining({
        'content-disposition': 'inline'
      })
    }));
  });

  it('signUrl returns null on error', async () => {
    const OSSCtor = mockOSSConstructor({
      signatureUrl: jest.fn().mockImplementation(() => {
        throw new Error('Signature failed');
      })
    });
    mockTenantOss(() => new OSSCtor());
    jest.unstable_mockModule('../db.js', () => ({ default: { query: jest.fn() } }));
    jest.unstable_mockModule('../encryption.js', () => ({ decrypt: (v) => v }));

    const mod = await import('./ossClient.js');
    const url = await mod.signUrl('path/to/file.pdf', 'document.pdf', 3600, 't1');
    expect(url).toBeNull();
  });

  // ============ getOSSClient (deprecated) test ============

  it('getOSSClient is deprecated alias that calls getOSSClientForTenant', async () => {
    const getOSSClientForTenantMock = jest.fn(async (tenantId) => {
      if (!tenantId) return null;
      return { options: { bucket: 'test-bucket' } };
    });
    jest.unstable_mockModule('../modules/tenants/tenantPrimaryOss.service.js', () => ({
      getOSSClientForTenant: getOSSClientForTenantMock
    }));
    jest.unstable_mockModule('../db.js', () => ({ default: { query: jest.fn() } }));
    jest.unstable_mockModule('../encryption.js', () => ({ decrypt: (v) => v }));

    const mod = await import('./ossClient.js');
    const result = await mod.getOSSClient('t1');
    expect(getOSSClientForTenantMock).toHaveBeenCalledWith('t1');
    expect(result).toEqual({ options: { bucket: 'test-bucket' } });
  });
});
