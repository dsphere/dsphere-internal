import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { api } from '../../services/api';
import type { QATestCaseResourceMenuRefV1 } from '../../types';
import {
    findMenuNodeByUid,
    findStrategyNodeByUid,
    getOptionsAtDepth,
    parseMenuJsonToRootRecord,
    parseStrategyJsonToArray,
} from '../../utils/resourceVersionMenuStrategyParse';

const COL_WIDTH = 200;
const PANEL_MAX_HEIGHT = 320;
const VIEW_PADDING = 8;
const PANEL_Z = 600;

const LEVEL_LABEL_KEYS = [
    'qa.field.resourceModule.level1',
    'qa.field.resourceModule.level2',
    'qa.field.resourceModule.level3',
    'qa.field.resourceModule.level4',
    'qa.field.resourceModule.level5',
    'qa.field.resourceModule.level6',
] as const;

const isActiveResourceVersion = (value: unknown): boolean => {
    if (value === true) return true;
    if (typeof value === 'number') return value === 1;
    if (typeof value === 'string') {
        const normalized = value.trim().toLowerCase();
        return normalized === '1' || normalized === 'true';
    }
    return false;
};

export interface ResourceMenuCascadeSelectProps {
    productLineId: string | null | undefined;
    /** Single-select value. Ignored when multiple=true. */
    value?: QATestCaseResourceMenuRefV1 | null;
    /** Single-select change handler. Ignored when multiple=true. */
    onChange?: (next: QATestCaseResourceMenuRefV1 | null) => void;
    /** Enable multi-select mode with leaf-node checkboxes. */
    multiple?: boolean;
    /** Multi-mode: called when a leaf checkbox is checked. */
    onAdd?: (ref: QATestCaseResourceMenuRefV1) => void;
    /** Multi-mode: called when a leaf checkbox is unchecked. */
    onRemove?: (ref: QATestCaseResourceMenuRefV1) => void;
    /** Multi-mode: currently selected items (drives checkbox state). */
    selectedItems?: QATestCaseResourceMenuRefV1[];
    disabled?: boolean;
    t: (key: string) => string;
}

function buildRefFromPath(
    versionId: string,
    versionLabel: string,
    domain: 'menu' | 'strategy',
    uids: string[],
    menuRecord: Record<string, unknown> | null,
    strategies: unknown[]
): QATestCaseResourceMenuRefV1 | null {
    if (!versionId || !domain || uids.length === 0) return null;
    const segments: Array<{ uid: string; name: string }> = [];
    for (const uid of uids) {
        const node = domain === 'menu' ? findMenuNodeByUid(menuRecord, uid) : findStrategyNodeByUid(strategies, uid);
        const o = node as Record<string, unknown> | undefined;
        const name = String(o?.name ?? o?.title ?? o?.label ?? uid);
        segments.push({ uid, name });
    }
    const out: QATestCaseResourceMenuRefV1 = {
        v: 1,
        resourceVersionId: versionId,
        domain,
        segments,
    };
    if (versionLabel.trim()) out.versionLabel = versionLabel.trim();
    return out;
}

type CascadeListOption = { id: string; label: string; remark?: string; hasChildren?: boolean };
type MenuSearchEntry = {
    key: string;
    uids: string[];
    path: string;
    remark?: string;
    hasChildren: boolean;
};

type PanelColumn =
    | { kind: 'wait'; variant: 'loading' | 'noActive' }
    | { kind: 'domain'; title: string; options: CascadeListOption[]; selectedId: string }
    | { kind: 'tier'; depth: number; title: string; options: CascadeListOption[]; selectedId: string };

