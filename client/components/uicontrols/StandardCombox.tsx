import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle, ChevronDown, Search } from 'lucide-react';

export interface StandardComboxOption {
  value: string;
  label: string;
  description?: string;
  disabled?: boolean;
}

interface StandardComboxProps {
  options: StandardComboxOption[];
  value: string | string[];
  onChange: (value: string | string[]) => void;
  mode?: 'single' | 'multi';
  placeholder?: string;
  searchPlaceholder?: string;
  noResultsLabel?: string;
  className?: string;
  disabled?: boolean;
}

const StandardCombox: React.FC<StandardComboxProps> = ({
  options,
  value,
  onChange,
  mode = 'single',
  placeholder = 'Select...',
  searchPlaceholder = 'Search...',
  noResultsLabel = 'No results found',
  className = '',
  disabled = false,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selectedValues = useMemo(
    () => (mode === 'multi' ? (Array.isArray(value) ? value : []) : [String(value || '')]),
    [mode, value]
  );

  const selectedOptions = useMemo(
    () => options.filter((opt) => selectedValues.includes(opt.value)),
    [options, selectedValues]
  );

  const shouldShowSearch = options.length > 6;

  const filteredOptions = useMemo(() => {
    if (!shouldShowSearch) return options;
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) =>
      opt.label.toLowerCase().includes(q) ||
      String(opt.description || '').toLowerCase().includes(q)
    );
  }, [options, query, shouldShowSearch]);

  useEffect(() => {
    if (!isOpen) return;
    const onDocClick = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [isOpen]);

  const handleSingleSelect = (next: string) => {
    onChange(next);
    setIsOpen(false);
  };

  const handleMultiToggle = (next: string) => {
    const current = Array.isArray(value) ? value : [];
    if (current.includes(next)) {
      onChange(current.filter((entry) => entry !== next));
    } else {
      onChange([...current, next]);
    }
  };

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          if (disabled) return;
          setIsOpen((prev) => !prev);
        }}
        className={`w-full min-h-[42px] px-3 py-2 border border-gray-300 rounded-lg bg-white text-left flex items-center justify-between transition-colors ${
          disabled ? 'bg-gray-50 opacity-60 cursor-not-allowed' : 'hover:border-gray-400 focus:ring-2 focus:ring-blue-500'
        }`}
      >
        <div className="flex-1 min-w-0">
          {selectedOptions.length === 0 ? (
            <span className="text-sm text-gray-400">{placeholder}</span>
          ) : mode === 'multi' ? (
            <div className="flex flex-wrap gap-1.5">
              {selectedOptions.map((option) => (
                <span
                  key={option.value}
                  className="inline-flex items-center gap-1.5 px-2 py-1 bg-blue-100 text-blue-700 rounded-md text-xs font-medium"
                >
                  <span className="truncate max-w-[160px]">{option.label}</span>
                </span>
              ))}
            </div>
          ) : (
            <span className="text-sm text-gray-800 truncate">{selectedOptions[0].label}</span>
          )}
        </div>
        <ChevronDown size={18} className={`text-gray-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {isOpen && !disabled ? (
        <div className="absolute z-50 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg max-h-[360px] overflow-hidden animate-in fade-in slide-in-from-top-2">
          {shouldShowSearch ? (
            <div className="sticky top-0 bg-white border-b border-gray-200 p-2">
              <div className="relative">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  ref={inputRef}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={searchPlaceholder}
                  className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
              </div>
            </div>
          ) : null}
          <div className={`${shouldShowSearch ? 'max-h-[300px]' : 'max-h-[360px]'} overflow-y-auto py-1`}>
            {filteredOptions.length === 0 ? (
              <p className="text-sm text-gray-400 py-3 px-3 text-center">{noResultsLabel}</p>
            ) : (
              filteredOptions.map((option) => {
                const isSelected = selectedValues.includes(option.value);
                const isDisabled = option.disabled === true;
                return (
                  <button
                    key={option.value}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => {
                      if (isDisabled) return;
                      if (mode === 'multi') handleMultiToggle(option.value);
                      else handleSingleSelect(option.value);
                    }}
                    className={`w-full px-3 py-2.5 text-left transition-colors flex items-center gap-3 ${
                      isDisabled
                        ? 'bg-gray-50 text-gray-400 cursor-not-allowed opacity-60'
                        : isSelected
                          ? 'bg-blue-50 text-blue-700'
                          : 'hover:bg-gray-50 text-gray-700'
                    }`}
                  >
                    {mode === 'multi' ? (
                      <div className="w-4 h-4 flex items-center justify-center shrink-0">
                        {isSelected ? <CheckCircle size={16} className="text-blue-600" /> : null}
                      </div>
                    ) : null}
                    <div className="min-w-0 flex-1">
                      <div className={`text-sm font-medium truncate ${isDisabled ? 'text-gray-400' : 'text-gray-900'}`}>
                        {option.label}
                      </div>
                      {option.description ? (
                        <div className={`text-xs mt-0.5 truncate ${isDisabled ? 'text-gray-300' : 'text-gray-500'}`}>
                          {option.description}
                        </div>
                      ) : null}
                    </div>
                    {mode === 'single' && isSelected ? <CheckCircle size={16} className="text-blue-600 shrink-0" /> : null}
                  </button>
                );
              })
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
};

export default StandardCombox;
