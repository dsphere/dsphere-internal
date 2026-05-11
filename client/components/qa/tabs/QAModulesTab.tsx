import React, { useState, useEffect, useRef, useCallback } from 'react';
import { ChevronRight, ChevronDown, RefreshCw, Boxes, Package } from 'lucide-react';
import { api } from '../../../services/api';
import { ProductLine } from '../../../types';
import {
    getMenuJsonNodeByCatalogId,
    getStrategyJsonNodeByCatalogId,
    menuJsonToTreeNodes,
    strategyJsonToTreeNodes,
    type ResourceCatalogTreeNode,
} from '../../../utils/resourceVersionMenuStrategyParse';

type PanelResourceVersionRow = { id: string; version: string; description: string | null; is_active?: boolean };

type VersionCatalogTreesState = {
    loading: boolean;
    loaded: boolean;
    menuTree: ResourceCatalogTreeNode[];
    strategyTree: ResourceCatalogTreeNode[];
    error?: string;
};

type CatalogTreeSelection = {
    productLineId: string;
    versionId: string;
    domain: 'menu' | 'strategy';
    nodeId: string;
    nodeUid?: string;
};

const catalogKey = {
    rv: (versionId: string) => `rv!${versionId}`,
    br: (versionId: string, domain: 'menu' | 'strategy') => `br!${versionId}!${domain}`,
    nd: (versionId: string, domain: 'menu' | 'strategy', nodeId: string) => `nd!${versionId}!${domain}!${nodeId}`,
};

/** Tailwind pl-* steps for tree depth (avoid inline paddingLeft in QA modules). */
const TREE_ROW_PL = [
    'pl-2',
    'pl-4',
    'pl-6',
    'pl-8',
    'pl-10',
    'pl-12',
    'pl-14',
    'pl-16',
    'pl-[4.25rem]',
    'pl-[5rem]',
    'pl-[5.75rem]',
] as const;

function treeRowPlClass(depth: number): string {
    return TREE_ROW_PL[Math.min(Math.max(depth, 0), TREE_ROW_PL.length - 1)] ?? 'pl-16';
}

function stripCatalogKeysForVersion(prev: Set<string>, versionId: string): Set<string> {
    const next = new Set<string>();
    const rv = catalogKey.rv(versionId);
    const brMenu = catalogKey.br(versionId, 'menu');
    const brStrat = catalogKey.br(versionId, 'strategy');
    for (const k of prev) {
        if (k === rv || k === brMenu || k === brStrat || k.startsWith(`nd!${versionId}!`)) continue;
        next.add(k);
    }
    return next;
}

/* eslint-disable no-restricted-syntax -- tree chevrons match ProjectList / roadmap expandable rows */
function VersionCatalogTreeBranch({
    versionId,
    pl,
    domain,
    nodes,
    depth,
    expandedKeys,
    toggleNodeExpand,
    selection,
    onSelectTreeNode,
}: {
    versionId: string;
    pl: ProductLine;
    domain: 'menu' | 'strategy';
    nodes: ResourceCatalogTreeNode[];
    depth: number;
    expandedKeys: Set<string>;
    toggleNodeExpand: (versionId: string, domain: 'menu' | 'strategy', nodeId: string) => void;
    selection: CatalogTreeSelection | null;
    onSelectTreeNode: (pl: ProductLine, versionId: string, domain: 'menu' | 'strategy', nodeId: string, nodeUid?: string) => void;
}): React.ReactElement {
    return (
        <>
            {nodes.map((node) => {
                const hasKids = node.children.length > 0;
                const expKey = catalogKey.nd(versionId, domain, node.id);
                const isOpen = expandedKeys.has(expKey);
                const isSel =
                    selection?.versionId === versionId &&
                    selection?.domain === domain &&
                    selection?.nodeId === node.id;
                return (
                    <React.Fragment key={expKey}>
                        <div
                            role="treeitem"
                            aria-expanded={hasKids ? isOpen : undefined}
                            tabIndex={0}
                            className={`flex items-center gap-0.5 py-0.5 pr-1 rounded text-[11px] leading-snug cursor-pointer min-h-[24px] ${treeRowPlClass(depth)} ${
                                isSel ? 'bg-blue-50 text-blue-700' : 'text-gray-700 hover:bg-gray-50'
                            }`}
                            onClick={() => onSelectTreeNode(pl, versionId, domain, node.id, node.uid)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    onSelectTreeNode(pl, versionId, domain, node.id, node.uid);
                                }
                            }}
                        >
                            {hasKids ? (
                                <button
                                    type="button"
                                    className="w-4 h-4 flex items-center justify-center shrink-0 text-gray-600 rounded hover:bg-gray-200/80"
                                    aria-expanded={isOpen}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        toggleNodeExpand(versionId, domain, node.id);
                                    }}
                                >
                                    {isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                                </button>
                            ) : (
                                <span className="w-4 h-4 shrink-0 inline-flex justify-center items-center" aria-hidden />
                            )}
                            <span className="truncate min-w-0 flex-1" title={node.label}>
                                {node.label}
                            </span>
                            {node.remark && (
                                <span className="shrink-0 max-w-[40%] truncate rounded-full bg-gray-100 px-1.5 text-[9px] font-medium text-gray-500" title={node.remark}>{node.remark}</span>
                            )}
                        </div>
                        {hasKids && isOpen ? (
                            <VersionCatalogTreeBranch
                                versionId={versionId}
                                pl={pl}
                                domain={domain}
                                nodes={node.children}
                                depth={depth + 1}
                                expandedKeys={expandedKeys}
                                toggleNodeExpand={toggleNodeExpand}
                                selection={selection}
                                onSelectTreeNode={onSelectTreeNode}
                            />
                        ) : null}
                    </React.Fragment>
                );
            })}
        </>
    );
}

