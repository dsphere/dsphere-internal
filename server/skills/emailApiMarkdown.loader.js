import { createApiMarkdownSkillSchemaLoader } from './apiMarkdownSkillSchema.factory.js';

const loader = createApiMarkdownSkillSchemaLoader({ specSubdir: 'email_api', namePrefix: 'email.' });

export function getEmailMarkdownSkillSchemas() {
  return loader.getMarkdownSkillSchemas();
}

export function getEmailMarkdownPlanningGuidance() {
  return loader.getMarkdownPlanningGuidance();
}

export function getEmailMarkdownToolUsageHints() {
  return loader.getMarkdownToolUsageHints();
}

export function resetEmailApiMarkdownLoaderCacheForTests() {
  loader.resetCacheForTests();
}
