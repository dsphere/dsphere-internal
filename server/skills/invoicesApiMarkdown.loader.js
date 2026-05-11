import { createApiMarkdownSkillSchemaLoader } from './apiMarkdownSkillSchema.factory.js';

const loader = createApiMarkdownSkillSchemaLoader({
  specSubdir: 'invoices_api',
  namePrefix: 'invoices.',
});

export function getInvoicesMarkdownSkillSchemas() {
  return loader.getMarkdownSkillSchemas();
}

export function getInvoicesMarkdownPlanningGuidance() {
  return loader.getMarkdownPlanningGuidance();
}

export function getInvoicesMarkdownToolUsageHints() {
  return loader.getMarkdownToolUsageHints();
}

export function resetInvoicesMarkdownLoaderCacheForTests() {
  loader.resetCacheForTests();
}
