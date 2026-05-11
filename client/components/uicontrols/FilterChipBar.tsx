import React from 'react';

export interface FilterChipItem {
    id: string;
    label: string;
}

interface FilterChipBarProps {
    chips: FilterChipItem[];
    activeChip: string;
    onChange: (chipId: string) => void;
    className?: string;
}

const FilterChipBar: React.FC<FilterChipBarProps> = ({ chips, activeChip, onChange, className = '' }) => {
    return (
        <div className={`flex items-center gap-2 overflow-x-auto ${className}`}>
            {chips.map(chip => (
                <button
                    key={chip.id}
                    type="button"
                    onClick={() => onChange(chip.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-full border transition-colors whitespace-nowrap ${activeChip === chip.id
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'
                        }`}
                >
                    {chip.label}
                </button>
            ))}
        </div>
    );
};

export default FilterChipBar;
