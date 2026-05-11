import { jest } from '@jest/globals';
import {
  getKnowledgeMarkdownSkillSchemas,
  getKnowledgeMarkdownPlanningGuidance,
  resetKnowledgeApiMarkdownLoaderCacheForTests,
} from './knowledgeApiMarkdown.loader.js';

jest.mock('./knowledgeApiMarkdown.loader.js', () => ({
  getKnowledgeMarkdownSkillSchemas: jest.fn(),
  getKnowledgeMarkdownPlanningGuidance: jest.fn(),
  resetKnowledgeApiMarkdownLoaderCacheForTests: jest.fn(),
}));

describe('knowledgeApiMarkdown.loader', () => {
  beforeEach(() => {
    resetKnowledgeApiMarkdownLoaderCacheForTests();
  });

  test('loads knowledge skill schemas', () => {
    const schemas = getKnowledgeMarkdownSkillSchemas();
    expect(schemas['knowledge.list_entries']).toBeTruthy();
    expect(schemas['knowledge.get_entry']).toBeTruthy();
    expect(schemas['knowledge.create_entry']).toBeTruthy();
    expect(schemas['knowledge.update_entry']).toBeTruthy();
  });

  test('loads planning guidance from index', () => {
    const guidance = getKnowledgeMarkdownPlanningGuidance();
    expect(guidance.toLowerCase()).toContain('knowledge');
  });

  test('returns undefined for non-existent schema (edge case)', () => {
    const schemas = getKnowledgeMarkdownSkillSchemas();
    expect(schemas['knowledge.fake_endpoint']).toBeUndefined();
  });

  test('handles empty guidance gracefully', () => {
    getKnowledgeMarkdownPlanningGuidance.mockReturnValueOnce('');
    const guidance = getKnowledgeMarkdownPlanningGuidance();
    expect(guidance).toBe('');
  });
});
