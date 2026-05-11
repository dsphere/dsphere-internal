import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';

interface SearchableMultiSelectProps {
    options: { id: string; label: string }[];
    selected: string[];
    onChange: (ids: string[]) => void;
    placeholder?: string;
    disabled?: boolean;
    searchValue?: string;
    onSearchChange?: (val: string) => void;
}

const SearchableMultiSelect: React.FC<SearchableMultiSelectProps> = ({
    options,
    selected,
    onChange,
    placeholder = '',
    disabled = false,
    searchValue,
    onSearchChange
}) => {
    const [open, setOpen] = useState(false);
    const [localSearch, setLocalSearch] = useState('');
    const ref = useRef<HTMLDivElement>(null);

    const search = searchValue !== undefined ? searchValue : localSearch;
    const setSearch = onSearchChange || setLocalSearch;

    useEffect(() => {
        if (!open) return;
        const handle = (e: MouseEvent) => {
            if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
        };
        document.addEventListener('mousedown', handle);
        return () => document.removeEventListener('mousedown', handle);
    }, [open]);

    const filtered = useMemo(() => {
        if (!search.trim()) return options;
        const q = search.toLowerCase();
        return options.filter((o) => o.label.toLowerCase().includes(q));
    }, [options, search]);

    const toggle = (id: string) => {
        onChange(selected.includes(id) ? selected.filter((v) => v !== id) : [...selected, id]);
    };

    const selectedLabels = selected.map((id) => options.find((o) => o.id === id)?.label).filter(Boolean);

    return (
        <div className="relative" ref={ref}>
            <button
                type="button"
                onClick={() => !disabled && setOpen(!open)}
                disabled={disabled}
                className={`w-full px-3 py-2 border rounded-lg text-sm text-left focus:outline-none focus:ring-2 focus:ring-blue-500 ${disabled ? 'bg-gray-50 text-gray-500 border-gray-200' : 'border-gray-300 bg-white'}`}
            >
                {selectedLabels.length === 0 ? (
                    <span className="text-gray-400">{placeholder}</span>
                ) : (
                    <span className="truncate block">{selectedLabels.join(', ')}</span>
                )}
                <ChevronDown size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
            </button>
            {open && !disabled && (
                <div className="absolute z-30 mt-1 w-full bg-white border border-gray-200 rounded-lg shadow-lg">
                    <div className="p-2 border-b border-gray-100">
                        <input
                            type="text"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="搜索..."
                            className="w-full px-2 py-1.5 text-sm border border-gray-200 rounded focus:outline-none focus:ring-1 focus:ring-blue-500"
                            autoFocus
                        />
                    </div>
                    <div className="max-h-48 overflow-y-auto py-1">
                        {filtered.length === 0 ? (
                            <div className="px-3 py-2 text-sm text-gray-400">无匹配项</div>
                        ) : filtered.map((opt) => (
                            <label key={opt.id} className="flex items-center gap-2 px-3 py-1.5 text-sm hover:bg-gray-50 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={selected.includes(opt.id)}
                                    onChange={() => toggle(opt.id)}
                                    className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                                />
                                <span className="truncate">{opt.label}</span>
                            </label>
                        ))}
                    </div>
                    {selected.length > 0 && (
                        <div className="border-t border-gray-100 p-2">
                            <button
                                type="button"
                                onClick={() => onChange([])}
                                className="text-xs text-gray-500 hover:text-gray-700"
                            >
                                清除选择
                            </button>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};

export default SearchableMultiSelect;

