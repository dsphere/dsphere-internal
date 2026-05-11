/**
 * Module AI model assignments - handles per-module AI model configuration.
 */

import pool from '../db.js';

import { createAiLogger } from './logger.js';

const _logger = createAiLogger('module-assignments');

/**
 * Get raw module assignment value from database.
 * @param {string} moduleKey
 * @param {string|null} [tenantId]
 */
export async function getModuleAssignmentRawValue(moduleKey, tenantId = null) {
  if (!moduleKey || typeof moduleKey !== 'string') return '';
  if (!tenantId) return '';
  const mk = moduleKey.trim();
  const [rows] = await pool.query(
    'SELECT assignment_value AS v FROM ai_module_model_assignments WHERE tenant_id = ? AND module_key = ? LIMIT 1',
    [tenantId, mk]
  );
  return (rows?.[0]?.v || '').trim();
}

/**
 * Parse stored assignment value (alias::modelAlias, provider::model, vibe::<ruleUuid>, or codeagent::<agentUuid>).
 * @param {string} value
 * @returns {{ kind: 'empty' } | { kind: 'invalid' } | { kind: 'ai', provider: string, modelName: string } | { kind: 'alias', alias: string } | { kind: 'vibe', ruleId: string } | { kind: 'codeagent', agentId: string } | { kind: 'local', localProvider: string }}
 */
export function parseModuleAssignmentStoredValue(value) {
  const v = String(value || '').trim();
  if (!v) return { kind: 'empty' };
  const idx = v.indexOf('::');
  if (idx < 0) return { kind: 'invalid' };
  
  const prefix = v.slice(0, idx).toLowerCase();
  const suffix = v.slice(idx + 2);
  
  if (prefix === 'alias') return { kind: 'alias', alias: suffix };
  if (prefix === 'vibe') return { kind: 'vibe', ruleId: suffix };
  if (prefix === 'codeagent') return { kind: 'codeagent', agentId: suffix };
  if (prefix === 'local') return { kind: 'local', localProvider: suffix };
  
  return { kind: 'ai', provider: prefix, modelName: suffix };
}

/**
 * Get module assignment with parsed provider and model name.
 * @param {string} moduleKey
 * @param {string|null} [tenantId]
 * @returns {Promise<{ provider: string, modelName: string } | null>}
 */
export async function getModuleAssignment(moduleKey, tenantId = null) {
  if (!moduleKey || typeof moduleKey !== 'string') return null;
  const value = await getModuleAssignmentRawValue(moduleKey, tenantId);
  if (!value) return null;
  const parsed = parseModuleAssignmentStoredValue(value);
  
  if (parsed.kind === 'alias') {
    if (!tenantId) return null;
    const [rows] = await pool.query(
      `SELECT provider, model_name
       FROM ai_model_configs
       WHERE tenant_id = ? AND is_active = 1 AND model_alias = ?
       ORDER BY updated_at DESC, id DESC
       LIMIT 1`,
      [tenantId, String(parsed.alias || '').trim().toLowerCase()]
    );
    if (!rows?.length) return null;
    return {
      provider: String(rows[0].provider || '').trim().toLowerCase(),
      modelName: String(rows[0].model_name || '').trim()
    };
  }
  
  if (parsed.kind !== 'ai') return null;
  return { provider: parsed.provider, modelName: parsed.modelName };
}
