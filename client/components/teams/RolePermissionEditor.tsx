import React, { useEffect, useMemo, useState } from 'react';
import type { RolePermissionCatalog } from '../../types';
import { Shield, LayoutGrid, Loader2, Check, Layers, Server, Link2, Globe } from 'lucide-react';
import { useAuth } from '../../contexts/useAuth';
import { usePlanNavAccess } from '../../contexts/PlanNavAccessContext';
import { useLanguage } from '../../contexts/useLanguage';
import { filterRolePermissionCatalogByPlan } from '../../utils/planRolePermissionCatalogFilter';
import CardListSearhBox from '../uicontrols/CardListSearhBox';
import { api } from '../../services/api';
import {
    tApiModuleLabel,
    tPageActionDescription,
    tPageActionLabel,
    tUiPermissionDescription,
    tUiPermissionLabel,
} from '../../utils/rolePermissionLabels';
import { getPrimaryUiNavKeyForApiModule } from '../../utils/rolePermissionApiPrimaryUiNav';
import { getPrimaryUiNavKeyForPageActionModule } from '../../utils/rolePermissionPageActionUiNav';
import { getRelatedApisForNavKey, getAllRelatedApisForNavKey } from '../../utils/rolePermissionRelatedApis';
import type { RelatedApiDependency } from '../../utils/rolePermissionRelatedApis';
import { buildApiPermissionKey } from '../../constants/permissions';
import { UiPermissionIcon } from '../../utils/rolePermissionIcons';

export interface RolePermissionEditorProps {
    permissions: string[];
    onChange: (next: string[]) => void;
    disabled?: boolean;
    /** `full`: merged UI + API + page actions in right panel (default). `access`: same layout for role drawer. */
    section?: 'full' | 'access';
    /** When true, access split grows to fill parent height — use with a sized parent (e.g. role drawer). */
    fillAccessSplitHeight?: boolean;
    /** Permission keys from the LoggedInUser baseline role. Shown as checked + readonly + annotated when editing other roles. */
    inheritedPermissions?: string[];
}

type RightPanelSubTab = 'api' | 'pageActions';

function normalizePermissionSearchQuery(raw: string): string {
    return String(raw || '')
        .trim()
        .toLowerCase();
}

function normalizeSearchText(raw: unknown): string {
    return String(raw ?? '').toLowerCase();
}

/** Split catalog route hints like "/api/a, /api/b" into one string per line for display. */
function splitApiRouteHintLines(routeHint: string): string[] {
    return routeHint
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
}

/** Left catalog row id for APIs not mapped to a nav UI key (e.g. AUTH). */
const ACCESS_CATALOG_UNMAPPED_ID = '__access_catalog_unmapped_api__';

