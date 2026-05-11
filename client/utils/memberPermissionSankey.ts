import type { EChartsOption } from 'echarts';
import type { RolePermissionCatalog, SalesMember, SystemRole } from '../types';
import { getPrimaryUiNavKeyForPageActionModule } from './rolePermissionPageActionUiNav';

export type MemberPermissionSankeyLayerFilter = {
  showUser: boolean;
  showUiPage: boolean;
  showPageAction: boolean;
  /** When non-null, restrict visible UI pages to this set of node IDs (UI_NAV:: prefixed). Null = show all. */
  uiPageFilter: Set<string> | null;
};

export const defaultMemberPermissionSankeyLayerFilter: MemberPermissionSankeyLayerFilter = {
  showUser: true,
  showUiPage: true,
  showPageAction: true,
  uiPageFilter: null,
};

/**
 * Effective permission keys for a member row or drawer form: union of `pageAccess` and all assigned roles' `permissions`.
 */
export function getEffectiveMemberPermissionKeys(
  memberOrForm: Partial<SalesMember> | null,
  allRoles: SystemRole[] | undefined,
): string[] {
  const set = new Set<string>();
  const direct = memberOrForm?.pageAccess;
  if (Array.isArray(direct)) {
    for (const p of direct) {
      if (p) set.add(String(p));
    }
  }
  const roleNames =
    memberOrForm?.roles && memberOrForm.roles.length > 0
      ? memberOrForm.roles
      : memberOrForm?.role
        ? [memberOrForm.role]
        : [];
  if (allRoles && roleNames.length > 0) {
    for (const rn of roleNames) {
      const r = allRoles.find((ar) => ar.name === rn);
      if (r?.permissions) {
        for (const p of r.permissions) {
          if (p) set.add(String(p));
        }
      }
    }
  }
  return Array.from(set);
}

const USER_NODE_PREFIX = 'USER::';
const UI_NAV_PREFIX = 'UI_NAV::';
const UI_SHELL_PREFIX = 'UI_SHELL::';
const PA_PREFIX = 'PA::';

export type SankeyNodeCategory = 'user' | 'uiNav' | 'uiShell' | 'pageAction';

export type MemberSankeyGraphNode = {
  id: string;
  displayName: string;
  category: SankeyNodeCategory;
};

export type MemberSankeyGraphLink = { source: string; target: string; value: number };

export function buildMemberPermissionSankeyGraph(
  effectiveKeys: string[],
  catalog: RolePermissionCatalog | null,
  userNodeId: string,
  userDisplayName: string,
): { nodes: MemberSankeyGraphNode[]; links: MemberSankeyGraphLink[] } {
  const permSet = new Set(effectiveKeys.map((k) => String(k)));
  const nodes: MemberSankeyGraphNode[] = [];
  const links: MemberSankeyGraphLink[] = [];

  const userId = `${USER_NODE_PREFIX}${userNodeId || 'member'}`;
  nodes.push({
    id: userId,
    displayName: userDisplayName || 'Member',
    category: 'user',
  });

  if (!catalog) {
    return { nodes, links };
  }

  const navUi = catalog.uiItems.filter((u) => u.group === 'nav' && permSet.has(u.key));
  const shellUi = catalog.uiItems.filter((u) => u.group === 'shell' && permSet.has(u.key));

  for (const u of navUi) {
    const id = `${UI_NAV_PREFIX}${u.key}`;
    nodes.push({ id, displayName: u.label || u.key, category: 'uiNav' });
    links.push({ source: userId, target: id, value: 1 });
  }
  for (const u of shellUi) {
    const id = `${UI_SHELL_PREFIX}${u.key}`;
    nodes.push({ id, displayName: u.label || u.key, category: 'uiShell' });
    links.push({ source: userId, target: id, value: 1 });
  }

  const navKeySet = new Set(navUi.map((u) => u.key));
  const pageModules = catalog.pageActionsByModule ?? [];
  const seenPageActionKeys = new Set<string>();

  for (const mod of pageModules) {
    const primaryNav = getPrimaryUiNavKeyForPageActionModule(mod.module);
    if (!primaryNav || !navKeySet.has(primaryNav)) continue;
    const navNodeId = `${UI_NAV_PREFIX}${primaryNav}`;
    for (const it of mod.items) {
      if (!permSet.has(it.key) || seenPageActionKeys.has(it.key)) continue;
      seenPageActionKeys.add(it.key);
      const paId = `${PA_PREFIX}${it.key}`;
      nodes.push({
        id: paId,
        displayName: it.label || it.key,
        category: 'pageAction',
      });
      links.push({ source: navNodeId, target: paId, value: 1 });
    }
  }

  return { nodes, links };
}

/**
 * Apply layer visibility and rebuild links so the Sankey stays connected when a middle layer is hidden.
 */
