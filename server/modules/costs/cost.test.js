import { jest } from '@jest/globals';

// Mock Prisma
const mockTx = {
  customer_costs: {
    createMany: jest.fn(),
  },
};

const mockPrisma = {
  cloud_credentials: {
    findMany: jest.fn(),
    create: jest.fn(),
  },
  customer_costs: {
    findMany: jest.fn(),
    createMany: jest.fn(), // If used directly
  },
  $transaction: jest.fn((callback) => callback(mockTx)),
};

jest.unstable_mockModule('../../utils/prisma.js', () => ({
  default: mockPrisma,
}));

// Mock Audit Logger
jest.unstable_mockModule('../../modules/audit/audit.service.js', () => ({
  logAction: jest.fn(),
}));

const { getCredentials, saveCredential, getCostAnalytics, importCosts } = await import('./cost.service.js');
const { logAction } = await import('../../modules/audit/audit.service.js');

describe('Cost Service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('getCredentials', () => {
    it('should return mapped credentials', async () => {
      const mockCredentials = [
        {
          id: 1,
          customer_id: 1,
          provider: 'Aliyun',
          access_key_id: 'key1',
          region: 'cn-hangzhou',
          created_at: new Date('2023-01-01'),
        },
      ];

      mockPrisma.cloud_credentials.findMany.mockResolvedValue(mockCredentials);

      const result = await getCredentials(1);
      expect(mockPrisma.cloud_credentials.findMany).toHaveBeenCalledWith({
        where: { customer_id: 1 },
        select: expect.any(Object),
      });
      expect(result).toEqual(mockCredentials);
    });
  });

  describe('saveCredential', () => {
    it('should save encrypted credential', async () => {
      const data = {
        provider: 'Aliyun',
        accessKeyId: 'key1',
        accessKeySecret: 'secret1',
        region: 'cn-hangzhou',
      };

      mockPrisma.cloud_credentials.create.mockResolvedValue({ id: 1 });

      const result = await saveCredential(1, data, 'user1', 'User Name');

      expect(mockPrisma.cloud_credentials.create).toHaveBeenCalledWith({
        data: {
          customer_id: 1,
          provider: 'Aliyun',
          access_key_id: 'key1',
          access_key_secret: expect.any(String), // Should be encrypted
          region: 'cn-hangzhou',
        },
      });
      // Verify encryption happened (simple check that it's not the plain text)
      const callArg = mockPrisma.cloud_credentials.create.mock.calls[0][0].data;
      expect(callArg.access_key_secret).not.toBe('secret1');
      expect(logAction).toHaveBeenCalled();
      expect(result).toEqual({ success: true });
    });

    it('should throw error if fields are missing', async () => {
      const data = { provider: 'Aliyun' }; // Missing keys
      await expect(saveCredential(1, data, 'u1', 'n1')).rejects.toThrow('Missing required fields');
    });
  });

  describe('getCostAnalytics', () => {
    it('should calculate analytics correctly', async () => {
      const mockCosts = [
        {
          id: 1,
          date: new Date('2023-10-01'),
          amount: 100,
          service_type: 'Computing',
          resource_name: 'res1',
          product_name: 'prod1',
          provider: 'Aliyun',
          region: 'cn-hangzhou',
        },
        {
          id: 2,
          date: new Date('2023-10-02'),
          amount: 200,
          service_type: 'Storage',
          resource_name: 'res2',
          product_name: 'prod2',
          provider: 'Aliyun',
          region: 'cn-hangzhou',
        },
      ];

      mockPrisma.customer_costs.findMany.mockResolvedValue(mockCosts);

      const result = await getCostAnalytics(1, { period: 'month' });

      expect(mockPrisma.customer_costs.findMany).toHaveBeenCalled();
      expect(result.totalCost).toBe(300);
      expect(result.breakdown).toHaveLength(2); // Computing and Storage
      expect(result.trends).toHaveLength(2); // Two dates
      expect(result.topResources).toHaveLength(2);
    });

    it('should calculate analytics for year period', async () => {
      mockPrisma.customer_costs.findMany.mockResolvedValue([]);
      await getCostAnalytics(1, { period: 'year' });
      
      expect(mockPrisma.customer_costs.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
            where: expect.objectContaining({
                date: expect.objectContaining({
                    gte: expect.any(Date)
                })
            })
        })
      );
    });

    it('should filter by service type', async () => {
        mockPrisma.customer_costs.findMany.mockResolvedValue([]);
        await getCostAnalytics(1, { service: 'Computing' });
        
        expect(mockPrisma.customer_costs.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
            where: expect.objectContaining({
                service_type: 'Computing'
            })
        })
      );
    });

    it('should handle missing service type in analytics', async () => {
        const mockCosts = [
            {
                id: 1,
                date: new Date('2023-10-01'),
                amount: 100,
                service_type: null,
                resource_name: 'res1',
                product_name: 'prod1',
                provider: 'Aliyun',
                region: 'cn-hangzhou',
            }
        ];
        mockPrisma.customer_costs.findMany.mockResolvedValue(mockCosts);
        
        const result = await getCostAnalytics(1, { period: 'month' });
        
        expect(result.breakdown).toEqual(expect.arrayContaining([
            expect.objectContaining({ name: 'UNKNOWN' })
        ]));
        expect(result.topResources[0].serviceType).toBe('UNKNOWN');
    });
  });

  describe('importCosts', () => {
    it('should import costs using transaction', async () => {
      const data = {
        provider: 'Aliyun',
        items: [
          {
            date: '2023-10-01',
            service_type: 'Computing',
            resource_name: 'res1',
            product_name: 'prod1',
            amount: 100,
          },
        ],
      };

      const result = await importCosts(1, data, 'u1', 'n1');

      expect(mockPrisma.$transaction).toHaveBeenCalled();
      expect(mockTx.customer_costs.createMany).toHaveBeenCalledWith({
        data: expect.arrayContaining([
          expect.objectContaining({
            customer_id: 1,
            amount: 100,
          }),
        ]),
      });
      expect(logAction).toHaveBeenCalled();
      expect(result).toEqual({ success: true, count: 1 });
    });

    it('should use default values for import', async () => {
        const data = {
            // provider missing -> default Aliyun? (Logic says provider || 'Aliyun')
            // date missing -> default new Date()
            items: [
                {
                    // date missing
                    // service_type missing
                    resource_name: 'res1',
                    product_name: 'prod1',
                    amount: 100,
                },
            ],
        };

        await importCosts(1, data, 'u1', 'n1');

        expect(mockTx.customer_costs.createMany).toHaveBeenCalledWith({
            data: expect.arrayContaining([
                expect.objectContaining({
                    provider: 'Aliyun',
                    service_type: 'Computing',
                    date: expect.any(Date)
                })
            ])
        });
    });

    it('should use provided global date for import', async () => {
        const data = {
            date: '2023-12-01',
            items: [
                {
                    amount: 100
                }
            ]
        };

        await importCosts(1, data, 'u1', 'n1');

        expect(mockTx.customer_costs.createMany).toHaveBeenCalledWith({
            data: expect.arrayContaining([
                expect.objectContaining({
                    date: new Date('2023-12-01')
                })
            ])
        });
    });

    it('should throw error if no items', async () => {
      const data = { items: [] };
      await expect(importCosts(1, data, 'u1', 'n1')).rejects.toThrow('No items to import');
    });
  });
});
