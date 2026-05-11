/**
 * `tenant_ai_settings`: one row per tenant (platform vs custom BYOK for AI).
 */
export const TENANT_AI_SETTINGS_FIELD_KEYS = ['ai_models_mode', 'ai_platform_model_ids'];

export const TENANT_AI_SETTINGS_FIELD_SET = new Set(TENANT_AI_SETTINGS_FIELD_KEYS);

/**
 * @param {string} key
 * @returns {boolean}
 */
export function isTenantAiSettingsField(key) {
  return typeof key === 'string' && TENANT_AI_SETTINGS_FIELD_SET.has(key);
}
