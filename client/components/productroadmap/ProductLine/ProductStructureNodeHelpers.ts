export type MenuTableRow = {
  key: string;
  catalogNodeId: string;
  name: string;
  uid: string;
  description: string;
  level: number;
  parentUid: string;
  childCount: number;
};

export type StrategyTableRow = {
  key: string;
  catalogNodeId: string;
  name: string;
  code: string;
  description: string;
  level: number;
  parentCode: string;
  childCount: number;
};

export function toTableText(value: unknown): string {
  if (value == null) return '—';
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed || '—';
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return '—';
}

export function parseMenuCatalogNodePath(catalogNodeId: string): number[] | null {
  if (!catalogNodeId.startsWith('m')) return null;
  const body = catalogNodeId.slice(1);
  if (!body) return null;
  const segs = body.split('-').map((part) => Number(part));
  if (segs.some((n) => !Number.isFinite(n))) return null;
  return segs;
}

export function getMutableMenuNodeByCatalogId(menuRecord: Record<string, any>, catalogNodeId: string): Record<string, any> | null {
  const path = parseMenuCatalogNodePath(catalogNodeId);
  if (!path || path.length === 0) return null;
  let node: any = Object.values(menuRecord)[path[0]];
  if (!node || typeof node !== 'object') return null;
  for (let i = 1; i < path.length; i += 1) {
    const children = Array.isArray(node.children) ? node.children : [];
    node = children[path[i]];
    if (!node || typeof node !== 'object') return null;
  }
  return node;
}

export function buildMenuTableRows(node: unknown, rootCatalogNodeId: string): MenuTableRow[] {
  const rows: MenuTableRow[] = [];
  const walk = (current: unknown, level: number, parentUid: string | null, catalogNodeId: string) => {
    if (!current || typeof current !== 'object' || Array.isArray(current)) return;
    const record = current as Record<string, unknown>;
    const uid = toTableText(record.uid);
    const normalizedUid = uid === '—' ? '' : uid;
    const children = Array.isArray(record.children) ? record.children : [];
    rows.push({
      key: catalogNodeId,
      catalogNodeId,
      name: toTableText(record.name),
      uid,
      description: toTableText(record.description),
      level,
      parentUid: parentUid || '—',
      childCount: children.length,
    });
    const nextParentUid = normalizedUid || parentUid || '—';
    children.forEach((child, childIndex) => walk(child, level + 1, nextParentUid, `${catalogNodeId}-${childIndex}`));
  };
  walk(node, 1, null, rootCatalogNodeId);
  return rows;
}

export function removeMenuNodeByCatalogId(menuRecord: Record<string, any>, catalogNodeId: string): boolean {
  const path = parseMenuCatalogNodePath(catalogNodeId);
  if (!path || path.length === 0) return false;
  if (path.length === 1) {
    const rootKeys = Object.keys(menuRecord);
    const rootKey = rootKeys[path[0]];
    if (!rootKey) return false;
    delete menuRecord[rootKey];
    return true;
  }
  const parentPath = path.slice(0, -1);
  const parentCatalogId = `m${parentPath.join('-')}`;
  const parentNode = getMutableMenuNodeByCatalogId(menuRecord, parentCatalogId);
  if (!parentNode) return false;
  const children = Array.isArray(parentNode.children) ? parentNode.children : [];
  const childIndex = path[path.length - 1];
  if (!Number.isInteger(childIndex) || childIndex < 0 || childIndex >= children.length) return false;
  parentNode.children = children.filter((_: any, index: number) => index !== childIndex);
  return true;
}

export function parseStrategyCatalogNodePath(catalogNodeId: string): number[] | null {
  if (!catalogNodeId.startsWith('s')) return null;
  const body = catalogNodeId.slice(1);
  if (!body) return null;
  const segs = body.split('-').map((part) => Number(part));
  if (segs.some((n) => !Number.isFinite(n))) return null;
  return segs;
}

export function getMutableStrategyNodeByCatalogId(strategies: any[], catalogNodeId: string): Record<string, any> | null {
  const path = parseStrategyCatalogNodePath(catalogNodeId);
  if (!path || path.length === 0) return null;
  let node: any = strategies[path[0]];
  if (!node || typeof node !== 'object') return null;
  for (let i = 1; i < path.length; i += 1) {
    const children = Array.isArray(node.children) ? node.children : [];
    node = children[path[i]];
    if (!node || typeof node !== 'object') return null;
  }
  return node;
}

export function buildStrategyTableRows(node: unknown, rootCatalogNodeId: string): StrategyTableRow[] {
  const rows: StrategyTableRow[] = [];
  const walk = (current: unknown, level: number, parentCode: string | null, catalogNodeId: string) => {
    if (!current || typeof current !== 'object' || Array.isArray(current)) return;
    const record = current as Record<string, unknown>;
    const code = toTableText(record.code ?? record.uid);
    const normalizedCode = code === '—' ? '' : code;
    const children = Array.isArray(record.children) ? record.children : [];
    rows.push({
      key: catalogNodeId,
      catalogNodeId,
      name: toTableText(record.name),
      code,
      description: toTableText(record.description),
      level,
      parentCode: parentCode || '—',
      childCount: children.length,
    });
    const nextParentCode = normalizedCode || parentCode || '—';
    children.forEach((child, childIndex) => walk(child, level + 1, nextParentCode, `${catalogNodeId}-${childIndex}`));
  };
  walk(node, 1, null, rootCatalogNodeId);
  return rows;
}

export function removeStrategyNodeByCatalogId(strategies: any[], catalogNodeId: string): boolean {
  const path = parseStrategyCatalogNodePath(catalogNodeId);
  if (!path || path.length === 0) return false;
  if (path.length === 1) {
    const index = path[0];
    if (!Number.isInteger(index) || index < 0 || index >= strategies.length) return false;
    strategies.splice(index, 1);
    return true;
  }
  const parentPath = path.slice(0, -1);
  const parentCatalogId = `s${parentPath.join('-')}`;
  const parentNode = getMutableStrategyNodeByCatalogId(strategies, parentCatalogId);
  if (!parentNode) return false;
  const children = Array.isArray(parentNode.children) ? parentNode.children : [];
  const childIndex = path[path.length - 1];
  if (!Number.isInteger(childIndex) || childIndex < 0 || childIndex >= children.length) return false;
  parentNode.children = children.filter((_: any, index: number) => index !== childIndex);
  return true;
}