const ResourceMenuCascadeSelect: React.FC<ResourceMenuCascadeSelectProps> = ({
    productLineId,
    value = null,
    onChange,
    multiple = false,
    onAdd,
    onRemove,
    selectedItems = [],
    disabled = false,
    t,
}) => {
    const isMulti = multiple;
    const [open, setOpen] = useState(false);
    const [panelPos, setPanelPos] = useState({ top: 0, left: 0, width: 560, colW: COL_WIDTH });
    const triggerRef = useRef<HTMLButtonElement>(null);
    const panelRef = useRef<HTMLDivElement>(null);

    const [activeRow, setActiveRow] = useState<{ id: string; version: string } | null>(null);
    const [loadingVersions, setLoadingVersions] = useState(!!String(productLineId || '').trim());
    const [loadingDetail, setLoadingDetail] = useState(false);
    const [menuRecord, setMenuRecord] = useState<Record<string, unknown> | null>(null);
    const [strategies, setStrategies] = useState<unknown[]>([]);
    const [domain, setDomain] = useState<'' | 'menu' | 'strategy'>('');
    const [tierUids, setTierUids] = useState<string[]>([]);
    const [moduleSearch, setModuleSearch] = useState('');
    const lastEmittedJson = useRef('');
    const singleOnChange = onChange ?? (() => {});
    const onChangeRef = useRef(singleOnChange);
    onChangeRef.current = singleOnChange;

    const pl = String(productLineId || '').trim();

    const valueSyncKey = useMemo(() => {
        if (!value || value.v !== 1) return '';
        return `${value.resourceVersionId}\0${value.domain}\0${value.segments.map((s) => s.uid).join('\0')}`;
    }, [value]);

    const versionId = activeRow?.id ?? '';
    const versionLabel = activeRow?.version ?? '';

    useEffect(() => {
        if (isMulti) return;
        if (!value || value.v !== 1) {
            setDomain('');
            setTierUids([]);
            lastEmittedJson.current = '';
            return;
        }
        if (activeRow && value.resourceVersionId !== activeRow.id) {
            setDomain('');
            setTierUids([]);
            return;
        }
        if (value.domain !== 'menu') {
            setDomain('');
            setTierUids([]);
            lastEmittedJson.current = '';
            return;
        }
        setDomain('menu');
        setTierUids(value.segments.map((s) => s.uid));
        lastEmittedJson.current = JSON.stringify(value);
    }, [valueSyncKey, activeRow?.id, isMulti]);

    useEffect(() => {
        if (isMulti) return;
        if (!pl) return;
        if (!value || value.v !== 1) return;
        if (loadingVersions) return;
        if (!activeRow) {
            lastEmittedJson.current = '';
            onChangeRef.current(null);
            return;
        }
        if (value.resourceVersionId !== activeRow.id) {
            lastEmittedJson.current = '';
            onChangeRef.current(null);
        }
    }, [pl, loadingVersions, activeRow?.id, value?.v, value?.resourceVersionId, isMulti]);

    useEffect(() => {
        if (!pl) {
            setActiveRow(null);
            setMenuRecord(null);
            setStrategies([]);
            setDomain('');
            setTierUids([]);
            setModuleSearch('');
            return;
        }
        let cancelled = false;
        (async () => {
            setLoadingVersions(true);
            try {
                const rows = await api.getProductLineResourceVersions(pl);
                if (cancelled) return;
                const list = Array.isArray(rows) ? rows : [];
                const active = list.find((r: { is_active?: boolean | number | string; id?: string; version?: string }) =>
                    isActiveResourceVersion(r.is_active)
                );
                if (active?.id) {
                    setActiveRow({
                        id: String(active.id),
                        version: String(active.version ?? ''),
                    });
                } else {
                    setActiveRow(null);
                    setMenuRecord(null);
                    setStrategies([]);
                    setDomain('');
                    setTierUids([]);
                }
            } catch {
                if (!cancelled) {
                    setActiveRow(null);
                    setMenuRecord(null);
                    setStrategies([]);
                    setDomain('');
                    setTierUids([]);
                }
            } finally {
                if (!cancelled) setLoadingVersions(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [pl]);

    const loadVersionDetail = useCallback(async (id: string) => {
        if (!id) {
            setMenuRecord(null);
            setStrategies([]);
            return;
        }
        setLoadingDetail(true);
        try {
            const data = await api.getLicenseResourceVersion(id);
            const menuRaw = data?.menu_json ?? data?.menuJson;
            const stratRaw = data?.strategy_json ?? data?.strategyJson;
            setMenuRecord(parseMenuJsonToRootRecord(menuRaw));
            setStrategies(parseStrategyJsonToArray(stratRaw));
        } catch {
            setMenuRecord(null);
            setStrategies([]);
        } finally {
            setLoadingDetail(false);
        }
    }, []);

    useEffect(() => {
        if (!versionId) {
            setMenuRecord(null);
            setStrategies([]);
            return;
        }
        void loadVersionDetail(versionId);
    }, [versionId, loadVersionDetail]);

    useEffect(() => {
        if (!open) setModuleSearch('');
    }, [open]);

    const hasMenu = menuRecord != null && Object.keys(menuRecord).length > 0;
    const hasStrategy = strategies.length > 0;

    const menuSearchEntries = useMemo((): MenuSearchEntry[] => {
        if (!menuRecord) return [];
        const walk = (
            node: unknown,
            parentUids: string[],
            parentNames: string[],
            out: MenuSearchEntry[]
        ) => {
            if (!node || typeof node !== 'object') return;
            const record = node as Record<string, unknown>;
            const uid = String(record.uid || '').trim();
            const name = String(record.name || record.title || record.label || uid).trim();
            if (!uid || !name) return;
            const nextUids = [...parentUids, uid];
            const nextNames = [...parentNames, name];
            const children = Array.isArray(record.children) ? record.children : [];
            out.push({
                key: nextUids.join('\0'),
                uids: nextUids,
                path: nextNames.join(' / '),
                remark: String(record.remark || '').trim() || undefined,
                hasChildren: children.length > 0,
            });
            for (const child of children) {
                walk(child, nextUids, nextNames, out);
            }
        };

        const out: MenuSearchEntry[] = [];
        for (const root of Object.values(menuRecord)) {
            walk(root, [], [], out);
        }
        return out;
    }, [menuRecord]);

    const menuSearchMatches = useMemo((): MenuSearchEntry[] => {
        const query = moduleSearch.trim().toLowerCase();
        if (!query) return [];
        const matches = menuSearchEntries.filter((entry) => entry.path.toLowerCase().includes(query));
        const filtered = isMulti ? matches.filter((entry) => !entry.hasChildren) : matches;
        return filtered.slice(0, 120);
    }, [moduleSearch, menuSearchEntries, isMulti]);

    useEffect(() => {
        if (!loadingDetail && hasMenu && domain !== 'menu') {
            setDomain('menu');
        }
    }, [loadingDetail, hasMenu, domain]);

    const emitRef = useCallback(
        (nextVersionId: string, nextLabel: string, nextDomain: 'menu' | 'strategy', nextUids: string[]) => {
            if (isMulti) return;
            const ref = buildRefFromPath(nextVersionId, nextLabel, nextDomain, nextUids, menuRecord, strategies);
            const j = ref ? JSON.stringify(ref) : '';
            if (j === lastEmittedJson.current) return;
            lastEmittedJson.current = j;
            onChangeRef.current(ref);
        },
        [menuRecord, strategies, isMulti]
    );

    useEffect(() => {
        if (isMulti) return;
        if (!versionId || !domain || tierUids.length === 0 || loadingDetail) return;
        const ref = buildRefFromPath(versionId, versionLabel, domain, tierUids, menuRecord, strategies);
        if (!ref) return;
        const j = JSON.stringify(ref);
        if (j === lastEmittedJson.current) return;
        lastEmittedJson.current = j;
        onChangeRef.current(ref);
    }, [versionId, versionLabel, domain, tierUids, menuRecord, strategies, loadingDetail, isMulti]);

    const handlePickDomain = (d: 'menu' | 'strategy') => {
        setDomain(d);
        setTierUids([]);
        if (!isMulti) {
            lastEmittedJson.current = '';
            onChangeRef.current(null);
        }
    };

    const handlePickTier = (levelIndex: number, uid: string) => {
        const next = [...tierUids.slice(0, levelIndex), uid];
        setTierUids(next);
        setDomain('menu');
        if (!versionId) return;
        emitRef(versionId, versionLabel, 'menu', next);
    };

    const clearAll = () => {
        setDomain('');
        setTierUids([]);
        if (!isMulti) {
            lastEmittedJson.current = '';
            onChangeRef.current(null);
        }
        setOpen(false);
    };

    const handleCheckboxToggle = (depth: number, uid: string) => {
        const pathUids = [...tierUids.slice(0, depth), uid];
        const pathKey = pathUids.join('\0');
        const existing = selectedItems.find(
            (item) => item.segments.map((s) => s.uid).join('\0') === pathKey
        );
        if (existing) {
            onRemove?.(existing);
        } else {
            const ref = buildRefFromPath(versionId, versionLabel, 'menu', pathUids, menuRecord, strategies);
            if (ref) onAdd?.(ref);
        }
    };

    const handleSearchPick = (entry: MenuSearchEntry) => {
        const next = [...entry.uids];
        setDomain('menu');
        setTierUids(next);
        if (isMulti) {
            const pathKey = next.join('\0');
            const existing = selectedItems.find(
                (item) => item.segments.map((s) => s.uid).join('\0') === pathKey
            );
            if (existing) {
                onRemove?.(existing);
            } else {
                const ref = buildRefFromPath(versionId, versionLabel, 'menu', next, menuRecord, strategies);
                if (ref) onAdd?.(ref);
            }
            return;
        }
        if (!versionId) return;
        emitRef(versionId, versionLabel, 'menu', next);
    };

    const panelColumns = useMemo((): PanelColumn[] => {
        const cols: PanelColumn[] = [];
        if (loadingVersions) {
            cols.push({ kind: 'wait', variant: 'loading' });
            return cols;
        }
        if (!activeRow) {
            cols.push({ kind: 'wait', variant: 'noActive' });
            return cols;
        }
        if (!versionId) return cols;

        if (loadingDetail) {
            cols.push({ kind: 'wait', variant: 'loading' });
            return cols;
        }
        if (!hasMenu) return cols;

        for (let depth = 0; ; depth++) {
            const pathSoFar = tierUids.slice(0, depth);
            const opts = getOptionsAtDepth('menu', menuRecord, strategies, pathSoFar);
            if (opts.length === 0) break;
            const labelKey = depth < LEVEL_LABEL_KEYS.length
                ? LEVEL_LABEL_KEYS[depth]
                : `qa.field.resourceModule.level${depth + 1}`;
            const fallbackLabel = t(labelKey) || `L${depth + 1}`;
            cols.push({
                kind: 'tier',
                depth,
                title: fallbackLabel,
                options: opts.map((o) => {
                    const childCount = getOptionsAtDepth('menu', menuRecord, strategies, [...pathSoFar, o.uid]).length;
                    return {
                        id: o.uid,
                        label: o.name,
                        ...(o.remark ? { remark: o.remark } : {}),
                        hasChildren: childCount > 0,
                    };
                }),
                selectedId: tierUids[depth] || '',
            });
            if (!tierUids[depth]) break;
        }
        return cols;
    }, [loadingVersions, activeRow, versionId, domain, tierUids, hasMenu, hasStrategy, loadingDetail, menuRecord, strategies, t, isMulti]);

    const lastTierColumnIndex = useMemo(() => {
        let idx = -1;
        panelColumns.forEach((c, i) => {
            if (c.kind === 'tier') idx = i;
        });
        return idx;
    }, [panelColumns]);

    const triggerSummary = useMemo(() => {
        if (value?.v === 1 && value.segments?.length && value.domain === 'menu') {
            const parts = value.segments.map((s) => s.name).filter(Boolean);
            return parts.join(' / ');
        }
        if (versionId && domain === 'menu' && tierUids.length > 0) {
            const names: string[] = [];
            for (let i = 0; i < tierUids.length; i++) {
                const uid = tierUids[i];
                const node = findMenuNodeByUid(menuRecord, uid);
                const o = node as Record<string, unknown> | undefined;
                names.push(String(o?.name ?? o?.title ?? uid));
            }
            return names.filter(Boolean).join(' / ');
        }
        if (versionId) {
            return t('qa.field.resourceModule.domainPlaceholder');
        }
        return '';
    }, [value, versionId, domain, tierUids, menuRecord, t]);

    const updatePanelPosition = useCallback(() => {
        const el = triggerRef.current;
        if (!el) return;
        const r = el.getBoundingClientRect();
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const maxCols = Math.max(1, panelColumns.length);
        const maxPanelW = vw - 2 * VIEW_PADDING;
        const minTriggerW = Math.min(Math.max(280, r.width), maxPanelW);
        const rawContentW = maxCols * COL_WIDTH + 24;
        let w = Math.min(maxPanelW, Math.max(minTriggerW, Math.min(rawContentW, maxPanelW)));
        let left = r.left;
        if (left + w > vw - VIEW_PADDING) {
            left = vw - VIEW_PADDING - w;
        }
        if (left < VIEW_PADDING) {
            left = VIEW_PADDING;
            w = Math.min(w, vw - 2 * VIEW_PADDING);
        }
        const colW = Math.min(COL_WIDTH, Math.max(160, Math.floor((w - 16) / maxCols)));

        const panelOuterH = PANEL_MAX_HEIGHT + 52;
        let top = r.bottom + 4;
        if (top + panelOuterH > vh - VIEW_PADDING) {
            const aboveTop = r.top - panelOuterH - 4;
            if (aboveTop >= VIEW_PADDING) {
                top = aboveTop;
            } else {
                top = Math.max(VIEW_PADDING, vh - VIEW_PADDING - panelOuterH);
            }
        }

        setPanelPos({ top, left, width: w, colW });
    }, [panelColumns.length]);

    useLayoutEffect(() => {
        if (!open) return;
        updatePanelPosition();
    }, [open, updatePanelPosition, panelColumns.length]);

    useEffect(() => {
        if (!open) return;
        const onScrollOrResize = () => updatePanelPosition();
        window.addEventListener('scroll', onScrollOrResize, true);
        window.addEventListener('resize', onScrollOrResize);
        return () => {
            window.removeEventListener('scroll', onScrollOrResize, true);
            window.removeEventListener('resize', onScrollOrResize);
        };
    }, [open, updatePanelPosition]);

    useEffect(() => {
        if (!open) return;
        const onDocMouseDown = (e: MouseEvent) => {
            const t = e.target as Node;
            if (panelRef.current?.contains(t)) return;
            if (triggerRef.current?.contains(t)) return;
            setOpen(false);
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setOpen(false);
        };
        document.addEventListener('mousedown', onDocMouseDown);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onDocMouseDown);
            document.removeEventListener('keydown', onKey);
        };
    }, [open]);

    const disableAll = disabled || !pl || loadingVersions || !activeRow;

    const panelContent =
        open && typeof document !== 'undefined'
            ? createPortal(
                  <div
                      ref={panelRef}
                      className="fixed rounded-lg border border-gray-200 bg-white shadow-2xl box-border flex flex-col overflow-hidden"
                      style={{
                          top: panelPos.top,
                          left: panelPos.left,
                          width: panelPos.width,
                          maxWidth: `min(100vw - ${2 * VIEW_PADDING}px, ${panelPos.width}px)`,
                          zIndex: PANEL_Z,
                          maxHeight: PANEL_MAX_HEIGHT + 52,
                      }}
                      role="listbox"
                      onMouseDown={(e) => e.stopPropagation()}
                  >
                      {hasMenu && (
                          <div className="px-3 py-2 border-b border-gray-100 bg-white">
                              <input
                                  type="text"
                                  value={moduleSearch}
                                  onChange={(e) => setModuleSearch(e.target.value)}
                                  placeholder={t('common.search') || 'Search module...'}
                                  className="w-full px-2.5 py-1.5 text-sm border border-gray-200 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-500"
                              />
                          </div>
                      )}
                      {moduleSearch.trim() ? (
                          <div className="max-h-[320px] overflow-y-auto py-1">
                              {menuSearchMatches.length === 0 ? (
                                  <div className="px-3 py-2 text-sm text-gray-400">
                                      {t('common.noResults') || 'No results'}
                                  </div>
                              ) : (
                                  menuSearchMatches.map((entry) => {
                                      if (isMulti) {
                                          const pathKey = entry.uids.join('\0');
                                          const isChecked = selectedItems.some(
                                              (item) => item.segments.map((s) => s.uid).join('\0') === pathKey
                                          );
                                          return (
                                              <label
                                                  key={entry.key}
                                                  className={`w-full flex items-center gap-2 px-3 py-2 text-sm cursor-pointer hover:bg-gray-50 ${isChecked ? 'bg-blue-50' : ''}`}
                                              >
                                                  <input
                                                      type="checkbox"
                                                      checked={isChecked}
                                                      onChange={() => handleSearchPick(entry)}
                                                      className="h-3.5 w-3.5 rounded border-gray-300 text-blue-600 focus:ring-blue-500 flex-shrink-0"
                                                  />
                                                  <span className="truncate min-w-0 flex-1">{entry.path}</span>
                                                  {entry.hasChildren ? <ChevronRight size={14} className="text-gray-400 shrink-0" /> : null}
                                                  {entry.remark ? (
                                                      <span className="shrink-0 max-w-[40%] truncate rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-medium text-gray-600">
                                                          {entry.remark}
                                                      </span>
                                                  ) : null}
                                              </label>
                                          );
                                      }
                                      return (
                                          <button
                                              key={entry.key}
                                              type="button"
                                              className="w-full text-left px-3 py-2 text-sm text-gray-800 hover:bg-gray-50"
                                              onClick={() => handleSearchPick(entry)}
                                              title={entry.remark}
                                          >
                                              <span className="flex items-center gap-2 min-w-0">
                                                  <span className="truncate min-w-0 flex-1">{entry.path}</span>
                                                  {entry.hasChildren ? <ChevronRight size={14} className="text-gray-400 shrink-0" /> : null}
                                                  {entry.remark ? (
                                                      <span className="shrink-0 max-w-[40%] truncate rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-medium text-gray-600">
                                                          {entry.remark}
                                                      </span>
                                                  ) : null}
                                              </span>
                                          </button>
                                      );
                                  })
                              )}
                          </div>
                      ) : (
                      <div
                          className="w-full min-w-0 overflow-x-auto overflow-y-hidden overscroll-x-contain"
                          style={{ maxHeight: PANEL_MAX_HEIGHT + 44 }}
                      >
                          <div className="inline-flex flex-row flex-nowrap items-stretch">
                          {panelColumns.map((col, idx) => (
                              <div
                                  key={`${col.kind}-${col.kind === 'tier' ? col.depth : idx}`}
                                  className="flex-shrink-0 border-r border-gray-100 last:border-r-0 flex flex-col bg-white"
                                  style={{ width: panelPos.colW, maxHeight: PANEL_MAX_HEIGHT + 40 }}
                              >
                                  <div className="px-2 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-gray-500 border-b border-gray-100 bg-gray-50">
                                      {col.kind === 'wait'
                                          ? col.variant === 'loading'
                                              ? t('qa.field.resourceModule.loading')
                                              : t('qa.field.resourceModule.resource')
                                          : col.title}
                                  </div>
                                  <div className="overflow-y-auto flex-1 py-1" style={{ maxHeight: PANEL_MAX_HEIGHT }}>
                                      {col.kind === 'wait' && col.variant === 'loading' ? (
                                          <div className="px-3 py-2 text-xs text-gray-500">{t('qa.field.resourceModule.loading')}</div>
                                      ) : null}
                                      {col.kind === 'wait' && col.variant === 'noActive' ? (
                                          <div className="px-3 py-2 text-xs text-amber-800">{t('qa.field.resourceModule.noActiveVersion')}</div>
                                      ) : null}
                                      {col.kind === 'domain' && loadingDetail ? (
                                          <div className="px-3 py-2 text-xs text-gray-500">{t('qa.field.resourceModule.loading')}</div>
                                      ) : null}
                                      {col.kind === 'domain' && !loadingDetail && col.options.length === 0 && versionId ? (
                                          <div className="px-3 py-2 text-xs text-amber-700">{t('qa.field.resourceModule.noMenuOrStrategy')}</div>
                                      ) : null}
                                      {col.kind !== 'wait' &&
                                          col.options.map((opt) => {
                                              const selected = col.selectedId === opt.id;
                                              const showRemarkBadge =
                                                  col.kind === 'tier' &&
                                                  Boolean(opt.remark?.trim());
                                              const isLeafCheckbox = isMulti && col.kind === 'tier' && !opt.hasChildren;

                                              if (isLeafCheckbox) {
                                                  const pathUids = [...tierUids.slice(0, col.depth), opt.id];
                                                  const pathKey = pathUids.join('\0');
                                                  const isChecked = selectedItems.some(
                                                      (item) => item.segments.map((s) => s.uid).join('\0') === pathKey
                                                  );
                                                  return (
                                                      <label
                                                          key={opt.id}
                                                          title={showRemarkBadge ? opt.remark : undefined}
                                                          className={`w-full flex items-center gap-2 px-3 py-2 text-sm cursor-pointer hover:bg-gray-50 ${isChecked ? 'bg-blue-50' : ''}`}
                                                      >
                                                          <input
                                                              type="checkbox"
                                                              checked={isChecked}
                                                              onChange={() => handleCheckboxToggle(col.depth, opt.id)}
                                                              className="h-3.5 w-3.5 rounded border-gray-300 text-blue-600 focus:ring-blue-500 flex-shrink-0"
                                                          />
                                                          <span className="truncate min-w-0 flex-1">{opt.label}</span>
                                                          {showRemarkBadge ? (
                                                              <span className="shrink-0 max-w-[38%] truncate rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-medium text-gray-600">
                                                                  {opt.remark}
                                                              </span>
                                                          ) : null}
                                                      </label>
                                                  );
                                              }

                                              return (
                                                  <button
                                                      key={opt.id}
                                                      type="button"
                                                      title={showRemarkBadge ? opt.remark : undefined}
                                                      className={`w-full text-left px-3 py-2 text-sm hover:bg-gray-50 ${selected ? 'bg-blue-50 text-blue-800 font-medium' : 'text-gray-800'}`}
                                                      onClick={() => {
                                                          if (col.kind === 'domain') handlePickDomain(opt.id as 'menu' | 'strategy');
                                                          else if (col.kind === 'tier') handlePickTier(col.depth, opt.id);
                                                      }}
                                                  >
                                                      <span className="flex items-center gap-2 min-w-0">
                                                          <span className="truncate min-w-0 flex-1">{opt.label}</span>
                                                          {showRemarkBadge ? (
                                                              <span className="shrink-0 max-w-[42%] truncate rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-medium text-gray-600">
                                                                  {opt.remark}
                                                              </span>
                                                          ) : null}
                                                          {opt.hasChildren ? <ChevronRight size={14} className="text-gray-400 shrink-0" /> : null}
                                                      </span>
                                                  </button>
                                              );
                                          })}
                                  </div>
                              </div>
                          ))}
                          </div>
                      </div>
                      )}
                  </div>,
                  document.body
              )
            : null;

    return (
        <div className="relative w-full">
            {!pl ? (
                <p className="text-sm text-gray-500">{t('qa.field.resourceModule.selectProductLineFirst')}</p>
            ) : (
                <>
                    <button
                        ref={triggerRef}
                        type="button"
                        disabled={disableAll}
                        onClick={() => {
                            if (disableAll) return;
                            setOpen((o) => !o);
                        }}
                        className={`w-full flex items-center justify-between gap-2 px-3 py-2 border rounded-lg text-sm text-left focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                            disableAll ? 'bg-gray-50 text-gray-500 border-gray-200' : 'border-gray-300 bg-white text-gray-800'
                        }`}
                    >
                        <span className={`truncate min-w-0 ${triggerSummary ? '' : 'text-gray-400'}`}>
                            {triggerSummary || t('qa.field.resourceModule.openPanel')}
                        </span>
                        <ChevronDown size={18} className={`flex-shrink-0 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} />
                    </button>
                    {panelContent}
                    {!isMulti && (value || domain) && !disableAll ? (
                        <button type="button" className="mt-1.5 text-xs text-gray-500 hover:text-gray-800 underline" onClick={clearAll}>
                            {t('qa.field.resourceModule.clear')}
                        </button>
                    ) : null}
                </>
            )}
        </div>
    );
};

export default ResourceMenuCascadeSelect;