function CatalogDomainBranch({
    versionId,
    pl,
    domain,
    label,
    treeNodes,
    expandedKeys,
    toggleBranchExpand,
    toggleNodeExpand,
    selection,
    onSelectTreeNode,
    emptyLabel,
}: {
    versionId: string;
    pl: ProductLine;
    domain: 'menu' | 'strategy';
    label: string;
    treeNodes: ResourceCatalogTreeNode[];
    expandedKeys: Set<string>;
    toggleBranchExpand: (versionId: string, domain: 'menu' | 'strategy') => void;
    toggleNodeExpand: (versionId: string, domain: 'menu' | 'strategy', nodeId: string) => void;
    selection: CatalogTreeSelection | null;
    onSelectTreeNode: (pl: ProductLine, versionId: string, domain: 'menu' | 'strategy', nodeId: string) => void;
    emptyLabel: string;
}): React.ReactElement {
    const brKey = catalogKey.br(versionId, domain);
    const isOpen = expandedKeys.has(brKey);
    const isEmpty = treeNodes.length === 0;
    return (
        <div className="select-none" role="group" aria-label={label}>
            <div
                className="flex items-center gap-0.5 py-0.5 pr-1 rounded text-[11px] font-semibold text-gray-600 min-h-[24px] hover:bg-gray-50 pl-0"
                role="treeitem"
                aria-expanded={isOpen}
            >
                <button
                    type="button"
                    className="w-4 h-4 flex items-center justify-center shrink-0 text-gray-600 rounded hover:bg-gray-200/80"
                    aria-expanded={isOpen}
                    onClick={(e) => {
                        e.stopPropagation();
                        toggleBranchExpand(versionId, domain);
                    }}
                >
                    {isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                </button>
                <span className="truncate">{label}</span>
            </div>
            {isOpen ? (
                isEmpty ? (
                    <div className="text-[11px] text-gray-400 py-0.5 italic pl-6">{emptyLabel}</div>
                ) : (
                    <VersionCatalogTreeBranch
                        versionId={versionId}
                        pl={pl}
                        domain={domain}
                        nodes={treeNodes}
                        depth={0}
                        expandedKeys={expandedKeys}
                        toggleNodeExpand={toggleNodeExpand}
                        selection={selection}
                        onSelectTreeNode={onSelectTreeNode}
                    />
                )
            ) : null}
        </div>
    );
}
/* eslint-enable no-restricted-syntax */

function formatVersionOptionLabel(v: { version: string; description: string | null }): string {
    const d = (v.description || '').trim();
    if (!d) return v.version;
    const short = d.length > 80 ? `${d.slice(0, 77)}…` : d;
    return `${v.version} — ${short}`;
}

function QaModulesSelectedItemPanel({
    selection,
    productLineName,
    t,
    onClear,
}: {
    selection: CatalogTreeSelection;
    productLineName: string;
    t: (key: string) => string;
    onClear: () => void;
}): React.ReactElement {
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [versionLabel, setVersionLabel] = useState('');
    const [nodeJson, setNodeJson] = useState('');

    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        setError(null);
        setNodeJson('');
        void (async () => {
            try {
                const data = await api.getLicenseResourceVersion(selection.versionId);
                if (cancelled) return;
                setVersionLabel(String(data?.version ?? ''));
                const raw =
                    selection.domain === 'menu'
                        ? getMenuJsonNodeByCatalogId(data?.menu_json, selection.nodeId)
                        : getStrategyJsonNodeByCatalogId(data?.strategy_json, selection.nodeId);
                if (raw === undefined) {
                    setError(t('qa.modules.detail.nodeNotFound'));
                } else {
                    setNodeJson(JSON.stringify(raw, null, 2));
                }
            } catch {
                if (!cancelled) setError(t('qa.modules.detail.loadError'));
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [selection.versionId, selection.domain, selection.nodeId, t]);

    const domainLabel =
        selection.domain === 'menu' ? t('qa.modules.catalog.menuTree') : t('qa.modules.catalog.strategyTree');

    return (
        <div className="flex flex-col h-full min-h-0 bg-white rounded-lg border border-gray-200 shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-gray-200 flex flex-wrap items-start justify-between gap-2 shrink-0 bg-white">
                <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-semibold text-gray-800">{t('qa.modules.detail.selectedTitle')}</h3>
                    <p className="text-xs text-gray-500 mt-1 leading-relaxed">
                        <span className="font-medium text-gray-700">{productLineName}</span>
                        <span className="mx-1.5 text-gray-300" aria-hidden>
                            ·
                        </span>
                        <span title={versionLabel}>{versionLabel || '…'}</span>
                        <span className="mx-1.5 text-gray-300" aria-hidden>
                            ·
                        </span>
                        <span className="text-blue-600 font-medium">{domainLabel}</span>
                    </p>
                </div>
                {/* eslint-disable-next-line no-restricted-syntax -- compact header clear control */}
                <button
                    type="button"
                    onClick={onClear}
                    className="shrink-0 text-xs font-medium text-blue-600 hover:text-blue-700 px-2 py-1 rounded-md hover:bg-blue-50"
                >
                    {t('qa.modules.detail.clearSelection')}
                </button>
            </div>
            <div className="flex-1 min-h-0 overflow-auto p-4 bg-gray-50/80">
                {loading ? (
                    <div className="flex items-center gap-2 text-sm text-gray-500">
                        <RefreshCw className="animate-spin shrink-0" size={16} aria-hidden />
                        {t('qa.modules.detail.loading')}
                    </div>
                ) : error ? (
                    <p className="text-sm text-red-600">{error}</p>
                ) : (
                    <pre className="text-xs font-mono text-gray-800 whitespace-pre-wrap break-words bg-white border border-gray-200 rounded-lg p-4 overflow-x-auto leading-relaxed">
                        {nodeJson}
                    </pre>
                )}
            </div>
        </div>
    );
}

interface QAModulesTabProps {
    t: (key: string) => string;
    productLines: ProductLine[];
}

const QAModulesTab: React.FC<QAModulesTabProps> = ({ t, productLines }) => {
    const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
    const [selectedPl, setSelectedPl] = useState<ProductLine | null>(null);
    const [selectedPlForRoot, setSelectedPlForRoot] = useState<string | null>(null);
    const [rvByPl, setRvByPl] = useState<Record<string, PanelResourceVersionRow[]>>({});
    const [rvPlLoading, setRvPlLoading] = useState<Record<string, boolean>>({});
    const rvLoadedPlIdsRef = useRef<Set<string>>(new Set());
    /** Expand/collapse keys: rv!, br!, nd! — see catalogKey */
    const [expandedCatalogKeys, setExpandedCatalogKeys] = useState<Set<string>>(new Set());
    const [versionTreesById, setVersionTreesById] = useState<Record<string, VersionCatalogTreesState>>({});
    const [catalogTreeSelection, setCatalogTreeSelection] = useState<CatalogTreeSelection | null>(null);

    const fetchVersionTreesIfNeeded = useCallback(
        async (versionId: string) => {
            setVersionTreesById((prev) => {
                const cur = prev[versionId];
                if (cur?.loaded || cur?.loading) return prev;
                return {
                    ...prev,
                    [versionId]: { loading: true, loaded: false, menuTree: [], strategyTree: [] },
                };
            });
            try {
                const data = await api.getLicenseResourceVersion(versionId);
                const menuTree = menuJsonToTreeNodes(data?.menu_json);
                const strategyTree = strategyJsonToTreeNodes(data?.strategy_json);
                setVersionTreesById((prev) => ({
                    ...prev,
                    [versionId]: { loading: false, loaded: true, menuTree, strategyTree },
                }));
            } catch {
                setVersionTreesById((prev) => ({
                    ...prev,
                    [versionId]: {
                        loading: false,
                        loaded: true,
                        menuTree: [],
                        strategyTree: [],
                        error: t('qa.modules.catalog.treesError'),
                    },
                }));
            }
        },
        [t],
    );

    const toggleBranchExpand = useCallback((versionId: string, domain: 'menu' | 'strategy') => {
        const k = catalogKey.br(versionId, domain);
        setExpandedCatalogKeys((prev) => {
            const next = new Set(prev);
            if (next.has(k)) next.delete(k);
            else next.add(k);
            return next;
        });
    }, []);

    const toggleNodeExpand = useCallback((versionId: string, domain: 'menu' | 'strategy', nodeId: string) => {
        const k = catalogKey.nd(versionId, domain, nodeId);
        setExpandedCatalogKeys((prev) => {
            const next = new Set(prev);
            if (next.has(k)) next.delete(k);
            else next.add(k);
            return next;
        });
    }, []);

    const handleSelectCatalogTreeNode = useCallback(
        (pl: ProductLine, versionId: string, domain: 'menu' | 'strategy', nodeId: string, nodeUid?: string) => {
            setSelectedPlForRoot(pl.id);
            setSelectedPl(pl);
            setCatalogTreeSelection({ productLineId: pl.id, versionId, domain, nodeId, nodeUid });
        },
        [],
    );

    useEffect(() => {
        if (productLines.length === 0) {
            setExpandedIds(new Set());
            return;
        }
        setExpandedIds(new Set(productLines.map((pl) => pl.id)));
    }, [productLines]);

    const toggleExpand = (id: string) => {
        setExpandedIds((prev) => {
            const next = new Set(prev);
            if (next.has(id)) {
                next.delete(id);
                const list = rvByPl[id];
                const active = list?.find((r) => r.is_active);
                if (active) {
                    setExpandedCatalogKeys((keys) => stripCatalogKeysForVersion(keys, active.id));
                }
            } else {
                next.add(id);
            }
            return next;
        });
    };

    const handleSelectProductLine = (pl: ProductLine) => {
        setCatalogTreeSelection(null);
        setSelectedPlForRoot(pl.id);
        setSelectedPl(pl);
    };

    const resourcePanelProductLineId = selectedPlForRoot || '';
    const resourcePanelSubtitle = selectedPl?.name || '';

    useEffect(() => {
        setCatalogTreeSelection(null);
    }, [resourcePanelProductLineId]);

    useEffect(() => {
        productLines.forEach((pl) => {
            if (!expandedIds.has(pl.id)) return;
            if (rvLoadedPlIdsRef.current.has(pl.id)) return;
            rvLoadedPlIdsRef.current.add(pl.id);
            setRvPlLoading((m) => ({ ...m, [pl.id]: true }));
            void api
                .getProductLineResourceVersions(pl.id)
                .then((rows) => {
                    setRvByPl((prev) => ({
                        ...prev,
                        [pl.id]: (rows || []).map((r) => ({
                            id: r.id,
                            version: String(r.version ?? ''),
                            description: r.description ?? null,
                            is_active: r.is_active === true,
                        })),
                    }));
                })
                .catch(() => {
                    setRvByPl((prev) => ({ ...prev, [pl.id]: [] }));
                })
                .finally(() => {
                    setRvPlLoading((m) => ({ ...m, [pl.id]: false }));
                });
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

    return (
        <div className="flex flex-1 min-h-0 bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
            <div className="w-80 min-w-[18rem] border-r border-gray-200 flex flex-col shrink-0">
                <div className="px-4 py-3 border-b border-gray-200">
                    <h2 className="text-sm font-semibold text-gray-800">{t('qa.modules.versionCatalogTitle')}</h2>
                    <p className="text-xs text-gray-500 mt-0.5">{t('qa.modules.versionCatalogSubtitle')}</p>
                </div>
                <div className="flex-1 min-h-0 overflow-y-auto py-1">
                    {productLines.length === 0 ? (
                        <div className="flex flex-col items-center justify-center h-40 text-gray-400">
                            <Boxes size={32} className="mb-2" />
                            <p className="text-xs">{t('qa.modules.noProductLines')}</p>
                        </div>
                    ) : (
                        productLines.map((pl) => {
                            const isPlExpanded = expandedIds.has(pl.id);
                            const plRvList = rvByPl[pl.id];
                            const plRvLoading = !!rvPlLoading[pl.id];
                            const plRowSelected = selectedPlForRoot === pl.id && !catalogTreeSelection;

                            return (
                                <React.Fragment key={pl.id}>
                                    <div
                                        className={`flex items-center gap-1.5 px-2 py-2 rounded transition-colors cursor-pointer mx-1 my-0.5 ${
                                            plRowSelected ? 'bg-blue-50 text-blue-700' : 'bg-gray-50 hover:bg-gray-100'
                                        }`}
                                        onClick={() => { handleSelectProductLine(pl); if (!isPlExpanded) toggleExpand(pl.id); }}
                                    >
                                        <button
                                            type="button"
                                            onClick={(e) => { e.stopPropagation(); toggleExpand(pl.id); }}
                                            className="w-4 h-4 flex items-center justify-center shrink-0 text-gray-600 hover:text-gray-800"
                                        >
                                            {isPlExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                                        </button>
                                        <Package size={14} className="text-indigo-500 shrink-0" />
                                        <span className={`text-sm font-semibold flex-1 min-w-0 truncate ${plRowSelected ? 'text-blue-700' : 'text-gray-900'}`} title={pl.name}>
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
                                            <div className="py-1.5 pl-8 text-xs text-gray-400">
                                                {t('qa.modules.resourceVersions.treeEmpty')}
                                            </div>
                                        ) : (() => {
                                            const activeRv = (plRvList || []).find((r) => r.is_active);
                                            if (!activeRv) {
                                                return (
                                                    <div className="py-1.5 pl-7 pr-2 mx-1 text-xs text-amber-800 bg-amber-50/70 border border-amber-100 rounded-md">
                                                        {t('qa.modules.catalog.noActiveVersion')}
                                                    </div>
                                                );
                                            }
                                            const trees = versionTreesById[activeRv.id];
                                            return (
                                                <div
                                                    key={activeRv.id}
                                                    role="tree"
                                                    aria-label={formatVersionOptionLabel(activeRv)}
                                                    className="mx-1 mb-0.5 mt-0 pb-0.5 ml-6 border-l border-gray-100 pl-1.5"
                                                >
                                                    {!trees || trees.loading ? (
                                                        <div className="flex items-center gap-2 py-1 text-xs text-gray-500">
                                                            <RefreshCw size={12} className="animate-spin shrink-0" aria-hidden />
                                                            {t('qa.modules.catalog.treesLoading')}
                                                        </div>
                                                    ) : trees.error ? (
                                                        <p className="text-xs text-red-600 px-0.5">{trees.error}</p>
                                                    ) : (
                                                        <div className="space-y-0">
                                                            {trees.menuTree.length === 0 ? (
                                                                <div className="text-[11px] text-gray-400 py-0.5 italic pl-6">{t('qa.modules.catalog.treesEmpty')}</div>
                                                            ) : (
                                                                <VersionCatalogTreeBranch
                                                                    versionId={activeRv.id}
                                                                    pl={pl}
                                                                    domain="menu"
                                                                    nodes={trees.menuTree}
                                                                    depth={0}
                                                                    expandedKeys={expandedCatalogKeys}
                                                                    toggleNodeExpand={toggleNodeExpand}
                                                                    selection={catalogTreeSelection}
                                                                    onSelectTreeNode={handleSelectCatalogTreeNode}
                                                                />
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

            <div className="flex-1 flex flex-col min-w-0 min-h-0">
                {!resourcePanelProductLineId ? (
                    <div className="flex-1 flex items-center justify-center text-gray-400 text-sm px-6 text-center">
                        {t('qa.modules.resourceVersions.selectHint')}
                    </div>
                ) : (
                    <div className="flex-1 min-h-0 flex flex-col p-4 bg-gray-50/50">
                        {catalogTreeSelection && catalogTreeSelection.productLineId === resourcePanelProductLineId ? (
                            <QaModulesSelectedItemPanel
                                key={`${catalogTreeSelection.versionId}-${catalogTreeSelection.domain}-${catalogTreeSelection.nodeId}`}
                                selection={catalogTreeSelection}
                                productLineName={resourcePanelSubtitle}
                                t={t}
                                onClear={() => setCatalogTreeSelection(null)}
                            />
                        ) : (
                            <div className="flex-1 flex flex-col items-center justify-center text-center px-6 py-12 rounded-lg border border-dashed border-gray-200 bg-white">
                                <p className="text-sm text-gray-600 max-w-sm">{t('qa.modules.detail.emptyHint')}</p>
                                <p className="text-xs text-gray-400 mt-2 max-w-sm">{t('qa.modules.detail.emptySubhint')}</p>
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
};

export default QAModulesTab;
