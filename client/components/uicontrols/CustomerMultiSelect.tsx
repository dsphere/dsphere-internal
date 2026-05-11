import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, X, Building2, Check, Search } from 'lucide-react';

interface Customer {
    id: string;
    name?: string;
    companyName?: string;
    logo?: string;
}

interface CustomerMultiSelectProps {
    customers: Customer[];
    selectedIds: string[];
    onChange: (selectedIds: string[]) => void;
    placeholder?: string;
    disabled?: boolean;
}

const CustomerMultiSelect: React.FC<CustomerMultiSelectProps> = ({
    customers,
    selectedIds,
    onChange,
    placeholder = 'Select customers...',
    disabled = false
}) => {
    const [isDropdownOpen, setIsDropdownOpen] = useState(false);
    const [searchTerm, setSearchTerm] = useState('');
    const dropdownRef = useRef<HTMLDivElement>(null);

    const selectedIdSet = new Set(selectedIds.map((id) => String(id)));
    const selectedCustomers = customers.filter((c) => selectedIdSet.has(String(c.id)));
    const filteredCustomers = customers.filter(c => 
        (c.companyName || c.name || '').toLowerCase().includes(searchTerm.toLowerCase())
    );

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
                setIsDropdownOpen(false);
            }
        };

        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const toggleCustomer = (customerId: string) => {
        const key = String(customerId);
        if (selectedIdSet.has(key)) {
            onChange(selectedIds.filter((id) => String(id) !== key));
        } else {
            onChange([...selectedIds.map(String), key]);
        }
    };

    const removeCustomer = (customerId: string, e: React.MouseEvent) => {
        e.stopPropagation();
        const key = String(customerId);
        onChange(selectedIds.filter((id) => String(id) !== key));
    };

    return (
        <div className="relative" ref={dropdownRef}>
            <div
                onClick={() => !disabled && setIsDropdownOpen(!isDropdownOpen)}
                className={`w-full min-h-[42px] px-4 py-2 border border-gray-300 rounded-lg cursor-pointer transition-colors ${disabled ? 'bg-gray-100 cursor-not-allowed' : 'hover:border-indigo-400 bg-white'
                    }`}
            >
                <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1.5 flex-1 min-w-0">
                        {selectedCustomers.length === 0 ? (
                            <span className="text-gray-400 text-sm py-0.5">{placeholder}</span>
                        ) : (
                            selectedCustomers.map((customer) => (
                                <span
                                    key={customer.id}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 bg-blue-50 text-blue-700 text-xs rounded border border-blue-200"
                                >
                                    {customer.logo ? (
                                        <img
                                            src={customer.logo}
                                            alt={customer.companyName || customer.name}
                                            className="w-3 h-3 rounded-sm object-cover"
                                        />
                                    ) : (
                                        <Building2 size={12} />
                                    )}
                                    <span className="max-w-[120px] truncate">{customer.companyName || customer.name}</span>
                                    {!disabled && (
                                        <button
                                            onClick={(e) => removeCustomer(customer.id, e)}
                                            className="hover:bg-blue-100 rounded-full p-0.5"
                                        >
                                            <X size={12} />
                                        </button>
                                    )}
                                </span>
                            ))
                        )}
                    </div>
                    <ChevronDown
                        size={16}
                        className={`text-gray-400 transition-transform flex-shrink-0 ${isDropdownOpen ? 'rotate-180' : ''}`}
                    />
                </div>
            </div>

            {isDropdownOpen && !disabled && (
                <div className="absolute top-full left-0 w-full mt-1 bg-white border border-gray-200 rounded-lg shadow-xl z-20 max-h-60 overflow-y-auto flex flex-col">
                    <div className="p-2 sticky top-0 bg-white border-b border-gray-100 z-10">
                        <div className="relative">
                            <Search size={14} className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400" />
                            <input
                                type="text"
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                placeholder="Search customers..."
                                className="w-full pl-8 pr-3 py-1.5 text-sm border border-gray-200 rounded-md focus:outline-none focus:border-blue-500"
                                onClick={(e) => e.stopPropagation()}
                                autoFocus
                            />
                        </div>
                    </div>
                    <div className="overflow-y-auto max-h-[200px]">
                    {filteredCustomers.length === 0 ? (
                        <div className="px-4 py-8 text-center text-gray-500 text-sm">
                            {customers.length === 0 ? 'No customers available' : 'No matching customers'}
                        </div>
                    ) : (
                        filteredCustomers.map((customer) => {
                            const isSelected = selectedIdSet.has(String(customer.id));
                            return (
                                <div
                                    key={customer.id}
                                    onClick={() => toggleCustomer(customer.id)}
                                    className={`px-4 py-2.5 cursor-pointer transition-colors flex items-center justify-between ${isSelected
                                        ? 'bg-blue-50 hover:bg-blue-100'
                                        : 'hover:bg-gray-50'
                                        }`}
                                >
                                    <div className="flex items-center gap-2 flex-1 min-w-0">
                                        {customer.logo ? (
                                            <img
                                                src={customer.logo}
                                                alt={customer.companyName || customer.name}
                                                className="w-3.5 h-3.5 rounded-sm object-cover flex-shrink-0"
                                            />
                                        ) : (
                                            <Building2 size={14} className="text-gray-400 flex-shrink-0" />
                                        )}
                                        <p className={`text-sm truncate ${isSelected ? 'font-medium text-blue-700' : 'text-gray-700'}`}>
                                            {customer.companyName || customer.name}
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
                </div>
            )}
        </div>
    );
};

export default CustomerMultiSelect;
