const VALID_PERMISSIONS = ['read', 'write'];

/**
 * Static config from environment variables (used by stdio mode).
 */
export function getConfig() {
  const baseUrl = (process.env.DSPHERE_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
  const permission = VALID_PERMISSIONS.includes(process.env.DSPHERE_MCP_PERMISSION)
    ? process.env.DSPHERE_MCP_PERMISSION
    : 'read';

  return {
    baseUrl,
    permission,
    auth: {
      userId: process.env.DSPHERE_USER_ID || '1',
      userName: process.env.DSPHERE_USER_NAME || 'admin',
      userRole: process.env.DSPHERE_USER_ROLE || 'Admin',
    },
    rateLimit: {
      ai:    { maxTokens: 10, refillPerMinute: 10 },
      write: { maxTokens: 30, refillPerMinute: 30 },
      read:  { maxTokens: 60, refillPerMinute: 60 },
    },
  };
}

const MCP_SETTING_KEYS = ['mcp_enabled', 'mcp_token', 'mcp_permission'];

/**
 * Read MCP settings from system_settings table (used by HTTP mode).
 * Falls back to env vars if DB is unavailable.
 * @param {Function} getSystemSettings - settings service function
 */
export async function getMcpSettings(getSystemSettings) {
  try {
    const allSettings = await getSystemSettings();
    const enabled = allSettings.mcp_enabled === 'true';
    const token = allSettings.mcp_token || '';
    const permission = VALID_PERMISSIONS.includes(allSettings.mcp_permission)
      ? allSettings.mcp_permission
      : 'read';
    return { enabled, token, permission };
  } catch {
    return {
      enabled: process.env.DSPHERE_MCP_ENABLED === 'true',
      token: process.env.DSPHERE_MCP_TOKEN || '',
      permission: VALID_PERMISSIONS.includes(process.env.DSPHERE_MCP_PERMISSION)
        ? process.env.DSPHERE_MCP_PERMISSION
        : 'read',
    };
  }
}

export { MCP_SETTING_KEYS };
