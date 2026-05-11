const DEFAULT_MENU_DESCRIPTION = '请添加菜单描述';
const DEFAULT_STRATEGY_DESCRIPTION = '请添加策略描述';

export function normalizeMenuWithDescription(menuJson: any): any {
  if (!menuJson || typeof menuJson !== 'object') return menuJson;
  const out: any = {};
  Object.entries(menuJson).forEach(([key, root]: [string, any]) => {
    const children = Array.isArray(root?.children) ? root.children.map((l2: any) => {
      const desc = l2?.description ?? DEFAULT_MENU_DESCRIPTION;
      const l2Children = Array.isArray(l2?.children) ? l2.children.map((l3: any) => ({
        ...l3,
        description: l3?.description ?? DEFAULT_MENU_DESCRIPTION,
      })) : [];
      return { ...l2, description: desc, children: l2Children };
    }) : [];
    out[key] = { ...root, children };
  });
  return out;
}

export function normalizeStrategyWithDescription(strategyJson: any): any[] {
  if (!Array.isArray(strategyJson)) return [];
  return strategyJson.map((group: any) => {
    const children = Array.isArray(group?.children) ? group.children.map((c: any) => ({
      ...c,
      description: c?.description ?? DEFAULT_STRATEGY_DESCRIPTION,
    })) : [];
    return { ...group, children };
  });
}

export function normalizeFeatureJsonForStructuredView(raw: unknown): any[] {
  if (raw == null) return [];
  let v: any = raw;
  if (typeof v === 'string') {
    const s = v.trim();
    if (!s) return [];
    try {
      return normalizeFeatureJsonForStructuredView(JSON.parse(s));
    } catch {
      return [];
    }
  }
  if (Array.isArray(v)) return v;
  if (typeof v === 'object') {
    const o = v as Record<string, any>;
    for (const k of ['features', 'feature_json', 'list', 'items', 'data']) {
      const inner = o[k];
      if (Array.isArray(inner)) return inner;
      if (typeof inner === 'string' && inner.trim()) {
        try {
          const p = JSON.parse(inner);
          if (Array.isArray(p)) return p;
        } catch {
          /* ignore */
        }
      }
    }
    const entries = Object.entries(o);
    if (
      entries.length > 0
      && entries.every(([, row]) => row != null && typeof row === 'object' && !Array.isArray(row))
    ) {
      return entries.map(([key, row]) => {
        const r = row as Record<string, any>;
        return r.configCode != null ? r : { ...r, configCode: key };
      });
    }
  }
  return [];
}

function isFeatureRowLike(x: unknown): boolean {
  if (x == null || typeof x !== 'object' || Array.isArray(x)) return false;
  const r = x as Record<string, unknown>;
  return (
    r.configCode != null
    || r.code != null
    || (typeof r.name === 'string' && (r.mutexEl != null || r.menuUids != null || r.menu_uids != null || 'des' in r))
  );
}

export function getFeatureConfigCode(f: any): string {
  if (f == null || typeof f !== 'object') return '';
  const c = f.configCode ?? f.code ?? f.id;
  return c != null && c !== '' ? String(c) : '';
}

export function normalizeAllFeaturesJson(raw: unknown): any[] {
  if (raw == null) return [];
  let v: any = raw;
  for (let d = 0; d < 4 && typeof v === 'string'; d++) {
    const s = v.trim();
    if (!s) return [];
    try {
      v = JSON.parse(s);
    } catch {
      return [];
    }
  }
  if (Array.isArray(v)) return v;
  if (typeof v !== 'object' || v === null) return [];

  const o = v as Record<string, unknown>;
  const unwrapKeys = [
    'all_feature_json',
    'allFeature',
    'allFeatures',
    'all_features',
    'features',
    'featureList',
    'list',
    'items',
    'data',
    'payload',
    'records',
    'rows',
    'content',
    'result',
  ];
  for (const k of unwrapKeys) {
    const child = o[k];
    if (child != null && child !== v) {
      const inner = normalizeAllFeaturesJson(child);
      if (inner.length > 0) return inner;
    }
  }

  if (Array.isArray(o.features)) return o.features as any[];
  if (Array.isArray(o.allFeature)) return o.allFeature as any[];
  if (Array.isArray(o.all_feature)) return o.all_feature as any[];
  if (Array.isArray(o.list)) return o.list as any[];
  if (Array.isArray(o.items)) return o.items as any[];

  const arrayVals = Object.values(o).filter((x) => Array.isArray(x) && (x as unknown[]).length > 0) as unknown[][];
  arrayVals.sort((a, b) => b.length - a.length);
  for (const arr of arrayVals) {
    if (isFeatureRowLike(arr[0])) return arr as any[];
  }

  const vals = Object.values(o);
  if (
    vals.length > 0
    && vals.every((x) => x != null && typeof x === 'object' && !Array.isArray(x))
    && vals.some((row: any) => row && (row.configCode != null || row.code != null || row.menuUids != null || row.menu_uids != null || row.name != null))
  ) {
    return vals as any[];
  }
  return [];
}

export function getMenuUidsFromFeature(f: any): string[] {
  if (!f || typeof f !== 'object') return [];
  const raw = f.menuUids ?? f.menu_uids ?? f.menuUIDs ?? f.menuIds ?? f.menu_ids;
  if (Array.isArray(raw)) return raw.map((x: unknown) => String(x));
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const p = JSON.parse(raw);
      if (Array.isArray(p)) return p.map((x: unknown) => String(x));
    } catch {
      /* ignore */
    }
  }
  return [];
}
