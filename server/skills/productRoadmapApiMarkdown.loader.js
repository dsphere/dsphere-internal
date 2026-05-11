import { createApiMarkdownSkillSchemaLoader } from './apiMarkdownSkillSchema.factory.js';

const loader = createApiMarkdownSkillSchemaLoader({ specSubdir: 'product_roadmap_api', namePrefix: 'product_roadmap.' });

export function getProductRoadmapMarkdownSkillSchemas() {
  return loader.getMarkdownSkillSchemas();
}

export function getProductRoadmapMarkdownPlanningGuidance() {
  return loader.getMarkdownPlanningGuidance();
}

export function getProductRoadmapMarkdownToolUsageHints() {
  return loader.getMarkdownToolUsageHints();
}

export function resetProductRoadmapApiMarkdownLoaderCacheForTests() {
  loader.resetCacheForTests();
}
