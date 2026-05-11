/**
 * Invoice-specific AI model resolution functions.
 */

import { getActiveAiModel, getAiModelForModule } from './modelResolution.js';

const getLegacyInvoiceModelFallback = async (tenantId = null) =>
  getActiveAiModel('invoice parsing', tenantId);

/**
 * Get the AI model configured for invoice parsing from system settings.
 * Priority: ai_module_model.invoice_text_parse -> ai_module_model.invoice_parse -> first active.
 * @returns {Promise<Object>} AI model configuration
 * @throws {Error} If no active AI model is found or API key decryption fails
 */
export async function getInvoiceTextParsingModel(tenantId = null) {
  const { model } = await getAiModelForModule('invoice_text_parse', async () => {
    const { model: legacyModel } = await getAiModelForModule(
      'invoice_parse',
      () => getLegacyInvoiceModelFallback(tenantId),
      'invoice text parsing',
      tenantId
    );
    return legacyModel;
  }, 'invoice text parsing', tenantId);
  return model;
}

/**
 * Get the AI model configured for invoice image parsing from system settings.
 * Priority: ai_module_model.invoice_image_parse -> ai_module_model.invoice_parse -> first active.
 * @returns {Promise<Object>} AI model configuration
 * @throws {Error} If no active AI model is found or API key decryption fails
 */
export async function getInvoiceImageParsingModel(tenantId = null) {
  const { model } = await getAiModelForModule('invoice_image_parse', async () => {
    const { model: legacyModel } = await getAiModelForModule(
      'invoice_parse',
      () => getLegacyInvoiceModelFallback(tenantId),
      'invoice image parsing',
      tenantId
    );
    return legacyModel;
  }, 'invoice image parsing', tenantId);
  return model;
}

/**
 * Backward-compatible alias used by existing callers.
 */
export async function getInvoiceParsingModel(tenantId = null) {
  return getInvoiceTextParsingModel(tenantId);
}
