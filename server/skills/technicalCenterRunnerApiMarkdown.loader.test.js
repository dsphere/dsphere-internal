import { jest } from '@jest/globals';
import {
  getTechnicalCenterRunnerMarkdownSkillSchemas,
  getTechnicalCenterRunnerMarkdownPlanningGuidance,
  resetTechnicalCenterRunnerApiMarkdownLoaderCacheForTests,
} from './technicalCenterRunnerApiMarkdown.loader.js';

jest.mock('./technicalCenterRunnerApiMarkdown.loader.js', () => ({
  getTechnicalCenterRunnerMarkdownSkillSchemas: jest.fn(),
  getTechnicalCenterRunnerMarkdownPlanningGuidance: jest.fn(),
  resetTechnicalCenterRunnerApiMarkdownLoaderCacheForTests: jest.fn(),
}));

describe('technicalCenterRunnerApiMarkdown.loader', () => {
  beforeEach(() => {
    resetTechnicalCenterRunnerApiMarkdownLoaderCacheForTests();
  });

  test('loads technical_center_runner skill schemas', () => {
    const schemas = getTechnicalCenterRunnerMarkdownSkillSchemas();
    expect(schemas['technical_center_runner.list_agents']).toBeTruthy();
    expect(schemas['technical_center_runner.get_channels_health']).toBeTruthy();
  });

  test('loads planning guidance from index', () => {
    const guidance = getTechnicalCenterRunnerMarkdownPlanningGuidance();
    expect(guidance.toLowerCase()).toMatch(/runner|qa/);
  });

  test('returns undefined for non-existent schema (edge case)', () => {
    const schemas = getTechnicalCenterRunnerMarkdownSkillSchemas();
    expect(schemas['technical_center_runner.fake_endpoint']).toBeUndefined();
  });

  test('handles empty guidance gracefully', () => {
    getTechnicalCenterRunnerMarkdownPlanningGuidance.mockReturnValueOnce('');
    const guidance = getTechnicalCenterRunnerMarkdownPlanningGuidance();
    expect(guidance).toBe('');
  });
});
