/**
 * `tenant_mcp_settings`: one row per tenant (MCP HTTP mode / security fields).
 * Column names match former `system_settings` keys / EAV `setting_key` values.
 */
export const TENANT_MCP_SETTINGS_FIELD_KEYS = [
  'mcp_enabled',
  'mcp_token',
  'mcp_permission',
  'mcp_endpoint',
  'mcp_ip_whitelist',
];

export const TENANT_MCP_SETTINGS_SECRET_KEYS = new Set(['mcp_token']);

export const TENANT_MCP_SETTINGS_FIELD_SET = new Set(TENANT_MCP_SETTINGS_FIELD_KEYS);

/**
 * @param {string} key
 * @returns {boolean}
 */
export function isTenantMcpSettingsField(key) {
  return typeof key === 'string' && TENANT_MCP_SETTINGS_FIELD_SET.has(key);
}
