import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search, Target, X } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import UserNameAvatar from './UserNameAvatar';

export interface ObjectiveOption {
  id: string;
  title: string;
  ownerUserId?: number;
  ownerName?: string;
  createdBy?: number;
  createdByName?: string;
}

interface ObjectiveCreator {
  id: number | string;
  name: string;
  avatarUrl?: string;
}

interface ObjectiveSingleSelectProps {
  objectives: ObjectiveOption[];
  creators: ObjectiveCreator[];
  selectedId: string | null | undefined;
  onChange: (objectiveId: string | null) => void;
  placeholder?: string;
  label?: string;
  className?: string;
  disabled?: boolean;
  allowClear?: boolean;
}

const ObjectiveSingleSelect: React.FC<ObjectiveSingleSelectProps> = ({
  objectives,
  creators,
  selectedId,
  onChange,
  placeholder,
  label,
  className = '',
  disabled = false,
  allowClear = true
}) => {
  const { t } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [dropdownPosition, setDropdownPosition] = useState<'bottom' | 'top'>('bottom');
  const wrapperRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const creatorById = useMemo(() => {
    const map = new Map<string, ObjectiveCreator>();
    creators.forEach((creator) => map.set(String(creator.id), creator));
    return map;
  }, [creators]);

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

  const getCreatorMeta = (objective: ObjectiveOption) => {
    const creatorId = String(objective.createdBy || objective.ownerUserId || '');
    const creator = creatorId ? creatorById.get(creatorId) : undefined;
    const name = String(objective.createdByName || creator?.name || objective.ownerName || t('common.unknown') || 'Unknown');
    return {
      name,
      avatarUrl: creator?.avatarUrl
    };
  };

  const filteredObjectives = objectives.filter((objective) => {
    const creator = getCreatorMeta(objective);
    const query = search.trim().toLowerCase();
    if (!query) return true;
    return `${objective.title} ${creator.name}`.toLowerCase().includes(query);
  });

  const selectedObjective = objectives.find((objective) => String(objective.id) === String(selectedId || ''));
  const selectedCreator = selectedObjective ? getCreatorMeta(selectedObjective) : null;
  const resolvedPlaceholder = placeholder || t('okr.placeholder.selectObjective') || 'Select objective';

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
          disabled
            ? 'bg-gray-50 cursor-not-allowed opacity-60'
            : 'hover:border-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-blue-500'
        }`}
      >
        <div className="flex-1 min-w-0 flex items-center gap-2">
          {selectedObjective && selectedCreator ? (
            <>
              <div className="flex-1 min-w-0">
                <UserNameAvatar
                  name={selectedCreator.name}
                  avatarUrl={selectedCreator.avatarUrl}
                  avatarSize={24}
                  textClassName="text-sm font-medium text-gray-900"
                />
                <div className="text-xs text-gray-500 truncate">{selectedObjective.title}</div>
              </div>
            </>
          ) : (
            <span className="text-gray-400 text-sm">{resolvedPlaceholder}</span>
          )}
        </div>
        <div className="flex items-center gap-1 ml-2">
          {allowClear && selectedObjective && !disabled && (
            <div
              role="button"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation();
                onChange(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onChange(null);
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
            {filteredObjectives.length === 0 ? (
              <p className="text-sm text-gray-400 py-3 px-3">{t('common.noData')}</p>
            ) : (
              filteredObjectives.map((objective) => {
                const creator = getCreatorMeta(objective);
                const isSelected = String(objective.id) === String(selectedId || '');
                return (
                  <button
                    key={objective.id}
                    type="button"
                    onClick={() => {
                      onChange(objective.id);
                      setIsOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 cursor-pointer transition-colors ${
                      isSelected ? 'bg-blue-50 text-blue-700' : 'hover:bg-gray-50 text-gray-700'
                    }`}
                  >
                    <div className="flex-1 min-w-0 text-left">
                      <UserNameAvatar
                        name={creator.name}
                        avatarUrl={creator.avatarUrl}
                        avatarSize={32}
                        textClassName="text-sm font-medium text-gray-900"
                      />
                      <div className="text-xs text-gray-500 truncate">{objective.title}</div>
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

export default ObjectiveSingleSelect;
