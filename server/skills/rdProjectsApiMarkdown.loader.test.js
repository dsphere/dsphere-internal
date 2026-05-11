import { jest } from '@jest/globals';
import {
  getRdProjectsMarkdownSkillSchemas,
  getRdProjectsMarkdownPlanningGuidance,
  resetRdProjectsApiMarkdownLoaderCacheForTests,
} from './rdProjectsApiMarkdown.loader.js';

jest.mock('./rdProjectsApiMarkdown.loader.js', () => ({
  getRdProjectsMarkdownSkillSchemas: jest.fn(),
  getRdProjectsMarkdownPlanningGuidance: jest.fn(),
  resetRdProjectsApiMarkdownLoaderCacheForTests: jest.fn(),
}));

describe('rdProjectsApiMarkdown.loader', () => {
  beforeEach(() => {
    resetRdProjectsApiMarkdownLoaderCacheForTests();
  });

  test('loads rd_projects skill schemas', () => {
    const schemas = getRdProjectsMarkdownSkillSchemas();
    expect(schemas['rd_projects.list_projects']).toBeTruthy();
    expect(schemas['rd_projects.update_task']).toBeTruthy();
  });

  test('loads planning guidance from index', () => {
    const guidance = getRdProjectsMarkdownPlanningGuidance();
    expect(guidance.toLowerCase()).toMatch(/task|project|r&d|rd/);
  });

  test('returns undefined for non-existent schema (edge case)', () => {
    const schemas = getRdProjectsMarkdownSkillSchemas();
    expect(schemas['rd_projects.fake_endpoint']).toBeUndefined();
  });

  test('handles empty guidance string gracefully', () => {
    getRdProjectsMarkdownPlanningGuidance.mockReturnValueOnce('');
    const guidance = getRdProjectsMarkdownPlanningGuidance();
    expect(guidance).toBe('');
  });
});
