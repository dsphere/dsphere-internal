import { describe, it, expect } from '@jest/globals';
import {
  buildReplayAssertionOverridesForStep,
  buildReplayRouteStepOverridesForStep,
  mergeReplayAssertions,
  normalizeStepWorkflowAssertionBundle,
  normalizeStepWorkflowAssertionOverridesByStep,
  normalizeStepWorkflowRouteStepOverrides
} from './workflowUtils';

describe('workflowUtils assertion helpers', () => {
  it('normalizes assertion bundle and strips invalid entries', () => {
    const normalized = normalizeStepWorkflowAssertionBundle({
      assertionsVersion: 1,
      assertions: [
        { id: 'url-target', type: 'url', operator: 'includes', expected: '/customers' },
        { id: '', type: 'url', expected: '/invalid' }
      ]
    });
    expect(normalized?.assertionsVersion).toBe(1);
    expect(normalized?.assertions).toHaveLength(1);
    expect(normalized?.assertions[0].id).toBe('url-target');
  });

  it('normalizes database assertion fields', () => {
    const normalized = normalizeStepWorkflowAssertionBundle({
      assertionsVersion: 1,
      assertions: [
        {
          id: 'db-check',
          type: 'database',
          dbType: 'mysql',
          databaseLink: 'mysql://db.internal:3306/product_db',
          dbCredentialRef: 'qa/mysql/product-db',
          query: 'SELECT COUNT(*) AS count FROM customers',
          resultMode: 'scalar',
          resultPath: 'count',
          operator: 'gte',
          expected: 1
        }
      ]
    });
    expect(normalized?.assertions).toHaveLength(1);
    expect(normalized?.assertions[0].type).toBe('database');
    expect(normalized?.assertions[0].dbType).toBe('mysql');
    expect(normalized?.assertions[0].resultMode).toBe('scalar');
  });

  it('merges recording defaults with step overrides by rule id', () => {
    const merged = mergeReplayAssertions(
      {
        assertionsVersion: 1,
        assertions: [
          { id: 'url-target', type: 'url', operator: 'includes', expected: '/customers' },
          { id: 'title-target', type: 'title', operator: 'equals', expected: 'Customers' }
        ]
      },
      {
        assertionsVersion: 1,
        assertions: [
          { id: 'url-target', type: 'url', operator: 'includes', expected: '/customers/list' }
        ]
      }
    );

    expect(merged?.assertionsVersion).toBe(1);
    expect(merged?.assertions).toHaveLength(2);
    expect(merged?.assertions.find((rule) => rule.id === 'url-target')?.expected).toBe('/customers/list');
    expect(merged?.assertions.find((rule) => rule.id === 'title-target')?.expected).toBe('Customers');
  });

  it('normalizes step-level assertion overrides and filters invalid entries', () => {
    const normalized = normalizeStepWorkflowAssertionOverridesByStep([
      {
        recordingId: 'rec-1',
        stepOrder: 2,
        assertions: {
          assertionsVersion: 1,
          assertions: [{ id: 'dom-check', type: 'domText', operator: 'includes', expected: 'Saved' }]
        }
      },
      { recordingId: '', assertions: { assertionsVersion: 1, assertions: [] } }
    ]);
    expect(normalized).toHaveLength(1);
    expect(normalized[0].recordingId).toBe('rec-1');
    expect(normalized[0].stepOrder).toBe(2);
  });

  it('builds replay assertions from global and per-step overrides', () => {
    const merged = buildReplayAssertionOverridesForStep(
      {
        workflowAssertionOverrides: {
          assertionsVersion: 1,
          assertions: [{ id: 'url-target', type: 'url', operator: 'includes', expected: '/customers' }]
        },
        workflowAssertionOverridesByStep: [
          {
            recordingId: 'rec-1',
            stepOrder: 1,
            assertions: {
              assertionsVersion: 1,
              assertions: [{ id: 'title-target', type: 'title', operator: 'includes', expected: 'Customers' }]
            }
          }
        ]
      },
      'rec-1'
    );
    expect(merged?.assertions).toHaveLength(2);
    expect(merged?.assertions.find((rule) => rule.id === 'title-target')?.expected).toBe('Customers');
  });

  it('normalizes route-step overrides and keeps valid rows', () => {
    const normalized = normalizeStepWorkflowRouteStepOverrides([
      { recordingId: 'rec-1', stepOrder: 2, description: 'Type name' },
      { recordingId: 'rec-1', stepOrder: 3, deleted: true },
      { recordingId: '', stepOrder: 1, description: 'invalid' }
    ]);
    expect(normalized).toHaveLength(2);
    expect(normalized[0].description).toBe('Type name');
    expect(normalized[1].deleted).toBe(true);
  });

  it('builds replay route-step overrides for active recording', () => {
    const overrides = buildReplayRouteStepOverridesForStep(
      {
        workflowRouteStepOverrides: [
          { recordingId: 'rec-1', stepOrder: 2, description: 'Type company name' },
          { recordingId: 'rec-2', stepOrder: 4, deleted: true }
        ]
      },
      'rec-1'
    );
    expect(overrides).toEqual([
      { stepOrder: 2, description: 'Type company name' }
    ]);
  });
});