export function filterMemberSankeyGraph(
  graph: { nodes: MemberSankeyGraphNode[]; links: MemberSankeyGraphLink[] },
  filter: MemberPermissionSankeyLayerFilter,
): { nodes: MemberSankeyGraphNode[]; links: MemberSankeyGraphLink[] } {
  const { nodes: rawNodes, links: rawLinks } = graph;
  const userNode = rawNodes.find((n) => n.category === 'user');
  const allUiNodes = rawNodes.filter((n) => n.category === 'uiNav' || n.category === 'uiShell');
  const uiNodes = filter.uiPageFilter
    ? allUiNodes.filter((n) => filter.uiPageFilter!.has(n.id))
    : allUiNodes;
  const allowedUiIds = new Set(uiNodes.map((n) => n.id));

  const uiToPa = new Map<string, string[]>();
  for (const l of rawLinks) {
    const from = rawNodes.find((n) => n.id === l.source);
    const to = rawNodes.find((n) => n.id === l.target);
    if (from?.category === 'uiNav' && to?.category === 'pageAction') {
      const list = uiToPa.get(l.source) ?? [];
      list.push(l.target);
      uiToPa.set(l.source, list);
    }
  }

  const reachablePaIds = new Set<string>();
  for (const [uiId, paIds] of uiToPa) {
    if (allowedUiIds.has(uiId)) {
      for (const paId of paIds) reachablePaIds.add(paId);
    }
  }

  const paNodes = rawNodes.filter(
    (n) => n.category === 'pageAction' && (filter.uiPageFilter ? reachablePaIds.has(n.id) : true),
  );

  const nextNodes: MemberSankeyGraphNode[] = [];
  const nextLinks: MemberSankeyGraphLink[] = [];

  if (filter.showUser && userNode) nextNodes.push(userNode);
  if (filter.showUiPage) {
    for (const u of uiNodes) nextNodes.push(u);
  }
  if (filter.showPageAction) {
    for (const pa of paNodes) nextNodes.push(pa);
  }

  const nodeIds = new Set(nextNodes.map((n) => n.id));

  if (filter.showUser && filter.showUiPage && userNode) {
    for (const u of uiNodes) {
      if (nodeIds.has(u.id)) {
        nextLinks.push({ source: userNode.id, target: u.id, value: 1 });
      }
    }
  }

  if (filter.showUiPage && filter.showPageAction) {
    for (const [uiId, paIds] of uiToPa) {
      if (!nodeIds.has(uiId)) continue;
      for (const paId of paIds) {
        if (nodeIds.has(paId)) {
          nextLinks.push({ source: uiId, target: paId, value: 1 });
        }
      }
    }
  }

  if (filter.showUser && !filter.showUiPage && filter.showPageAction && userNode) {
    const seenPa = new Set<string>();
    for (const [, paIds] of uiToPa) {
      for (const paId of paIds) {
        if (nodeIds.has(paId) && !seenPa.has(paId)) {
          seenPa.add(paId);
          nextLinks.push({ source: userNode.id, target: paId, value: 1 });
        }
      }
    }
  }

  const used = new Set<string>();
  for (const l of nextLinks) {
    used.add(l.source);
    used.add(l.target);
  }
  const prunedNodes = nextNodes.filter((n) => used.has(n.id));
  const prunedLinks = nextLinks.filter((l) => used.has(l.source) && used.has(l.target));

  return { nodes: prunedNodes, links: prunedLinks };
}

/** Extract all UI page (nav + shell) nodes from the full graph, for building a filter UI. */
export function getUiPageNodesFromGraph(
  graph: { nodes: MemberSankeyGraphNode[] },
): MemberSankeyGraphNode[] {
  return graph.nodes
    .filter((n) => n.category === 'uiNav' || n.category === 'uiShell')
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
}

const NODE_COLORS: Record<SankeyNodeCategory, string> = {
  user: '#2563eb',
  uiNav: '#0d9488',
  uiShell: '#7c3aed',
  pageAction: '#d97706',
};

export function buildMemberPermissionSankeyEChartsOption(
  graph: { nodes: MemberSankeyGraphNode[]; links: MemberSankeyGraphLink[] },
  heightPx: number,
): EChartsOption {
  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));

  const data = graph.nodes.map((n) => ({
    name: n.id,
    itemStyle: { color: NODE_COLORS[n.category] },
  }));

  const links = graph.links.map((l) => ({
    source: l.source,
    target: l.target,
    value: l.value,
  }));

  const rightmostNodes = graph.nodes.filter((n) => {
    const isSource = graph.links.some((l) => l.source === n.id);
    const isTarget = graph.links.some((l) => l.target === n.id);
    return isTarget && !isSource;
  });
  const maxLabelLen = rightmostNodes.reduce((mx, n) => Math.max(mx, n.displayName.length), 0);
  const rightMargin = Math.max(60, Math.min(320, maxLabelLen * 7 + 24));

  return {
    tooltip: {
      trigger: 'item',
      formatter: (params: unknown) => {
        const p = params as { dataType?: string; name?: string; data?: { source?: string; target?: string } };
        if (p.dataType === 'edge' && p.data) {
          const a = nodeById.get(String(p.data.source || ''))?.displayName ?? p.data.source;
          const b = nodeById.get(String(p.data.target || ''))?.displayName ?? p.data.target;
          return `${a} → ${b}`;
        }
        const id = String(p.name ?? '');
        const node = nodeById.get(id);
        return node ? node.displayName : id;
      },
    },
    series: [
      {
        type: 'sankey',
        layout: 'none',
        emphasis: { focus: 'adjacency' },
        data,
        links,
        lineStyle: { color: 'gradient', curveness: 0.5 },
        label: {
          color: '#374151',
          fontSize: 11,
          formatter: (p: { name?: string }) => nodeById.get(String(p.name || ''))?.displayName ?? p.name ?? '',
        },
        nodeWidth: 16,
        nodeGap: 10,
        draggable: true,
        top: 24,
        bottom: 24,
        left: 48,
        right: rightMargin,
        height: Math.max(heightPx - 48, 200),
      },
    ],
  };
}
