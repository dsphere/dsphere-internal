/**
 * AI Chat module - unified exports for sub-modules.
 * 
 * This module consolidates all AI chat related functionality.
 * Import from here for new code, or from individual sub-modules for specific features.
 * 
 * Sub-modules:
 * - aiChatService.js - Main chatWithTools entry point
 * - logger.js - AI logging utilities
 * - modelUtils.js - Model utility functions
 * - platformModels.js - Platform AI model functions
 * - moduleAssignments.js - Module AI model assignments
 * - modelResolution.js - Model resolution functions
 * - modelCalling.js - Model calling functions
 * - invoiceModels.js - Invoice-specific model functions
 * - toolIntentFiltering.js - Tool intent keywords and filtering
 * - moduleDetection.js - Module detection (LLM and keyword fallback)
 * - systemPrompts.js - System prompts and message normalization
 * - dataGuards.js - Data fabrication guards
 * - deterministicFormatters.js - Deterministic data formatters
 */

// Main chat entry point
export { chatWithTools } from './aiChatService.js';

// Logger
export { createAiLogger, default as logger } from './logger.js';

// Model utilities
export {
  normalizeModelNameForProvider,
  normalizeAiSource,
  mapBillingFieldsFromRow,
  isPlatformRefRow,
  formatAiProviderConnectionError,
  AGENT_DIALECT,
  pickEndpoint,
  rethrowWithConnectionHint,
  sanitizeModelOptionsForProvider,
  normalizeCompletionUsage,
  resolveUsageTotalTokens,
} from './modelUtils.js';

// Platform models
export {
  getTenantAiModeAndPlatformIds,
  fetchEnabledPlatformAiModelRows,
  mapPlatformRowToModelConfig,
  resolveApiKeyFromAiConfigRow,
} from './platformModels.js';

// Module assignments
export {
  getModuleAssignmentRawValue,
  parseModuleAssignmentStoredValue,
  getModuleAssignment,
} from './moduleAssignments.js';

// Model resolution
export {
  resolveAiModelTenantId,
  getActiveAiModel,
  getFirstActiveConfigForProvider,
  getActiveConfigForProviderModel,
  getAiModelForUseCase,
  getAllActiveAiModels,
  hasActiveAiModel,
  getAiModelForModule,
} from './modelResolution.js';

// Model calling
export {
  callAiModel,
  callAiModelStream,
  callAiModelWithTools,
  callAiModelForJson,
} from './modelCalling.js';

// Invoice models
export {
  getInvoiceTextParsingModel,
  getInvoiceImageParsingModel,
  getInvoiceParsingModel,
} from './invoiceModels.js';

// Tool intent filtering
export {
  TOOL_INTENT_KEYWORDS,
  filterToolsByIntent,
  MODULE_PREFIXES,
  PROBE_TOOLS,
  getProbeTools,
  getModuleTools,
  COMMON_TOOLS_FOR_UNCLEAR_INTENT,
} from './toolIntentFiltering.js';

// Module detection
export {
  MODULE_DESCRIPTIONS,
  detectModules,
  detectModulesFallback,
} from './moduleDetection.js';

// System prompts
export {
  ZH_UNIFIED_SYSTEM_SUFFIX,
  EN_UNIFIED_SYSTEM_SUFFIX,
  getSystemPromptByLanguage,
  getUserPreferredLanguage,
  normalizeMessagesWithUnifiedSystem,
} from './systemPrompts.js';

// Data guards
export {
  DATA_FETCHING_TOOLS,
  DATA_QUERY_INTENT_PATTERNS,
  GENERAL_CONVERSATION_PATTERNS,
  hasDataQueryIntent,
  detectFabricatedListPattern,
  enforceNoFabricationFromToolResults,
  enforceNoFabricatedData,
} from './dataGuards.js';

// Deterministic formatters
export {
  isMembersListIntent,
  formatMembersListFromToolData,
  isCustomersListIntent,
  formatCustomersListFromToolData,
} from './deterministicFormatters.js';

// AI Tools (legacy function-calling definitions)
export { TOOL_DEFINITIONS, executeTool } from './aiTools.js';

// AI Prompts
export * from './aiPrompts.js';
