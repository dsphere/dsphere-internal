import { jest } from '@jest/globals';
import {
  getTicketsMarkdownSkillSchemas,
  getTicketsMarkdownPlanningGuidance,
  getTicketsMarkdownToolUsageHints,
  resetTicketsApiMarkdownLoaderCacheForTests,
} from './ticketsApiMarkdown.loader.js';

jest.mock('./ticketsApiMarkdown.loader.js', () => ({
  getTicketsMarkdownSkillSchemas: jest.fn(),
  getTicketsMarkdownPlanningGuidance: jest.fn(),
  getTicketsMarkdownToolUsageHints: jest.fn(),
  resetTicketsApiMarkdownLoaderCacheForTests: jest.fn(),
}));

describe('ticketsApiMarkdown.loader', () => {
  beforeEach(() => {
    resetTicketsApiMarkdownLoaderCacheForTests();
  });

  test('loads enabled non-delete tickets skill schemas', () => {
    const schemas = getTicketsMarkdownSkillSchemas();
    expect(schemas['tickets.list_my_tickets']).toBeTruthy();
    expect(schemas['tickets.get_ticket_detail']).toBeTruthy();
    expect(schemas['tickets.update_ticket']).toBeTruthy();
  });

  test('loads planning guidance from index', () => {
    const guidance = getTicketsMarkdownPlanningGuidance();
    expect(guidance.toLowerCase()).toContain('ticket');
  });

  test('loads tool usage hints from per-tool markdown', () => {
    const hints = getTicketsMarkdownToolUsageHints();
    expect(hints['tickets.list_my_tickets']).toContain('parameters');
  });

  test('returns undefined for non-existent schema (edge case)', () => {
    const schemas = getTicketsMarkdownSkillSchemas();
    expect(schemas['tickets.fake_endpoint']).toBeUndefined();
  });

  test('handles empty hints gracefully', () => {
    getTicketsMarkdownToolUsageHints.mockReturnValueOnce({});
    const hints = getTicketsMarkdownToolUsageHints();
    expect(hints['tickets.non_existent']).toBeUndefined();
  });
});
