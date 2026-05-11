import React, { useState, useRef, useEffect, useMemo } from 'react';
import { ChevronDown, ChevronRight, Check } from 'lucide-react';
import type { ProductIteration } from '../../../types';
import { isIterationTerminalForTaskDropdown } from '../../../utils/iterationStatus';

interface IterationDropdownProps {
    value: string;
    iterations: ProductIteration[];
    onChange: (value: string) => void;
    t: (key: string) => string;
}

export const IterationDropdown: React.FC<IterationDropdownProps> = ({ value, iterations, onChange, t }) => {
    const [open, setOpen] = useState(false);
    const [completedExpanded, setCompletedExpanded] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!open) return;
        const handler = (e: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
                setOpen(false);
            }
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [open]);

    useEffect(() => {
        if (!open) setCompletedExpanded(false);
    }, [open]);

    const { incomplete, completed } = useMemo(() => {
        const inc: ProductIteration[] = [];
        const comp: ProductIteration[] = [];
        for (const it of iterations) {
            if (isIterationTerminalForTaskDropdown(it.status)) {
                comp.push(it);
            } else {
                inc.push(it);
            }
        }
        return { incomplete: inc, completed: comp };
    }, [iterations]);

    const displayLabel = useMemo(() => {
        if (value === 'all') return t('rdtask.iteration.all') || 'All Iterations';
        if (value === 'none') return t('rdtask.iteration.none') || 'No Iteration';
        return iterations.find(i => String(i.id) === value)?.name || value;
    }, [value, iterations, t]);

    const select = (v: string) => {
        onChange(v);
        setOpen(false);
    };

    const renderOption = (v: string, label: string) => {
        const selected = value === v;
        return (
            <button
                key={v}
                type="button"
                onClick={() => select(v)}
                className={`w-full text-left px-3 py-1.5 text-sm flex items-center gap-2 transition-colors rounded ${selected ? 'bg-blue-50 text-blue-700 font-medium' : 'text-gray-700 hover:bg-gray-50'}`}
            >
                {selected && <Check size={14} className="shrink-0 text-blue-600" />}
                <span className={`truncate ${selected ? '' : 'pl-[22px]'}`}>{label}</span>
            </button>
        );
    };

    return (
        <div ref={containerRef} className="relative min-w-0" style={{ maxWidth: 440 }}>
            <button
                type="button"
                onClick={() => setOpen(prev => !prev)}
                className="appearance-none w-full flex items-center gap-1 pl-2 pr-5 py-0.5 border border-gray-100 bg-transparent hover:bg-white/50 rounded text-sm font-normal cursor-pointer text-gray-500 focus:outline-none focus:ring-1 focus:ring-gray-300 transition-colors"
                title={displayLabel}
            >
                <span className="truncate">{displayLabel}</span>
            </button>
            <ChevronDown className="absolute right-1.5 top-1/2 -translate-y-1/2 text-gray-300 pointer-events-none" size={12} />

            {open && (
                <div className="absolute left-0 top-full mt-1 w-[480px] bg-white border border-gray-200 rounded-lg shadow-lg z-[120] py-1 max-h-[380px] overflow-y-auto">
                    {renderOption('all', t('rdtask.iteration.all') || 'All Iterations')}
                    {renderOption('none', t('rdtask.iteration.none') || 'No Iteration')}

                    {incomplete.length > 0 && (
                        <>
                            <div className="px-3 pt-2 pb-1">
                                <span className="text-xs font-semibold text-gray-400 uppercase tracking-wide">
                                    {t('rdtask.iteration.incomplete') || '未完成'} ({incomplete.length})
                                </span>
                            </div>
                            {incomplete.map(it => renderOption(String(it.id), it.name))}
                        </>
                    )}

                    {completed.length > 0 && (
                        <>
                            <div className="border-t border-gray-100 mt-1" />
                            <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); setCompletedExpanded(prev => !prev); }}
                                className="w-full flex items-center gap-1.5 px-3 pt-2 pb-1 text-xs font-semibold text-gray-400 uppercase tracking-wide hover:text-gray-600 transition-colors"
                            >
                                {completedExpanded
                                    ? <ChevronDown size={12} className="shrink-0" />
                                    : <ChevronRight size={12} className="shrink-0" />
                                }
                                {t('rdtask.iteration.completed') || '已完成'} ({completed.length})
                            </button>
                            {completedExpanded && completed.map(it => renderOption(String(it.id), it.name))}
                        </>
                    )}
                </div>
            )}
        </div>
    );
};
