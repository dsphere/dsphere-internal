import { createApiMarkdownSkillSchemaLoader } from './apiMarkdownSkillSchema.factory.js';

const loader = createApiMarkdownSkillSchemaLoader({ specSubdir: 'sales_projects_api', namePrefix: 'sales_projects.' });

export function getSalesProjectsMarkdownSkillSchemas() {
  return loader.getMarkdownSkillSchemas();
}

export function getSalesProjectsMarkdownPlanningGuidance() {
  return loader.getMarkdownPlanningGuidance();
}

export function getSalesProjectsMarkdownToolUsageHints() {
  return loader.getMarkdownToolUsageHints();
}

export function resetSalesProjectsApiMarkdownLoaderCacheForTests() {
  loader.resetCacheForTests();
}
