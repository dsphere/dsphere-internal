import {
  getEmailMarkdownSkillSchemas,
  getEmailMarkdownPlanningGuidance,
  getEmailMarkdownToolUsageHints,
  resetEmailApiMarkdownLoaderCacheForTests,
} from './emailApiMarkdown.loader.js';

describe('emailApiMarkdown.loader', () => {
  beforeEach(() => {
    resetEmailApiMarkdownLoaderCacheForTests();
  });

  test('loads enabled non-delete email skill schemas', () => {
    const schemas = getEmailMarkdownSkillSchemas();
    expect(schemas['email.search_mailbox_content']).toBeTruthy();
    expect(schemas['email.compose_mail_draft']).toBeTruthy();
    expect(schemas['email.create_email_profile']).toBeTruthy();
    expect(schemas['email.delete_mailbox_email']).toBeTruthy();
    expect(schemas['email.delete_mailbox_emails_by_sender']).toBeTruthy();
  });

  test('loads planning guidance from index', () => {
    const guidance = getEmailMarkdownPlanningGuidance();
    expect(guidance.toLowerCase()).toContain('compose');
  });

  test('loads tool usage hints from per-tool markdown', () => {
    const hints = getEmailMarkdownToolUsageHints();
    expect(String(hints['email.search_mailbox_content'] || '').toLowerCase()).toContain('query');
  });
});
