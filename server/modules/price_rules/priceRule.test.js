import { jest } from '@jest/globals';

const mockPrisma = {
    price_rules: {
        findMany: jest.fn(),
        deleteMany: jest.fn(),
        createMany: jest.fn(),
    },
    $transaction: jest.fn((actions) => Promise.all(actions)),
};

const mockLogAction = jest.fn();

jest.unstable_mockModule('../../utils/prisma.js', () => ({
    default: mockPrisma,
}));

jest.unstable_mockModule('../../modules/audit/audit.service.js', () => ({
    logAction: mockLogAction,
}));

const { getAllPriceRules, savePriceRules } = await import('./priceRule.service.js');

describe('Price Rule Service', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('getAllPriceRules', () => {
        it('should return rules transformed correctly', async () => {
            const mockRules = [
                { rule_type: 'Agent', level_name: 'Gold', discount: '10.00' },
                { rule_type: 'Tiered', min_qty: 1, max_qty: 10, discount: '5.00' },
                { rule_type: 'OneTime', level_name: 'FirstYearMultiplier', discount: '1.00' },
                { rule_type: 'OneTime', level_name: 'SecondYearMaintenance', discount: '0.20' }
            ];
            mockPrisma.price_rules.findMany.mockResolvedValue(mockRules);

            const result = await getAllPriceRules();

            expect(result).toEqual({
                agentRules: {
                    Gold: 10
                },
                tieredRules: [
                    { min: 1, max: 10, discount: 5 }
                ],
                oneTimeRules: {
                    firstYearMultiplier: 1,
                    secondYearMaintenance: 0.2
                }
            });
        });

        it('should handle rules with null/undefined values', async () => {
            const mockRules = [
                { rule_type: 'Agent', level_name: 'Silver', discount: null }, // Null discount
                { rule_type: 'Tiered', min_qty: 1, max_qty: null, discount: '5.00' }, // Max null
                { rule_type: 'OneTime', level_name: 'Unknown', discount: '1.00' } // Unknown OneTime
            ];
            mockPrisma.price_rules.findMany.mockResolvedValue(mockRules);

            const result = await getAllPriceRules();

            expect(result.agentRules).toEqual({ Silver: 0 });
            expect(result.tieredRules[0].max).toBeNull();
        });

        it('should handle missing discount and sorting in getAllPriceRules', async () => {
             const mockRules = [
                { rule_type: 'Tiered', min_qty: 10, discount: null },
                { rule_type: 'Tiered', min_qty: 1, discount: '5.00' }
            ];
            mockPrisma.price_rules.findMany.mockResolvedValue(mockRules);

            const result = await getAllPriceRules();
            
            // Should be sorted by min_qty
            expect(result.tieredRules[0].min).toBe(1);
            expect(result.tieredRules[1].min).toBe(10);
            expect(result.tieredRules[1].discount).toBe(0);
        });

        it('should sort rules with missing min_qty as 0', async () => {
             const mockRules = [
                { rule_type: 'Tiered', min_qty: 5, discount: '5.00' },
                { rule_type: 'Tiered', min_qty: null, discount: '10.00' } // Should be treated as 0
            ];
            mockPrisma.price_rules.findMany.mockResolvedValue(mockRules);

            const result = await getAllPriceRules();
            
            expect(result.tieredRules[0].discount).toBe(10); // 0 (null) comes before 5
            expect(result.tieredRules[1].discount).toBe(5);
        });

        it('should sort rules with various min_qty combinations', async () => {
            const mockRules = [
               { rule_type: 'Tiered', min_qty: 10, discount: '10' },
               { rule_type: 'Tiered', min_qty: undefined, discount: '0' },
               { rule_type: 'Tiered', min_qty: 5, discount: '5' },
               { rule_type: 'Tiered', min_qty: 0, discount: '0.5' }
           ];
           mockPrisma.price_rules.findMany.mockResolvedValue(mockRules);

           const result = await getAllPriceRules();
           
           // Expected order: undefined(0), 0, 5, 10
           // Note: undefined(0) and 0 are equal, sort stability might vary but both are valid "first" items
           expect(result.tieredRules[2].min).toBe(5);
           expect(result.tieredRules[3].min).toBe(10);
       });
    });

    describe('savePriceRules', () => {
        it('should handle optional max_qty in tiered rules', async () => {
             const inputData = {
                tieredRules: [{ min: 1, discount: 5 }] // No max
            };
            
            await savePriceRules(inputData, '1', 'User');
            
            expect(mockPrisma.price_rules.createMany).toHaveBeenCalledWith({
                data: expect.arrayContaining([
                    expect.objectContaining({ rule_type: 'Tiered', min_qty: 1, max_qty: null })
                ])
            });
        });

        it('should delete existing rules and create new ones', async () => {
            const inputData = {
                agentRules: { Gold: 10 },
                tieredRules: [{ min: 1, max: 10, discount: 5 }],
                oneTimeRules: { firstYearMultiplier: 1, secondYearMaintenance: 0.2 }
            };

            await savePriceRules(inputData, '1', 'User');

            expect(mockPrisma.$transaction).toHaveBeenCalled();
            expect(mockPrisma.price_rules.deleteMany).toHaveBeenCalled();
            expect(mockPrisma.price_rules.createMany).toHaveBeenCalledWith({
                data: expect.arrayContaining([
                    expect.objectContaining({ rule_type: 'Agent', level_name: 'Gold', discount: 10 }),
                    expect.objectContaining({ rule_type: 'Tiered', min_qty: 1, max_qty: 10, discount: 5 }),
                    expect.objectContaining({ rule_type: 'OneTime', level_name: 'FirstYearMultiplier', discount: 1 }),
                    expect.objectContaining({ rule_type: 'OneTime', level_name: 'SecondYearMaintenance', discount: 0.2 })
                ])
            });
            expect(mockLogAction).toHaveBeenCalledWith('1', 'User', 'UPDATE', 'System', '0', 'Updated price configuration rules');
        });
    });
});
