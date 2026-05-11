import React, { useState, useEffect, useRef, useCallback } from 'react';
import { ChevronRight, ChevronDown, ChevronLeft, RefreshCw, Package } from 'lucide-react';
import { api } from '../../services/api';
import { ProductLine } from '../../types';
import {
    menuJsonToTreeNodes,
    strategyJsonToTreeNodes,
    type ResourceCatalogTreeNode,
} from '../../utils/resourceVersionMenuStrategyParse';

type PanelResourceVersionRow = { id: string; version: string; description: string | null; is_active?: boolean };

const isActiveResourceVersion = (value: unknown): boolean => {
    if (value === true) return true;
    if (typeof value === 'number') return value === 1;
    if (typeof value === 'string') {
        const normalized = value.trim().toLowerCase();
        return normalized === '1' || normalized === 'true';
    }
    return false;
};

type VersionCatalogTreesState = {
    loading: boolean;
    loaded: boolean;
    menuTree: ResourceCatalogTreeNode[];
    strategyTree: ResourceCatalogTreeNode[];
    error?: string;
};

export type ProductCatalogTreeSelection = {
    productLineId: string;
    versionId?: string;
    domain?: 'menu' | 'strategy';
    nodeId?: string;
    nodeUid?: string;
    nodePathLabels?: string[];
};

const catalogKey = {
    br: (versionId: string, domain: 'menu' | 'strategy') => `br!${versionId}!${domain}`,
    nd: (versionId: string, domain: 'menu' | 'strategy', nodeId: string) => `nd!${versionId}!${domain}!${nodeId}`,
};

const TREE_ROW_PL = [
    'pl-2', 'pl-4', 'pl-6', 'pl-8', 'pl-10', 'pl-12', 'pl-14', 'pl-16',
] as const;

function treeRowPlClass(depth: number): string {
    return TREE_ROW_PL[Math.min(Math.max(depth, 0), TREE_ROW_PL.length - 1)] ?? 'pl-16';
}

function stripCatalogKeysForVersion(prev: Set<string>, versionId: string): Set<string> {
    const next = new Set<string>();
    const brMenu = catalogKey.br(versionId, 'menu');
    const brStrat = catalogKey.br(versionId, 'strategy');
    for (const k of prev) {
        if (k === brMenu || k === brStrat || k.startsWith(`nd!${versionId}!`)) continue;
        next.add(k);
    }
    return next;
}

function filterTreeNodesByAllowedUids(
    nodes: ResourceCatalogTreeNode[],
    allowedNodeIds: Set<string>
): ResourceCatalogTreeNode[] {
    const next: ResourceCatalogTreeNode[] = [];
    nodes.forEach((node) => {
        const childNodes = filterTreeNodesByAllowedUids(node.children || [], allowedNodeIds);
        const nodeUid = String((node as { uid?: string }).uid || '').trim();
        const nodeId = String(node.id || '').trim();
        const selfMatched = (nodeUid && allowedNodeIds.has(nodeUid)) || (nodeId && allowedNodeIds.has(nodeId));
        if (selfMatched || childNodes.length > 0) {
            next.push({
                ...node,
                children: childNodes,
            });
        }
    });
    return next;
}

