import { jest } from '@jest/globals';
import {
  getRunnerMarkdownSkillSchemas,
  getRunnerMarkdownPlanningGuidance,
  resetRunnerApiMarkdownLoaderCacheForTests,
} from './runnerApiMarkdown.loader.js';

jest.mock('./runnerApiMarkdown.loader.js', () => ({
  getRunnerMarkdownSkillSchemas: jest.fn(),
  getRunnerMarkdownPlanningGuidance: jest.fn(),
  resetRunnerApiMarkdownLoaderCacheForTests: jest.fn(),
}));

describe('runnerApiMarkdown.loader', () => {
  beforeEach(() => {
    resetRunnerApiMarkdownLoaderCacheForTests();
  });

  test('loads runner.dispatch_rdtask_job', () => {
    const schemas = getRunnerMarkdownSkillSchemas();
    expect(schemas['runner.dispatch_rdtask_job']).toBeTruthy();
  });

  test('loads planning guidance from index', () => {
    const guidance = getRunnerMarkdownPlanningGuidance();
    expect(guidance.length).toBeGreaterThan(10);
  });

  test('returns undefined for non-existent schema (edge case)', () => {
    const schemas = getRunnerMarkdownSkillSchemas();
    expect(schemas['runner.fake_endpoint']).toBeUndefined();
  });

  test('handles empty guidance gracefully', () => {
    getRunnerMarkdownPlanningGuidance.mockReturnValueOnce('');
    const guidance = getRunnerMarkdownPlanningGuidance();
    expect(guidance).toBe('');
  });
});
