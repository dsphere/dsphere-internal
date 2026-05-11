import { createApiMarkdownSkillSchemaLoader } from './apiMarkdownSkillSchema.factory.js';

const loader = createApiMarkdownSkillSchemaLoader({ specSubdir: 'rd_projects_api', namePrefix: 'rd_projects.' });

export function getRdProjectsMarkdownSkillSchemas() {
  return loader.getMarkdownSkillSchemas();
}

export function getRdProjectsMarkdownPlanningGuidance() {
  return loader.getMarkdownPlanningGuidance();
}

export function getRdProjectsMarkdownToolUsageHints() {
  return loader.getMarkdownToolUsageHints();
}

export function resetRdProjectsApiMarkdownLoaderCacheForTests() {
  loader.resetCacheForTests();
}
