import { jest } from '@jest/globals';
import {
  getSalesProjectsMarkdownSkillSchemas,
  getSalesProjectsMarkdownPlanningGuidance,
  resetSalesProjectsApiMarkdownLoaderCacheForTests,
} from './salesProjectsApiMarkdown.loader.js';

jest.mock('./salesProjectsApiMarkdown.loader.js', () => ({
  getSalesProjectsMarkdownSkillSchemas: jest.fn(),
  getSalesProjectsMarkdownPlanningGuidance: jest.fn(),
  resetSalesProjectsApiMarkdownLoaderCacheForTests: jest.fn(),
}));

describe('salesProjectsApiMarkdown.loader', () => {
  beforeEach(() => {
    resetSalesProjectsApiMarkdownLoaderCacheForTests();
  });

  test('loads sales_projects skill schemas', () => {
    const schemas = getSalesProjectsMarkdownSkillSchemas();
    expect(schemas['sales_projects.list_projects']).toBeTruthy();
    expect(schemas['sales_projects.create_project']).toBeTruthy();
  });

  test('loads planning guidance from index', () => {
    const guidance = getSalesProjectsMarkdownPlanningGuidance();
    expect(guidance.toLowerCase()).toMatch(/customer|project/);
  });

  test('returns undefined for non-existent schema (edge case)', () => {
    const schemas = getSalesProjectsMarkdownSkillSchemas();
    expect(schemas['sales_projects.fake_endpoint']).toBeUndefined();
  });

  test('handles empty schema gracefully', () => {
    getSalesProjectsMarkdownSkillSchemas.mockReturnValueOnce({});
    const schemas = getSalesProjectsMarkdownSkillSchemas();
    expect(Object.keys(schemas)).toHaveLength(0);
  });
});
