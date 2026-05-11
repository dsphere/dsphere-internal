
import { ProductFeature } from '../types';

export interface TieredRule {
  min: number;
  max: number | null;
  discount: number;
}

export const getAgentMultiplier = (level: string | undefined, agentRules: Record<string, number>): number => {
    // Default multiplier is 1 (no discount)
    if (!level || !agentRules[level]) return 1;
    
    // Calculate multiplier from discount percentage
    const discount = agentRules[level];
    return (100 - discount) / 100;
};

// Deprecated for Total Calculation, but kept for compatibility/utility
export const getVolumeMultiplier = (quantity: number, tieredRules: TieredRule[]): number => {
    if (!tieredRules || tieredRules.length === 0) return 1;
    
    // Find matching rule
    const rule = tieredRules.find(r => 
        quantity >= r.min && (r.max === null || quantity <= r.max)
    );

    if (rule) {
        return (100 - rule.discount) / 100;
    }
    return 1;
};

export const calculateBasePrice = (
    feature: ProductFeature, 
    recipient: 'Customer' | 'Agent', 
    agentLevel: string | undefined,
    agentRules: Record<string, number>
): number => {
    let price = Number(feature.priceDsphere) || 0;

    if (recipient === 'Agent') {
        // Apply Agent Discount
        price *= getAgentMultiplier(agentLevel, agentRules);
    }

    // Strict rounding to 2 decimal places using Epsilon
    return Math.round((price + Number.EPSILON) * 100) / 100;
};

export const getSteppedPriceBreakdown = (
    basePrice: number,
    quantity: number,
    tieredRules: TieredRule[]
): { count: number; unitPrice: number; discount: number; tierRange: string }[] => {
    if (quantity <= 0) return [];
    
    // Ensure rules are sorted
    const sortedRules = [...tieredRules].sort((a, b) => a.min - b.min);
    const breakdown: { count: number; unitPrice: number; discount: number; tierRange: string }[] = [];
    
    let currentQtyPointer = 1;
    
    // Iterate through rules to fill quantity buckets
    for (const rule of sortedRules) {
        if (currentQtyPointer > quantity) break;
        
        const ruleMin = rule.min;
        const ruleMax = rule.max === null ? Infinity : rule.max;
        
        // 1. Handle Gaps (Items before this rule starts)
        // If current pointer < ruleMin, those items get Base Price (0% discount)
        if (currentQtyPointer < ruleMin) {
            const gapEnd = Math.min(quantity, ruleMin - 1);
            const gapCount = gapEnd - currentQtyPointer + 1;
            
            if (gapCount > 0) {
                breakdown.push({
                    count: gapCount,
                    unitPrice: basePrice,
                    discount: 0,
                    tierRange: `${currentQtyPointer}-${gapEnd}`
                });
                currentQtyPointer += gapCount;
            }
        }
        
        if (currentQtyPointer > quantity) break;

        // 2. Handle Overlap with Current Rule
        // Intersection of [currentQtyPointer, quantity] AND [ruleMin, ruleMax]
        // Since we handled gaps, currentQtyPointer >= ruleMin.
        const overlapStart = currentQtyPointer;
        const overlapEnd = Math.min(quantity, ruleMax);
        
        if (overlapStart <= overlapEnd) {
            const count = overlapEnd - overlapStart + 1;
            const multiplier = (rule.discount) / 100;
            // Round unit price for this tier segment
            const price = Math.round((basePrice * multiplier + Number.EPSILON) * 100) / 100;
            
            breakdown.push({
                count,
                unitPrice: price,
                discount: rule.discount,
                tierRange: `${rule.min}-${rule.max || '+'}`
            });
            currentQtyPointer += count;
        }
    }
    
    // 3. Handle Remaining (Items exceeding all rules) -> Base Price
    if (currentQtyPointer <= quantity) {
        const count = quantity - currentQtyPointer + 1;
        breakdown.push({
            count,
            unitPrice: basePrice,
            discount: 0,
            tierRange: `${currentQtyPointer}+`
        });
    }
    
    return breakdown;
};

export const calculateLineItemTotal = (
    basePrice: number,
    quantity: number,
    tieredRules: TieredRule[]
): number => {
    // Use stepped logic
    const breakdown = getSteppedPriceBreakdown(basePrice, quantity, tieredRules);
    
    // Sum up (Count * RoundedUnitPrice)
    const totalAmount = breakdown.reduce((sum, item) => sum + (item.count * item.unitPrice), 0);
    
    // Final Rounding
    return Math.round((totalAmount + Number.EPSILON) * 100) / 100;
};
