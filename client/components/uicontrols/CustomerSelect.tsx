import React, { useState, useEffect, useRef, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Search, Check, X } from 'lucide-react';
import { Customer } from '../../types';
import { useLanguage } from '../../contexts/useLanguage';

interface CustomerSelectProps {
    value: string | string[];
    onChange: (value: string | string[]) => void;
    customers: Customer[];
    disabled?: boolean;
    required?: boolean;
    placeholder?: string;
    name?: string;
    className?: string;
    multiple?: boolean;
    /** Render dropdown in a fixed portal (table cells with overflow:hidden). */
    portalDropdown?: boolean;
    /** Smaller trigger for dense table rows. */
    compactTrigger?: boolean;
    /** Overrides default trigger padding/min-height (e.g. `h-10 px-3` for form alignment). */
    triggerClassName?: string;
    /** Async search function. If provided, search will call this instead of client-side filtering. */
    searchFn?: (search: string) => Promise<Customer[]>;
}

const CustomerSelect: React.FC<CustomerSelectProps> = ({
    value,
    onChange,
    customers,
    disabled = false,
    required = false,
    placeholder,
    name,
    className,
    multiple = false,
    portalDropdown = false,
    compactTrigger = false,
    triggerClassName,
    searchFn
}) => {
    const { t } = useLanguage();
    const resolvedPlaceholder = placeholder || t('project.drawer.selectCustomer');
    const [isOpen, setIsOpen] = useState(false);
    const [search, setSearch] = useState('');
    const [searchResults, setSearchResults] = useState<Customer[] | null>(null);
    const [isSearching, setIsSearching] = useState(false);
    const rootRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLDivElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);
    const [portalMenuStyle, setPortalMenuStyle] = useState<React.CSSProperties | null>(null);
    const searchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useLayoutEffect(() => {
        if (!isOpen || !portalDropdown || disabled) {
            setPortalMenuStyle(null);
            return;
        }
        const update = () => {
            const el = triggerRef.current;
            if (!el) return;
            const rect = el.getBoundingClientRect();
            const spaceBelow = window.innerHeight - rect.bottom;
            const spaceAbove = rect.top;
            const openUp = spaceBelow < 280 && spaceAbove > spaceBelow;
            const menuWidth = Math.min(Math.max(rect.width, 280), window.innerWidth - 16);
            let left = rect.left;
            if (left + menuWidth > window.innerWidth - 8) {
                left = Math.max(8, window.innerWidth - 8 - menuWidth);
            }
            if (openUp) {
                setPortalMenuStyle({
                    position: 'fixed',
                    left,
                    width: menuWidth,
                    bottom: window.innerHeight - rect.top + 4,
                    maxHeight: 280,
                    zIndex: 9999,
                    overflowY: 'auto',
                });
            } else {
                setPortalMenuStyle({
                    position: 'fixed',
                    left,
                    top: rect.bottom + 4,
                    width: menuWidth,
                    maxHeight: 280,
                    zIndex: 9999,
                    overflowY: 'auto',
                });
            }
        };
        update();
        window.addEventListener('scroll', update, true);
        window.addEventListener('resize', update);
        return () => {
            window.removeEventListener('scroll', update, true);
            window.removeEventListener('resize', update);
        };
    }, [isOpen, portalDropdown, disabled]);

    // Bubble-phase click only (see MemberSingleSelect) so portaled list items receive click first.
    useEffect(() => {
        if (!isOpen) return;
        const onClick = (event: MouseEvent) => {
            const tNode = event.target as Node;
            if (rootRef.current?.contains(tNode) || menuRef.current?.contains(tNode)) return;
            setIsOpen(false);
        };
        document.addEventListener('click', onClick);
        return () => document.removeEventListener('click', onClick);
    }, [isOpen]);

    // Async search when searchFn is provided
    useEffect(() => {
        if (!searchFn) {
            setSearchResults(null);
            return;
        }
        if (!search.trim()) {
            setSearchResults(null);
            setIsSearching(false);
            return;
        }
        setIsSearching(true);
        if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
        searchTimeoutRef.current = setTimeout(async () => {
            try {
                const results = await searchFn(search.trim());
                setSearchResults(results);
            } catch {
                setSearchResults([]);
            } finally {
                setIsSearching(false);
            }
        }, 300);
        return () => {
            if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
        };
    }, [search, searchFn]);

    const displayList = searchResults !== null ? searchResults : customers;

    const filteredCustomers = displayList.filter(c => {
        const term = search.toLowerCase();
        return (
            (c.companyName && c.companyName.toLowerCase().includes(term)) ||
            (c.shortName && c.shortName.toLowerCase().includes(term))
        );
    });

    const normId = (id: string | number) => String(id).trim();

    const isSelected = (id: string | number) => {
        const sid = normId(id);
        if (multiple) {
            const currentIds = Array.isArray(value) ? value.map(normId) : [];
            return currentIds.includes(sid);
        }
        return normId(String(value ?? '')) === sid;
    };

    const handleSelect = (id: string | number) => {
        const sid = normId(id);
        if (multiple) {
            const currentIds = Array.isArray(value) ? value.map(normId) : [];
            if (currentIds.includes(sid)) {
                onChange(currentIds.filter(i => i !== sid));
            } else {
                onChange([...currentIds, sid]);
            }
        } else {
            onChange(sid);
            setIsOpen(false);
        }
    };

    const handleRemove = (e: React.MouseEvent, id: string | number) => {
        e.stopPropagation();
        const sid = normId(id);
        if (multiple && Array.isArray(value)) {
            onChange(value.map(normId).filter(i => i !== sid));
        } else if (!multiple) {
            onChange('');
        }
    };

    const renderLogo = (c: Customer, size: 'sm' | 'md' = 'sm') => {
        const sizeClass = size === 'sm' ? 'w-5 h-5' : 'w-8 h-8';
        const fontSizeClass = size === 'sm' ? 'text-[10px]' : 'text-xs';

        if (c.logo) {
            return (
                <img
                    src={c.logo}
                    alt={c.shortName || c.companyName}
                    className={`${sizeClass} rounded-full object-cover shrink-0 border border-gray-100`}
                />
            );
        }
        return (
            <div className={`${sizeClass} rounded-full bg-indigo-100 flex items-center justify-center text-indigo-600 ${fontSizeClass} font-bold shrink-0`}>
                {(c.shortName || c.companyName).charAt(0)}
            </div>
        );
    };

    const tagMaxClass = portalDropdown ? 'max-w-full' : 'max-w-[200px]';
    const valueTextClass = compactTrigger ? 'text-xs' : 'text-sm';

    const renderValue = () => {
        if (multiple) {
            const selectedIds = Array.isArray(value) ? value : [];
            if (selectedIds.length === 0) return <span className={`${valueTextClass} text-gray-400`}>{resolvedPlaceholder}</span>;

            return (
                <div className="flex flex-wrap gap-1.5 min-w-0">
                    {selectedIds.map(id => {
                        const c = customers.find(cust => normId(cust.id) === normId(id));
                        if (!c) return null;
                        return (
                            <span key={id} className={`inline-flex items-center gap-1.5 px-2 py-1 bg-indigo-50 text-indigo-700 rounded-md ${valueTextClass} font-medium border border-indigo-100 min-w-0 ${tagMaxClass}`} onClick={(e) => e.stopPropagation()} title={c.shortName || c.companyName}>
                                {renderLogo(c, 'sm')}
                                <span className="truncate min-w-0">{c.shortName || c.companyName}</span>
                                {!disabled && (
                                    <button
                                        type="button"
                                        onClick={(e) => handleRemove(e, id)}
                                        className="ml-0.5 hover:bg-indigo-100 rounded-full p-0.5 transition-colors text-indigo-400 hover:text-indigo-600 shrink-0"
                                    >
                                        <X size={12} />
                                    </button>
                                )}
                            </span>
                        );
                    })}
                </div>
            );
        }
        const selectedCustomer = customers.find(c => normId(c.id) === normId(String(value ?? '')));
        if (!selectedCustomer) return <span className={`${valueTextClass} text-gray-400`}>{resolvedPlaceholder}</span>;

        return (
            <div className="flex items-center gap-2 min-w-0">
                {renderLogo(selectedCustomer, 'sm')}
                <span className={`block truncate text-gray-900 min-w-0 ${valueTextClass}`} title={selectedCustomer.shortName || selectedCustomer.companyName}>
                    {selectedCustomer.shortName || selectedCustomer.companyName}
                </span>
            </div>
        );
    };

    const triggerPad = triggerClassName
        ? triggerClassName
        : (compactTrigger ? 'min-h-[32px] px-2 py-1.5' : 'min-h-[42px] px-3 py-2');

    const menuBody = (
        <>
            <div className="p-2 border-b border-gray-100 shrink-0">
                <div className="relative">
                    <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                        type="text"
                        placeholder={t('common.search.customers')}
                        className="w-full pl-8 pr-3 py-1.5 text-sm bg-gray-50 border border-gray-200 rounded-md focus:outline-none focus:border-blue-500"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        autoFocus
                        onClick={(e) => e.stopPropagation()}
                    />
                </div>
            </div>
            <div className="overflow-y-auto flex-1 min-h-0">
                {isSearching ? (
                    <div className="p-3 text-sm text-gray-400 text-center">{t('common.loadingGeneric')}</div>
                ) : filteredCustomers.length === 0 ? (
                    <div className="p-3 text-sm text-gray-400 text-center">{t('customer.select.noneFound')}</div>
                ) : (
                    filteredCustomers.map(c => {
                        const active = isSelected(c.id);
                        return (
                            <button
                                type="button"
                                key={c.id}
                                className={`w-full text-left px-3 py-2.5 cursor-pointer hover:bg-gray-50 flex items-center justify-between border-b border-gray-50 last:border-0 ${active ? 'bg-indigo-50/50' : ''}`}
                                onPointerDown={(e) => {
                                    if (!e.isPrimary) return;
                                    e.preventDefault();
                                    e.stopPropagation();
                                    handleSelect(c.id);
                                }}
                                onKeyDown={(e) => {
                                    if (e.key !== 'Enter' && e.key !== ' ') return;
                                    e.preventDefault();
                                    e.stopPropagation();
                                    handleSelect(c.id);
                                }}
                            >
                                <div className="flex items-center gap-3 min-w-0">
                                    {renderLogo(c, 'md')}
                                    <div className="flex flex-col min-w-0">
                                        <span className={`text-sm font-semibold truncate ${active ? 'text-indigo-900' : 'text-gray-900'}`}>{c.shortName || c.companyName}</span>
                                        {c.shortName && (
                                            <span className="text-xs text-gray-400 truncate">{c.companyName}</span>
                                        )}
                                    </div>
                                </div>
                                {active && <Check size={16} className="text-indigo-600 shrink-0" />}
                            </button>
                        );
                    })
                )}
            </div>
        </>
    );

    const menuShellNonPortal = 'absolute top-full left-0 w-full mt-1 bg-white border border-gray-200 rounded-lg shadow-xl z-50 max-h-60 overflow-hidden flex flex-col animate-fade-in';
    const menuShellPortal = 'bg-white border border-gray-200 rounded-lg shadow-xl flex flex-col animate-fade-in';

    if (disabled) {
        return (
            <div className={className}>
                <div className={`w-full ${triggerPad} border border-gray-300 rounded-lg bg-gray-50 flex items-center`}>
                    {renderValue()}
                </div>
            </div>
        );
    }

    return (
        <div className={`relative min-w-0 ${className || ''}`} ref={rootRef}>
            <div
                ref={triggerRef}
                className={`w-full ${triggerPad} border border-gray-300 rounded-lg focus-within:ring-2 focus-within:ring-blue-500 bg-white cursor-pointer flex justify-between items-center hover:border-blue-400 transition-colors`}
                onClick={() => setIsOpen(!isOpen)}
            >
                <div className="flex-1 min-w-0 overflow-visible">
                    {renderValue()}
                </div>
                <ChevronDown size={16} className={`text-gray-400 transition-transform shrink-0 ml-2 ${isOpen ? 'rotate-180' : ''}`} />
            </div>

            {isOpen && (
                portalDropdown
                    ? (portalMenuStyle && typeof document !== 'undefined'
                        ? createPortal(
                            <div
                                ref={menuRef}
                                className={menuShellPortal}
                                style={portalMenuStyle}
                                onMouseDown={(e) => e.stopPropagation()}
                                onClick={(e) => e.stopPropagation()}
                            >
                                {menuBody}
                            </div>,
                            document.body
                        )
                        : null)
                    : (
                        <div
                            ref={menuRef}
                            className={menuShellNonPortal}
                            onMouseDown={(e) => e.stopPropagation()}
                            onClick={(e) => e.stopPropagation()}
                        >
                            {menuBody}
                        </div>
                    )
            )}
            {name && <input type="hidden" name={name} value={Array.isArray(value) ? value.join(',') : value} required={required} />}
        </div>
    );
};

export default CustomerSelect;
