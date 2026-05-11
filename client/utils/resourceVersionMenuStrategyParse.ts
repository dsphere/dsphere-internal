/**
 * Shared parsing for license / product-line resource `menu_json` and `strategy_json`
 * (same rules as ResourceVersionDetail).
 */

/** True if value looks like one menu node object (not the root map). */
function isMenuNodeLike(v: unknown): boolean {
  if (v == null || typeof v !== 'object' || Array.isArray(v)) return false;
  const o = v as Record<string, unknown>;
  if (typeof o.name === 'string' || typeof o.uid === 'string') return true;
  if (Array.isArray(o.children)) return true;
  return false;
}

/**
 * Normalize API/menu export shapes into the record the UI expects:
 * `{ [rootKey]: { name, uid, children: [...] } }`.
 */
export function parseMenuJsonToRootRecord(raw: unknown): Record<string, any> | null {
  if (raw == null) return null;
  let v: any = raw;
  if (typeof v === 'string') {
    const s = v.trim();
    if (!s) return null;
    try {
      return parseMenuJsonToRootRecord(JSON.parse(s));
    } catch {
      return null;
    }
  }
  if (Array.isArray(v)) {
    const out: Record<string, any> = {};
    v.forEach((node, i) => {
      if (!isMenuNodeLike(node)) return;
      const n = node as Record<string, any>;
      const key = String(n.uid || n.id || n.code || `root_${i}`);
      out[key] = { ...n, uid: n.uid ?? key };
    });
    return Object.keys(out).length > 0 ? out : null;
  }
  if (typeof v !== 'object') return null;
  const o = v as Record<string, any>;

  const unwrapKeys = ['menu', 'menus', 'menuMap', 'menu_json', 'data', 'payload'];
  for (const uk of unwrapKeys) {
    if (o[uk] != null && typeof o[uk] === 'object') {
      const inner = parseMenuJsonToRootRecord(o[uk]);
      if (inner && Object.keys(inner).length > 0) return inner;
    }
  }

  const keys = Object.keys(o);
  if (keys.length === 0) return null;

  const isMenuRootMap = keys.every((k) => isMenuNodeLike(o[k]));
  if (isMenuRootMap) return { ...o };

  if (isMenuNodeLike(o)) {
    const uid = String((o as any).uid || 'root');
    return { [uid]: { ...o, uid: (o as any).uid ?? uid } };
  }

  return null;
}

/** Strategy JSON: arrays, JSON strings, or wrapped `{ strategies: [...] }` / single group object. */
export function parseStrategyJsonToArray(raw: unknown): any[] {
  if (raw == null) return [];
  let v: any = raw;
  if (typeof v === 'string') {
    const s = v.trim();
    if (!s) return [];
    try {
      return parseStrategyJsonToArray(JSON.parse(s));
    } catch {
      return [];
    }
  }
  if (Array.isArray(v)) return v;
  if (typeof v === 'object') {
    const o = v as Record<string, any>;
    for (const k of ['strategies', 'strategy', 'strategy_json', 'data', 'payload']) {
      const inner = o[k];
      if (inner != null) {
        const arr = parseStrategyJsonToArray(inner);
        if (arr.length > 0) return arr;
      }
    }
    if (typeof o.code === 'string' || Array.isArray(o.children)) {
      return [o];
    }
  }
  return [];
}

/** One row for read-only catalog / outline views */
export type ResourceCatalogOutlineLine = { depth: number; label: string };

function menuNodeLabel(node: Record<string, any>): string {
  const name = typeof node.name === 'string' ? node.name.trim() : '';
  const uid = typeof node.uid === 'string' ? node.uid.trim() : '';
  const code = typeof node.code === 'string' ? node.code.trim() : '';
  return name || uid || code || '—';
}

function walkMenuNode(node: any, depth: number, out: ResourceCatalogOutlineLine[]): void {
  if (node == null || typeof node !== 'object') return;
  out.push({ depth, label: menuNodeLabel(node as Record<string, any>) });
  const kids = Array.isArray((node as any).children) ? (node as any).children : [];
  for (const c of kids) walkMenuNode(c, depth + 1, out);
}

/** Flat outline of menu tree(s) for compact sidebar display */
export function outlineFromMenuJson(raw: unknown): ResourceCatalogOutlineLine[] {
  const rec = parseMenuJsonToRootRecord(raw);
  if (!rec) return [];
  const out: ResourceCatalogOutlineLine[] = [];
  for (const root of Object.values(rec)) walkMenuNode(root, 0, out);
  return out;
}

function strategyNodeLabel(node: Record<string, any>): string {
  const name = typeof node.name === 'string' ? node.name.trim() : '';
  const code = typeof node.code === 'string' ? node.code.trim() : '';
  const uid = typeof node.uid === 'string' ? node.uid.trim() : '';
  return name || code || uid || '—';
}

function walkStrategyGroup(group: any, depth: number, out: ResourceCatalogOutlineLine[]): void {
  if (group == null || typeof group !== 'object') return;
  out.push({ depth, label: strategyNodeLabel(group as Record<string, any>) });
  const kids = Array.isArray((group as any).children) ? (group as any).children : [];
  for (const c of kids) walkStrategyGroup(c, depth + 1, out);
}

