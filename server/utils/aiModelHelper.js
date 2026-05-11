/**
 * AI Model Helper - backward compatibility shim.
 * @deprecated Import from 'server/aichat/' instead
 */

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
} from '../aichat/modelUtils.js';

// Platform models
export {
  getTenantAiModeAndPlatformIds,
  fetchEnabledPlatformAiModelRows,
  mapPlatformRowToModelConfig,
  resolveApiKeyFromAiConfigRow,
} from '../aichat/platformModels.js';

// Module assignments
export {
  getModuleAssignmentRawValue,
  parseModuleAssignmentStoredValue,
  getModuleAssignment,
} from '../aichat/moduleAssignments.js';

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
} from '../aichat/modelResolution.js';

// Model calling
export {
  callAiModel,
  callAiModelStream,
  callAiModelWithTools,
  callAiModelForJson,
} from '../aichat/modelCalling.js';

// Invoice models
export {
  getInvoiceTextParsingModel,
  getInvoiceImageParsingModel,
  getInvoiceParsingModel,
} from '../aichat/invoiceModels.js';
