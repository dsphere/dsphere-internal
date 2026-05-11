import React, { useState, useEffect, useRef } from 'react';
import { useLanguage } from '../../contexts/useLanguage';
import { ProductLine } from '../../types';
import { ChevronDown, Check, Package } from 'lucide-react';

interface ProductLineMultiSelectProps {
    productLines: ProductLine[];
    selectedIds: string[];
    onChange: (selectedIds: string[]) => void;
    disabled?: boolean;
    placeholder?: string;
    label?: string;
    showLabel?: boolean;
    selectionMode?: 'multiple' | 'single';
}

const ProductLineMultiSelect: React.FC<ProductLineMultiSelectProps> = ({
    productLines,
    selectedIds,
    onChange,
    disabled = false,
    placeholder,
    label,
    showLabel = true,
    selectionMode = 'multiple'
}) => {
    const { t } = useLanguage();
    const [isDropdownOpen, setIsDropdownOpen] = useState(false);
    const dropdownRef = useRef<HTMLDivElement>(null);
    const normalizedSelectedIds = (selectedIds || []).map((id) => String(id));
    const selectedIdSet = new Set(normalizedSelectedIds);

    // Close dropdown when clicking outside
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
                setIsDropdownOpen(false);
            }
        };

        if (isDropdownOpen) {
            document.addEventListener('mousedown', handleClickOutside);
            return () => document.removeEventListener('mousedown', handleClickOutside);
        }
    }, [isDropdownOpen]);

    const handleToggleSelection = (lineId: string) => {
        const normalizedLineId = String(lineId);
        const currentIds = normalizedSelectedIds;
        const isSelected = selectedIdSet.has(normalizedLineId);
        let newIds: string[];
        if (selectionMode === 'single') {
            newIds = isSelected ? [] : [normalizedLineId];
            setIsDropdownOpen(false);
        } else {
            newIds = isSelected
                ? currentIds.filter(id => id !== normalizedLineId)
                : [...currentIds, normalizedLineId];
        }
        onChange(newIds);
    };

    const resolvedPlaceholder = placeholder || t('productLine.selectPlaceholder');
    const resolvedLabel = label || t('productLine.label');

    // Use compact height when label is hidden and in single selection mode
    const isCompact = !showLabel && selectionMode === 'single';
    const minHeightClass = isCompact ? 'min-h-[36px]' : 'min-h-[42px]';

    return (
        <div>
            {showLabel && (
                <label className="block text-sm font-medium text-gray-700 mb-1">
                    <Package size={14} className="inline mr-1" />
                    {resolvedLabel}
                </label>
            )}
            <div className="relative" ref={dropdownRef}>
                <div
                    className={`w-full px-3 py-2 border border-gray-300 rounded-lg flex justify-between items-center transition-colors cursor-pointer ${minHeightClass} ${disabled ? 'bg-gray-50 text-gray-500 cursor-not-allowed' : 'bg-white hover:border-blue-400'
                        }`}
                    onClick={() => {
                        if (!disabled) {
                            setIsDropdownOpen(!isDropdownOpen);
                        }
                    }}
                >
                    {normalizedSelectedIds.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5 flex-1 min-w-0">
                            {normalizedSelectedIds.map(lineId => {
                                const line = productLines.find(pl => String(pl.id) === lineId);
                                if (!line) return null;
                                return (
                                    <div
                                        key={lineId}
                                        className={`flex items-center gap-1.5 ${selectionMode === 'single' ? 'text-sm text-gray-900 font-medium' : 'bg-blue-50 text-blue-700 px-2 py-1 rounded text-xs font-medium'}`}
                                    >
                                        {line.logo_url && (
                                            <img
                                                src={line.logo_url}
                                                alt=""
                                                className="w-4 h-4 object-contain rounded"
                                            />
                                        )}
                                        <span className={`truncate ${selectionMode === 'single' ? 'max-w-[220px]' : 'max-w-[120px]'}`}>{line.name}</span>
                                    </div>
                                );
                            })}
                        </div>
                    ) : (
                        <span className="text-sm text-gray-400">
                            {resolvedPlaceholder}
                        </span>
                    )}
                    <ChevronDown
                        size={16}
                        className={`text-gray-400 transition-transform flex-shrink-0 ml-2 ${isDropdownOpen ? 'rotate-180' : ''}`}
                    />
                </div>

                {isDropdownOpen && !disabled && (
                    <div className="absolute top-full left-0 w-full mt-1 bg-white border border-gray-200 rounded-lg shadow-xl z-20 max-h-60 overflow-y-auto">
                        {!productLines || productLines.length === 0 ? (
                            <div className="p-3 text-sm text-gray-400 text-center">{t('productLine.noAvailable')}</div>
                        ) : (
                            productLines.map(line => {
                                const normalizedLineId = String(line.id);
                                const isSelected = selectedIdSet.has(normalizedLineId);
                                return (
                                    <div
                                        key={line.id}
                                        className={`px-3 py-2.5 flex items-center gap-3 border-b border-gray-50 last:border-0 cursor-pointer transition-colors ${isSelected ? 'bg-blue-50' : 'hover:bg-gray-50'
                                            }`}
                                        onClick={() => handleToggleSelection(normalizedLineId)}
                                    >
                                        {line.logo_url && (
                                            <img
                                                src={line.logo_url}
                                                alt={line.name}
                                                className="w-6 h-6 object-contain rounded flex-shrink-0"
                                            />
                                        )}
                                        <div className="flex-1 min-w-0">
                                            <p className={`text-sm font-medium truncate ${isSelected ? 'text-blue-900' : 'text-gray-900'}`}>
                                                {line.name}
                                            </p>
                                        </div>
                                        {isSelected && (
                                            <Check size={16} className="text-blue-600 flex-shrink-0" />
                                        )}
                                    </div>
                                );
                            })
                        )}
                    </div>
                )}
            </div>
            {selectionMode === 'multiple' && showLabel && (
                <p className="text-xs text-gray-500 mt-2">
                    {t('requirement.productLineHint')}
                </p>
            )}
        </div>
    );
};

export default ProductLineMultiSelect;
