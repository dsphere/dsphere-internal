import { jest } from '@jest/globals';
import {
  buildPlatformAiPricingSnapshot,
  calculatePlatformAiUsageCharge,
} from '../../../../modules/wallet/walletBilling.service.js';

jest.mock('../../../../utils/logger.js', () => ({
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn() }
}));

describe('walletBilling.service', () => {
  test('buildPlatformAiPricingSnapshot normalizes platform billing fields', () => {
    expect(
      buildPlatformAiPricingSnapshot({
        _source: 'platform',
        platformModelConfigId: 12,
        billingInputCreditsPer1mTokens: '125.5',
        billingOutputCreditsPer1mTokens: 300,
      })
    ).toEqual({
      model_source: 'platform',
      platform_model_config_id: 12,
      input_credits_per_1m_tokens: 125.5,
      output_credits_per_1m_tokens: 300,
    });
  });

  test('calculatePlatformAiUsageCharge rounds up charged credits from per-1m rates', () => {
    expect(
      calculatePlatformAiUsageCharge({
        promptTokens: 120000,
        completionTokens: 80000,
        pricingSnapshot: {
          input_credits_per_1m_tokens: 100,
          output_credits_per_1m_tokens: 250,
        },
      })
    ).toEqual(
      expect.objectContaining({
        promptTokens: 120000,
        completionTokens: 80000,
        totalTokens: 200000,
        chargedCredits: 32,
      })
    );
  });

  test('calculatePlatformAiUsageCharge returns zero when no rates are configured', () => {
    expect(
      calculatePlatformAiUsageCharge({
        promptTokens: 9000,
        completionTokens: 4000,
        pricingSnapshot: {
          input_credits_per_1m_tokens: 0,
          output_credits_per_1m_tokens: 0,
        },
      })
    ).toEqual(
      expect.objectContaining({
        chargedCredits: 0,
      })
    );
  });

  test('calculatePlatformAiUsageCharge applies markup multiplier and minimum charge', () => {
    const result = calculatePlatformAiUsageCharge({
      promptTokens: 1000,
      completionTokens: 0,
      pricingSnapshot: {
        input_credits_per_1m_tokens: 100,
        output_credits_per_1m_tokens: 0,
      },
      formulaConfig: {
        markup_multiplier: 1.5,
        minimum_charge_credits: 2,
        rounding_strategy: 'ceil',
      },
    });

    expect(result.baseRawCredits).toBeCloseTo(0.1, 6);
    expect(result.rawCredits).toBeCloseTo(0.15, 6);
    expect(result.chargedCredits).toBe(2);
  });

  test('handles null pricingSnapshot', () => {
    const result = calculatePlatformAiUsageCharge({
      promptTokens: 1000,
      completionTokens: 0,
      pricingSnapshot: null,
    });
    expect(result).toBeDefined();
  });

  test('handles missing pricingSnapshot fields', () => {
    const result = calculatePlatformAiUsageCharge({
      promptTokens: 1000,
      completionTokens: 500,
      pricingSnapshot: {},
    });
    expect(result.chargedCredits).toBe(0);
  });

  test('handles negative token counts', () => {
    const result = calculatePlatformAiUsageCharge({
      promptTokens: -100,
      completionTokens: -50,
      pricingSnapshot: {
        input_credits_per_1m_tokens: 100,
        output_credits_per_1m_tokens: 100,
      },
    });
    expect(result).toBeDefined();
  });

  test('calculatePlatformAiUsageCharge supports round rounding strategy', () => {
    expect(
      calculatePlatformAiUsageCharge({
        promptTokens: 0,
        completionTokens: 0,
        pricingSnapshot: {
          input_credits_per_1m_tokens: 0,
          output_credits_per_1m_tokens: 0,
        },
        formulaConfig: {
          markup_multiplier: 1,
          minimum_charge_credits: 0,
          rounding_strategy: 'round',
        },
      })
    ).toEqual(
      expect.objectContaining({
        chargedCredits: 0,
      })
    );

    expect(
      calculatePlatformAiUsageCharge({
        promptTokens: 2500,
        completionTokens: 0,
        pricingSnapshot: {
          input_credits_per_1m_tokens: 1000,
          output_credits_per_1m_tokens: 0,
        },
        formulaConfig: {
          markup_multiplier: 1,
          minimum_charge_credits: 0,
          rounding_strategy: 'round',
        },
      }).chargedCredits
    ).toBe(3);
  });

  test('calculatePlatformAiUsageCharge supports floor rounding strategy', () => {
    expect(
      calculatePlatformAiUsageCharge({
        promptTokens: 2900,
        completionTokens: 0,
        pricingSnapshot: {
          input_credits_per_1m_tokens: 1000,
          output_credits_per_1m_tokens: 0,
        },
        formulaConfig: {
          markup_multiplier: 1,
          minimum_charge_credits: 0,
          rounding_strategy: 'floor',
        },
      }).chargedCredits
    ).toBe(2);
  });
});
