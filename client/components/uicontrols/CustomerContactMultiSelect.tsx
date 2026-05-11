import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search, X, CheckCircle } from 'lucide-react';
import { Contact } from '../../types';
import { useLanguage } from '../../contexts/useLanguage';

interface CustomerContactMultiSelectProps {
    contacts: Contact[];
    selectedIds: string[];
    onChange: (ids: string[]) => void;
    label?: string;
    placeholder?: string;
    searchPlaceholder?: string;
    emptyText?: string;
    className?: string;
    disabled?: boolean;
}

const CustomerContactMultiSelect: React.FC<CustomerContactMultiSelectProps> = ({
    contacts,
    selectedIds,
    onChange,
    label,
    placeholder,
    searchPlaceholder,
    emptyText,
    className = '',
    disabled = false
}) => {
    const { t } = useLanguage();
    const [isOpen, setIsOpen] = useState(false);
    const [search, setSearch] = useState('');
    const rootRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const onDocClick = (event: MouseEvent) => {
            if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
                setIsOpen(false);
            }
        };
        if (isOpen) document.addEventListener('mousedown', onDocClick);
        return () => document.removeEventListener('mousedown', onDocClick);
    }, [isOpen]);

    useEffect(() => {
        if (!isOpen) setSearch('');
    }, [isOpen]);

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        if (!q) return contacts;
        return contacts.filter((c) =>
            (c.name || '').toLowerCase().includes(q) ||
            (c.role || '').toLowerCase().includes(q)
        );
    }, [contacts, search]);

    const selectedContacts = useMemo(
        () => contacts.filter((c) => selectedIds.includes(c.id)),
        [contacts, selectedIds]
    );

    const toggle = (id: string) => {
        if (selectedIds.includes(id)) onChange(selectedIds.filter((x) => x !== id));
        else onChange([...selectedIds, id]);
    };

    return (
        <div className={`relative ${className}`} ref={rootRef}>
            {label && <label className="block text-sm font-medium text-gray-700 mb-2">{label}</label>}

            <div
                role="button"
                tabIndex={disabled ? -1 : 0}
                onClick={() => !disabled && setIsOpen((v) => !v)}
                onKeyDown={(e) => {
                    if (!disabled && (e.key === 'Enter' || e.key === ' ')) {
                        e.preventDefault();
                        setIsOpen((v) => !v);
                    }
                }}
                className={`w-full min-h-[42px] px-3 py-2 border border-gray-300 rounded-lg bg-white text-left flex items-center justify-between transition-colors ${
                    disabled
                        ? 'bg-gray-50 cursor-not-allowed opacity-60'
                        : 'hover:border-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 cursor-pointer'
                }`}
            >
                <div className="flex-1 min-w-0">
                    {selectedContacts.length === 0 ? (
                        <span className="text-gray-400 text-sm">{placeholder || t('project.meetingMinutes.form.contactsSearch')}</span>
                    ) : (
                        <div className="flex flex-wrap gap-1.5">
                            {selectedContacts.map((contact) => (
                                <span
                                    key={contact.id}
                                    className="inline-flex items-center gap-1.5 px-2 py-1 bg-blue-100 text-blue-700 rounded-md text-sm font-medium max-w-[220px]"
                                    onClick={(e) => e.stopPropagation()}
                                >
                                    <span className="w-5 h-5 rounded-full bg-gradient-to-br from-blue-400 to-blue-600 text-white font-semibold flex items-center justify-center text-[10px] flex-shrink-0">
                                        {(contact.name || 'C').charAt(0).toUpperCase()}
                                    </span>
                                    <span className="truncate">{contact.name}</span>
                                    {!disabled && (
                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                toggle(contact.id);
                                            }}
                                            className="ml-0.5 hover:bg-blue-200 rounded-full p-0.5 transition-colors flex-shrink-0"
                                        >
                                            <X size={12} />
                                        </button>
                                    )}
                                </span>
                            ))}
                        </div>
                    )}
                </div>
                <ChevronDown size={18} className={`text-gray-400 transition-transform ml-2 flex-shrink-0 ${isOpen ? 'rotate-180' : ''}`} />
            </div>

            {isOpen && !disabled && (
                <div className="absolute z-50 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg max-h-[320px] overflow-hidden animate-in fade-in slide-in-from-top-2">
                    <div className="sticky top-0 bg-white border-b border-gray-200 p-2">
                        <div className="relative">
                            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                            <input
                                type="text"
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                placeholder={searchPlaceholder || t('project.meetingMinutes.form.contactsSearch')}
                                className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                onClick={(e) => e.stopPropagation()}
                            />
                        </div>
                    </div>

                    <div className="max-h-[260px] overflow-y-auto">
                        {filtered.length === 0 ? (
                            <p className="text-sm text-gray-400 py-3 px-3 text-center">{emptyText || t('project.meetingMinutes.form.noContacts')}</p>
                        ) : (
                            <div className="py-1">
                                {filtered.map((contact) => {
                                    const active = selectedIds.includes(contact.id);
                                    return (
                                        <label
                                            key={contact.id}
                                            className={`flex items-center gap-3 px-3 py-2.5 cursor-pointer transition-colors ${
                                                active ? 'bg-blue-50 text-blue-700' : 'hover:bg-gray-50 text-gray-700'
                                            }`}
                                        >
                                            <input
                                                type="checkbox"
                                                checked={active}
                                                onChange={() => toggle(contact.id)}
                                                className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-2 focus:ring-blue-500 flex-shrink-0"
                                            />
                                            <span className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-400 to-blue-600 text-white font-semibold flex items-center justify-center text-xs flex-shrink-0">
                                                {(contact.name || 'C').charAt(0).toUpperCase()}
                                            </span>
                                            <div className="flex-1 min-w-0">
                                                <div className="text-sm font-medium truncate">{contact.name}</div>
                                                <div className="text-xs text-gray-500 truncate">
                                                    {contact.role || t('common.none')}
                                                </div>
                                            </div>
                                            {active && <CheckCircle size={16} className="text-blue-600 flex-shrink-0" />}
                                        </label>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};

export default CustomerContactMultiSelect;