const RolePermissionEditor: React.FC<RolePermissionEditorProps> = ({
    permissions,
    onChange,
    disabled = false,
    section = 'full',
    fillAccessSplitHeight = false,
    inheritedPermissions,
}) => {
    const { t } = useLanguage();
    const { user } = useAuth();
    const planGate = usePlanNavAccess();
    const [permissionCatalogRaw, setPermissionCatalogRaw] = useState<RolePermissionCatalog | null>(null);
    const [catalogFetchLoading, setCatalogFetchLoading] = useState(true);
    const [catalogError, setCatalogError] = useState<string | null>(null);
    const [rightPanelSubTab, setRightPanelSubTab] = useState<RightPanelSubTab>('api');
    const [uiCatalogSearch, setUiCatalogSearch] = useState('');
    const [selectedAccessCatalogId, setSelectedAccessCatalogId] = useState<string | null>(null);

    const catalog = useMemo(() => {
        if (!permissionCatalogRaw) return null;
        if (!user?.tenantId) return permissionCatalogRaw;
        if (!planGate.planNavReady) return null;
        return filterRolePermissionCatalogByPlan(permissionCatalogRaw, planGate);
    }, [permissionCatalogRaw, user?.tenantId, planGate.planNavReady, planGate.planNavRestricted, planGate.planNavAccess]);

    const catalogLoading =
        catalogFetchLoading ||
        (Boolean(user?.tenantId) && Boolean(permissionCatalogRaw) && !planGate.planNavReady);

    const hasPageCatalog = Boolean(catalog?.pageActionsByModule && catalog.pageActionsByModule.length > 0);

    const inheritedSet = useMemo(
        () => new Set(inheritedPermissions ?? []),
        [inheritedPermissions],
    );

    useEffect(() => {
        let cancelled = false;
        setCatalogFetchLoading(true);
        setCatalogError(null);
        void api
            .getRolesPermissionCatalog()
            .then((c) => {
                if (!cancelled) setPermissionCatalogRaw(c);
            })
            .catch(() => {
                if (!cancelled) setCatalogError(t('role.drawer.catalogLoadFailed'));
            })
            .finally(() => {
                if (!cancelled) setCatalogFetchLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [t]);

    useEffect(() => {
        if (!hasPageCatalog && rightPanelSubTab === 'pageActions') {
            setRightPanelSubTab('api');
        }
    }, [hasPageCatalog, rightPanelSubTab]);

    useEffect(() => {
        setRightPanelSubTab('api');
    }, [selectedAccessCatalogId]);

    const togglePermission = (permId: string) => {
        if (disabled || inheritedSet.has(permId)) return;
        const current = permissions || [];
        if (current.includes(permId)) {
            onChange(current.filter((p) => p !== permId));
        } else {
            onChange([...current, permId]);
        }
    };

    const showAccessMergedBlock = section === 'full' || section === 'access';

    const catalogSearchQ = normalizePermissionSearchQuery(uiCatalogSearch);

    const primaryNavKeyToApiRows = useMemo(() => {
        const map = new Map<string, RolePermissionCatalog['apiByModule']>();
        if (!catalog) return map;
        for (const row of catalog.apiByModule) {
            const pk = getPrimaryUiNavKeyForApiModule(row.module);
            if (!pk) continue;
            const list = map.get(pk) ?? [];
            list.push(row);
            map.set(pk, list);
        }
        return map;
    }, [catalog]);

    /** When unchecking a nav row in the UI Catalog, drop related Server API + Page Action + cross-page API keys from this role. */
    const keysToRemoveWhenUncheckingNavCatalogUiKey = useMemo(() => {
        return (navUiKey: string): Set<string> => {
            const remove = new Set<string>();
            remove.add(navUiKey);
            const apiRows = primaryNavKeyToApiRows.get(navUiKey) ?? [];
            for (const row of apiRows) {
                for (const it of row.items) {
                    remove.add(it.key);
                }
            }
            const pam = catalog?.pageActionsByModule;
            if (pam) {
                for (const row of pam) {
                    if (getPrimaryUiNavKeyForPageActionModule(row.module) === navUiKey) {
                        for (const it of row.items) {
                            remove.add(it.key);
                        }
                    }
                }
            }
            for (const dep of getRelatedApisForNavKey(navUiKey)) {
                for (const verb of dep.verbs) {
                    remove.add(buildApiPermissionKey(dep.module, verb));
                }
            }
            return remove;
        };
    }, [catalog?.pageActionsByModule, primaryNavKeyToApiRows]);

    const handleUiCatalogEnableChange = (uiKey: string, group: 'nav' | 'shell', nextChecked: boolean) => {
        if (disabled || inheritedSet.has(uiKey)) return;
        const current = permissions || [];
        if (nextChecked) {
            if (!current.includes(uiKey)) {
                onChange([...current, uiKey]);
            }
            return;
        }
        if (group === 'shell') {
            onChange(current.filter((p) => p !== uiKey));
            return;
        }
        const removeSet = keysToRemoveWhenUncheckingNavCatalogUiKey(uiKey);
        onChange(current.filter((p) => !removeSet.has(p)));
    };

    const unmappedApiRows = useMemo(() => {
        if (!catalog) return [];
        return catalog.apiByModule.filter((row) => !getPrimaryUiNavKeyForApiModule(row.module));
    }, [catalog]);

    const apiRowMatchesCatalogSearch = useMemo(() => {
        return (row: RolePermissionCatalog['apiByModule'][0]) => {
            if (!catalogSearchQ) return true;
            const moduleLine =
                `${normalizeSearchText(row.module)} ${normalizeSearchText(row.label)} ${normalizeSearchText(row.routeHint)} ${normalizeSearchText(tApiModuleLabel(t, row.module, row.label))}`;
            if (moduleLine.includes(catalogSearchQ)) return true;
            return row.items.some((item) => {
                const verb = item.key.split('_').pop() ?? '';
                const verbLabel =
                    verb === 'READ'
                        ? t('role.drawer.verb.read')
                        : verb === 'EDIT'
                          ? t('role.drawer.verb.edit')
                          : verb === 'DELETE'
                            ? t('role.drawer.verb.delete')
                            : verb;
                const line = `${normalizeSearchText(item.key)} ${normalizeSearchText(item.label)} ${normalizeSearchText(verbLabel)}`;
                return line.includes(catalogSearchQ);
            });
        };
    }, [catalogSearchQ, t]);

    const uiItemMatchesCatalogSearch = useMemo(() => {
        return (u: RolePermissionCatalog['uiItems'][0]) => {
            if (!catalogSearchQ) return true;
            const display = tUiPermissionLabel(t, u.key);
            const desc = tUiPermissionDescription(t, u.key, u.description);
            return (
                normalizeSearchText(u.key).includes(catalogSearchQ) ||
                normalizeSearchText(u.label).includes(catalogSearchQ) ||
                normalizeSearchText(display).includes(catalogSearchQ) ||
                normalizeSearchText(desc).includes(catalogSearchQ)
            );
        };
    }, [catalogSearchQ, t]);

    const filteredNavUiForAccess = useMemo(() => {
        if (!catalog) return [];
        const nav = catalog.uiItems.filter((u) => u.group === 'nav');
        if (!catalogSearchQ) return nav;
        return nav.filter((u) => {
            if (uiItemMatchesCatalogSearch(u)) return true;
            const rows = primaryNavKeyToApiRows.get(u.key) ?? [];
            return rows.some((row) => apiRowMatchesCatalogSearch(row));
        });
    }, [catalog, catalogSearchQ, primaryNavKeyToApiRows, uiItemMatchesCatalogSearch, apiRowMatchesCatalogSearch]);

    const filteredUnmappedApiRows = useMemo(() => {
        if (!catalogSearchQ) return unmappedApiRows;
        return unmappedApiRows.filter((row) => apiRowMatchesCatalogSearch(row));
    }, [unmappedApiRows, catalogSearchQ, apiRowMatchesCatalogSearch]);

    const filteredUiShell = useMemo(() => {
        if (!catalog) return [];
        const shell = catalog.uiItems.filter((u) => u.group === 'shell');
        if (!catalogSearchQ) return shell;
        return shell.filter((u) => {
            const display = tUiPermissionLabel(t, u.key);
            const desc = tUiPermissionDescription(t, u.key, u.description);
            return (
                normalizeSearchText(u.key).includes(catalogSearchQ) ||
                normalizeSearchText(u.label).includes(catalogSearchQ) ||
                normalizeSearchText(display).includes(catalogSearchQ) ||
                normalizeSearchText(desc).includes(catalogSearchQ)
            );
        });
    }, [catalog, catalogSearchQ, t]);

    const leftAccessCatalogKeys = useMemo(() => {
        const keys: string[] = [];
        for (const u of filteredNavUiForAccess) {
            keys.push(`nav:${u.key}`);
        }
        for (const u of filteredUiShell) {
            keys.push(`shell:${u.key}`);
        }
        if (filteredUnmappedApiRows.length > 0) {
            keys.push(ACCESS_CATALOG_UNMAPPED_ID);
        }
        return keys;
    }, [filteredNavUiForAccess, filteredUiShell, filteredUnmappedApiRows]);

    const hasFilteredAccessCatalogResults =
        filteredNavUiForAccess.length > 0 ||
        filteredUiShell.length > 0 ||
        filteredUnmappedApiRows.length > 0;

    useEffect(() => {
        if (leftAccessCatalogKeys.length === 0) {
            setSelectedAccessCatalogId(null);
            return;
        }
        setSelectedAccessCatalogId((prev) =>
            prev && leftAccessCatalogKeys.includes(prev) ? prev : leftAccessCatalogKeys[0],
        );
    }, [leftAccessCatalogKeys]);

    const selectedNavUiKeyForPageActions = useMemo(() => {
        if (!selectedAccessCatalogId?.startsWith('nav:')) return null;
        return selectedAccessCatalogId.slice('nav:'.length);
    }, [selectedAccessCatalogId]);

    const pageActionRowsUnfilteredForSelectedNav = useMemo(() => {
        if (!catalog?.pageActionsByModule || !selectedNavUiKeyForPageActions) return [];
        return catalog.pageActionsByModule.filter(
            (row) => getPrimaryUiNavKeyForPageActionModule(row.module) === selectedNavUiKeyForPageActions,
        );
    }, [catalog?.pageActionsByModule, selectedNavUiKeyForPageActions]);

    const buildRelatedApiRows = (deps: RelatedApiDependency[]) => {
        if (!catalog) return [];
        return deps.map((dep) => {
            const catalogRow = catalog.apiByModule.find((r) => r.module === dep.module);
            const items = dep.verbs.map((verb) => ({
                key: buildApiPermissionKey(dep.module, verb),
                label: `${dep.module} — ${verb.charAt(0) + verb.slice(1).toLowerCase()}`,
            }));
            return {
                module: dep.module,
                label: catalogRow?.label ?? dep.module,
                routeHint: catalogRow?.routeHint ?? '',
                reason: dep.reason,
                items,
            };
        });
    };

    const { relatedApiRowsForSelectedNav, globalApiRowsForSelectedNav } = useMemo(() => {
        if (!catalog || !selectedNavUiKeyForPageActions) return { relatedApiRowsForSelectedNav: [], globalApiRowsForSelectedNav: [] };
        const { pageApis, globalApis } = getAllRelatedApisForNavKey(selectedNavUiKeyForPageActions);
        return {
            relatedApiRowsForSelectedNav: buildRelatedApiRows(pageApis),
            globalApiRowsForSelectedNav: buildRelatedApiRows(globalApis),
        };
    }, [catalog, selectedNavUiKeyForPageActions]);

    const rightPanelRelatedApiGrantedCount = useMemo(() => {
        let n = 0;
        for (const row of [...relatedApiRowsForSelectedNav, ...globalApiRowsForSelectedNav]) {
            for (const it of row.items) {
                if (permissions.includes(it.key)) n += 1;
            }
        }
        return n;
    }, [relatedApiRowsForSelectedNav, globalApiRowsForSelectedNav, permissions]);

    const rightPanelApiGrantedCount = useMemo(() => {
        if (!catalog || !selectedAccessCatalogId) return 0;
        let n = 0;
        const countRowKeys = (rows: RolePermissionCatalog['apiByModule']) => {
            for (const row of rows) {
                for (const it of row.items) {
                    if (permissions.includes(it.key)) n += 1;
                }
            }
        };
        if (selectedAccessCatalogId === ACCESS_CATALOG_UNMAPPED_ID) {
            countRowKeys(filteredUnmappedApiRows);
        } else if (selectedAccessCatalogId.startsWith('nav:')) {
            const nk = selectedAccessCatalogId.slice('nav:'.length);
            countRowKeys(primaryNavKeyToApiRows.get(nk) ?? []);
        }
        return n + rightPanelRelatedApiGrantedCount;
    }, [catalog, selectedAccessCatalogId, permissions, filteredUnmappedApiRows, primaryNavKeyToApiRows, rightPanelRelatedApiGrantedCount]);

    const rightPanelPageActionsGrantedCount = useMemo(() => {
        let n = 0;
        for (const row of pageActionRowsUnfilteredForSelectedNav) {
            for (const it of row.items) {
                if (permissions.includes(it.key)) n += 1;
            }
        }
        return n;
    }, [pageActionRowsUnfilteredForSelectedNav, permissions]);

    const renderVerbToggle = (permKey: string, verbLabel: string) => {
        const inherited = inheritedSet.has(permKey);
        const on = inherited || permissions.includes(permKey);
        const isDisabled = disabled || inherited;
        return (
            <label
                key={permKey}
                title={inherited ? `${permKey} — ${t('role.permission.inheritedFromLoggedInUser')}` : permKey}
                className={`
                    inline-flex flex-col gap-0.5 w-[7.75rem] shrink-0 rounded-md border px-2 py-1.5 transition-all
                    ${isDisabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}
                    ${inherited ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : on ? 'bg-indigo-50 border-indigo-200 text-indigo-900' : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'}
                `}
            >
                <span className="flex w-full items-center gap-2">
                    <span className="relative inline-flex h-4 w-4 shrink-0 items-center justify-center">
                        <input
                            type="checkbox"
                            className="absolute inset-0 z-10 m-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
                            disabled={isDisabled}
                            checked={on}
                            onChange={() => togglePermission(permKey)}
                            aria-label={`${verbLabel} · ${permKey}`}
                        />
                        <span
                            className={`
                                pointer-events-none inline-flex h-4 w-4 items-center justify-center rounded border
                                ${inherited ? 'border-emerald-600 bg-emerald-600 text-white' : on ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-gray-300 bg-white'}
                            `}
                            aria-hidden
                        >
                            {on && <Check size={10} strokeWidth={3} />}
                        </span>
                    </span>
                    <span className="min-w-0 flex-1 text-center text-xs font-medium">{verbLabel}</span>
                </span>
                {inherited && (
                    <span className="text-[9px] leading-tight text-emerald-600 text-center truncate w-full">
                        {t('role.permission.inheritedFromLoggedInUser')}
                    </span>
                )}
            </label>
        );
    };

    const renderApiModuleBlock = (row: RolePermissionCatalog['apiByModule'][0]) => {
        if (!catalog) return null;
        return (
            <div className="flex flex-col lg:flex-row lg:items-stretch gap-2 lg:gap-3 px-3 py-2 rounded-lg border border-gray-200 bg-white">
                <div className="lg:w-52 shrink-0 pt-0.5 min-w-0">
                    <div className="text-sm font-semibold text-gray-900 leading-tight" title={row.module}>
                        {tApiModuleLabel(t, row.module, row.label)}
                    </div>
                    {row.routeHint ? (
                        <div
                            className="mt-1 space-y-0.5 text-[10px] leading-snug font-mono text-gray-500"
                            title={row.routeHint}
                        >
                            {splitApiRouteHintLines(row.routeHint).map((line, i) => (
                                <div key={`${row.module}-route-${i}`} className="break-all">
                                    {line}
                                </div>
                            ))}
                        </div>
                    ) : null}
                </div>
                <div className="flex flex-1 flex-wrap items-start gap-2 min-w-0">
                    {row.items.map((item, idx) => {
                        const verb = catalog.verbs[idx] ?? '';
                        const verbLabel =
                            verb === 'READ'
                                ? t('role.drawer.verb.read')
                                : verb === 'EDIT'
                                  ? t('role.drawer.verb.edit')
                                  : verb === 'DELETE'
                                    ? t('role.drawer.verb.delete')
                                    : verb;
                        return renderVerbToggle(item.key, verbLabel);
                    })}
                </div>
            </div>
        );
    };

    const renderUiToggleInRow = (permKey: string, label: string, catalogGroup: 'nav' | 'shell') => {
        const inherited = inheritedSet.has(permKey);
        const on = inherited || permissions.includes(permKey);
        const isDisabled = disabled || inherited;
        return (
            <label
                className={`relative mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center ${isDisabled ? 'cursor-not-allowed' : 'cursor-pointer'}`}
                title={inherited ? t('role.permission.inheritedFromLoggedInUser') : undefined}
                onClick={(e) => e.stopPropagation()}
            >
                <input
                    type="checkbox"
                    className="absolute inset-0 z-10 m-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
                    disabled={isDisabled}
                    checked={on}
                    onChange={(e) => handleUiCatalogEnableChange(permKey, catalogGroup, e.target.checked)}
                    aria-label={`${t('role.drawer.uiTableCol.enable')}: ${label}`}
                />
                <span
                    className={`
                        pointer-events-none inline-flex h-4 w-4 items-center justify-center rounded border
                        ${inherited ? 'border-emerald-600 bg-emerald-600 text-white' : on ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-gray-300 bg-white'}
                    `}
                    aria-hidden
                >
                    {on && <Check size={10} strokeWidth={3} />}
                </span>
            </label>
        );
    };

    const renderAccessLeftNavRow = (u: RolePermissionCatalog['uiItems'][0]) => {
        const id = `nav:${u.key}`;
        const selected = selectedAccessCatalogId === id;
        const label = tUiPermissionLabel(t, u.key);
        const inherited = inheritedSet.has(u.key);
        const apiRows = primaryNavKeyToApiRows.get(u.key) ?? [];
        const { pageApis, globalApis } = getAllRelatedApisForNavKey(u.key);
        const totalApiModules = apiRows.length + pageApis.length + globalApis.length;
        const countLine = t('role.drawer.accessApiModuleCount').replace('{count}', String(totalApiModules));
        return (
            <div
                key={id}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedAccessCatalogId(id)}
                onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedAccessCatalogId(id);
                    }
                }}
                className={`
                    flex w-full cursor-pointer items-start gap-2 border-b border-gray-100 px-3 py-2.5 text-left transition-colors outline-none
                    focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500
                    ${selected ? 'bg-indigo-50/90 border-l-4 border-l-indigo-600 pl-2' : 'border-l-4 border-l-transparent hover:bg-gray-50'}
                `}
            >
                {renderUiToggleInRow(u.key, label, 'nav')}
                <UiPermissionIcon permissionKey={u.key} size={18} className="shrink-0 text-gray-500 mt-0.5" />
                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-sm font-medium text-gray-900 leading-snug">
                        <span>{label}</span>
                        {inherited && (
                            <span className="inline-flex shrink-0 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[9px] font-medium text-emerald-700 leading-none">
                                {t('role.permission.inheritedFromLoggedInUser')}
                            </span>
                        )}
                    </div>
                    <div className="text-[11px] text-gray-500 mt-0.5">{countLine}</div>
                </div>
            </div>
        );
    };

    const renderAccessLeftShellRow = (u: RolePermissionCatalog['uiItems'][0]) => {
        const id = `shell:${u.key}`;
        const selected = selectedAccessCatalogId === id;
        const label = tUiPermissionLabel(t, u.key);
        const inherited = inheritedSet.has(u.key);
        return (
            <div
                key={id}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedAccessCatalogId(id)}
                onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedAccessCatalogId(id);
                    }
                }}
                className={`
                    flex w-full cursor-pointer items-start gap-2 border-b border-gray-100 px-3 py-2.5 text-left transition-colors outline-none
                    focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500
                    ${selected ? 'bg-indigo-50/90 border-l-4 border-l-indigo-600 pl-2' : 'border-l-4 border-l-transparent hover:bg-gray-50'}
                `}
            >
                {renderUiToggleInRow(u.key, label, 'shell')}
                <UiPermissionIcon permissionKey={u.key} size={18} className="shrink-0 text-gray-500 mt-0.5" />
                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-sm font-medium text-gray-900 leading-snug">
                        <span>{label}</span>
                        {inherited && (
                            <span className="inline-flex shrink-0 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[9px] font-medium text-emerald-700 leading-none">
                                {t('role.permission.inheritedFromLoggedInUser')}
                            </span>
                        )}
                    </div>
                    <div className="text-[11px] text-gray-500 mt-0.5">{t('role.drawer.uiGroup.shell')}</div>
                </div>
            </div>
        );
    };

    const renderAccessLeftUnmappedRow = () => {
        const id = ACCESS_CATALOG_UNMAPPED_ID;
        const selected = selectedAccessCatalogId === id;
        const countLine = t('role.drawer.accessApiModuleCount').replace(
            '{count}',
            String(filteredUnmappedApiRows.length),
        );
        return (
            <div
                key={id}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedAccessCatalogId(id)}
                onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedAccessCatalogId(id);
                    }
                }}
                className={`
                    flex w-full cursor-pointer items-start gap-2 border-b border-gray-100 px-3 py-2.5 text-left transition-colors outline-none
                    focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500
                    ${selected ? 'bg-indigo-50/90 border-l-4 border-l-indigo-600 pl-2' : 'border-l-4 border-l-transparent hover:bg-gray-50'}
                `}
            >
                <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center text-gray-400" aria-hidden>
                    <LayoutGrid size={14} />
                </span>
                <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-gray-900 leading-snug">
                        {t('role.drawer.unmappedApiSection')}
                    </div>
                    <div className="text-[11px] text-gray-500 mt-0.5">{countLine}</div>
                </div>
            </div>
        );
    };

    const renderPageActionsTableRows = (
        rows: NonNullable<RolePermissionCatalog['pageActionsByModule']>,
    ) => {
        if (rows.length === 0) {
            return (
                <p className="text-sm text-gray-500 py-4 text-center">{t('role.drawer.permissionSearchEmpty')}</p>
            );
        }
        return (
            <div className="space-y-6">
                {rows.map((row) => (
                    <div key={row.module} className="space-y-2">
                        <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between px-1">
                            <h4 className="text-xs font-semibold text-gray-700 uppercase tracking-wide">
                                {tApiModuleLabel(t, row.module, row.label)}
                            </h4>
                            {row.routeHint ? (
                                <p className="text-[10px] text-gray-500 font-mono leading-snug max-w-xl">{row.routeHint}</p>
                            ) : null}
                        </div>
                        <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
                            <table className="min-w-full text-sm">
                                <thead>
                                    <tr className="border-b border-gray-200 bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                                        <th scope="col" className="w-12 px-3 py-2.5">
                                            <span className="sr-only">{t('role.drawer.uiTableCol.enable')}</span>
                                        </th>
                                        <th scope="col" className="px-3 py-2.5 whitespace-nowrap">
                                            {t('role.drawer.uiTableCol.displayName')}
                                        </th>
                                        <th scope="col" className="px-3 py-2.5 min-w-[10rem]">
                                            {t('role.drawer.uiTableCol.summary')}
                                        </th>
                                        <th scope="col" className="px-3 py-2.5 min-w-[12rem] font-mono normal-case tracking-normal">
                                            {t('role.drawer.permissionKeyCaption')}
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100">
                                    {row.items.map((item) => {
                                        const permKey = item.key;
                                        const label = tPageActionLabel(t, permKey, item.label);
                                        const desc = tPageActionDescription(t, permKey, item.description);
                                        const inherited = inheritedSet.has(permKey);
                                        const on = inherited || permissions.includes(permKey);
                                        const isDisabled = disabled || inherited;
                                        const title = inherited
                                            ? `${label} · ${t('role.permission.inheritedFromLoggedInUser')} · ${permKey}`
                                            : [label, desc, permKey].filter(Boolean).join(' · ');
                                        return (
                                            <tr
                                                key={permKey}
                                                title={title}
                                                className={`
                                                  transition-colors
                                                  ${isDisabled ? 'opacity-60' : ''}
                                                  ${inherited ? 'bg-emerald-50/90' : on ? 'bg-indigo-50/90' : 'hover:bg-gray-50'}
                                              `}
                                            >
                                                <td className="px-3 py-2.5 align-top">
                                                    <label
                                                        className={`relative inline-flex h-4 w-4 shrink-0 items-center justify-center ${isDisabled ? 'cursor-not-allowed' : 'cursor-pointer'}`}
                                                    >
                                                        <input
                                                            type="checkbox"
                                                            className="absolute inset-0 z-10 m-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
                                                            disabled={isDisabled}
                                                            checked={on}
                                                            onChange={() => togglePermission(permKey)}
                                                            aria-label={`${t('role.drawer.uiTableCol.enable')}: ${label}`}
                                                        />
                                                        <span
                                                            className={`
                                                              pointer-events-none inline-flex h-4 w-4 items-center justify-center rounded border
                                                              ${inherited ? 'border-emerald-600 bg-emerald-600 text-white' : on ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-gray-300 bg-white'}
                                                          `}
                                                            aria-hidden
                                                        >
                                                            {on && <Check size={10} strokeWidth={3} />}
                                                        </span>
                                                    </label>
                                                </td>
                                                <td className="px-3 py-2.5 align-top font-medium text-gray-800">
                                                    <span>{label}</span>
                                                    {inherited && (
                                                        <span className="ml-1.5 inline-flex rounded-full bg-emerald-100 px-1.5 py-0.5 text-[9px] font-medium text-emerald-700 leading-none align-middle">
                                                            {t('role.permission.inheritedFromLoggedInUser')}
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="px-3 py-2.5 align-top text-xs text-gray-600 leading-snug">{desc}</td>
                                                <td className="px-3 py-2.5 align-top">
                                                    <code className="text-xs font-mono text-gray-600 break-all">{permKey}</code>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>
                ))}
            </div>
        );
    };

    const renderRightPanelApiTabBody = (): React.ReactNode => {
        if (!catalog || !selectedAccessCatalogId) return null;
        if (selectedAccessCatalogId === ACCESS_CATALOG_UNMAPPED_ID) {
            return (
                <div className="space-y-2">
                    {filteredUnmappedApiRows.map((row) => (
                        <div key={row.module}>{renderApiModuleBlock(row)}</div>
                    ))}
                </div>
            );
        }
        if (selectedAccessCatalogId.startsWith('shell:')) {
            return (
                <p className="text-sm text-gray-600 leading-relaxed">{t('role.drawer.accessRightShellIntro')}</p>
            );
        }
        if (selectedAccessCatalogId.startsWith('nav:')) {
            const key = selectedAccessCatalogId.slice('nav:'.length);
            const apiRows = primaryNavKeyToApiRows.get(key) ?? [];
            const hasOwnApis = apiRows.length > 0;
            const hasRelatedApis = relatedApiRowsForSelectedNav.length > 0;
            const hasGlobalApis = globalApiRowsForSelectedNav.length > 0;
            if (!hasOwnApis && !hasRelatedApis && !hasGlobalApis) {
                return (
                    <p className="text-sm text-gray-500 leading-relaxed">{t('role.drawer.accessRightNoApi')}</p>
                );
            }
            return (
                <div className="space-y-4">
                    {hasOwnApis && (
                        <div className="space-y-2">
                            <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                                {t('role.drawer.apiForThisArea')}
                            </p>
                            <div className="space-y-2">
                                {apiRows.map((row) => (
                                    <div key={row.module}>{renderApiModuleBlock(row)}</div>
                                ))}
                            </div>
                        </div>
                    )}
                    {hasRelatedApis && (
                        <div className="space-y-2">
                            <div className="flex items-center gap-1.5 pt-2 border-t border-gray-100">
                                <Link2 size={12} className="text-amber-600 shrink-0" />
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-700">
                                    {t('role.drawer.relatedApisFromOtherModules')}
                                </p>
                            </div>
                            <p className="text-[11px] text-gray-500 leading-snug">
                                {t('role.drawer.relatedApisHint')}
                            </p>
                            <div className="space-y-2">
                                {relatedApiRowsForSelectedNav.map((row) => (
                                    <div key={`related-${row.module}`}>
                                        <div className="mb-1 text-[10px] text-amber-700 font-medium leading-snug px-1">
                                            {row.reason}
                                        </div>
                                        {renderApiModuleBlock(row)}
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                    {hasGlobalApis && (
                        <div className="space-y-2">
                            <div className="flex items-center gap-1.5 pt-2 border-t border-gray-100">
                                <Globe size={12} className="text-sky-600 shrink-0" />
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-sky-700">
                                    {t('role.drawer.globalSharedApis')}
                                </p>
                            </div>
                            <p className="text-[11px] text-gray-500 leading-snug">
                                {t('role.drawer.globalSharedApisHint')}
                            </p>
                            <div className="space-y-2">
                                {globalApiRowsForSelectedNav.map((row) => (
                                    <div key={`global-${row.module}`}>
                                        <div className="mb-1 text-[10px] text-sky-700 font-medium leading-snug px-1">
                                            {row.reason}
                                        </div>
                                        {renderApiModuleBlock(row)}
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            );
        }
        return null;
    };

    const renderRightPanelPageActionsTabBody = (): React.ReactNode => {
        if (!hasPageCatalog || !selectedAccessCatalogId) return null;
        if (selectedAccessCatalogId === ACCESS_CATALOG_UNMAPPED_ID) {
            return (
                <p className="text-sm text-gray-500 leading-relaxed">
                    {t('role.drawer.accessRightPageActionsUnmappedHint')}
                </p>
            );
        }
        if (selectedAccessCatalogId.startsWith('shell:')) {
            return (
                <p className="text-sm text-gray-500 leading-relaxed">
                    {t('role.drawer.accessRightPageActionsShellHint')}
                </p>
            );
        }
        if (selectedAccessCatalogId.startsWith('nav:')) {
            if (pageActionRowsUnfilteredForSelectedNav.length === 0) {
                return (
                    <p className="text-sm text-gray-500 leading-relaxed">
                        {t('role.drawer.accessRightNoPageActionsForArea')}
                    </p>
                );
            }
            return (
                <div className="space-y-3">
                    <p className="text-xs text-gray-500">{t('role.drawer.pageActionsHint')}</p>
                    {renderPageActionsTableRows(pageActionRowsUnfilteredForSelectedNav)}
                </div>
            );
        }
        return null;
    };

    const renderAccessRightPanel = (): React.ReactNode => {
        if (!catalog) return null;
        if (!selectedAccessCatalogId) {
            return (
                <p className="text-sm text-gray-500 py-8 text-center px-4">{t('role.drawer.accessRightNoSelection')}</p>
            );
        }
        if (
            selectedAccessCatalogId.startsWith('shell:') &&
            !catalog.uiItems.find((x) => x.key === selectedAccessCatalogId.slice('shell:'.length))
        ) {
            return (
                <p className="text-sm text-gray-500 py-6 text-center">{t('role.drawer.accessRightNoSelection')}</p>
            );
        }
        if (
            selectedAccessCatalogId.startsWith('nav:') &&
            !catalog.uiItems.find((x) => x.key === selectedAccessCatalogId.slice('nav:'.length))
        ) {
            return (
                <p className="text-sm text-gray-500 py-6 text-center">{t('role.drawer.accessRightNoSelection')}</p>
            );
        }

        const showSubTabs = hasPageCatalog;

        return (
            <div className="flex min-h-0 flex-1 flex-col gap-3">
                <div className="min-h-0 flex-1 overflow-y-auto pr-1">
                    {!showSubTabs || rightPanelSubTab === 'api'
                        ? renderRightPanelApiTabBody()
                        : renderRightPanelPageActionsTabBody()}
                </div>
            </div>
        );
    };

    const rootClassName = fillAccessSplitHeight
        ? 'flex h-full min-h-0 flex-col gap-3'
        : 'space-y-3';

    return (
        <div className={rootClassName}>
            {section === 'full' ? (
                <label className="flex shrink-0 items-center gap-2 text-sm font-semibold uppercase tracking-wider text-gray-500">
                    <Shield size={16} /> {t('role.drawer.permissionItems')}
                </label>
            ) : null}

            {catalogLoading && (
                <div className="flex items-center gap-2 text-sm text-gray-500 py-8 justify-center">
                    <Loader2 className="animate-spin" size={18} />
                    {t('role.drawer.catalogLoading')}
                </div>
            )}
            {catalogError && !catalogLoading && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                    {catalogError}
                </div>
            )}

            {!catalogLoading && catalog && showAccessMergedBlock && (
                    <div
                        className={
                            fillAccessSplitHeight
                                ? 'flex min-h-0 flex-1 flex-col gap-4'
                                : 'space-y-4'
                        }
                    >
                        <div
                            className={[
                                'flex flex-col overflow-hidden rounded-lg border border-gray-200 bg-white lg:flex-row',
                                fillAccessSplitHeight
                                    ? 'min-h-0 flex-1'
                                    : 'min-h-[280px] max-h-[min(58vh,calc(100vh-320px))] lg:max-h-[min(52vh,calc(100vh-380px))]',
                            ].join(' ')}
                        >
                            <div
                                className={`
                                        flex min-h-0 w-full flex-col border-b border-gray-200 bg-gray-50/90
                                        lg:w-[min(100%,380px)] lg:max-w-[44%] lg:shrink-0 lg:border-b-0 lg:border-r
                                    `}
                            >
                                <div className="shrink-0 border-b border-gray-200 px-3 py-2 space-y-2">
                                    <div>
                                        <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-600">
                                            {t('role.drawer.accessLeftPanelTitle')}
                                        </h3>
                                        <p className="text-[11px] text-gray-500 mt-0.5 leading-snug">
                                            {t('role.drawer.accessLeftPanelSubtitle')}
                                        </p>
                                    </div>
                                    <CardListSearhBox
                                        value={uiCatalogSearch}
                                        onChange={setUiCatalogSearch}
                                        placeholder={t('role.drawer.accessCatalogSearchPlaceholder')}
                                        className="relative w-full max-w-[14rem]"
                                        inputClassName="h-8 w-full pl-8 pr-2.5 text-sm border border-gray-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all bg-white"
                                    />
                                </div>
                                <div className="min-h-0 flex-1 overflow-y-auto">
                                    {hasFilteredAccessCatalogResults ? (
                                        <>
                                            {filteredNavUiForAccess.length > 0
                                                ? filteredNavUiForAccess.map((u) => renderAccessLeftNavRow(u))
                                                : null}
                                            {filteredUiShell.length > 0 ? (
                                                <>
                                                    <div className="sticky top-0 z-[1] border-b border-gray-200 bg-gray-100/95 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-500 backdrop-blur-sm">
                                                        {t('role.drawer.uiGroup.shell')}
                                                    </div>
                                                    {filteredUiShell.map((u) => renderAccessLeftShellRow(u))}
                                                </>
                                            ) : null}
                                            {filteredUnmappedApiRows.length > 0 ? renderAccessLeftUnmappedRow() : null}
                                        </>
                                    ) : (
                                        <p className="px-3 py-4 text-sm text-gray-500">{t('role.drawer.permissionSearchEmpty')}</p>
                                    )}
                                </div>
                            </div>
                            <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-white lg:min-h-[200px]">
                                <div
                                    className="shrink-0 border-b border-gray-200 bg-white px-3 sm:px-4"
                                    role={hasPageCatalog ? 'tablist' : undefined}
                                    aria-label={t('role.drawer.accessRightPanelTitle')}
                                >
                                    <div className="flex items-center gap-6 text-sm font-medium overflow-x-auto overflow-y-hidden">
                                        {hasPageCatalog ? (
                                            <>
                                                <button
                                                    type="button"
                                                    role="tab"
                                                    aria-selected={rightPanelSubTab === 'api'}
                                                    onClick={() => setRightPanelSubTab('api')}
                                                    className={`py-3 border-b-2 -mb-px transition-colors flex items-center gap-2 whitespace-nowrap ${
                                                        rightPanelSubTab === 'api'
                                                            ? 'border-blue-600 text-gray-900'
                                                            : 'border-transparent text-gray-500 hover:text-gray-800'
                                                    }`}
                                                >
                                                    <span className="inline-flex items-center">
                                                        <Server size={16} aria-hidden />
                                                    </span>
                                                    <span>{t('role.drawer.accessRightPanelTitle')}</span>
                                                    {rightPanelApiGrantedCount > 0 ? (
                                                        <span className="bg-gray-200 text-gray-700 px-2 py-0.5 rounded-full text-xs font-semibold">
                                                            {rightPanelApiGrantedCount}
                                                        </span>
                                                    ) : null}
                                                </button>
                                                <button
                                                    type="button"
                                                    role="tab"
                                                    aria-selected={rightPanelSubTab === 'pageActions'}
                                                    onClick={() => setRightPanelSubTab('pageActions')}
                                                    className={`py-3 border-b-2 -mb-px transition-colors flex items-center gap-2 whitespace-nowrap ${
                                                        rightPanelSubTab === 'pageActions'
                                                            ? 'border-blue-600 text-gray-900'
                                                            : 'border-transparent text-gray-500 hover:text-gray-800'
                                                    }`}
                                                >
                                                    <span className="inline-flex items-center">
                                                        <Layers size={16} aria-hidden />
                                                    </span>
                                                    <span>{t('role.drawer.accessRightSubtabPageActions')}</span>
                                                    {rightPanelPageActionsGrantedCount > 0 ? (
                                                        <span className="bg-gray-200 text-gray-700 px-2 py-0.5 rounded-full text-xs font-semibold">
                                                            {rightPanelPageActionsGrantedCount}
                                                        </span>
                                                    ) : null}
                                                </button>
                                            </>
                                        ) : (
                                            <div className="py-3 border-b-2 -mb-px border-blue-600 text-gray-900 flex items-center gap-2 whitespace-nowrap">
                                                <span className="inline-flex items-center">
                                                    <Server size={16} aria-hidden />
                                                </span>
                                                <span>{t('role.drawer.accessRightPanelTitle')}</span>
                                                {rightPanelApiGrantedCount > 0 ? (
                                                    <span className="bg-gray-200 text-gray-700 px-2 py-0.5 rounded-full text-xs font-semibold">
                                                        {rightPanelApiGrantedCount}
                                                    </span>
                                                ) : null}
                                            </div>
                                        )}
                                    </div>
                                </div>
                                <div className="flex min-h-0 flex-1 flex-col p-4">
                                    {renderAccessRightPanel()}
                                </div>
                            </div>
                        </div>
                    </div>
                )}

        </div>
    );
};

export default RolePermissionEditor;
