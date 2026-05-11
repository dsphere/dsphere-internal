import { createApiMarkdownSkillSchemaLoader } from './apiMarkdownSkillSchema.factory.js';

const loader = createApiMarkdownSkillSchemaLoader({ specSubdir: 'recruitment_api', namePrefix: 'recruitment.' });

export function getRecruitmentMarkdownSkillSchemas() {
  return loader.getMarkdownSkillSchemas();
}

export function getRecruitmentMarkdownPlanningGuidance() {
  return loader.getMarkdownPlanningGuidance();
}

export function getRecruitmentMarkdownToolUsageHints() {
  return loader.getMarkdownToolUsageHints();
}

export function resetRecruitmentApiMarkdownLoaderCacheForTests() {
  loader.resetCacheForTests();
}
