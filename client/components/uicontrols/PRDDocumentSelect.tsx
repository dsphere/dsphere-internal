import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import RiskBadge from './RiskBadge';

export interface PRDOption {
  id: string;
  name: string;
  risk_evaluation?: string;
}

interface PRDDocumentSelectProps {
  documents: PRDOption[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  placeholder?: string;
  label?: string;
  className?: string;
  disabled?: boolean;
  selectionMode?: 'single' | 'multiple';
}

const PRDDocumentSelect: React.FC<PRDDocumentSelectProps> = ({
  documents,
  selectedIds,
  onChange,
  placeholder,
  label,
  className = '',
  disabled = false,
  selectionMode = 'multiple'
}) => {
  const { t } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [dropdownPosition, setDropdownPosition] = useState<'bottom' | 'top'>('bottom');
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    if (spaceBelow < 320 && spaceAbove > spaceBelow) {
      setDropdownPosition('top');
    } else {
      setDropdownPosition('bottom');
    }
  }, [isOpen]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && searchInputRef.current) {
      searchInputRef.current.focus();
    }
    if (!isOpen) {
      setSearch('');
    }
  }, [isOpen]);

  const parseOverallRisk = (riskEvaluation?: string) => {
    if (!riskEvaluation) return t('requirement.prd.risk.notEvaluated');
    const cnMatch = riskEvaluation.match(/总体风险[:：]\s*([^\n]+)/);
    if (cnMatch?.[1]) return cnMatch[1].trim();
    const enMatch = riskEvaluation.match(/overall risk[:：]\s*([^\n]+)/i);
    if (enMatch?.[1]) return enMatch[1].trim();
    return t('requirement.prd.risk.unknown');
  };

  const filteredDocuments = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return documents;
    return documents.filter((doc) => {
      const risk = parseOverallRisk(doc.risk_evaluation).toLowerCase();
      return doc.name.toLowerCase().includes(q) || risk.includes(q);
    });
  }, [documents, search]);

  const selectedDocs = useMemo(() => {
    const selected = new Set(selectedIds.map(String));
    return documents.filter((doc) => selected.has(String(doc.id)));
  }, [documents, selectedIds]);

  const triggerLabel = () => {
    if (!selectedDocs.length) return placeholder || t('roadmap.release.prdPlaceholder');
    if (selectionMode === 'single') return selectedDocs[0]?.name || '';
    return selectedDocs.map((doc) => doc.name).join(', ');
  };

  const toggleDocument = (id: string) => {
    const normalized = String(id);
    if (selectionMode === 'single') {
      onChange([normalized]);
      setIsOpen(false);
      return;
    }
    const exists = selectedIds.some((value) => String(value) === normalized);
    if (exists) {
      onChange(selectedIds.filter((value) => String(value) !== normalized));
    } else {
      onChange([...selectedIds, normalized]);
    }
  };

  const clearSelection = (event: React.MouseEvent) => {
    event.stopPropagation();
    onChange([]);
  };

  return (
    <div className={`relative ${className}`} ref={containerRef}>
      {label && (
        <label className="block text-sm font-medium text-gray-700 mb-2">{label}</label>
      )}
      <button
        type="button"
        onClick={() => !disabled && setIsOpen(!isOpen)}
        disabled={disabled}
        className={`w-full min-h-[42px] px-3 py-2 border border-gray-300 rounded-lg bg-white text-left flex items-center justify-between transition-colors ${disabled
          ? 'bg-gray-50 cursor-not-allowed opacity-60'
          : 'hover:border-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-blue-500'
          }`}
      >
        <div className="flex-1 min-w-0">
          {selectedDocs.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {selectedDocs.slice(0, selectionMode === 'single' ? 1 : 2).map((doc) => (
                <span key={doc.id} className="inline-flex items-center gap-1.5 max-w-full">
                  <RiskBadge risk={parseOverallRisk(doc.risk_evaluation)} size="xs" />
                  <span className="text-sm text-gray-900 truncate">{doc.name}</span>
                </span>
              ))}
              {selectionMode === 'multiple' && selectedDocs.length > 2 && (
                <span className="text-xs text-gray-500 self-center">+{selectedDocs.length - 2}</span>
              )}
            </div>
          ) : (
            <span className="text-sm text-gray-400">{triggerLabel()}</span>
          )}
        </div>
        <div className="flex items-center gap-1 ml-2">
          {selectedDocs.length > 0 && !disabled && (
            <div
              role="button"
              tabIndex={0}
              onClick={clearSelection}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onChange([]);
                }
              }}
              className="p-1 hover:bg-gray-100 rounded-full transition-colors cursor-pointer"
              title={t('common.clearSelection')}
            >
              <X size={14} className="text-gray-400" />
            </div>
          )}
          <ChevronDown size={18} className={`text-gray-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
        </div>
      </button>

      {isOpen && !disabled && (
        <div className={`absolute z-50 w-full bg-white border border-gray-300 rounded-lg shadow-lg max-h-[320px] overflow-y-auto ${dropdownPosition === 'top' ? 'bottom-full mb-1' : 'mt-1'}`}>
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
          {filteredDocuments.length === 0 ? (
            <p className="text-sm text-gray-400 py-3 px-3">{t('roadmap.common.noData')}</p>
          ) : (
            filteredDocuments.map((doc) => {
              const isSelected = selectedIds.some((id) => String(id) === String(doc.id));
              return (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => toggleDocument(doc.id)}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left text-sm transition-colors ${isSelected ? 'bg-blue-50 text-blue-700' : 'text-gray-700 hover:bg-gray-50'}`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <RiskBadge risk={parseOverallRisk(doc.risk_evaluation)} size="xs" />
                    <span className="truncate">{doc.name}</span>
                  </div>
                  {isSelected && <div className="w-2 h-2 rounded-full bg-blue-600 shrink-0"></div>}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};

export default PRDDocumentSelect;