/** Flat outline of strategy groups for compact sidebar display */
export function outlineFromStrategyJson(raw: unknown): ResourceCatalogOutlineLine[] {
  const arr = parseStrategyJsonToArray(raw);
  const out: ResourceCatalogOutlineLine[] = [];
  for (const g of arr) walkStrategyGroup(g, 0, out);
  return out;
}

/** Nested tree for QA Version Catalog (expandable / selectable nodes) */
export type ResourceCatalogTreeNode = {
  id: string;
  label: string;
  uid?: string;
  remark?: string;
  children: ResourceCatalogTreeNode[];
};

function buildMenuTreeNode(node: unknown, pathParts: number[]): ResourceCatalogTreeNode {
  const id = `m${pathParts.join('-')}`;
  if (node == null || typeof node !== 'object') {
    return { id, label: '—', children: [] };
  }
  const o = node as Record<string, any>;
  const label = menuNodeLabel(o);
  const rawUid = String(o.uid ?? o.code ?? '').trim();
  const rawRemark = typeof o.remark === 'string' ? o.remark.trim() : '';
  const kids = Array.isArray(o.children) ? o.children : [];
  return {
    id,
    label,
    ...(rawUid ? { uid: rawUid } : {}),
    ...(rawRemark ? { remark: rawRemark } : {}),
    children: kids.map((c: unknown, i: number) => buildMenuTreeNode(c, [...pathParts, i])),
  };
}

/** Top-level menu roots from `menu_json` (one node per root key in the record). */
export function menuJsonToTreeNodes(raw: unknown): ResourceCatalogTreeNode[] {
  const rec = parseMenuJsonToRootRecord(raw);
  if (!rec) return [];
  return Object.values(rec).map((v, i) => buildMenuTreeNode(v, [i]));
}

function buildStrategyTreeNode(node: unknown, pathParts: number[]): ResourceCatalogTreeNode {
  const id = `s${pathParts.join('-')}`;
  if (node == null || typeof node !== 'object') {
    return { id, label: '—', children: [] };
  }
  const o = node as Record<string, any>;
  const label = strategyNodeLabel(o);
  const rawUid = String(o.uid ?? o.code ?? '').trim();
  const rawRemark = typeof o.remark === 'string' ? o.remark.trim() : '';
  const kids = Array.isArray(o.children) ? o.children : [];
  return {
    id,
    label,
    ...(rawUid ? { uid: rawUid } : {}),
    ...(rawRemark ? { remark: rawRemark } : {}),
    children: kids.map((c: unknown, i: number) => buildStrategyTreeNode(c, [...pathParts, i])),
  };
}

/** Top-level strategy groups from `strategy_json`. */
export function strategyJsonToTreeNodes(raw: unknown): ResourceCatalogTreeNode[] {
  const arr = parseStrategyJsonToArray(raw);
  return arr.map((g, i) => buildStrategyTreeNode(g, [i]));
}

/**
 * Indices from catalog tree node id (`m0`, `m0-1`, `s2`, …) — must match `menuJsonToTreeNodes` / `strategyJsonToTreeNodes`.
 */
function parseCatalogPathSegments(catalogNodeId: string): number[] | null {
  if (!catalogNodeId.startsWith('m') && !catalogNodeId.startsWith('s')) return null;
  const rest = catalogNodeId.slice(1);
  if (rest === '') return null;
  const segs = rest.split('-').map((p) => parseInt(p, 10));
  if (segs.some((n) => Number.isNaN(n))) return null;
  return segs;
}

/** Resolve menu JSON node for a catalog row id (same path as sidebar tree). */
export function getMenuJsonNodeByCatalogId(rawMenu: unknown, catalogNodeId: string): unknown | undefined {
  if (!catalogNodeId.startsWith('m')) return undefined;
  const parts = parseCatalogPathSegments(catalogNodeId);
  if (parts == null || parts.length === 0) return undefined;
  const rec = parseMenuJsonToRootRecord(rawMenu);
  if (!rec) return undefined;
  const roots = Object.values(rec);
  let node: unknown = roots[parts[0]];
  if (node == null) return undefined;
  for (let i = 1; i < parts.length; i++) {
    if (node == null || typeof node !== 'object') return undefined;
    const o = node as Record<string, unknown>;
    const kids = Array.isArray(o.children) ? o.children : [];
    node = kids[parts[i]];
  }
  return node;
}

/** Resolve strategy JSON node for a catalog row id. */
export function getStrategyJsonNodeByCatalogId(rawStrategy: unknown, catalogNodeId: string): unknown | undefined {
  if (!catalogNodeId.startsWith('s')) return undefined;
  const parts = parseCatalogPathSegments(catalogNodeId);
  if (parts == null || parts.length === 0) return undefined;
  const arr = parseStrategyJsonToArray(rawStrategy);
  let node: unknown = arr[parts[0]];
  if (node == null) return undefined;
  for (let i = 1; i < parts.length; i++) {
    if (node == null || typeof node !== 'object') return undefined;
    const o = node as Record<string, unknown>;
    const kids = Array.isArray(o.children) ? o.children : [];
    node = kids[parts[i]];
  }
  return node;
}

