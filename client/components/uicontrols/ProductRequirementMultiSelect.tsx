import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, X, ClipboardList } from 'lucide-react';

interface ProductRequirement {
    id: string;
    title: string;
    priority?: string;
    status?: string;
    productLineIds?: string[];
}

interface ProductRequirementMultiSelectProps {
    requirements: ProductRequirement[];
    selectedIds: string[];
    onChange: (ids: string[]) => void;
    label?: string;
    placeholder?: string;
    disabled?: boolean;
    productLineIds?: string[]; // Filter requirements by product lines
}

const ProductRequirementMultiSelect: React.FC<ProductRequirementMultiSelectProps> = ({
    requirements,
    selectedIds,
    onChange,
    label = 'Product Requirements',
    placeholder = 'Select requirements...',
    disabled = false,
    productLineIds = []
}) => {
    const [isOpen, setIsOpen] = useState(false);
    const [searchTerm, setSearchTerm] = useState('');
    const [dropdownPosition, setDropdownPosition] = useState<'bottom' | 'top'>('bottom');
    const dropdownRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
                setIsOpen(false);
            }
        };

        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    useEffect(() => {
        if (!isOpen || !dropdownRef.current) return;
        const rect = dropdownRef.current.getBoundingClientRect();
        const spaceBelow = window.innerHeight - rect.bottom;
        const spaceAbove = rect.top;
        if (spaceBelow < 320 && spaceAbove > spaceBelow) {
            setDropdownPosition('top');
        } else {
            setDropdownPosition('bottom');
        }
    }, [isOpen]);

    // Normalize IDs to string for reliable comparison (API may return number or string)
    const selectedLineIdSet = new Set((productLineIds || []).map((id) => String(id)));

    // Filter requirements by product lines: when product lines are selected, show only requirements that belong to at least one of them
    const requirementsByProductLine = (requirements || []).filter(req => {
        if (!productLineIds || productLineIds.length === 0) {
            return true;
        }
        if (!req.productLineIds || req.productLineIds.length === 0) {
            return false;
        }
        return req.productLineIds.some((lineId: string | number) => selectedLineIdSet.has(String(lineId)));
    });

    const selectedIdSet = new Set((selectedIds || []).map((id) => String(id)));
    const selectedRequirements = requirementsByProductLine.filter(req => selectedIdSet.has(String(req.id)));
    const filteredRequirements = requirementsByProductLine.filter(req =>
        req.title.toLowerCase().includes(searchTerm.toLowerCase())
    );

    const handleToggle = (id: string) => {
        const currentIds = selectedIds || [];
        if (currentIds.includes(id)) {
            onChange(currentIds.filter(selectedId => selectedId !== id));
        } else {
            onChange([...currentIds, id]);
        }
    };

    const handleRemove = (id: string, e: React.MouseEvent) => {
        e.stopPropagation();
        const currentIds = selectedIds || [];
        onChange(currentIds.filter(selectedId => selectedId !== id));
    };

    const getPriorityColor = (priority?: string) => {
        switch (priority) {
            case 'Critical': return 'text-red-600';
            case 'High': return 'text-orange-600';
            case 'Medium': return 'text-yellow-600';
            case 'Low': return 'text-green-600';
            default: return 'text-gray-600';
        }
    };

    return (
        <div className="relative" ref={dropdownRef}>
            {label && (
                <label className="block text-sm font-medium text-gray-700 mb-2">
                    <ClipboardList size={14} className="inline mr-1" />
                    {label}
                </label>
            )}

            <div
                onClick={() => !disabled && setIsOpen(!isOpen)}
                className={`w-full min-h-[42px] px-3 py-2 border border-gray-300 rounded-lg bg-white cursor-pointer transition-colors ${disabled ? 'bg-gray-50 cursor-not-allowed' : 'hover:border-gray-400'
                    } ${isOpen ? 'ring-2 ring-blue-500 border-blue-500' : ''}`}
            >
                <div className="flex items-center justify-between gap-2">
                    <div className="flex-1 flex flex-wrap gap-1.5">
                        {selectedRequirements.length > 0 ? (
                            selectedRequirements.map(req => (
                                <span
                                    key={req.id}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 bg-blue-100 text-blue-700 text-xs rounded-md"
                                >
                                    <span className="max-w-[200px] truncate">{req.title}</span>
                                    {!disabled && (
                                        <button
                                            type="button"
                                            onClick={(e) => handleRemove(req.id, e)}
                                            className="hover:bg-blue-200 rounded-full p-0.5"
                                        >
                                            <X size={12} />
                                        </button>
                                    )}
                                </span>
                            ))
                        ) : (
                            <span className="text-gray-400 text-sm">{placeholder}</span>
                        )}
                    </div>
                    <ChevronDown
                        size={18}
                        className={`text-gray-400 transition-transform ${isOpen ? 'transform rotate-180' : ''}`}
                    />
                </div>
            </div>

            {isOpen && (
                <div
                    className={`absolute z-50 w-full bg-white border border-gray-300 rounded-lg shadow-lg max-h-[min(70vh,32rem)] overflow-hidden ${dropdownPosition === 'top' ? 'bottom-full mb-1' : 'top-full mt-1'}`}
                >
                    <div className="p-2 border-b border-gray-200">
                        <input
                            type="text"
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            placeholder="Search requirements..."
                            className="w-full px-3 py-1.5 text-sm border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                            onClick={(e) => e.stopPropagation()}
                        />
                    </div>

                    <div className="overflow-y-auto max-h-[min(60vh,28rem)]">
                        {filteredRequirements.length > 0 ? (
                            filteredRequirements.map(req => {
                                const isSelected = selectedIdSet.has(String(req.id));
                                return (
                                    <div
                                        key={req.id}
                                        onClick={() => handleToggle(req.id)}
                                        className={`px-3 py-2 cursor-pointer hover:bg-gray-50 ${isSelected ? 'bg-blue-50' : ''
                                            }`}
                                    >
                                        <div className="flex items-center gap-2">
                                            <input
                                                type="checkbox"
                                                checked={isSelected}
                                                onChange={() => { }}
                                                className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                                            />
                                            <div className="flex-1 min-w-0">
                                                <div className="text-sm font-medium text-gray-900 truncate">
                                                    {req.title}
                                                </div>
                                                {req.priority && (
                                                    <div className={`text-xs ${getPriorityColor(req.priority)}`}>
                                                        {req.priority}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                );
                            })
                        ) : (
                            <div className="px-3 py-4 text-center text-sm text-gray-500">
                                No requirements found
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};

export default ProductRequirementMultiSelect;
