import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import { ProductLine, QATestCase } from '../../../types';
import { api } from '../../../services/api';
import MemberAvatarName from '../shared/MemberAvatarName';
import CardListFooterPager from '../../uicontrols/CardListFooterPager';

type CatalogSelection = {
    lineKey: string;
    lineId?: string | null;
    pageKey?: string;
    featureKey?: string;
    moduleDomain?: 'menu' | 'strategy' | null;
    moduleNodeUid?: string | null;
    moduleNodePath?: string | null;
    legacyProductPage?: string | null;
    legacyFeatureName?: string | null;
};

interface LinkTestCasesModalProps {
    isOpen: boolean;
    t: (key: string) => string;
    productLines: ProductLine[];
    linkedTestCaseIds: string[];
    onClose: () => void;
    onConfirm: (pendingIds: string[]) => void;
}

const LinkTestCasesModal: React.FC<LinkTestCasesModalProps> = ({
    isOpen,
    t,
    productLines,
    linkedTestCaseIds,
    onClose,
    onConfirm
}) => {
    const [isCatalogOpen, setIsCatalogOpen] = useState(false);
    const [expandedLineKeys, setExpandedLineKeys] = useState<Set<string>>(new Set());
    const [expandedPageKeys, setExpandedPageKeys] = useState<Set<string>>(new Set());
    const [selectedCatalog, setSelectedCatalog] = useState<CatalogSelection | null>(null);
    const [search, setSearch] = useState('');
    const [pendingIds, setPendingIds] = useState<string[]>([]);
    const [availableCases, setAvailableCases] = useState<QATestCase[]>([]);
    const [catalogCases, setCatalogCases] = useState<QATestCase[]>([]);
    const [listLoading, setListLoading] = useState(false);
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(20);
    const [total, setTotal] = useState(0);
    const [knownCaseTitlesById, setKnownCaseTitlesById] = useState<Map<string, string>>(new Map());
    const [memberDirectoryById, setMemberDirectoryById] = useState<Map<string, { name: string; avatarUrl?: string }>>(new Map());

    const linkedIdSet = useMemo(
        () => new Set((linkedTestCaseIds || []).map((id) => String(id))),
        [linkedTestCaseIds]
    );
    const pendingIdSet = useMemo(
        () => new Set((pendingIds || []).map((id) => String(id))),
        [pendingIds]
    );
    const trimmedSearch = String(search || '').trim();
    const selectedLineId = selectedCatalog?.lineId ? String(selectedCatalog.lineId) : '';
    const selectedModuleDomain = String(selectedCatalog?.moduleDomain || '').trim();
    const selectedModuleNodeUid = String(selectedCatalog?.moduleNodeUid || '').trim();
    const selectedModuleNodePath = String(selectedCatalog?.moduleNodePath || '').trim();
    const selectedLegacyProductPage = String(selectedCatalog?.legacyProductPage || '').trim();
    const selectedLegacyFeatureName = String(selectedCatalog?.legacyFeatureName || '').trim();
    const selectAllRef = useRef<HTMLInputElement | null>(null);

    const productLineMap = useMemo(
        () => new Map(productLines.map((line) => [String(line.id), line])),
        [productLines]
    );

    const resolveLineMeta = (item: QATestCase) => {
        const productLine = item.productLineId ? productLineMap.get(String(item.productLineId)) : null;
        const lineName = item.productLineName || productLine?.name || 'Unassigned Product Line';
        const lineId = item.productLineId ? String(item.productLineId) : null;
        const lineKey = lineId || lineName;
        return { lineKey, lineName, lineId };
    };
    const resolveMenuSegments = (item: QATestCase) => {
        const ref = item.qaResourceMenuRef;
        if (!ref || ref.v !== 1 || !Array.isArray(ref.segments)) return [] as Array<{ uid: string; name: string }>;
        return ref.segments
            .map((segment) => ({
                uid: String(segment?.uid || '').trim(),
                name: String(segment?.name || '').trim()
            }))
            .filter((segment) => segment.name);
    };
    const resolvePageMeta = (item: QATestCase) => {
        const segments = resolveMenuSegments(item);
        if (segments.length > 0) {
            const first = segments[0];
            const pageName = first.name;
            const pageKey = first.uid || pageName;
            return {
                pageKey,
                pageName,
                moduleDomain: item.qaResourceMenuRef?.domain || null,
                moduleNodeUid: first.uid || null,
                moduleNodePath: pageName
            };
        }
        const pageName = String(item.productPage || '').trim() || 'Unassigned Product Page';
        return {
            pageKey: pageName,
            pageName,
            moduleDomain: null,
            moduleNodeUid: null,
            moduleNodePath: null
        };
    };
    const resolveFeatureMeta = (item: QATestCase) => {
        const segments = resolveMenuSegments(item);
        if (segments.length > 1) {
            const leaf = segments[segments.length - 1];
            const featurePathNames = segments.slice(1).map((segment) => segment.name).filter(Boolean);
            const featureName = featurePathNames.join(' / ');
            const featureKey = leaf.uid || featureName;
            const moduleNodePath = segments.map((segment) => segment.name).filter(Boolean).join(' / ');
            return {
                featureKey,
                featureName,
                moduleDomain: item.qaResourceMenuRef?.domain || null,
                moduleNodeUid: leaf.uid || null,
                moduleNodePath
            };
        }
        const featureName = String(item.featureName || '').trim() || 'Unassigned Feature';
        return {
            featureKey: featureName,
            featureName,
            moduleDomain: null,
            moduleNodeUid: null,
            moduleNodePath: null
        };
    };

    const catalogTree = useMemo(() => {
        const lineMap = new Map<string, {
            lineKey: string;
            lineName: string;
            lineId: string | null;
            count: number;
            pages: Map<string, {
                pageKey: string;
                pageName: string;
                count: number;
                moduleDomain: 'menu' | 'strategy' | null;
                moduleNodeUid: string | null;
                moduleNodePath: string | null;
                legacyProductPage: string | null;
                features: Map<string, {
                    featureKey: string;
                    featureName: string;
                    count: number;
                    moduleDomain: 'menu' | 'strategy' | null;
                    moduleNodeUid: string | null;
                    moduleNodePath: string | null;
                    legacyFeatureName: string | null;
                }>;
            }>;
        }>();

        // Keep product-line filters discoverable even when current page has sparse rows.
        productLines.forEach((line) => {
            const lineId = String(line.id);
            lineMap.set(lineId, {
                lineKey: lineId,
                lineName: String(line.name || line.id),
                lineId,
                count: 0,
                pages: new Map()
            });
        });

        for (const item of catalogCases) {
            const { lineKey, lineName, lineId } = resolveLineMeta(item);
            const { pageKey, pageName, moduleDomain, moduleNodeUid, moduleNodePath } = resolvePageMeta(item);
            const { featureKey, featureName, moduleDomain: featureDomain, moduleNodeUid: featureNodeUid, moduleNodePath: featureNodePath } = resolveFeatureMeta(item);

            if (!lineMap.has(lineKey)) {
                lineMap.set(lineKey, { lineKey, lineName, lineId, count: 0, pages: new Map() });
            }
            const lineNode = lineMap.get(lineKey)!;
            lineNode.count += 1;

            if (!lineNode.pages.has(pageKey)) {
                lineNode.pages.set(pageKey, {
                    pageKey,
                    pageName,
                    count: 0,
                    moduleDomain,
                    moduleNodeUid,
                    moduleNodePath,
                    legacyProductPage: moduleNodePath ? null : pageName,
                    features: new Map()
                });
            }
            const pageNode = lineNode.pages.get(pageKey)!;
            pageNode.count += 1;

            if (!pageNode.features.has(featureKey)) {
                pageNode.features.set(featureKey, {
                    featureKey,
                    featureName,
                    count: 0,
                    moduleDomain: featureDomain,
                    moduleNodeUid: featureNodeUid,
                    moduleNodePath: featureNodePath,
                    legacyFeatureName: featureNodePath ? null : featureName
                });
            }
            pageNode.features.get(featureKey)!.count += 1;
        }

        return Array.from(lineMap.values())
            .map((line) => ({
                ...line,
                pages: Array.from(line.pages.values())
                    .map((page) => ({
                        ...page,
                        features: Array.from(page.features.values()).sort((a, b) => a.featureName.localeCompare(b.featureName))
                    }))
                    .sort((a, b) => a.pageName.localeCompare(b.pageName))
            }))
            .sort((a, b) => a.lineName.localeCompare(b.lineName));
    }, [catalogCases, productLineMap, productLines]);

    useEffect(() => {
        if (!isOpen) return;
        setIsCatalogOpen(false);
        setExpandedLineKeys(new Set());
        setExpandedPageKeys(new Set());
        setSelectedCatalog(null);
        setSearch('');
        setPendingIds([]);
        setPage(1);
        setPageSize(20);
        setTotal(0);
        setCatalogCases([]);
        setKnownCaseTitlesById(new Map());
    }, [isOpen]);

    useEffect(() => {
        if (!isOpen) return;
        let cancelled = false;
        api.getQATestCases()
            .then((rows) => {
                if (cancelled) return;
                setCatalogCases(Array.isArray(rows) ? rows : []);
            })
            .catch(() => {
                if (!cancelled) setCatalogCases([]);
            });
        return () => { cancelled = true; };
    }, [isOpen]);

    useEffect(() => {
        if (!isOpen) return;
        setPage(1);
    }, [isOpen, trimmedSearch, selectedLineId, selectedModuleDomain, selectedModuleNodeUid, selectedModuleNodePath, selectedLegacyProductPage, selectedLegacyFeatureName]);

    useEffect(() => {
        if (!isOpen) return;
        let cancelled = false;
        setListLoading(true);
        api.getQATestCasesPaged({
            search: trimmedSearch || undefined,
            productLineId: selectedLineId || undefined,
            productPage: selectedLegacyProductPage || undefined,
            featureName: selectedLegacyFeatureName || undefined,
            moduleDomain: selectedModuleDomain || undefined,
            moduleNodeUid: selectedModuleNodeUid || undefined,
            moduleNodePath: selectedModuleNodePath || undefined,
            page,
            limit: pageSize
        })
            .then((response) => {
                if (cancelled) return;
                const rows = Array.isArray(response?.data) ? response.data : [];
                const nextPage = Number(response?.pagination?.page || page || 1);
                const nextLimit = Number(response?.pagination?.limit || pageSize || 20);
                const nextTotal = Number(response?.pagination?.total || 0);
                setAvailableCases(rows);
                setPage(nextPage);
                setPageSize(nextLimit);
                setTotal(nextTotal);
                setKnownCaseTitlesById((prev) => {
                    const next = new Map(prev);
                    rows.forEach((row) => {
                        if (row?.id) next.set(String(row.id), String(row.title || row.id));
                    });
                    return next;
                });
            })
            .catch(() => {
                if (cancelled) return;
                setAvailableCases([]);
                setTotal(0);
            })
            .finally(() => {
                if (!cancelled) setListLoading(false);
            });
        return () => { cancelled = true; };
    }, [isOpen, trimmedSearch, selectedLineId, selectedModuleDomain, selectedModuleNodeUid, selectedModuleNodePath, selectedLegacyProductPage, selectedLegacyFeatureName, page, pageSize]);

    useEffect(() => {
        if (!isOpen) return;
        const ids = Array.from(
            new Set(
                (availableCases || [])
                    .map((testCase) => testCase.createdBy)
                    .filter((memberId): memberId is string => Boolean(memberId))
                    .map((memberId) => String(memberId))
            )
        );
        if (!ids.length) {
            setMemberDirectoryById(new Map());
            return;
        }
        let cancelled = false;
        api.getCustomerDirectoryMembers(ids)
            .then((rows) => {
                if (cancelled) return;
                const nextMap = new Map<string, { name: string; avatarUrl?: string }>();
                (Array.isArray(rows) ? rows : []).forEach((member) => {
                    nextMap.set(String(member.id), {
                        name: String(member.name || '-'),
                        avatarUrl: member.avatarUrl || undefined
                    });
                });
                setMemberDirectoryById(nextMap);
            })
            .catch(() => {
                if (!cancelled) setMemberDirectoryById(new Map());
            });
        return () => { cancelled = true; };
    }, [availableCases, isOpen]);

    const togglePending = (testCaseId: string) => {
        if (!testCaseId || linkedIdSet.has(testCaseId)) return;
        if (pendingIdSet.has(testCaseId)) {
            setPendingIds((prev) => prev.filter((id) => String(id) !== testCaseId));
            return;
        }
        setPendingIds((prev) => Array.from(new Set([...prev, testCaseId])));
    };

    const toggleLine = (lineKey: string) => {
        setExpandedLineKeys((prev) => {
            const next = new Set(prev);
            if (next.has(lineKey)) next.delete(lineKey);
            else next.add(lineKey);
            return next;
        });
    };

    const togglePage = (lineKey: string, pageKey: string) => {
        const compositeKey = `${lineKey}::${pageKey}`;
        setExpandedPageKeys((prev) => {
            const next = new Set(prev);
            if (next.has(compositeKey)) next.delete(compositeKey);
            else next.add(compositeKey);
            return next;
        });
    };

    const currentPageSelectableIds = useMemo(
        () => availableCases
            .map((testCase) => String(testCase.id))
            .filter((caseId) => !linkedIdSet.has(caseId)),
        [availableCases, linkedIdSet]
    );
    const allCurrentPageSelected = currentPageSelectableIds.length > 0
        && currentPageSelectableIds.every((caseId) => pendingIdSet.has(caseId));
    const hasPartialCurrentPageSelection = currentPageSelectableIds.some((caseId) => pendingIdSet.has(caseId))
        && !allCurrentPageSelected;

    useEffect(() => {
        if (!selectAllRef.current) return;
        selectAllRef.current.indeterminate = hasPartialCurrentPageSelection;
    }, [hasPartialCurrentPageSelection]);

    const toggleSelectAllCurrentPage = () => {
        if (!currentPageSelectableIds.length) return;
        setPendingIds((prev) => {
            const next = new Set(prev.map((id) => String(id)));
            if (allCurrentPageSelected) {
                currentPageSelectableIds.forEach((caseId) => next.delete(caseId));
            } else {
                currentPageSelectableIds.forEach((caseId) => next.add(caseId));
            }
            return Array.from(next);
        });
    };

    if (!isOpen) return null;

    return (
        <>
            <div className="fixed inset-0 bg-black/30 backdrop-blur-sm z-40" onClick={onClose} />
            <div className="fixed inset-y-0 right-0 w-full xl:w-[1440px] bg-white shadow-2xl z-50 flex flex-col transform transition-transform animate-slide-in">
                <div className="px-6 py-4 border-b border-gray-100 bg-gradient-to-r from-blue-600 to-blue-700 flex items-center justify-between">
                    <h3 className="text-xl font-bold text-white">{t('qa.inventory.linkTestCases')}</h3>
                    <button type="button" onClick={onClose} className="p-2 rounded-full hover:bg-white/20 text-white">
                        <X size={20} />
                    </button>
                </div>
                <div className="p-4 border-b border-gray-100 bg-white flex flex-wrap items-center gap-3">
                    <div className="relative w-full md:w-80">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                        <input
                            type="text"
                            value={search}
                            onChange={(event) => setSearch(event.target.value)}
                            placeholder={t('qa.linkCases.searchPlaceholder') || 'Search by title, owner, or ID'}
                            className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                    </div>
                    <div className="text-xs text-gray-500">
                        {(t('qa.linkCases.alreadyLinked') || 'Already linked')}: {linkedTestCaseIds.length} | {(t('qa.linkCases.pendingAdd') || 'Pending add')}: {pendingIds.length}
                    </div>
                </div>
                <div className="flex-1 min-h-0 flex">
                    <div className={`${isCatalogOpen ? 'w-80' : 'w-12'} border-r border-gray-200 bg-gray-50 transition-all duration-200 flex flex-col shrink-0`}>
                        <div className="h-11 border-b border-gray-200 flex items-center justify-between px-2">
                            {isCatalogOpen ? (
                                <>
                                    <p className="text-xs font-semibold uppercase tracking-wider text-gray-500 px-1">Catalog</p>
                                    <div className="flex items-center gap-1">
                                        {selectedCatalog && (
                                            <button
                                                type="button"
                                                onClick={() => setSelectedCatalog(null)}
                                                className="text-xs text-blue-600 hover:text-blue-700 px-1"
                                            >
                                                {t('common.all')}
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            onClick={() => setIsCatalogOpen(false)}
                                            className="p-1 text-gray-500 hover:text-gray-700"
                                        >
                                            <ChevronLeft size={16} />
                                        </button>
                                    </div>
                                </>
                            ) : (
                                <button
                                    type="button"
                                    onClick={() => setIsCatalogOpen(true)}
                                    className="p-1 text-gray-500 hover:text-gray-700 mx-auto"
                                >
                                    <ChevronRight size={16} />
                                </button>
                            )}
                        </div>
                        {isCatalogOpen && (
                            <div className="flex-1 min-h-0 overflow-y-auto p-2">
                                {catalogTree.map((line) => {
                                    const lineExpanded = expandedLineKeys.has(line.lineKey);
                                    return (
                                        <div key={line.lineKey} className="text-sm text-gray-700">
                                            <div className="flex items-center gap-1">
                                                <button type="button" onClick={() => toggleLine(line.lineKey)} className="p-1 text-gray-500 hover:text-gray-700">
                                                    {lineExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                                                </button>
                                                <button
                                                    type="button"
                                                        onClick={() => setSelectedCatalog({
                                                            lineKey: line.lineKey,
                                                            lineId: line.lineId,
                                                            moduleDomain: null,
                                                            moduleNodeUid: null,
                                                            moduleNodePath: null,
                                                            legacyProductPage: null,
                                                            legacyFeatureName: null
                                                        })}
                                                    className={`flex-1 text-left px-2 py-1 rounded ${selectedCatalog?.lineKey === line.lineKey && !selectedCatalog?.pageKey ? 'bg-blue-50 text-blue-700' : 'hover:bg-gray-50'}`}
                                                >
                                                    {line.lineName}
                                                </button>
                                            </div>
                                            {lineExpanded && (
                                                <div className="ml-6 mt-0.5 space-y-0.5">
                                                    {line.pages.map((page) => {
                                                        const pageCompositeKey = `${line.lineKey}::${page.pageKey}`;
                                                        const pageExpanded = expandedPageKeys.has(pageCompositeKey);
                                                        return (
                                                            <div key={pageCompositeKey}>
                                                                <div className="flex items-center gap-1">
                                                                    <button type="button" onClick={() => togglePage(line.lineKey, page.pageKey)} className="p-1 text-gray-500 hover:text-gray-700">
                                                                        {pageExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => setSelectedCatalog({
                                                                            lineKey: line.lineKey,
                                                                            lineId: line.lineId,
                                                                            pageKey: page.pageKey,
                                                                            moduleDomain: page.moduleDomain,
                                                                            moduleNodeUid: page.moduleNodeUid,
                                                                            moduleNodePath: page.moduleNodePath,
                                                                            legacyProductPage: page.legacyProductPage,
                                                                            legacyFeatureName: null
                                                                        })}
                                                                        className={`flex-1 text-left px-2 py-1 rounded text-[13px] ${selectedCatalog?.lineKey === line.lineKey && selectedCatalog?.pageKey === page.pageKey && !selectedCatalog?.featureKey ? 'bg-blue-50 text-blue-700' : 'hover:bg-gray-50'}`}
                                                                    >
                                                                        {page.pageName}
                                                                    </button>
                                                                </div>
                                                                {pageExpanded && (
                                                                    <div className="ml-6 mt-0.5 space-y-0.5">
                                                                        {page.features.map((feature) => (
                                                                            <button
                                                                                key={`${pageCompositeKey}::${feature.featureKey}`}
                                                                                type="button"
                                                                                onClick={() => setSelectedCatalog({
                                                                                    lineKey: line.lineKey,
                                                                                    lineId: line.lineId,
                                                                                    pageKey: page.pageKey,
                                                                                    featureKey: feature.featureKey,
                                                                                    moduleDomain: feature.moduleDomain,
                                                                                    moduleNodeUid: feature.moduleNodeUid,
                                                                                    moduleNodePath: feature.moduleNodePath,
                                                                                    legacyProductPage: page.legacyProductPage,
                                                                                    legacyFeatureName: feature.legacyFeatureName
                                                                                })}
                                                                                className={`w-full text-left px-2 py-1 rounded text-xs ${selectedCatalog?.lineKey === line.lineKey && selectedCatalog?.pageKey === page.pageKey && selectedCatalog?.featureKey === feature.featureKey ? 'bg-blue-50 text-blue-700' : 'hover:bg-gray-50 text-gray-600'}`}
                                                                            >
                                                                                {feature.featureName}
                                                                            </button>
                                                                        ))}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                    <div className="flex-1 min-w-0 flex flex-col">
                        <div className="overflow-x-auto flex-1">
                            <table className="w-full text-left border-collapse">
                                <thead>
                                    <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10 border-b border-gray-200">
                                        <th className="px-4 py-3 font-medium w-12">
                                            <input
                                                ref={selectAllRef}
                                                type="checkbox"
                                                checked={allCurrentPageSelected}
                                                onChange={toggleSelectAllCurrentPage}
                                                disabled={currentPageSelectableIds.length === 0}
                                                title={t('table.selectAll') || '全选'}
                                                aria-label={t('table.selectAll') || '全选'}
                                            />
                                        </th>
                                        <th className="px-4 py-3 font-medium w-[120px]">{t('qa.case.caseNo')}</th>
                                        <th className="px-4 py-3 font-medium">{t('qa.table.title')}</th>
                                        <th className="px-4 py-3 font-medium w-[140px]">{t('qa.table.priority')}</th>
                                        <th className="px-4 py-3 font-medium w-[220px]">{t('qa.detail.createdBy')}</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100">
                                    {listLoading ? (
                                        <tr>
                                            <td colSpan={5} className="px-6 py-12 text-center text-gray-500">{t('common.loading') || 'Loading...'}</td>
                                        </tr>
                                    ) : availableCases.length === 0 ? (
                                        <tr>
                                            <td colSpan={5} className="px-6 py-12 text-center text-gray-500">{t('qa.linkCases.noMatchingAvailable') || 'No matching available test cases.'}</td>
                                        </tr>
                                    ) : availableCases.map((testCase) => {
                                        const caseId = String(testCase.id);
                                        const alreadyLinked = linkedIdSet.has(caseId);
                                        const pendingAdd = pendingIdSet.has(caseId);
                                        return (
                                            <tr
                                                key={testCase.id}
                                                onClick={() => togglePending(caseId)}
                                                className={`cursor-pointer transition-colors ${alreadyLinked ? 'bg-emerald-50/30 text-emerald-800 cursor-not-allowed' : pendingAdd ? 'bg-blue-50 hover:bg-blue-100' : 'hover:bg-gray-50'}`}
                                            >
                                                <td className="px-4 py-3">
                                                    <input
                                                        type="checkbox"
                                                        checked={pendingAdd || alreadyLinked}
                                                        disabled={alreadyLinked}
                                                        onChange={() => togglePending(caseId)}
                                                        onClick={(e) => e.stopPropagation()}
                                                    />
                                                </td>
                                                <td className="px-4 py-3 text-sm">
                                                    <div className="text-gray-700">{testCase.caseNo ?? '-'}</div>
                                                </td>
                                                <td className="px-4 py-3 text-sm">
                                                    <div className="font-medium text-gray-900">{testCase.title || '-'}</div>
                                                </td>
                                                <td className="px-4 py-3 text-sm text-gray-600">{testCase.priority || '-'}</td>
                                                <td className="px-4 py-3 text-sm text-gray-600">
                                                    <MemberAvatarName
                                                        name={testCase.createdByName}
                                                        avatarUrl={memberDirectoryById.get(String(testCase.createdBy || ''))?.avatarUrl}
                                                        size="sm"
                                                        textClassName="text-gray-600 text-sm"
                                                    />
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                        <CardListFooterPager
                            className="px-4 py-3 border-t border-gray-100 bg-gray-50 text-xs text-gray-500 flex justify-between items-center"
                            totalItems={total}
                            currentPage={page}
                            pageSize={pageSize}
                            onPageChange={setPage}
                            onPageSizeChange={(size) => {
                                setPageSize(size);
                                setPage(1);
                            }}
                            labels={{
                                showing: t('common.showing') || 'Showing',
                                to: t('common.to') || 'to',
                                of: t('common.of') || 'of',
                                results: t('common.results') || 'results',
                                page: t('common.page') || 'Page',
                                go: t('customerList.pagination.go') || 'Go',
                            }}
                        />
                        {pendingIds.length > 0 && (
                            <div className="px-4 py-3 border-t border-blue-100 bg-blue-50">
                                <div className="text-xs font-medium text-blue-700 mb-2">{t('qa.linkCases.pendingSelected') || 'Pending selected test cases'}</div>
                                <div className="flex flex-wrap gap-2">
                                    {pendingIds.map((caseId) => {
                                        const testCase = availableCases.find((item) => String(item.id) === String(caseId));
                                        return (
                                            <button
                                                key={caseId}
                                                type="button"
                                                onClick={() => setPendingIds((prev) => prev.filter((id) => String(id) !== String(caseId)))}
                                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs border border-blue-200 bg-white text-blue-700 hover:bg-blue-100"
                                            >
                                                <span className="max-w-[280px] truncate">{testCase?.title || knownCaseTitlesById.get(String(caseId)) || caseId}</span>
                                                <X size={12} />
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        )}
                    </div>
                </div>
                <div className="px-6 py-4 border-t border-gray-100 bg-white flex items-center justify-end gap-3">
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50"
                    >
                        {t('common.cancel')}
                    </button>
                    <button
                        type="button"
                        onClick={() => onConfirm(pendingIds)}
                        disabled={pendingIds.length === 0}
                        className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                        {t('common.add')}
                    </button>
                </div>
            </div>
        </>
    );
};

export default LinkTestCasesModal;
