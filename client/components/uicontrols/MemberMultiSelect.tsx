import React, { useState, useRef, useEffect } from 'react';
import { Users, ChevronDown, X, CheckCircle, User, Search } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { memberMatchesQuery } from '../../utils/memberSearch';
import UserNameAvatar from './UserNameAvatar';

export interface Member {
    id: number | string;
    name: string;
    avatarUrl?: string;
    email?: string;
    title?: string;
    department?: string;
    teamName?: string;
}

interface MemberMultiSelectProps {
    members: Member[];
    selectedIds: (number | string)[];
    onChange: (selectedIds: (number | string)[]) => void;
    placeholder?: string;
    label?: string;
    className?: string;
    disabled?: boolean;
    /** Overrides default trigger min-height/padding (e.g. `h-10 px-3` for form alignment). */
    triggerClassName?: string;
}

const MemberMultiSelect: React.FC<MemberMultiSelectProps> = ({
    members,
    selectedIds,
    onChange,
    placeholder = 'Select members...',
    label,
    className = '',
    disabled = false,
    triggerClassName
}) => {
    const { t } = useLanguage();
    const [isOpen, setIsOpen] = useState(false);
    // IME-safe: same as MemberSingleSelect — only update filter when not composing, so Chinese/IME
    // input does not trigger mid-composition filtering (which causes empty/wrong list with large members).
    const [searchInput, setSearchInput] = useState('');
    const [searchFilter, setSearchFilter] = useState('');
    const isComposingRef = useRef(false);
    const dropdownRef = useRef<HTMLDivElement>(null);
    const searchInputRef = useRef<HTMLInputElement>(null);

    // Close dropdown when clicking outside
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
                setIsOpen(false);
            }
        };

        if (isOpen) {
            document.addEventListener('mousedown', handleClickOutside);
            // Focus search input when dropdown opens
            setTimeout(() => {
                searchInputRef.current?.focus();
            }, 100);
        } else {
            // Clear search when dropdown closes
            setSearchInput('');
            setSearchFilter('');
        }

        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, [isOpen]);

    const handleToggleMember = (memberId: number | string) => {
        if (selectedIds.includes(memberId)) {
            onChange(selectedIds.filter(id => id !== memberId));
        } else {
            onChange([...selectedIds, memberId]);
        }
    };

    const handleRemoveMember = (memberId: number | string, e: React.MouseEvent) => {
        e.stopPropagation();
        onChange(selectedIds.filter(id => id !== memberId));
    };

    const getSelectedMembers = () => {
        return members.filter(m => selectedIds.some(id => id == m.id));
    };

    const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const value = e.target.value;
        setSearchInput(value);
        if (!isComposingRef.current) setSearchFilter(value);
    };

    const handleCompositionEnd = (e: React.CompositionEvent<HTMLInputElement>) => {
        isComposingRef.current = false;
        setSearchFilter((e.target as HTMLInputElement).value);
    };

    // Filter members based on search (IME-safe: filter updates only when not composing)
    const getFilteredMembers = () => {
        if (!searchFilter.trim()) return members;
        return members.filter(member => memberMatchesQuery(member, searchFilter));
    };

    return (
        <div className={`relative ${className}`} ref={dropdownRef}>
            {label && (
                <label className="block text-sm font-medium text-gray-700 mb-2">
                    <Users size={14} className="inline mr-1" />
                    {label}
                </label>
            )}

            {/* Dropdown Button */}
            <div
                role="button"
                tabIndex={disabled ? -1 : 0}
                onClick={() => !disabled && setIsOpen(!isOpen)}
                onKeyDown={(e) => {
                    if (!disabled && (e.key === 'Enter' || e.key === ' ')) {
                        e.preventDefault();
                        setIsOpen(!isOpen);
                    }
                }}
                className={`w-full ${triggerClassName || 'min-h-[42px] px-3 py-2'} border border-gray-300 rounded-lg bg-white text-left flex items-center justify-between transition-colors ${disabled
                    ? 'bg-gray-50 cursor-not-allowed opacity-60'
                    : 'hover:border-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 cursor-pointer'
                    }`}
            >
                <div className="flex-1 min-w-0">
                    {selectedIds.length === 0 ? (
                        <span className="text-gray-400 text-sm">{placeholder}</span>
                    ) : (
                        <div className="flex flex-wrap gap-1.5">
                            {getSelectedMembers().map(member => (
                                <span
                                    key={member.id}
                                    className="inline-flex items-center gap-1.5 px-2 py-1 bg-blue-100 text-blue-700 rounded-md text-sm font-medium max-w-[200px]"
                                    onClick={(e) => e.stopPropagation()}
                                >
                                    <UserNameAvatar
                                        name={member.name}
                                        avatarUrl={member.avatarUrl}
                                        avatarSize={20}
                                        textClassName="truncate text-sm"
                                    />
                                    {!disabled && (
                                        <button
                                            type="button"
                                            onClick={(e) => handleRemoveMember(member.id, e)}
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
                <ChevronDown
                    size={18}
                    className={`text-gray-400 transition-transform ml-2 flex-shrink-0 ${isOpen ? 'rotate-180' : ''}`}
                />
            </div>

            {/* Dropdown List */}
            {isOpen && !disabled && (
                <div className="absolute z-50 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg max-h-[320px] overflow-hidden animate-in fade-in slide-in-from-top-2">
                    {/* Search Input */}
                    <div className="sticky top-0 bg-white border-b border-gray-200 p-2">
                        <div className="relative">
                            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                            <input
                                ref={searchInputRef}
                                type="text"
                                value={searchInput}
                                onChange={handleSearchChange}
                                onCompositionStart={() => { isComposingRef.current = true; }}
                                onCompositionEnd={handleCompositionEnd}
                                placeholder={t('common.search') || 'Search members...'}
                                className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                onClick={(e) => e.stopPropagation()}
                            />
                        </div>
                    </div>

                    {/* Members List */}
                    <div className="max-h-[260px] overflow-y-auto">
                        {members.length === 0 ? (
                            <p className="text-sm text-gray-400 py-3 px-3">{t('common.member.noMembers')}</p>
                        ) : getFilteredMembers().length === 0 ? (
                            <p className="text-sm text-gray-400 py-3 px-3 text-center">{t('common.noResults') || 'No members found'}</p>
                        ) : (
                            <div className="py-1">
                                {getFilteredMembers().map(member => {
                                    const isSelected = selectedIds.includes(member.id);
                                    return (
                                        <label
                                            key={member.id}
                                            className={`flex items-center gap-3 px-3 py-2.5 cursor-pointer transition-colors ${isSelected
                                                ? 'bg-blue-50 text-blue-700'
                                                : 'hover:bg-gray-50 text-gray-700'
                                                }`}
                                        >
                                            <input
                                                type="checkbox"
                                                checked={isSelected}
                                                onChange={() => handleToggleMember(member.id)}
                                                className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-2 focus:ring-blue-500 flex-shrink-0"
                                            />

                                            <div className="flex-1 min-w-0">
                                                <UserNameAvatar
                                                    name={member.name}
                                                    avatarUrl={member.avatarUrl}
                                                    avatarSize={32}
                                                    textClassName="text-sm font-medium text-gray-900"
                                                />
                                                {(member.department || member.teamName) && (
                                                    <div className="text-xs text-gray-500 truncate">
                                                        {member.department && member.teamName
                                                            ? `${member.department} · ${member.teamName}`
                                                            : member.department || member.teamName
                                                        }
                                                    </div>
                                                )}
                                            </div>

                                            {isSelected && (
                                                <CheckCircle size={16} className="text-blue-600 flex-shrink-0" />
                                            )}
                                        </label>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* Helper Text */}
            <p className="text-xs text-gray-500 mt-1">
                {selectedIds.length === 0
                    ? t('common.member.clickToSelect')
                    : `${selectedIds.length} ${selectedIds.length > 1 ? t('common.member.membersSelected') : t('common.member.memberSelected')}`}
            </p>
        </div>
    );
};

export default MemberMultiSelect;
