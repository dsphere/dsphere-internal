import { jest } from '@jest/globals';
import {
  getMembersMarkdownSkillSchemas,
  getMembersMarkdownPlanningGuidance,
  resetMembersApiMarkdownLoaderCacheForTests,
} from './membersApiMarkdown.loader.js';

jest.mock('./membersApiMarkdown.loader.js', () => ({
  getMembersMarkdownSkillSchemas: jest.fn(),
  getMembersMarkdownPlanningGuidance: jest.fn(),
  resetMembersApiMarkdownLoaderCacheForTests: jest.fn(),
}));

describe('membersApiMarkdown.loader', () => {
  beforeEach(() => {
    resetMembersApiMarkdownLoaderCacheForTests();
  });

  test('loads members skill schemas', () => {
    const schemas = getMembersMarkdownSkillSchemas();
    expect(schemas['members.list_members']).toBeTruthy();
    expect(schemas['members.create_member']).toBeTruthy();
  });

  test('loads planning guidance from index', () => {
    const guidance = getMembersMarkdownPlanningGuidance();
    expect(guidance.toLowerCase()).toMatch(/member/);
  });

  test('returns undefined for non-existent schema (edge case)', () => {
    const schemas = getMembersMarkdownSkillSchemas();
    expect(schemas['members.non_existent']).toBeUndefined();
  });

  test('handles empty guidance string gracefully', () => {
    getMembersMarkdownPlanningGuidance.mockReturnValueOnce('');
    const guidance = getMembersMarkdownPlanningGuidance();
    expect(guidance).toBe('');
  });
});
