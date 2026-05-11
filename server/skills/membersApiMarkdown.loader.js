import { createApiMarkdownSkillSchemaLoader } from './apiMarkdownSkillSchema.factory.js';

const loader = createApiMarkdownSkillSchemaLoader({ specSubdir: 'members_api', namePrefix: 'members.' });

export function getMembersMarkdownSkillSchemas() {
  return loader.getMarkdownSkillSchemas();
}

export function getMembersMarkdownPlanningGuidance() {
  return loader.getMarkdownPlanningGuidance();
}

export function getMembersMarkdownToolUsageHints() {
  return loader.getMarkdownToolUsageHints();
}

export function resetMembersApiMarkdownLoaderCacheForTests() {
  loader.resetCacheForTests();
}
