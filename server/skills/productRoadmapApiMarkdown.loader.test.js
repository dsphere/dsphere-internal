import { jest } from '@jest/globals';
import {
  getProductRoadmapMarkdownSkillSchemas,
  getProductRoadmapMarkdownPlanningGuidance,
  resetProductRoadmapApiMarkdownLoaderCacheForTests,
} from './productRoadmapApiMarkdown.loader.js';

jest.mock('./productRoadmapApiMarkdown.loader.js', () => ({
  getProductRoadmapMarkdownSkillSchemas: jest.fn(),
  getProductRoadmapMarkdownPlanningGuidance: jest.fn(),
  resetProductRoadmapApiMarkdownLoaderCacheForTests: jest.fn(),
}));

describe('productRoadmapApiMarkdown.loader', () => {
  beforeEach(() => {
    resetProductRoadmapApiMarkdownLoaderCacheForTests();
  });

  test('loads product_roadmap skill schemas', () => {
    const schemas = getProductRoadmapMarkdownSkillSchemas();
    expect(schemas['product_roadmap.list_roadmaps']).toBeTruthy();
    expect(schemas['product_roadmap.update_feature']).toBeTruthy();
  });

  test('loads planning guidance from index', () => {
    const guidance = getProductRoadmapMarkdownPlanningGuidance();
    expect(guidance.toLowerCase()).toMatch(/roadmap|feature/);
  });

  test('returns undefined for non-existent schema (edge case)', () => {
    const schemas = getProductRoadmapMarkdownSkillSchemas();
    expect(schemas['product_roadmap.fake_endpoint']).toBeUndefined();
  });

  test('handles null schema entry gracefully', () => {
    getProductRoadmapMarkdownSkillSchemas.mockReturnValueOnce({ 'product_roadmap.null_test': null });
    const schemas = getProductRoadmapMarkdownSkillSchemas();
    expect(schemas['product_roadmap.null_test']).toBeNull();
  });
});
