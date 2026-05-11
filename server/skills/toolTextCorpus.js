/**
 * Tool Text Corpus — builds searchable text from all markdown skill specs.
 * Used by semantic tool selection to embed and match user queries to tools.
 */

import { getCustomersMarkdownToolUsageHints } from './customersApiMarkdown.loader.js';
import { getTicketsMarkdownToolUsageHints } from './ticketsApiMarkdown.loader.js';
import { getRdProjectsMarkdownToolUsageHints } from './rdProjectsApiMarkdown.loader.js';
import { getRunnerMarkdownToolUsageHints } from './runnerApiMarkdown.loader.js';
import { getSalesProjectsMarkdownToolUsageHints } from './salesProjectsApiMarkdown.loader.js';
import { getProductRoadmapMarkdownToolUsageHints } from './productRoadmapApiMarkdown.loader.js';
import { getQaMarkdownToolUsageHints } from './qaApiMarkdown.loader.js';
import { getRecruitmentMarkdownToolUsageHints } from './recruitmentApiMarkdown.loader.js';
import { getMembersMarkdownToolUsageHints } from './membersApiMarkdown.loader.js';
import { getTasksMarkdownToolUsageHints } from './tasksApiMarkdown.loader.js';
import { getTechnicalCenterRunnerMarkdownToolUsageHints } from './technicalCenterRunnerApiMarkdown.loader.js';
import { getKnowledgeMarkdownToolUsageHints } from './knowledgeApiMarkdown.loader.js';
import { getEmailMarkdownToolUsageHints } from './emailApiMarkdown.loader.js';
import { getLeaveMarkdownToolUsageHints } from './leaveApiMarkdown.loader.js';
import { getLlmGatewayMarkdownToolUsageHints } from './llmGatewayApiMarkdown.loader.js';
import { getExpenseReportsMarkdownToolUsageHints } from './expenseReportsApiMarkdown.loader.js';
import { getExpensesMarkdownToolUsageHints } from './expensesApiMarkdown.loader.js';
import { getInvoicesMarkdownToolUsageHints } from './invoicesApiMarkdown.loader.js';
import { getLoansWriteoffsMarkdownToolUsageHints } from './loansWriteoffsApiMarkdown.loader.js';
import { getCounterpartiesMarkdownToolUsageHints } from './counterpartiesApiMarkdown.loader.js';
import { getSkillToolDefinitions } from './skillToolDefinitions.js';

/**
 * @typedef {Object} ToolCorpusEntry
 * @property {string} name - Tool name (e.g., 'customers.list_customers')
 * @property {string} description - Tool description
 * @property {string} usageHint - Usage guidance from markdown
 * @property {string} searchText - Combined text for embedding
 * @property {string} module - Module prefix (e.g., 'customers')
 */

/**
 * Collect all usage hints from all loaders.
 * @returns {Record<string, string>}
 */
export function getAllUsageHints() {
  return {
    ...getCustomersMarkdownToolUsageHints(),
    ...getTicketsMarkdownToolUsageHints(),
    ...getRdProjectsMarkdownToolUsageHints(),
    ...getRunnerMarkdownToolUsageHints(),
    ...getSalesProjectsMarkdownToolUsageHints(),
    ...getProductRoadmapMarkdownToolUsageHints(),
    ...getQaMarkdownToolUsageHints(),
    ...getRecruitmentMarkdownToolUsageHints(),
    ...getMembersMarkdownToolUsageHints(),
    ...getTasksMarkdownToolUsageHints(),
    ...getTechnicalCenterRunnerMarkdownToolUsageHints(),
    ...getKnowledgeMarkdownToolUsageHints(),
    ...getEmailMarkdownToolUsageHints(),
    ...getLeaveMarkdownToolUsageHints(),
    ...getLlmGatewayMarkdownToolUsageHints(),
    ...getExpenseReportsMarkdownToolUsageHints(),
    ...getExpensesMarkdownToolUsageHints(),
    ...getInvoicesMarkdownToolUsageHints(),
    ...getLoansWriteoffsMarkdownToolUsageHints(),
    ...getCounterpartiesMarkdownToolUsageHints(),
  };
}

/**
 * Build search text from tool name, description, and usage hint.
 * The text is optimized for embedding-based semantic search.
 * @param {string} name
 * @param {string} description
 * @param {string} usageHint
 * @returns {string}
 */
function buildSearchText(name, description, usageHint) {
  const parts = [];
  
  const friendlyName = name
    .replace(/\./g, ' ')
    .replace(/_/g, ' ')
    .trim();
  parts.push(friendlyName);
  
  if (description) {
    parts.push(description);
  }
  
  if (usageHint) {
    parts.push(usageHint);
  }
  
  return parts.join('. ').trim();
}

/**
 * Build the complete tool corpus for semantic search.
 * Uses getSkillToolDefinitions() which combines markdown schemas with static schemas.
 * @returns {ToolCorpusEntry[]}
 */
export function buildToolCorpus() {
  const toolDefinitions = getSkillToolDefinitions();
  const usageHints = getAllUsageHints();
  const corpus = [];
  
  for (const tool of toolDefinitions) {
    const name = tool.function?.name;
    if (!name) continue;
    
    const description = String(tool.function?.description || '').trim();
    const usageHint = String(usageHints[name] || '').trim();
    const module = name.split('.')[0] || 'unknown';
    
    corpus.push({
      name,
      description,
      usageHint,
      searchText: buildSearchText(name, description, usageHint),
      module,
    });
  }
  
  return corpus;
}

/**
 * Get tool corpus as a map keyed by tool name.
 * @returns {Map<string, ToolCorpusEntry>}
 */
export function getToolCorpusMap() {
  const corpus = buildToolCorpus();
  const map = new Map();
  for (const entry of corpus) {
    map.set(entry.name, entry);
  }
  return map;
}

/**
 * Get just the search texts for all tools (for batch embedding).
 * @returns {{ name: string, searchText: string }[]}
 */
export function getToolSearchTexts() {
  const corpus = buildToolCorpus();
  return corpus.map(entry => ({
    name: entry.name,
    searchText: entry.searchText,
  }));
}

/**
 * Get tool count for metrics/logging.
 * @returns {number}
 */
export function getToolCount() {
  return buildToolCorpus().length;
}
