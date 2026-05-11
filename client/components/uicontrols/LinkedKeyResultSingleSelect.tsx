import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search, Target } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import UserNameAvatar from './UserNameAvatar';

export interface LinkedKeyResultOption {
  id: string;
  title: string;
  objectiveTitle?: string;
  creatorName?: string;
  creatorAvatarUrl?: string;
}

interface LinkedKeyResultSingleSelectProps {
  options: LinkedKeyResultOption[];
  selectedId: string | null | undefined;
  selectedIds?: string[] | null | undefined;
  onChange: (keyResultId: string | null) => void;
  onMultiChange?: (keyResultIds: string[]) => void;
  placeholder?: string;
  emptyHint?: string;
  label?: string;
  className?: string;
  disabled?: boolean;
  multiple?: boolean;
}

const LinkedKeyResultSingleSelect: React.FC<LinkedKeyResultSingleSelectProps> = ({
  options,
  selectedId,
  selectedIds,
  onChange,
  onMultiChange,
  placeholder,
  emptyHint,
  label,
  className = '',
  disabled = false,
  multiple = false
}) => {
  const { t } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [dropdownPosition, setDropdownPosition] = useState<'bottom' | 'top'>('bottom');
  const wrapperRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen && wrapperRef.current) {
      const rect = wrapperRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const spaceAbove = rect.top;
      setDropdownPosition(spaceBelow < 350 && spaceAbove > spaceBelow ? 'top' : 'bottom');
    }
  }, [isOpen]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && searchInputRef.current) {
      searchInputRef.current.focus();
    }
    if (!isOpen) {
      setSearch('');
    }
  }, [isOpen]);

  const filteredOptions = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return options;
    return options.filter((item) => `${item.title} ${item.objectiveTitle || ''} ${item.creatorName || ''}`.toLowerCase().includes(query));
  }, [options, search]);

  const normalizedSelectedIds = useMemo(() => {
    if (multiple) {
      const values = Array.isArray(selectedIds) ? selectedIds : [];
      return Array.from(new Set(values.map((item) => String(item || '').trim()).filter(Boolean)));
    }
    const resolved = String(selectedId || '').trim();
    return resolved ? [resolved] : [];
  }, [multiple, selectedId, selectedIds]);
  const selectedOption = options.find((item) => String(item.id) === String(selectedId || ''));
  const selectedOptions = options.filter((item) => normalizedSelectedIds.includes(String(item.id)));
  const resolvedPlaceholder = placeholder || t('okr.placeholder.selectLinkedKeyResult') || 'Select linked key result';
  const resolvedEmptyHint = emptyHint || t('common.noData');

  return (
    <div className={`relative ${className}`} ref={wrapperRef}>
      {label && (
        <label className="block text-sm font-medium text-gray-700 mb-2">
          <Target size={14} className="inline mr-1" />
          {label}
        </label>
      )}

      <button
        type="button"
        onClick={() => !disabled && setIsOpen(!isOpen)}
        disabled={disabled}
        className={`w-full min-h-[42px] px-3 py-2 border border-gray-300 rounded-lg bg-white text-left flex items-center justify-between transition-colors ${
          disabled ? 'bg-gray-50 cursor-not-allowed opacity-60' : 'hover:border-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-blue-500'
        }`}
      >
        <div className="flex-1 min-w-0 flex items-center gap-2">
          {multiple ? (
            selectedOptions.length > 0 ? (
              <div className="min-w-0">
                <div className="text-sm font-medium text-gray-900 truncate">
                  {selectedOptions.length === 1
                    ? selectedOptions[0].title
                    : `${selectedOptions.length} ${t('common.selected') || 'selected'}`}
                </div>
                <div className="text-xs text-gray-500 truncate">
                  {selectedOptions.slice(0, 2).map((item) => item.title).join(', ')}
                  {selectedOptions.length > 2 ? ' ...' : ''}
                </div>
              </div>
            ) : (
              <span className="text-gray-400 text-sm">{resolvedPlaceholder}</span>
            )
          ) : selectedOption ? (
            <>
              <div className="min-w-0">
                <UserNameAvatar
                  name={selectedOption.creatorName || 'Unknown'}
                  avatarUrl={selectedOption.creatorAvatarUrl}
                  avatarSize={24}
                  textClassName="text-sm font-medium text-gray-900"
                />
                <div className="text-xs text-gray-500 truncate">{selectedOption.title} · {selectedOption.objectiveTitle || '-'}</div>
              </div>
            </>
          ) : (
            <span className="text-gray-400 text-sm">{resolvedPlaceholder}</span>
          )}
        </div>
        <ChevronDown size={18} className={`text-gray-400 transition-transform flex-shrink-0 ml-2 ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {isOpen && !disabled && (
        <div className={`absolute z-50 w-full bg-white border border-gray-300 rounded-lg shadow-lg max-h-[320px] overflow-y-auto animate-in fade-in ${
          dropdownPosition === 'top' ? 'bottom-full mb-1 slide-in-from-bottom-2' : 'mt-1 slide-in-from-top-2'
        }`}>
          <div className="py-1">
            <div className="px-3 py-2 border-b sticky top-0 bg-white z-10">
              <div className="relative">
                <Search className="absolute left-2 top-1/2 transform -translate-y-1/2 text-gray-400" size={14} />
                <input
                  ref={searchInputRef}
                  type="text"
                  className="w-full pl-8 pr-3 py-1.5 text-sm border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder={t('common.search')}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onClick={(e) => e.stopPropagation()}
                />
              </div>
            </div>
            {filteredOptions.length === 0 ? (
              <p className="text-sm text-gray-400 py-3 px-3">{resolvedEmptyHint}</p>
            ) : (
              filteredOptions.map((item) => {
                const isSelected = multiple
                  ? normalizedSelectedIds.includes(String(item.id))
                  : String(item.id) === String(selectedId || '');
                const creatorName = item.creatorName || 'Unknown';
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (multiple) {
                        const nextValues = isSelected
                          ? normalizedSelectedIds.filter((id) => id !== String(item.id))
                          : [...normalizedSelectedIds, String(item.id)];
                        if (onMultiChange) {
                          onMultiChange(nextValues);
                        } else {
                          onChange(nextValues[0] || null);
                        }
                        return;
                      }
                      onChange(item.id);
                      setIsOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 cursor-pointer transition-colors ${
                      isSelected ? 'bg-blue-50 text-blue-700' : 'hover:bg-gray-50 text-gray-700'
                    }`}
                  >
                    <div className="flex-1 min-w-0 text-left">
                      <UserNameAvatar
                        name={creatorName}
                        avatarUrl={item.creatorAvatarUrl}
                        avatarSize={32}
                        textClassName="text-sm font-medium text-gray-900"
                      />
                      <div className="text-xs text-gray-500 truncate">{item.title} · {item.objectiveTitle || '-'}</div>
                    </div>
                    {isSelected && <div className="w-2 h-2 rounded-full bg-blue-600 flex-shrink-0" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default LinkedKeyResultSingleSelect;
