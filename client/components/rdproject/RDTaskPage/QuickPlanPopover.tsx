import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import ReactDOM from 'react-dom';
import { CalendarPlus, Plus, Search, Check, Loader2 } from 'lucide-react';
import type { ProductIteration } from '../../../types';

const TERMINAL_ITER_STATUSES = new Set(['Published', 'Released', 'Closed']);

interface QuickPlanPopoverProps {
    t: (key: string) => string;
    taskId: string;
    iterations: ProductIteration[];
    onSelectIteration: (taskId: string, iterationId: string) => void | Promise<void>;
    onCreateIteration: (taskId: string) => void;
}

const QuickPlanPopover: React.FC<QuickPlanPopoverProps> = ({
    t,
    taskId,
    iterations,
    onSelectIteration,
    onCreateIteration,
}) => {
    const [open, setOpen] = useState(false);
    const [search, setSearch] = useState('');
    const [saving, setSaving] = useState(false);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const panelRef = useRef<HTMLDivElement>(null);
    const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

    const incompleteIterations = useMemo(
        () => iterations.filter((it) => !TERMINAL_ITER_STATUSES.has(it.status || '')),
        [iterations],
    );

    const filtered = useMemo(() => {
        if (!search.trim()) return incompleteIterations;
        const q = search.trim().toLowerCase();
        return incompleteIterations.filter((it) => it.name.toLowerCase().includes(q));
    }, [incompleteIterations, search]);

    const updatePosition = useCallback(() => {
        if (!triggerRef.current) return;
        const rect = triggerRef.current.getBoundingClientRect();
        const panelWidth = 264;
        let left = rect.left;
        if (left + panelWidth > window.innerWidth - 8) {
            left = rect.right - panelWidth;
        }
        if (left < 8) left = 8;
        setPos({ top: rect.bottom + 4, left });
    }, []);

    useEffect(() => {
        if (!open) return;
        updatePosition();

        const onClickOutside = (e: MouseEvent) => {
            const target = e.target as Node;
            if (
                triggerRef.current?.contains(target) ||
                panelRef.current?.contains(target)
            ) return;
            setOpen(false);
            setPos(null);
            setSearch('');
        };
        const onScroll = () => updatePosition();

        document.addEventListener('mousedown', onClickOutside, true);
        window.addEventListener('scroll', onScroll, true);
        window.addEventListener('resize', onScroll);
        return () => {
            document.removeEventListener('mousedown', onClickOutside, true);
            window.removeEventListener('scroll', onScroll, true);
            window.removeEventListener('resize', onScroll);
        };
    }, [open, updatePosition]);

    const handleSelect = async (iterationId: string) => {
        setSaving(true);
        try {
            await onSelectIteration(taskId, iterationId);
            setOpen(false);
            setSearch('');
        } finally {
            setSaving(false);
        }
    };

    const handleCreate = () => {
        setOpen(false);
        setSearch('');
        onCreateIteration(taskId);
    };

    const panel = open && pos
        ? ReactDOM.createPortal(
              <div
                  ref={panelRef}
                  style={{ position: 'fixed', top: pos.top, left: pos.left, zIndex: 9999 }}
                  className="w-[264px] bg-white rounded-lg shadow-xl border border-gray-200 overflow-hidden"
                  onClick={(e) => e.stopPropagation()}
                  onMouseDown={(e) => e.stopPropagation()}
              >
                  {incompleteIterations.length > 3 && (
                      <div className="p-2 border-b border-gray-100">
                          <div className="flex items-center gap-1.5 px-2 py-1.5 bg-gray-50 rounded-md border border-gray-200">
                              <Search size={13} className="text-gray-400 shrink-0" />
                              <input
                                  type="text"
                                  value={search}
                                  onChange={(e) => setSearch(e.target.value)}
                                  placeholder={t('rdtask.page.quickPlan.searchPlaceholder')}
                                  className="flex-1 text-xs bg-transparent outline-none text-gray-700 placeholder:text-gray-400"
                                  autoFocus
                              />
                          </div>
                      </div>
                  )}

                  <div className="max-h-48 overflow-y-auto">
                      {filtered.length > 0 ? (
                          <ul className="py-1">
                              {filtered.map((it) => (
                                  <li key={it.id}>
                                      <button
                                          type="button"
                                          disabled={saving}
                                          onClick={() => void handleSelect(it.id)}
                                          className="w-full text-left px-3 py-2 text-sm text-gray-700 hover:bg-blue-50 hover:text-blue-700 transition-colors flex items-center gap-2 disabled:opacity-50"
                                      >
                                          {saving ? <Loader2 size={14} className="animate-spin shrink-0 text-blue-500" /> : <Check size={14} className="shrink-0 text-transparent" />}
                                          <span className="truncate">{it.name}</span>
                                      </button>
                                  </li>
                              ))}
                          </ul>
                      ) : search.trim() ? (
                          <div className="px-3 py-4 text-xs text-gray-400 text-center">{t('rdtask.page.quickPlan.noMatch')}</div>
                      ) : (
                          <div className="px-3 py-4 text-xs text-gray-400 text-center">{t('rdtask.page.quickPlan.noIterations')}</div>
                      )}
                  </div>

                  <div className="border-t border-gray-100">
                      <button
                          type="button"
                          onClick={handleCreate}
                          className="w-full text-left px-3 py-2.5 text-sm text-blue-600 hover:bg-blue-50 transition-colors flex items-center gap-2 font-medium"
                      >
                          <Plus size={14} />
                          <span>{t('rdtask.page.quickPlan.createNew')}</span>
                      </button>
                  </div>
              </div>,
              document.body,
          )
        : null;

    return (
        <>
            <button
                ref={triggerRef}
                type="button"
                onClick={(e) => {
                    e.stopPropagation();
                    if (open) {
                        setOpen(false);
                        setPos(null);
                        setSearch('');
                        return;
                    }
                    updatePosition();
                    setOpen(true);
                }}
                className="inline-flex items-center gap-1 px-2 py-0.5 text-xs text-blue-600 rounded-md border border-dashed border-blue-300 bg-blue-50/60 hover:bg-blue-100 hover:border-blue-400 transition-all opacity-0 group-hover:opacity-100 focus:opacity-100 whitespace-nowrap shrink-0"
                title={t('rdtask.page.quickPlan.trigger')}
            >
                <CalendarPlus size={12} />
                <span>{t('rdtask.page.quickPlan.trigger')}</span>
            </button>
            {panel}
        </>
    );
};

export default QuickPlanPopover;
