/**
 * Parses template.condition_order into branch codes (string or { code }).
 * @param {unknown} condition_order
 * @returns {string[]}
 */
export function parseConditionOrder(condition_order) {
  if (!condition_order) return [];
  if (!Array.isArray(condition_order)) return [];
  return condition_order
    .map((item) => {
      if (typeof item === 'string') return item.trim();
      if (item && typeof item === 'object' && typeof /** @type {{ code?: string }} */ (item).code === 'string') {
        return String(/** @type {{ code?: string }} */ (item).code).trim();
      }
      return '';
    })
    .filter(Boolean);
}

/**
 * @param {{ code: string, is_required: boolean, options: unknown }} b
 */
function optionKeysForBranch(b) {
  const opts = Array.isArray(b.options) ? b.options : [];
  const keys = [];
  for (const o of opts) {
    if (o && typeof o === 'object' && 'key' in o && o.key != null) {
      keys.push(String(/** @type {{ key: unknown }} */ (o).key));
    }
  }
  return keys;
}

/**
 * @param {{ conditionOrderCodes: string[], choices: unknown, branches: Array<{ code: string, is_required: boolean, options: unknown }> }} p
 */
export function validateEvaluateChoices(p) {
  const { conditionOrderCodes, choices } = p;
  const branches = p.branches || [];
  const ch = choices && typeof choices === 'object' && !Array.isArray(choices) ? /** @type {Record<string, unknown>} */ (choices) : {};

  const byCode = new Map(branches.map((b) => [b.code, b]));

  for (const code of conditionOrderCodes) {
    if (!byCode.has(code)) {
      const err = new Error(`Condition branch not found or disabled: ${code}`);
      err.code = 'CAP_CONDITION_BRANCH_INVALID';
      err.statusCode = 400;
      throw err;
    }
  }

  for (const k of Object.keys(ch)) {
    if (!conditionOrderCodes.includes(k)) {
      const err = new Error(`Unknown choices key: ${k}`);
      err.code = 'CAP_CHOICES_UNKNOWN_KEY';
      err.statusCode = 400;
      throw err;
    }
  }

  const missing = [];
  for (const code of conditionOrderCodes) {
    const b = byCode.get(code);
    if (!b?.is_required) continue;
    const v = ch[code];
    if (v == null || String(v).trim() === '') {
      missing.push(code);
    }
  }
  if (missing.length) {
    const err = new Error('Required choices missing');
    err.code = 'CAP_CHOICES_INCOMPLETE';
    err.statusCode = 400;
    err.missing = missing;
    throw err;
  }

  for (const code of conditionOrderCodes) {
    const b = byCode.get(code);
    if (!b) continue;
    const v = ch[code];
    if (v == null || String(v).trim() === '') continue;
    const key = String(v).trim();
    const allowed = optionKeysForBranch(b);
    if (allowed.length === 0) {
      const err = new Error(`Branch has no options: ${code}`);
      err.code = 'CAP_CONDITION_BRANCH_INVALID';
      err.statusCode = 400;
      throw err;
    }
    if (!allowed.includes(key)) {
      const err = new Error(`Invalid option for branch ${code}: ${key}`);
      err.code = 'CAP_CHOICE_INVALID';
      err.statusCode = 400;
      throw err;
    }
  }
}
