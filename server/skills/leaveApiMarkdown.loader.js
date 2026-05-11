import { createApiMarkdownSkillSchemaLoader } from './apiMarkdownSkillSchema.factory.js';

const loader = createApiMarkdownSkillSchemaLoader({ specSubdir: 'leave_api', namePrefix: 'leave.' });

export function getLeaveMarkdownSkillSchemas() {
  return loader.getMarkdownSkillSchemas();
}

export function getLeaveMarkdownPlanningGuidance() {
  return loader.getMarkdownPlanningGuidance();
}

export function getLeaveMarkdownToolUsageHints() {
  return loader.getMarkdownToolUsageHints();
}

export function resetLeaveApiMarkdownLoaderCacheForTests() {
  loader.resetCacheForTests();
}
