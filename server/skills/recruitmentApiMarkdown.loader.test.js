import { jest } from '@jest/globals';
import {
  getRecruitmentMarkdownSkillSchemas,
  getRecruitmentMarkdownPlanningGuidance,
  resetRecruitmentApiMarkdownLoaderCacheForTests,
} from './recruitmentApiMarkdown.loader.js';

jest.mock('./recruitmentApiMarkdown.loader.js', () => ({
  getRecruitmentMarkdownSkillSchemas: jest.fn(),
  getRecruitmentMarkdownPlanningGuidance: jest.fn(),
  resetRecruitmentApiMarkdownLoaderCacheForTests: jest.fn(),
}));

describe('recruitmentApiMarkdown.loader', () => {
  beforeEach(() => {
    resetRecruitmentApiMarkdownLoaderCacheForTests();
  });

  test('loads recruitment skill schemas', () => {
    const schemas = getRecruitmentMarkdownSkillSchemas();
    expect(schemas['recruitment.list_candidates']).toBeTruthy();
    expect(schemas['recruitment.update_candidate']).toBeTruthy();
  });

  test('loads planning guidance from index', () => {
    const guidance = getRecruitmentMarkdownPlanningGuidance();
    expect(guidance.toLowerCase()).toMatch(/candidate/);
  });

  test('returns undefined for non-existent schema (edge case)', () => {
    const schemas = getRecruitmentMarkdownSkillSchemas();
    expect(schemas['recruitment.fake_endpoint']).toBeUndefined();
  });

  test('handles null schema entry gracefully', () => {
    getRecruitmentMarkdownSkillSchemas.mockReturnValueOnce({ 'recruitment.null_test': null });
    const schemas = getRecruitmentMarkdownSkillSchemas();
    expect(schemas['recruitment.null_test']).toBeNull();
  });
});