function VersionCatalogTreeBranch({
    versionId, pl, domain, nodes, depth, expandedKeys, toggleNodeExpand, selection, onSelectTreeNode,
}: {
    versionId: string;
    pl: ProductLine;
    domain: 'menu' | 'strategy';
    nodes: ResourceCatalogTreeNode[];
    depth: number;
    expandedKeys: Set<string>;
    toggleNodeExpand: (vId: string, d: 'menu' | 'strategy', nId: string) => void;
    selection: ProductCatalogTreeSelection | null;
    onSelectTreeNode: (pl: ProductLine, vId: string, d: 'menu' | 'strategy', nId: string, nUid?: string, nodePathLabels?: string[]) => void;
}): React.ReactElement {
    const renderNodes = (treeNodes: ResourceCatalogTreeNode[], currentDepth: number, pathLabels: string[]): React.ReactElement => (
        <>
            {treeNodes.map((node) => {
                const hasKids = node.children.length > 0;
                const expKey = catalogKey.nd(versionId, domain, node.id);
                const isOpen = expandedKeys.has(expKey);
                const isSel = selection?.versionId === versionId && selection?.domain === domain && selection?.nodeId === node.id;
                const nextPathLabels = [...pathLabels, node.label];
                return (
                    <React.Fragment key={expKey}>
                        <div
                            role="treeitem"
                            aria-expanded={hasKids ? isOpen : undefined}
                            tabIndex={0}
                            className={`flex items-center gap-0.5 py-0.5 pr-1 rounded text-[11px] leading-snug cursor-pointer min-h-[24px] ${treeRowPlClass(currentDepth)} ${
                                isSel ? 'bg-blue-50 text-blue-700' : 'text-gray-700 hover:bg-gray-50'
                            }`}
                            onClick={() => onSelectTreeNode(pl, versionId, domain, node.id, node.uid, nextPathLabels)}
                            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelectTreeNode(pl, versionId, domain, node.id, node.uid, nextPathLabels); } }}
                        >
                            {hasKids ? (
                                <button type="button" className="w-4 h-4 flex items-center justify-center shrink-0 text-gray-600 rounded hover:bg-gray-200/80" onClick={(e) => { e.stopPropagation(); toggleNodeExpand(versionId, domain, node.id); }}>
                                    {isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                                </button>
                            ) : (
                                <span className="w-4 h-4 shrink-0 inline-flex justify-center items-center" aria-hidden />
                            )}
                            <span className="truncate min-w-0 flex-1" title={node.label}>{node.label}</span>
                            {node.remark && (
                                <span className="shrink-0 max-w-[40%] truncate rounded-full bg-gray-100 px-1.5 text-[9px] font-medium text-gray-500" title={node.remark}>{node.remark}</span>
                            )}
                        </div>
                        {hasKids && isOpen && (
                            renderNodes(node.children, currentDepth + 1, nextPathLabels)
                        )}
                    </React.Fragment>
                );
            })}
        </>
    );
    return renderNodes(nodes, depth, []);
}

export interface ProductCatalogTreeSideBarProps {
    productLines: ProductLine[];
    selection: ProductCatalogTreeSelection | null;
    onSelectionChange: (sel: ProductCatalogTreeSelection | null) => void;
    t: (key: string) => string;
    topBarHeightClassName?: string;
    menuNodeUidAllowMap?: Record<string, string[]>;
}

