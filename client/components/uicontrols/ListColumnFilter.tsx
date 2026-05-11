import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Filter, Search } from 'lucide-react';

export interface ListColumnFilterOption {
    key: string;
    label: string;
}

interface ListColumnFilterProps {
    title: string;
    onToggle: (event: React.MouseEvent) => void;
    isOpen: boolean;
    activeCount: number;
    allLabel: string;
    isAllSelected: boolean;
    onClear: () => void;
    options: ListColumnFilterOption[];
    selectedKeys: string[];
    onToggleOption: (key: string) => void;
    dropdownClassName?: string;
    /** When false, the "all" row is not rendered. */
    showAllOption?: boolean;
    /** RD task list–style: search box filters options client-side. */
    enableSearch?: boolean;
    searchPlaceholder?: string;
}

const ListColumnFilter: React.FC<ListColumnFilterProps> = ({
    title,
    onToggle,
    isOpen,
    activeCount,
    allLabel,
    isAllSelected,
    onClear,
    options,
    selectedKeys,
    onToggleOption,
    dropdownClassName,
    showAllOption = true,
    enableSearch = false,
    searchPlaceholder = ''
}) => {
    const triggerRef = useRef<HTMLButtonElement | null>(null);
    const [dropdownStyle, setDropdownStyle] = useState<React.CSSProperties>({});
    const [searchQuery, setSearchQuery] = useState('');

    useEffect(() => {
        if (!isOpen) {
            setSearchQuery('');
        }
    }, [isOpen]);

    const filteredOptions = enableSearch
        ? options.filter((o) => {
              const q = searchQuery.trim().toLowerCase();
              if (!q) return true;
              return (
                  o.label.toLowerCase().includes(q) ||
                  String(o.key).toLowerCase().includes(q)
              );
          })
        : options;

    useEffect(() => {
        if (!isOpen) return;

        const updateDropdownPosition = () => {
            const trigger = triggerRef.current;
            if (!trigger) return;
            const rect = trigger.getBoundingClientRect();
            const viewportWidth = window.innerWidth;
            const viewportHeight = window.innerHeight;
            const edgePadding = 8;
            const offset = 6;
            const defaultWidth = 220;
            const dropdownWidth = Math.max(defaultWidth, rect.width);

            const spaceBelow = viewportHeight - rect.bottom - edgePadding;
            const spaceAbove = rect.top - edgePadding;
            const shouldOpenAbove = spaceBelow < 220 && spaceAbove > spaceBelow;
            const maxHeight = Math.max(140, Math.min(300, shouldOpenAbove ? spaceAbove : spaceBelow));

            let left = rect.left;
            if (left + dropdownWidth > viewportWidth - edgePadding) {
                left = Math.max(edgePadding, viewportWidth - edgePadding - dropdownWidth);
            }

            const top = shouldOpenAbove
                ? Math.max(edgePadding, rect.top - maxHeight - offset)
                : rect.bottom + offset;

            setDropdownStyle({
                position: 'fixed',
                top,
                left,
                minWidth: dropdownWidth,
                maxHeight
            });
        };

        updateDropdownPosition();
        window.addEventListener('resize', updateDropdownPosition);
        window.addEventListener('scroll', updateDropdownPosition, true);
        return () => {
            window.removeEventListener('resize', updateDropdownPosition);
            window.removeEventListener('scroll', updateDropdownPosition, true);
        };
    }, [isOpen, options.length, enableSearch]);

    return (
        <>
            <button
                ref={triggerRef}
                onClick={onToggle}
                className={`filter-button relative p-1 rounded hover:bg-gray-200 transition-colors ${activeCount > 0 ? 'text-blue-600' : ''}`}
                title={title}
                type="button"
            >
                <Filter size={14} />
                {activeCount > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[14px] h-[14px] px-1 rounded-full bg-blue-600 text-white text-[9px] leading-[14px] text-center">
                        {activeCount}
                    </span>
                )}
            </button>
            {isOpen && typeof document !== 'undefined' && createPortal(
                <div
                    className={`filter-dropdown bg-white border border-gray-200 rounded-lg shadow-lg z-[1000] ${enableSearch ? 'flex flex-col min-h-0' : 'overflow-y-auto'} ${dropdownClassName || ''}`}
                    style={dropdownStyle}
                >
                    {enableSearch && (
                        <div className="px-3 py-2 border-b border-gray-100 shrink-0 bg-white">
                            <div className="relative">
                                <Search className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400" size={14} />
                                <input
                                    type="text"
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    placeholder={searchPlaceholder}
                                    className="w-full pl-8 pr-2 py-1.5 text-sm border border-gray-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                                    onClick={(e) => e.stopPropagation()}
                                />
                            </div>
                        </div>
                    )}
                    <div className={`py-1 flex flex-col ${enableSearch ? 'min-h-0 flex-1 overflow-y-auto' : ''}`}>
                        {showAllOption && (
                            <button
                                onClick={onClear}
                                className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 ${isAllSelected ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}
                                type="button"
                            >
                                {allLabel}
                            </button>
                        )}
                        {filteredOptions.map((option) => {
                            const selected = selectedKeys.includes(option.key);
                            return (
                                <button
                                    key={option.key}
                                    onClick={() => onToggleOption(option.key)}
                                    className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 flex items-center justify-between ${selected ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}
                                    type="button"
                                >
                                    <span className="truncate">{option.label}</span>
                                    {selected && <CheckCircle2 size={12} />}
                                </button>
                            );
                        })}
                    </div>
                </div>,
                document.body
            )}
        </>
    );
};

export default ListColumnFilter;