// --- ResourceMenuCascadeSelect (QA test case resource ref) ---

function recordUid(o: Record<string, unknown>): string {
  return String(o.uid ?? o.id ?? o.code ?? '').trim();
}

function recordDisplayName(o: Record<string, unknown>): string {
  const s = o.name ?? o.title ?? o.label ?? o.code ?? o.uid;
  return typeof s === 'string' ? s.trim() : String(s ?? '').trim();
}

function recordRemark(o: Record<string, unknown>): string {
  const s = o.remark ?? o.description ?? o.memo;
  return typeof s === 'string' ? s.trim() : String(s ?? '').trim();
}

/** Depth-first search: first menu node whose uid/id/code matches `targetUid`. */
export function findMenuNodeByUid(
  menuRecord: Record<string, unknown> | null,
  targetUid: string,
): unknown | undefined {
  if (!menuRecord || !targetUid) return undefined;
  const want = String(targetUid);
  const walk = (node: unknown): unknown | undefined => {
    if (node == null || typeof node !== 'object') return undefined;
    const o = node as Record<string, unknown>;
    if (recordUid(o) === want) return node;
    const kids = Array.isArray(o.children) ? o.children : [];
    for (const c of kids) {
      const hit = walk(c);
      if (hit !== undefined) return hit;
    }
    return undefined;
  };
  for (const root of Object.values(menuRecord)) {
    const hit = walk(root);
    if (hit !== undefined) return hit;
  }
  return undefined;
}

/** Depth-first search in strategy forest. */
export function findStrategyNodeByUid(strategies: unknown[], targetUid: string): unknown | undefined {
  if (!Array.isArray(strategies) || !targetUid) return undefined;
  const want = String(targetUid);
  const walk = (node: unknown): unknown | undefined => {
    if (node == null || typeof node !== 'object') return undefined;
    const o = node as Record<string, unknown>;
    if (recordUid(o) === want) return node;
    const kids = Array.isArray(o.children) ? o.children : [];
    for (const c of kids) {
      const hit = walk(c);
      if (hit !== undefined) return hit;
    }
    return undefined;
  };
  for (const g of strategies) {
    const hit = walk(g);
    if (hit !== undefined) return hit;
  }
  return undefined;
}

function mapChildrenToOptions(children: unknown[]): Array<{ uid: string; name: string; remark?: string }> {
  const out: Array<{ uid: string; name: string; remark?: string }> = [];
  for (const c of children) {
    if (c == null || typeof c !== 'object') continue;
    const o = c as Record<string, unknown>;
    const uid = recordUid(o);
    if (!uid) continue;
    const name = recordDisplayName(o) || uid;
    const remark = recordRemark(o);
    const row: { uid: string; name: string; remark?: string } = { uid, name };
    if (remark) row.remark = remark;
    out.push(row);
  }
  return out;
}

/**
 * Options for the next cascade column: children of the node reached by `pathSoFar`
 * (empty path ⇒ roots / top-level strategy groups).
 */
export function getOptionsAtDepth(
  domain: 'menu' | 'strategy',
  menuRecord: Record<string, unknown> | null,
  strategies: unknown[],
  pathSoFar: string[],
): Array<{ uid: string; name: string; remark?: string }> {
  if (domain === 'menu') {
    if (!menuRecord) return [];
    if (pathSoFar.length === 0) {
      return mapChildrenToOptions(Object.values(menuRecord));
    }
    let node: unknown = undefined;
    const roots = Object.values(menuRecord);
    node = roots.find((r) => r && typeof r === 'object' && recordUid(r as Record<string, unknown>) === pathSoFar[0]);
    if (node == null) return [];
    for (let i = 1; i < pathSoFar.length; i++) {
      const o = node as Record<string, unknown>;
      const kids = Array.isArray(o.children) ? o.children : [];
      const next = kids.find(
        (c) => c && typeof c === 'object' && recordUid(c as Record<string, unknown>) === pathSoFar[i],
      );
      if (next == null) return [];
      node = next;
    }
    const last = node as Record<string, unknown>;
    return mapChildrenToOptions(Array.isArray(last.children) ? last.children : []);
  }

  if (!Array.isArray(strategies)) return [];
  if (pathSoFar.length === 0) {
    return mapChildrenToOptions(strategies);
  }
  let node: unknown = undefined;
  node = strategies.find(
    (g) => g && typeof g === 'object' && recordUid(g as Record<string, unknown>) === pathSoFar[0],
  );
  if (node == null) return [];
  for (let i = 1; i < pathSoFar.length; i++) {
    const o = node as Record<string, unknown>;
    const kids = Array.isArray(o.children) ? o.children : [];
    const next = kids.find(
      (c) => c && typeof c === 'object' && recordUid(c as Record<string, unknown>) === pathSoFar[i],
    );
    if (next == null) return [];
    node = next;
  }
  const last = node as Record<string, unknown>;
  return mapChildrenToOptions(Array.isArray(last.children) ? last.children : []);
}
