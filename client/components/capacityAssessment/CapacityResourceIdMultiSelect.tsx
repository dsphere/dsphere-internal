import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { PlainTextInput, UiButton } from '@/components/uicontrols';

export type CapacityResourceCatalogItem = {
  id: string;
  /** Primary label (display name / component name). */
  label: string;
  /** Secondary line (e.g. code). */
  subtitle?: string;
};

export type CapacityResourceIdMultiSelectProps = {
  items: CapacityResourceCatalogItem[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  loading?: boolean;
  loadError?: boolean;
  disabled?: boolean;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyListHint?: string;
  noSearchResultsHint?: string;
  loadErrorHint?: string;
  loadingHint?: string;
  inputId?: string;
  /** Shown when selected id is not in `items` (e.g. disabled or deleted row). */
  unknownSelectionHint?: string;
};

function normalizeSelected(ids: unknown): string[] {
  if (!Array.isArray(ids)) return [];
  return ids.map((x) => String(x)).filter(Boolean);
}

/**
 * Multi-select for capacity admin: app service / component type ids with search.
 */
const CapacityResourceIdMultiSelect: React.FC<CapacityResourceIdMultiSelectProps> = ({
  items,
  selectedIds,
  onChange,
  loading = false,
  loadError = false,
  disabled = false,
  placeholder = '',
  searchPlaceholder = '',
  emptyListHint = '',
  noSearchResultsHint = '',
  loadErrorHint = '',
  loadingHint = '',
  inputId,
  unknownSelectionHint = '',
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);

  const selected = normalizeSelected(selectedIds);
  const selectedSet = useMemo(() => new Set(selected), [selected]);

  const itemById = useMemo(() => new Map(items.map((it) => [it.id, it])), [items]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((it) => {
      const blob = `${it.label} ${it.subtitle ?? ''} ${it.id}`.toLowerCase();
      return blob.includes(q);
    });
  }, [items, query]);

  useEffect(() => {
    if (open) setQuery('');
  }, [open]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    if (open) {
      document.addEventListener('mousedown', onDoc);
      return () => document.removeEventListener('mousedown', onDoc);
    }
  }, [open]);

  const toggle = (id: string) => {
    if (disabled || loading || loadError) return;
    const next = selectedSet.has(id) ? selected.filter((x) => x !== id) : [...selected, id];
    onChange(next);
  };

  const blocked = disabled || loading || loadError;

  return (
    <div className="relative" ref={rootRef}>
      <div
        id={inputId}
        className={`w-full min-h-[42px] px-3 py-2 border border-gray-300 rounded-md flex justify-between items-start gap-2 transition-colors ${
          blocked ? 'bg-gray-50 text-gray-500 cursor-not-allowed' : 'bg-white hover:border-blue-400 cursor-pointer'
        }`}
        onClick={() => {
          if (!blocked) setOpen((o) => !o);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            if (!blocked) setOpen((o) => !o);
          }
        }}
        role="button"
        tabIndex={0}
        aria-expanded={open}
      >
        <div className="flex flex-wrap gap-1.5 flex-1 min-w-0">
          {loading ? (
            <span className="text-sm text-gray-500">{loadingHint}</span>
          ) : loadError ? (
            <span className="text-sm text-red-700">{loadErrorHint}</span>
          ) : selected.length === 0 ? (
            <span className="text-sm text-gray-400">{placeholder}</span>
          ) : (
            selected.map((id) => {
              const it = itemById.get(id);
              const label = it?.label ?? `Id ${id}`;
              const unknown = !it;
              return (
                <span
                  key={id}
                  className={`inline-flex items-center gap-1 max-w-full rounded px-2 py-0.5 text-xs font-medium ${
                    unknown ? 'bg-amber-50 text-amber-900 border border-amber-200' : 'bg-blue-50 text-blue-800'
                  }`}
                  title={unknown ? unknownSelectionHint : undefined}
                >
                  <span className="truncate">{label}</span>
                  {!blocked ? (
                    <UiButton
                      type="button"
                      className="text-gray-500 hover:text-gray-800 shrink-0 rounded px-0.5 min-h-0 min-w-0 py-0 bg-transparent border-0 shadow-none"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggle(id);
                      }}
                      aria-label="Remove"
                    >
                      ×
                    </UiButton>
                  ) : null}
                </span>
              );
            })
          )}
        </div>
        <ChevronDown size={16} className={`text-gray-400 shrink-0 mt-0.5 ${open ? 'rotate-180' : ''}`} />
      </div>

      {open && !blocked ? (
        <div className="absolute top-full left-0 right-0 z-[60] mt-1 bg-white border border-gray-200 rounded-lg shadow-xl flex flex-col max-h-72">
          <div className="p-2 border-b border-gray-100">
            <div className="relative">
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <PlainTextInput
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full pl-8 pr-2 py-1.5 text-sm border border-gray-200 rounded-md"
                autoComplete="off"
                name="capResourceIdSearch"
              />
            </div>
          </div>
          <div className="overflow-y-auto flex-1 min-h-0">
            {items.length === 0 ? (
              <div className="p-3 text-sm text-gray-500 text-center">{emptyListHint}</div>
            ) : filtered.length === 0 ? (
              <div className="p-3 text-sm text-gray-500 text-center">{noSearchResultsHint || emptyListHint}</div>
            ) : (
              filtered.map((it) => {
                const isOn = selectedSet.has(it.id);
                return (
                  <UiButton
                    key={it.id}
                    type="button"
                    className={`w-full text-left px-3 py-2.5 flex items-start gap-2 border-b border-gray-50 last:border-0 transition-colors ${
                      isOn ? 'bg-blue-50' : 'hover:bg-gray-50'
                    }`}
                    onClick={() => toggle(it.id)}
                  >
                    <span className="mt-0.5 shrink-0">{isOn ? <Check size={16} className="text-blue-600" /> : null}</span>
                    <span className="flex-1 min-w-0">
                      <span className={`block text-sm font-medium truncate ${isOn ? 'text-blue-900' : 'text-gray-900'}`}>
                        {it.label}
                      </span>
                      {it.subtitle ? (
                        <span className="block text-xs text-gray-500 truncate">{it.subtitle}</span>
                      ) : null}
                      <span className="block text-xs text-gray-400 font-mono tabular-nums">id={it.id}</span>
                    </span>
                  </UiButton>
                );
              })
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
};

export default CapacityResourceIdMultiSelect;
