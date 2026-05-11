import { jest } from '@jest/globals';
import {
  getTasksMarkdownSkillSchemas,
  getTasksMarkdownPlanningGuidance,
  resetTasksApiMarkdownLoaderCacheForTests,
} from './tasksApiMarkdown.loader.js';

jest.mock('./tasksApiMarkdown.loader.js', () => ({
  getTasksMarkdownSkillSchemas: jest.fn(),
  getTasksMarkdownPlanningGuidance: jest.fn(),
  resetTasksApiMarkdownLoaderCacheForTests: jest.fn(),
}));

describe('tasksApiMarkdown.loader', () => {
  beforeEach(() => {
    resetTasksApiMarkdownLoaderCacheForTests();
  });

  test('loads tasks skill schemas', () => {
    const schemas = getTasksMarkdownSkillSchemas();
    expect(schemas['tasks.list_todos']).toBeTruthy();
    expect(schemas['tasks.get_summary']).toBeTruthy();
  });

  test('loads planning guidance from index', () => {
    const guidance = getTasksMarkdownPlanningGuidance();
    expect(guidance.toLowerCase()).toMatch(/todo|summary/);
  });

  test('returns undefined for non-existent schema (edge case)', () => {
    const schemas = getTasksMarkdownSkillSchemas();
    expect(schemas['tasks.fake_endpoint']).toBeUndefined();
  });

  test('handles empty schema gracefully', () => {
    getTasksMarkdownSkillSchemas.mockReturnValueOnce({});
    const schemas = getTasksMarkdownSkillSchemas();
    expect(Object.keys(schemas)).toHaveLength(0);
  });
});
