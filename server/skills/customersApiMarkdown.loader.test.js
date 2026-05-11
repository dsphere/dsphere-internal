import { jest } from '@jest/globals';
import {
  getCustomersMarkdownSkillSchemas,
  getCustomersMarkdownPlanningGuidance,
  getCustomersMarkdownToolUsageHints,
  resetCustomersMarkdownLoaderCacheForTests,
} from './customersApiMarkdown.loader.js';

jest.mock('./customersApiMarkdown.loader.js', () => ({
  getCustomersMarkdownSkillSchemas: jest.fn(),
  getCustomersMarkdownPlanningGuidance: jest.fn(),
  getCustomersMarkdownToolUsageHints: jest.fn(),
  resetCustomersMarkdownLoaderCacheForTests: jest.fn(),
}));

describe('customersApiMarkdown.loader', () => {
  beforeEach(() => {
    resetCustomersMarkdownLoaderCacheForTests();
  });

  test('loads enabled non-delete customers skill schemas', () => {
    const schemas = getCustomersMarkdownSkillSchemas();
    expect(schemas['customers.list_customers']).toBeTruthy();
    expect(schemas['customers.get_customer']).toBeTruthy();
    expect(schemas['customers.create_customer']).toBeTruthy();
    expect(schemas['customers.update_customer']).toBeTruthy();
    expect(schemas['customers.list_follow_ups']).toBeTruthy();
    expect(schemas['customers.create_follow_up']).toBeTruthy();
    expect(schemas['customers.update_follow_up']).toBeTruthy();
    expect(schemas['customers.get_marketing_docs']).toBeTruthy();
    expect(schemas['customers.get_customer_deploy_logs']).toBeTruthy();
  });

  test('does not expose non-ai customers specs as tool schemas', () => {
    const schemas = getCustomersMarkdownSkillSchemas();
    expect(schemas['customers_api.create_marketing_doc_upload']).toBeUndefined();
  });

  test('loads planning guidance from index', () => {
    const guidance = getCustomersMarkdownPlanningGuidance();
    expect(guidance).toContain('resolve target customer');
    expect(guidance).toContain('Do not call any delete route');
  });

  test('loads tool usage hints from split markdown files', () => {
    const hints = getCustomersMarkdownToolUsageHints();
    expect(hints['customers.list_customers']).toContain('first step');
    expect(hints['customers.update_customer']).toContain('Lookup customer first');
  });
});
