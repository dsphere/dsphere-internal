import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle, ChevronDown, X } from 'lucide-react';

interface ApplicablePhaseOption {
    value: string;
    label: string;
}

interface ApplicablePhaseMultiSelectProps {
    options: ApplicablePhaseOption[];
    selectedValues: string[];
    onChange: (selectedValues: string[]) => void;
    placeholder?: string;
    disabled?: boolean;
}

const ApplicablePhaseMultiSelect: React.FC<ApplicablePhaseMultiSelectProps> = ({
    options,
    selectedValues,
    onChange,
    placeholder = 'Select applicable phases...',
    disabled = false
}) => {
    const [isOpen, setIsOpen] = useState(false);
    const dropdownRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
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

    const selectedSet = new Set(selectedValues || []);
    const selectedOptions = options.filter((option) => selectedSet.has(option.value));

    const toggleOption = (value: string) => {
        if (selectedSet.has(value)) {
            onChange((selectedValues || []).filter((x) => x !== value));
        } else {
            onChange([...(selectedValues || []), value]);
        }
    };

    const removeOption = (value: string, event: React.MouseEvent) => {
        event.stopPropagation();
        onChange((selectedValues || []).filter((x) => x !== value));
    };

    return (
        <div className="relative" ref={dropdownRef}>
            <div
                role="button"
                tabIndex={disabled ? -1 : 0}
                onClick={() => !disabled && setIsOpen(!isOpen)}
                onKeyDown={(event) => {
                    if (!disabled && (event.key === 'Enter' || event.key === ' ')) {
                        event.preventDefault();
                        setIsOpen(!isOpen);
                    }
                }}
                className={`w-full min-h-[42px] px-3 py-2 border border-gray-300 rounded-lg bg-white text-left flex items-center justify-between transition-colors ${disabled
                    ? 'bg-gray-50 cursor-not-allowed opacity-60'
                    : 'hover:border-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 cursor-pointer'
                    }`}
            >
                <div className="flex-1 min-w-0">
                    {selectedOptions.length === 0 ? (
                        <span className="text-gray-400 text-sm">{placeholder}</span>
                    ) : (
                        <div className="flex flex-wrap gap-1.5">
                            {selectedOptions.map((option) => (
                                <span
                                    key={option.value}
                                    className="inline-flex items-center gap-1.5 px-2 py-1 bg-blue-100 text-blue-700 rounded-md text-sm font-medium max-w-[260px]"
                                    onClick={(event) => event.stopPropagation()}
                                >
                                    <span className="truncate">{option.label}</span>
                                    {!disabled && (
                                        <button
                                            type="button"
                                            onClick={(event) => removeOption(option.value, event)}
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

            {isOpen && !disabled && (
                <div className="absolute z-50 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg max-h-[320px] overflow-hidden animate-in fade-in slide-in-from-top-2">
                    <div className="max-h-[260px] overflow-y-auto py-1">
                        {options.length === 0 ? (
                            <p className="text-sm text-gray-400 py-3 px-3">No phases available</p>
                        ) : (
                            options.map((option) => {
                                const isSelected = selectedSet.has(option.value);
                                return (
                                    <label
                                        key={option.value}
                                        className={`flex items-center gap-3 px-3 py-2.5 cursor-pointer transition-colors ${isSelected
                                            ? 'bg-blue-50 text-blue-700'
                                            : 'hover:bg-gray-50 text-gray-700'
                                            }`}
                                    >
                                        <input
                                            type="checkbox"
                                            checked={isSelected}
                                            onChange={() => toggleOption(option.value)}
                                            className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-2 focus:ring-blue-500 flex-shrink-0"
                                        />
                                        <div className="flex-1 min-w-0">
                                            <div className="text-sm font-medium truncate">{option.label}</div>
                                        </div>
                                        {isSelected && (
                                            <CheckCircle size={16} className="text-blue-600 flex-shrink-0" />
                                        )}
                                    </label>
                                );
                            })
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};

export default ApplicablePhaseMultiSelect;
