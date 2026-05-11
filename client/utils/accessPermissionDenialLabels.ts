import { tApiModuleLabel } from './rolePermissionLabels';

const API_KEY_RE = /^API_(.+)_(READ|EDIT|DELETE)$/;

export type ApiGateVerb = 'READ' | 'EDIT' | 'DELETE';

export function parseApiPermissionKey(key: string): { module: string; verb: ApiGateVerb } | null {
  const m = String(key || '')
    .trim()
    .match(API_KEY_RE);
  if (!m) return null;
  const verb = m[2] as ApiGateVerb;
  if (verb !== 'READ' && verb !== 'EDIT' && verb !== 'DELETE') return null;
  return { module: m[1], verb };
}

function verbLabel(t: (key: string) => string, verb: ApiGateVerb): string {
  if (verb === 'READ') return t('role.drawer.verb.read');
  if (verb === 'EDIT') return t('role.drawer.verb.edit');
  return t('role.drawer.verb.delete');
}

/** One line: localized module + verb, e.g. "Tickets — Read". */
export function describeApiPermissionKey(t: (key: string) => string, key: string): string {
  const p = parseApiPermissionKey(key);
  if (!p) return key;
  const mod = tApiModuleLabel(t, p.module, humanizeModuleFallback(p.module));
  const v = verbLabel(t, p.verb);
  return `${mod} — ${v}`;
}

function humanizeModuleFallback(module: string): string {
  return String(module || '')
    .split('_')
    .filter(Boolean)
    .map((w) => w.charAt(0) + w.slice(1).toLowerCase())
    .join(' ');
}

export function parseRequiredPermissionJson(raw: string | null | undefined): string[] {
  if (raw == null || raw === '') return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed.map((x) => String(x).trim()).filter(Boolean);
    return [String(parsed)];
  } catch {
    return [String(raw)].filter(Boolean);
  }
}

/** Distinct API module segments from a list of API_* keys (for OR gates). */
export function uniqueApiModulesFromKeys(keys: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const k of keys) {
    const p = parseApiPermissionKey(k);
    if (!p) continue;
    if (seen.has(p.module)) continue;
    seen.add(p.module);
    out.push(p.module);
  }
  return out;
}

export function formatApiModulesSummary(t: (key: string) => string, keys: string[]): string {
  const mods = uniqueApiModulesFromKeys(keys);
  if (mods.length === 0) return '—';
  return mods.map((m) => tApiModuleLabel(t, m, humanizeModuleFallback(m))).join(
    t('audit.accessPermOrJoiner'),
  );
}

export function denialKindLabel(t: (key: string) => string, kind: string): string {
  const k = `audit.denialKind.${kind}`;
  const v = t(k);
  return v !== k ? v : kind;
}

export function denialKindDescription(t: (key: string) => string, kind: string): string {
  const k = `audit.denialKind.${kind}.desc`;
  const v = t(k);
  return v !== k ? v : '';
}
