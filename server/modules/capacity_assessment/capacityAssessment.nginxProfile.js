/**
 * Loads the enabled `cap_component_types` row with `code = 'nginx'` for evaluate (non-POC path).
 * Missing row ⇒ caller uses engine defaults (same as prior hardcoded behavior).
 */
import prisma from '../../utils/prisma.js';

function dec(v) {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * @returns {Promise<{
 *   roleLabel: string,
 *   cpuCores: number,
 *   memoryGb: number,
 *   storageGb: number,
 *   ladder: { thresholdUsers: number, stepUsers: number },
 *   calcMode: string
 * } | null>}
 */
export async function loadNginxEvaluateProfile() {
  const row = await prisma.cap_component_types.findFirst({
    where: { code: 'nginx', is_enabled: true },
  });
  if (!row) return null;

  const raw = row.extra_config;
  const extra = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const nlRaw = /** @type {Record<string, unknown>} */ (extra).nginxLadder ?? /** @type {Record<string, unknown>} */ (extra).ladder;
  const nl = nlRaw && typeof nlRaw === 'object' && !Array.isArray(nlRaw) ? nlRaw : {};
  const thresholdUsers = Math.max(1, Math.floor(Number(nl.thresholdUsers ?? nl.threshold ?? 8000) || 8000));
  const stepUsers = Math.max(1, Math.floor(Number(nl.stepUsers ?? nl.step ?? 4000) || 4000));

  const cpu = dec(row.min_cpu);
  const mem = dec(row.min_memory);
  const stor = dec(row.min_storage);

  const calcMode = String(row.calc_mode || 'step').trim() || 'step';

  return {
    roleLabel: String(row.name || 'Nginx').trim() || 'Nginx',
    cpuCores: cpu ?? 4,
    memoryGb: mem ?? 8,
    storageGb: stor ?? 100,
    ladder: { thresholdUsers, stepUsers },
    calcMode,
  };
}
