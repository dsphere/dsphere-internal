import { describe, expect, test } from '@jest/globals';
import {
  parseConditionOrder,
  validateEvaluateChoices,
} from '../../modules/capacity_assessment/capacityAssessment.choicesValidation.js';

describe('capacityAssessment.choicesValidation', () => {
  test('parseConditionOrder handles strings and objects', () => {
    expect(parseConditionOrder(['a', { code: 'b' }, ''])).toEqual(['a', 'b']);
    expect(parseConditionOrder(null)).toEqual([]);
  });

  test('validateEvaluateChoices passes when order empty', () => {
    expect(() =>
      validateEvaluateChoices({ conditionOrderCodes: [], choices: {}, branches: [] }),
    ).not.toThrow();
  });

  test('CAP_CHOICES_INCOMPLETE when required missing', () => {
    try {
      validateEvaluateChoices({
        conditionOrderCodes: ['mid'],
        choices: {},
        branches: [
          {
            code: 'mid',
            is_required: true,
            options: [{ key: 'x', label: 'X' }],
          },
        ],
      });
      expect(true).toBe(false);
    } catch (e) {
      expect(e.code).toBe('CAP_CHOICES_INCOMPLETE');
      expect(e.missing).toEqual(['mid']);
    }
  });

  test('CAP_CHOICES_UNKNOWN_KEY', () => {
    try {
      validateEvaluateChoices({
        conditionOrderCodes: ['mid'],
        choices: { mid: 'x', extra: 'y' },
        branches: [{ code: 'mid', is_required: true, options: [{ key: 'x', label: 'X' }] }],
      });
      expect(true).toBe(false);
    } catch (e) {
      expect(e.code).toBe('CAP_CHOICES_UNKNOWN_KEY');
    }
  });

  test('CAP_CHOICE_INVALID for bad option key', () => {
    try {
      validateEvaluateChoices({
        conditionOrderCodes: ['mid'],
        choices: { mid: 'bad' },
        branches: [{ code: 'mid', is_required: true, options: [{ key: 'x', label: 'X' }] }],
      });
      expect(true).toBe(false);
    } catch (e) {
      expect(e.code).toBe('CAP_CHOICE_INVALID');
    }
  });

  test('CAP_CONDITION_BRANCH_INVALID when branch missing in DB set', () => {
    try {
      validateEvaluateChoices({
        conditionOrderCodes: ['mid'],
        choices: { mid: 'x' },
        branches: [],
      });
      expect(true).toBe(false);
    } catch (e) {
      expect(e.code).toBe('CAP_CONDITION_BRANCH_INVALID');
    }
  });

  test('handles empty branches array', () => {
    expect(() =>
      validateEvaluateChoices({
        conditionOrderCodes: [],
        choices: {},
        branches: [],
      }),
    ).not.toThrow();
  });

  test('handles undefined choices gracefully', () => {
    expect(() =>
      validateEvaluateChoices({
        conditionOrderCodes: [],
        choices: undefined,
        branches: [],
      }),
    ).not.toThrow();
  });

  test('handles null in conditionOrderCodes', () => {
    expect(parseConditionOrder(null)).toEqual([]);
    expect(parseConditionOrder(['a', null, 'b'])).toEqual(['a', 'b']);
  });
});