const ProductCatalogTreeSideBar: React.FC<ProductCatalogTreeSideBarProps> = ({
    productLines,
    selection,
    onSelectionChange,
    t,
    topBarHeightClassName = 'h-10',
    menuNodeUidAllowMap,
}) => {
    const [collapsed, setCollapsed] = useState(false);
    const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
    const [rvByPl, setRvByPl] = useState<Record<string, PanelResourceVersionRow[]>>({});
    const [rvPlLoading, setRvPlLoading] = useState<Record<string, boolean>>({});
    const rvLoadedPlIdsRef = useRef<Set<string>>(new Set());
    const [expandedCatalogKeys, setExpandedCatalogKeys] = useState<Set<string>>(new Set());
    const [versionTreesById, setVersionTreesById] = useState<Record<string, VersionCatalogTreesState>>({});

    const fetchVersionTreesIfNeeded = useCallback(async (versionId: string) => {
        setVersionTreesById((prev) => {
            const cur = prev[versionId];
            if (cur?.loaded || cur?.loading) return prev;
            return { ...prev, [versionId]: { loading: true, loaded: false, menuTree: [], strategyTree: [] } };
        });
        try {
            const data = await api.getLicenseResourceVersion(versionId);
            const menuTree = menuJsonToTreeNodes(data?.menu_json);
            const strategyTree = strategyJsonToTreeNodes(data?.strategy_json);
            setVersionTreesById((prev) => ({ ...prev, [versionId]: { loading: false, loaded: true, menuTree, strategyTree } }));
        } catch {
            setVersionTreesById((prev) => ({
                ...prev,
                [versionId]: { loading: false, loaded: true, menuTree: [], strategyTree: [], error: t('qa.modules.catalog.treesError') },
            }));
        }
    }, [t]);

    const toggleBranchExpand = useCallback((versionId: string, domain: 'menu' | 'strategy') => {
        const k = catalogKey.br(versionId, domain);
        setExpandedCatalogKeys((prev) => { const next = new Set(prev); if (next.has(k)) next.delete(k); else next.add(k); return next; });
    }, []);

    const toggleNodeExpand = useCallback((versionId: string, domain: 'menu' | 'strategy', nodeId: string) => {
        const k = catalogKey.nd(versionId, domain, nodeId);
        setExpandedCatalogKeys((prev) => { const next = new Set(prev); if (next.has(k)) next.delete(k); else next.add(k); return next; });
    }, []);

    const handleSelectCatalogTreeNode = useCallback((pl: ProductLine, versionId: string, domain: 'menu' | 'strategy', nodeId: string, nodeUid?: string, nodePathLabels?: string[]) => {
        onSelectionChange({ productLineId: pl.id, versionId, domain, nodeId, nodeUid, nodePathLabels });
    }, [onSelectionChange]);

    useEffect(() => {
        if (productLines.length === 0) {
            setExpandedIds(new Set());
            return;
        }
        setExpandedIds((prev) => {
            const validPrev = new Set(Array.from(prev).filter((id) => productLines.some((pl) => pl.id === id)));
            if (validPrev.size > 0) return validPrev;
            const preferredId = String(selection?.productLineId || '').trim() || productLines[0]?.id;
            return preferredId ? new Set([preferredId]) : new Set();
        });
    }, [productLines, selection?.productLineId]);

    useEffect(() => {
        const selectedPlId = String(selection?.productLineId || '').trim();
        if (!selectedPlId) return;
        setExpandedIds((prev) => {
            if (prev.has(selectedPlId)) return prev;
            const next = new Set(prev);
            next.add(selectedPlId);
            return next;
        });
    }, [selection?.productLineId]);

    const toggleExpand = (id: string) => {
        setExpandedIds((prev) => {
            const next = new Set(prev);
            if (next.has(id)) {
                next.delete(id);
                const list = rvByPl[id];
                const active = list?.find((r) => isActiveResourceVersion(r.is_active));
                if (active) setExpandedCatalogKeys((keys) => stripCatalogKeysForVersion(keys, active.id));
            } else {
                next.add(id);
            }
            return next;
        });
    };

    useEffect(() => {
        productLines.forEach((pl) => {
            if (!expandedIds.has(pl.id)) return;
            if (rvLoadedPlIdsRef.current.has(pl.id)) return;
            rvLoadedPlIdsRef.current.add(pl.id);
            setRvPlLoading((m) => ({ ...m, [pl.id]: true }));
            void api
                .getProductLineResourceVersions(pl.id)
                .then((rows: any[]) => {
                    setRvByPl((prev) => ({
                        ...prev,
                        [pl.id]: (rows || []).map((r: any) => ({
                            id: r.id,
                            version: String(r.version ?? ''),
                            description: r.description ?? null,
                            is_active: isActiveResourceVersion(r.is_active),
                        })),
                    }));
                })
                .catch(() => { setRvByPl((prev) => ({ ...prev, [pl.id]: [] })); })
                .finally(() => { setRvPlLoading((m) => ({ ...m, [pl.id]: false })); });
        });
    }, [expandedIds, productLines]);

    useEffect(() => {
        productLines.forEach((pl) => {
            if (!expandedIds.has(pl.id)) return;
            const list = rvByPl[pl.id];
            if (!list?.length) return;
            const active = list.find((r) => r.is_active);
            if (active) void fetchVersionTreesIfNeeded(active.id);
        });
    }, [expandedIds, rvByPl, productLines, fetchVersionTreesIfNeeded]);

    if (collapsed) {
        return (
            <div className="w-10 border-r border-gray-200 bg-gray-50 flex flex-col items-center pt-2 shrink-0">
                <button type="button" onClick={() => setCollapsed(false)} className="p-1.5 text-gray-500 hover:text-gray-700 hover:bg-gray-200 rounded transition-colors" title={t('qa.sidebar.expand')}>
                    <ChevronRight size={16} />
                </button>
            </div>
        );
    }

    return (
        <div className="w-64 min-w-[14rem] border-r border-gray-200 bg-gray-50 flex flex-col shrink-0">
            <div className={`${topBarHeightClassName} border-b border-gray-200 flex items-center justify-between px-2`}>
                <button
                    type="button"
                    onClick={() => onSelectionChange(null)}
                    className={`text-xs font-medium px-2 py-1 rounded transition-colors ${!selection ? 'bg-blue-50 text-blue-700' : 'text-gray-600 hover:bg-gray-100'}`}
                >
                    {t('common.all')}
                </button>
                <button type="button" onClick={() => setCollapsed(true)} className="p-1 text-gray-400 hover:text-gray-600 rounded transition-colors" title={t('qa.sidebar.collapse')}>
                    <ChevronLeft size={16} />
                </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto py-1">
                {productLines.length === 0 ? (
                    <div className="px-3 py-4 text-xs text-gray-400 text-center">{t('qa.sidebar.empty')}</div>
                ) : (
                    productLines.map((pl) => {
                        const isPlExpanded = expandedIds.has(pl.id);
                        const plRvList = rvByPl[pl.id];
                        const plRvLoading = !!rvPlLoading[pl.id];
                        const plRowSelected = selection?.productLineId === pl.id;

                        return (
                            <React.Fragment key={pl.id}>
                                <div
                                    className={`flex items-center gap-1.5 px-2 py-2 rounded transition-colors cursor-pointer mx-1 my-0.5 ${
                                        plRowSelected && !selection?.nodeId ? 'bg-blue-50 text-blue-700' : 'bg-gray-50 hover:bg-gray-100'
                                    }`}
                                    onClick={() => {
                                        onSelectionChange({ productLineId: pl.id });
                                        if (!isPlExpanded) toggleExpand(pl.id);
                                    }}
                                >
                                    <button type="button" onClick={(e) => { e.stopPropagation(); toggleExpand(pl.id); }} className="w-4 h-4 flex items-center justify-center shrink-0 text-gray-600 hover:text-gray-800">
                                        {isPlExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                                    </button>
                                    <Package size={14} className="text-indigo-500 shrink-0" />
                                    <span className={`text-sm font-semibold flex-1 min-w-0 truncate ${plRowSelected && !selection?.nodeId ? 'text-blue-700' : 'text-gray-900'}`} title={pl.name}>
                                        {pl.name}
                                    </span>
                                </div>

                                {isPlExpanded && (
                                    plRvLoading && plRvList === undefined ? (
                                        <div className="flex items-center gap-2 py-1.5 pl-8">
                                            <RefreshCw size={12} className="animate-spin text-blue-500 shrink-0" />
                                            <span className="text-xs text-gray-400">{t('qa.modules.resourceVersions.treeLoading')}</span>
                                        </div>
                                    ) : (plRvList?.length ?? 0) === 0 ? (
                                        <div className="py-1.5 pl-8 text-xs text-gray-400">{t('qa.modules.resourceVersions.treeEmpty')}</div>
                                    ) : (() => {
                                        const activeRv = (plRvList || []).find((r) => isActiveResourceVersion(r.is_active));
                                        if (!activeRv) {
                                            return <div className="py-1.5 pl-7 pr-2 mx-1 text-xs text-amber-800 bg-amber-50/70 border border-amber-100 rounded-md">{t('qa.modules.catalog.noActiveVersion')}</div>;
                                        }
                                        const trees = versionTreesById[activeRv.id];
                                        const allowedNodeUids = menuNodeUidAllowMap?.[pl.id];
                                        const allowedNodeUidSet = Array.isArray(allowedNodeUids)
                                            ? new Set(allowedNodeUids.map((id) => String(id || '').trim()).filter(Boolean))
                                            : null;
                                        const visibleMenuTree = trees?.menuTree
                                            ? (allowedNodeUidSet
                                                ? filterTreeNodesByAllowedUids(trees.menuTree, allowedNodeUidSet)
                                                : trees.menuTree)
                                            : [];
                                        return (
                                            <div key={activeRv.id} role="tree" className="mx-1 mb-0.5 mt-0 pb-0.5 ml-6 border-l border-gray-100 pl-1.5">
                                                {!trees || trees.loading ? (
                                                    <div className="flex items-center gap-2 py-1 text-xs text-gray-500">
                                                        <RefreshCw size={12} className="animate-spin shrink-0" aria-hidden />
                                                        {t('qa.modules.catalog.treesLoading')}
                                                    </div>
                                                ) : trees.error ? (
                                                    <p className="text-xs text-red-600 px-0.5">{trees.error}</p>
                                                ) : (
                                                    <div className="space-y-0">
                                                        {visibleMenuTree.length === 0 ? (
                                                            <div className="text-[11px] text-gray-400 py-0.5 italic pl-6">{t('qa.modules.catalog.treesEmpty')}</div>
                                                        ) : (
                                                            <VersionCatalogTreeBranch versionId={activeRv.id} pl={pl} domain="menu" nodes={visibleMenuTree} depth={0} expandedKeys={expandedCatalogKeys} toggleNodeExpand={toggleNodeExpand} selection={selection} onSelectTreeNode={handleSelectCatalogTreeNode} />
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })()
                                )}
                            </React.Fragment>
                        );
                    })
                )}
            </div>
        </div>
    );
};

export default ProductCatalogTreeSideBar;

