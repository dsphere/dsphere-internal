import React, { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { User, ChevronDown, X, Search } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { memberMatchesQuery } from '../../utils/memberSearch';
import TabSelector from './TabSelector';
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

export interface MemberSingleSelectSource {
    id: string;
    label: string;
    members: Member[];
    emptyText?: string;
}

interface MemberSingleSelectProps {
    members: Member[];
    selectedId: number | string | null | undefined;
    onChange: (selectedId: number | string | null) => void;
    placeholder?: string;
    label?: string;
    className?: string;
    disabled?: boolean;
    allowClear?: boolean;
    /** Render the member list in a fixed portal (use inside overflow-hidden containers, e.g. table cells). */
    portalDropdown?: boolean;
    /** Smaller trigger height for dense layouts (table rows). */
    compactTrigger?: boolean;
    /** Overrides default trigger padding/min-height (e.g. `h-10 px-3` for form alignment). */
    triggerClassName?: string;
    /** Optional segmented sources (e.g. Member / Agent) shown as tabs inside dropdown. */
    sources?: MemberSingleSelectSource[];
    /** Active source id when `sources` is used. */
    activeSourceId?: string;
    /** Source tab change callback when `sources` is used. */
    onActiveSourceChange?: (sourceId: string) => void;
}

const MemberSingleSelect: React.FC<MemberSingleSelectProps> = ({
    members,
    selectedId,
    onChange,
    placeholder,
    label,
    className = '',
    disabled = false,
    allowClear = true,
    portalDropdown = false,
    compactTrigger = false,
    triggerClassName,
    sources,
    activeSourceId,
    onActiveSourceChange
}) => {
    const { t } = useLanguage();
    const [isOpen, setIsOpen] = useState(false);
    // IME-safe: separate input (display) from filter (query). During Chinese/Japanese IME composition
    // the input fires multiple onChange events with partial text; updating filter on each causes
    // wrong or empty results. With a large members list (e.g. ticket assignee) this makes selection
    // impossible; with a small list (e.g. RD project members) the bug is less visible.
    const [searchInput, setSearchInput] = useState('');
    const [searchFilter, setSearchFilter] = useState('');
    const isComposingRef = useRef(false);
    const [dropdownPosition, setDropdownPosition] = useState<'bottom' | 'top'>('bottom');
    const resolvedSources = React.useMemo<MemberSingleSelectSource[]>(
        () => (Array.isArray(sources) && sources.length > 0
            ? sources
            : [{ id: 'member', label: t('rdtask.drawer.assignedTo'), members }]),
        [sources, members, t]
    );
    const [localActiveSourceId, setLocalActiveSourceId] = useState<string>(() => {
        const preferred = String(activeSourceId || '').trim();
        if (preferred) return preferred;
        return String(resolvedSources[0]?.id || 'member');
    });
    const rootRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);
    const searchInputRef = useRef<HTMLInputElement>(null);
    const [portalMenuStyle, setPortalMenuStyle] = useState<React.CSSProperties | null>(null);

    // In-cell portal: fixed position aligned to trigger (avoids overflow:hidden on table cells)
    useLayoutEffect(() => {
        if (!isOpen || !portalDropdown || disabled) {
            setPortalMenuStyle(null);
            return;
        }
        let cancelled = false;
        let rafId = 0;
        const update = () => {
            if (cancelled) return;
            const el = triggerRef.current;
            if (!el) {
                rafId = requestAnimationFrame(() => {
                    rafId = 0;
                    update();
                });
                return;
            }
            const rect = el.getBoundingClientRect();
            const spaceBelow = window.innerHeight - rect.bottom;
            const spaceAbove = rect.top;
            const openUp = spaceBelow < 350 && spaceAbove > spaceBelow;
            const menuWidth = Math.min(Math.max(rect.width, 260), window.innerWidth - 16);
            let left = rect.left;
            if (left + menuWidth > window.innerWidth - 8) {
                left = Math.max(8, window.innerWidth - 8 - menuWidth);
            }
            if (openUp) {
                setDropdownPosition('top');
                setPortalMenuStyle({
                    position: 'fixed',
                    left,
                    width: menuWidth,
                    bottom: window.innerHeight - rect.top + 4,
                    maxHeight: 320,
                    zIndex: 9999,
                    overflow: 'hidden',
                });
            } else {
                setDropdownPosition('bottom');
                setPortalMenuStyle({
                    position: 'fixed',
                    left,
                    top: rect.bottom + 4,
                    width: menuWidth,
                    maxHeight: 320,
                    zIndex: 9999,
                    overflow: 'hidden',
                });
            }
        };
        update();
        window.addEventListener('scroll', update, true);
        window.addEventListener('resize', update);
        return () => {
            cancelled = true;
            cancelAnimationFrame(rafId);
            window.removeEventListener('scroll', update, true);
            window.removeEventListener('resize', update);
        };
    }, [isOpen, portalDropdown, disabled]);

    // Detect dropdown position when opening (non-portal)
    useEffect(() => {
        if (portalDropdown) return;
        if (isOpen && rootRef.current) {
            const rect = rootRef.current.getBoundingClientRect();
            const spaceBelow = window.innerHeight - rect.bottom;
            const spaceAbove = rect.top;
            if (spaceBelow < 350 && spaceAbove > spaceBelow) {
                setDropdownPosition('top');
            } else {
                setDropdownPosition('bottom');
            }
        }
    }, [isOpen, portalDropdown]);

    // Close on outside click (bubble phase). Do NOT use pointerdown/capture — that can run before the
    // option's click/React handler when the menu is portaled to body, so onChange never fires.
    useEffect(() => {
        if (!isOpen) return;
        const onClick = (event: MouseEvent) => {
            const t = event.target as Node;
            if (rootRef.current?.contains(t) || menuRef.current?.contains(t)) return;
            setIsOpen(false);
        };
        document.addEventListener('click', onClick);
        return () => document.removeEventListener('click', onClick);
    }, [isOpen]);

    useEffect(() => {
        if (isOpen && searchInputRef.current) {
            searchInputRef.current.focus();
        }
        if (!isOpen) {
            setSearchInput('');
            setSearchFilter('');
        }
    }, [isOpen]);

    useEffect(() => {
        const preferred = String(activeSourceId || '').trim();
        if (preferred) {
            setLocalActiveSourceId(preferred);
            return;
        }
        if (!resolvedSources.some((source) => String(source.id) === String(localActiveSourceId))) {
            setLocalActiveSourceId(String(resolvedSources[0]?.id || 'member'));
        }
    }, [activeSourceId, resolvedSources, localActiveSourceId]);

    const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const value = e.target.value;
        setSearchInput(value);
        if (!isComposingRef.current) setSearchFilter(value);
    };

    const handleCompositionEnd = (e: React.CompositionEvent<HTMLInputElement>) => {
        isComposingRef.current = false;
        setSearchFilter((e.target as HTMLInputElement).value);
    };

    const currentSourceId = String(activeSourceId || localActiveSourceId || resolvedSources[0]?.id || 'member');
    const activeSource = resolvedSources.find((source) => String(source.id) === currentSourceId) || resolvedSources[0];
    const sourceMembers = Array.isArray(activeSource?.members) ? activeSource.members : [];
    const allMembers = resolvedSources.flatMap((source) => source.members || []);
    const filteredMembers = sourceMembers.filter((m) => memberMatchesQuery(m, searchFilter));
    const resolvedSearchPlaceholder = currentSourceId === 'agent'
        ? 'Search agents...'
        : t('common.search.members');

    const handleSelectMember = (memberId: number | string) => {
        onChange(memberId === null || memberId === undefined ? null : String(memberId));
        setIsOpen(false);
    };

    const handleClear = (e: React.MouseEvent) => {
        e.stopPropagation();
        onChange(null);
    };

    const getSelectedMember = () =>
        allMembers.find((m) => selectedId != null && String(m.id) === String(selectedId));

    const selectedMember = getSelectedMember();
    const resolvedPlaceholder = placeholder || t('member.selectOne');

    const triggerPad = triggerClassName
        ? triggerClassName
        : (compactTrigger ? 'min-h-[32px] px-2 py-1.5' : 'min-h-[42px] px-3 py-2');
    const nameText = compactTrigger ? 'text-xs' : 'text-sm';
    const placeholderText = compactTrigger ? 'text-xs' : 'text-sm';

    const menuInner = (
        <div className="flex h-full max-h-[320px] flex-col">
            <div className="shrink-0 border-b border-gray-100 bg-white px-3 py-2.5">
                {resolvedSources.length > 1 && (
                    <div className="mb-2.5">
                        <div onMouseDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
                            <TabSelector
                                tabs={resolvedSources.map((source) => ({
                                    id: String(source.id),
                                    label: source.label
                                }))}
                                activeTab={currentSourceId}
                                onTabChange={(sourceId) => {
                                    if (sourceId === currentSourceId) return;
                                    setLocalActiveSourceId(sourceId);
                                    onActiveSourceChange?.(sourceId);
                                    setSearchInput('');
                                    setSearchFilter('');
                                }}
                                density="compact"
                            />
                        </div>
                    </div>
                )}
                <div className="relative">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" size={14} />
                    <input
                        ref={searchInputRef}
                        type="text"
                        className="w-full rounded-lg border border-gray-200 py-2 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                        placeholder={resolvedSearchPlaceholder}
                        value={searchInput}
                        onChange={handleSearchChange}
                        onCompositionStart={() => { isComposingRef.current = true; }}
                        onCompositionEnd={handleCompositionEnd}
                        onClick={(e) => e.stopPropagation()}
                    />
                </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto py-1">
                {filteredMembers.length === 0 ? (
                    <p className="px-3 py-3 text-sm text-gray-400">
                        {String(activeSource?.emptyText || '').trim() || t('member.noMembersFound')}
                    </p>
                ) : (
                    filteredMembers.map(member => {
                        const isSelected = selectedId != null && String(member.id) === String(selectedId);
                        return (
                            <button
                                key={member.id}
                                type="button"
                                onPointerDown={(e) => {
                                    if (!e.isPrimary) return;
                                    e.preventDefault();
                                    e.stopPropagation();
                                    handleSelectMember(member.id);
                                }}
                                onKeyDown={(e) => {
                                    if (e.key !== 'Enter' && e.key !== ' ') return;
                                    e.preventDefault();
                                    e.stopPropagation();
                                    handleSelectMember(member.id);
                                }}
                                className={`w-full flex items-center gap-3 px-3 py-2.5 cursor-pointer transition-colors ${isSelected
                                    ? 'bg-blue-50 text-blue-700'
                                    : 'hover:bg-gray-50 text-gray-700'
                                    }`}
                            >
                                <div className="flex-1 min-w-0 text-left">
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
                                    <div className="w-2 h-2 rounded-full bg-blue-600 flex-shrink-0"></div>
                                )}
                            </button>
                        );
                    })
                )}
            </div>
        </div>
    );

    const menuShellClass = portalDropdown
        ? 'bg-white border border-gray-200 rounded-xl shadow-xl animate-in fade-in'
        : `absolute z-50 w-full bg-white border border-gray-200 rounded-xl shadow-xl max-h-[320px] overflow-hidden animate-in fade-in ${dropdownPosition === 'top'
            ? 'bottom-full mb-1 slide-in-from-bottom-2'
            : 'mt-1 slide-in-from-top-2'
        }`;

    return (
        <div className={`relative ${className}`} ref={rootRef}>
            {label && (
                <label className="block text-sm font-medium text-gray-700 mb-2">
                    <User size={14} className="inline mr-1" />
                    {label}
                </label>
            )}

            {/* Dropdown Button */}
            <button
                ref={triggerRef}
                type="button"
                onClick={() => !disabled && setIsOpen(!isOpen)}
                disabled={disabled}
                className={`w-full ${triggerPad} border border-gray-300 rounded-lg bg-white text-left flex items-center justify-between transition-colors ${disabled
                    ? 'bg-gray-50 cursor-not-allowed opacity-60'
                    : 'hover:border-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-blue-500'
                    }`}
            >
                <div className="flex-1 min-w-0 flex items-center gap-2">
                    {selectedMember ? (
                        <>
                            <div className="flex-1 min-w-0">
                                <UserNameAvatar
                                    name={selectedMember.name}
                                    avatarUrl={selectedMember.avatarUrl}
                                    avatarSize={24}
                                    textClassName={`${nameText} font-medium text-gray-900`}
                                />
                                {selectedMember.teamName && (
                                    <div className={`${nameText} text-gray-500 truncate`}>
                                        ({selectedMember.teamName})
                                    </div>
                                )}
                            </div>
                        </>
                    ) : (
                        <span className={`text-gray-400 ${placeholderText}`}>{resolvedPlaceholder}</span>
                    )}
                </div>
                <div className="flex items-center gap-1 ml-2">
                    {allowClear && selectedMember && !disabled && (
                        <div
                            role="button"
                            tabIndex={0}
                            onClick={handleClear}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    handleClear(e as any);
                                }
                            }}
                            className="p-1 hover:bg-gray-100 rounded-full transition-colors flex-shrink-0 cursor-pointer"
                            title={t('common.clearSelection')}
                        >
                            <X size={14} className="text-gray-400" />
                        </div>
                    )}
                    <ChevronDown
                        size={18}
                        className={`text-gray-400 transition-transform flex-shrink-0 ${isOpen ? 'rotate-180' : ''}`}
                    />
                </div>
            </button>

            {/* Dropdown List */}
            {isOpen && !disabled && (
                portalDropdown
                    ? (portalMenuStyle && typeof document !== 'undefined'
                        ? createPortal(
                            <div
                                ref={menuRef}
                                className={menuShellClass}
                                style={portalMenuStyle}
                                onMouseDown={(e) => e.stopPropagation()}
                                onClick={(e) => e.stopPropagation()}
                            >
                                {menuInner}
                            </div>,
                            document.body
                        )
                        : null)
                    : (
                        <div
                            ref={menuRef}
                            className={menuShellClass}
                            onMouseDown={(e) => e.stopPropagation()}
                            onClick={(e) => e.stopPropagation()}
                        >
                            {menuInner}
                        </div>
                    )
            )}
        </div>
    );
};

export default MemberSingleSelect;
