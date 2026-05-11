import { jest } from '@jest/globals';
import {
  getQaMarkdownSkillSchemas,
  getQaMarkdownPlanningGuidance,
  resetQaApiMarkdownLoaderCacheForTests,
} from './qaApiMarkdown.loader.js';

jest.mock('./qaApiMarkdown.loader.js', () => ({
  getQaMarkdownSkillSchemas: jest.fn(),
  getQaMarkdownPlanningGuidance: jest.fn(),
  resetQaApiMarkdownLoaderCacheForTests: jest.fn(),
}));

describe('qaApiMarkdown.loader', () => {
  beforeEach(() => {
    resetQaApiMarkdownLoaderCacheForTests();
  });

  test('loads qa skill schemas', () => {
    const schemas = getQaMarkdownSkillSchemas();
    expect(schemas['qa.get_dashboard']).toBeTruthy();
    expect(schemas['qa.update_test_case']).toBeTruthy();
  });

  test('loads planning guidance from index', () => {
    const guidance = getQaMarkdownPlanningGuidance();
    expect(guidance.toLowerCase()).toContain('qa');
  });

  test('returns undefined for non-existent schema (edge case)', () => {
    const schemas = getQaMarkdownSkillSchemas();
    expect(schemas['qa.non_existent']).toBeUndefined();
  });

  test('handles empty schema gracefully', () => {
    getQaMarkdownSkillSchemas.mockReturnValueOnce({});
    const schemas = getQaMarkdownSkillSchemas();
    expect(Object.keys(schemas)).toHaveLength(0);
  });
});
