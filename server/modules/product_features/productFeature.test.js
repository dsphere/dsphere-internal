import { jest } from '@jest/globals';

const mockPrisma = {
    product_features: {
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
        findUnique: jest.fn(),
    },
    quote_items: {
        count: jest.fn(),
    },
    $queryRaw: jest.fn(),
};

const mockLogAction = jest.fn();

jest.unstable_mockModule('../../utils/prisma.js', () => ({
    default: mockPrisma,
}));

jest.unstable_mockModule('../../modules/audit/audit.service.js', () => ({
    logAction: mockLogAction,
}));

const { getAllProductFeatures, createProductFeature, updateProductFeature, deleteProductFeature } = await import('./productFeature.service.js');

describe('Product Feature Service', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('getAllProductFeatures', () => {
        it('should return all features mapped correctly', async () => {
            const mockFeatures = [{
                id: 1,
                name: 'Feature A',
                description: 'Desc',
                category: 'Functionality',
                deployment_types: ['SaaS'],
                price_dsphere: '100.00',
                min_unit_limit: 1,
                is_optional: true,
                unit_category: 'User'
            }];
            mockPrisma.product_features.findMany.mockResolvedValue(mockFeatures);

            const result = await getAllProductFeatures();
            expect(result).toEqual([{
                id: '1',
                name: 'Feature A',
                description: 'Desc',
                category: 'Functionality',
                deploymentTypes: ['SaaS'],
                priceDsphere: 100,
                minUnitLimit: 1,
                isOptional: true,
                unitCategory: 'User'
            }]);
            expect(mockPrisma.product_features.findMany).toHaveBeenCalledWith({
                orderBy: { name: 'asc' }
            });
        });
    });

    describe('createProductFeature', () => {
        it('should create a feature and log action', async () => {
            const inputData = {
                name: 'New Feature',
                priceDsphere: 50
            };
            const createdFeature = {
                id: 2,
                name: 'New Feature',
                category: 'Functionality',
                deployment_types: [],
                price_dsphere: '50',
                min_unit_limit: 1,
                is_optional: false,
                unit_category: 'Product User'
            };
            
            mockPrisma.product_features.create.mockResolvedValue(createdFeature);

            const result = await createProductFeature(inputData, '1', 'User');

            expect(result.id).toBe('2');
            expect(mockPrisma.product_features.create).toHaveBeenCalled();
            expect(mockLogAction).toHaveBeenCalledWith('1', 'User', 'CREATE', 'ProductFeature', '2', expect.stringContaining('New Feature'));
        });
    });

    describe('updateProductFeature', () => {
        it('should update feature if not used', async () => {
            const currentFeature = { id: 1, name: 'Old Name' };
            mockPrisma.product_features.findUnique.mockResolvedValue(currentFeature);
            
            // Mock usage check to return 0
            // Note: BigInt literal might fail if not supported, using Number casting in service handles it
            mockPrisma.$queryRaw.mockResolvedValue([{ count: 0 }]); 
            mockPrisma.quote_items.count.mockResolvedValue(0);

            const updatedFeatureData = { ...currentFeature, name: 'New Name' };
            mockPrisma.product_features.update.mockResolvedValue(updatedFeatureData);

            await updateProductFeature(1, { name: 'New Name' }, '1', 'User');

            expect(mockPrisma.product_features.update).toHaveBeenCalled();
            expect(mockLogAction).toHaveBeenCalledWith('1', 'User', 'UPDATE', 'ProductFeature', 1, expect.stringContaining('New Name'));
        });

        it('should throw error if feature not found', async () => {
            mockPrisma.product_features.findUnique.mockResolvedValue(null);
            await expect(updateProductFeature(999, {}, '1', 'User')).rejects.toThrow('Feature not found');
        });

        it('should throw error if feature is used', async () => {
            const currentFeature = { id: 1, name: 'Used Feature' };
            mockPrisma.product_features.findUnique.mockResolvedValue(currentFeature);
            
            // Mock usage check to return > 0
            mockPrisma.$queryRaw.mockResolvedValue([{ count: 1 }]);
            mockPrisma.quote_items.count.mockResolvedValue(0);

            await expect(updateProductFeature(1, { name: 'New Name' }, '1', 'User'))
                .rejects.toThrow('Cannot modify or delete feature');
            
            expect(mockPrisma.product_features.update).not.toHaveBeenCalled();
        });
    });

    describe('deleteProductFeature', () => {
        it('should delete feature if not used', async () => {
            const currentFeature = { id: 1, name: 'Feature' };
            mockPrisma.product_features.findUnique.mockResolvedValue(currentFeature);
            
            mockPrisma.$queryRaw.mockResolvedValue([{ count: 0 }]);
            mockPrisma.quote_items.count.mockResolvedValue(0);

            await deleteProductFeature(1, '1', 'User');

            expect(mockPrisma.product_features.delete).toHaveBeenCalledWith({ where: { id: 1 } });
            expect(mockLogAction).toHaveBeenCalledWith('1', 'User', 'DELETE', 'ProductFeature', 1, 'Deleted feature');
        });

        it('should throw error if feature not found', async () => {
            mockPrisma.product_features.findUnique.mockResolvedValue(null);
            await expect(deleteProductFeature(999, '1', 'User')).rejects.toThrow('Feature not found');
        });

        it('should throw error if feature is used', async () => {
            const currentFeature = { id: 1, name: 'Used Feature' };
            mockPrisma.product_features.findUnique.mockResolvedValue(currentFeature);
            
            mockPrisma.$queryRaw.mockResolvedValue([{ count: 0 }]);
            mockPrisma.quote_items.count.mockResolvedValue(1); // Used in quote

            await expect(deleteProductFeature(1, '1', 'User')).rejects.toThrow('Cannot modify or delete feature');
        });
    });
    
    describe('edge cases', () => {
        it('should handle mapUnitCategory variants', async () => {
             const inputData = { name: 'F1', unitCategory: 'Storage Capacity' };
             mockPrisma.product_features.create.mockImplementation((args) => {
                 return { ...args.data, id: 1, category: 'Functionality' };
             });
             
             await createProductFeature(inputData, '1', 'User');
             
             expect(mockPrisma.product_features.create).toHaveBeenCalledWith(expect.objectContaining({
                 data: expect.objectContaining({ unit_category: 'Storage_Capacity' })
             }));
        });

        it('should handle mapUnitCategory default', async () => {
             const inputData = { name: 'F2', unitCategory: 'Other' };
             mockPrisma.product_features.create.mockImplementation((args) => {
                 return { ...args.data, id: 2, category: 'Functionality' };
             });
             
             await createProductFeature(inputData, '1', 'User');
             
             expect(mockPrisma.product_features.create).toHaveBeenCalledWith(expect.objectContaining({
                 data: expect.objectContaining({ unit_category: 'Other' })
             }));
        });
        
        it('should handle mapToResponse fallbacks', async () => {
            const mockFeatures = [{
                id: 1,
                name: 'F',
                // Missing optional fields
            }];
            mockPrisma.product_features.findMany.mockResolvedValue(mockFeatures);
            
            const result = await getAllProductFeatures();
            
            expect(result[0].deploymentTypes).toEqual([]);
            expect(result[0].priceDsphere).toBe(0);
            expect(result[0].minUnitLimit).toBe(1);
            expect(result[0].isOptional).toBe(false);
            expect(result[0].unitCategory).toBe('Product User');
        });
    });
});
