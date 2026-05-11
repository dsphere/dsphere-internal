
import React from 'react';

export interface TabOption {
    id: string;
    label: string;
    icon?: React.ReactNode;
    count?: number;
    countColor?: string;
}

interface TabSelectorProps {
    tabs: TabOption[];
    activeTab: string;
    onTabChange: (id: string) => void;
    className?: string;
    /** `neutral`: slate selected state — use next to primary blue buttons so tabs are not confused with CTAs. */
    activeVariant?: 'primary' | 'neutral';
    /** Tighter padding and type — for toolbars and panel title bars. */
    density?: 'default' | 'compact';
    /** Optional `data-testid` per tab button (e.g. E2E). */
    getTabButtonTestId?: (tabId: string) => string | undefined;
}

const TabSelector: React.FC<TabSelectorProps> = ({
    tabs,
    activeTab,
    onTabChange,
    className = '',
    activeVariant = 'primary',
    density = 'default',
    getTabButtonTestId,
}) => {
    const activeTabClass =
        activeVariant === 'neutral'
            ? 'bg-slate-100 text-slate-900 border border-slate-200 shadow-sm'
            : 'bg-blue-600 text-white shadow-md';

    const shellClass =
        density === 'compact'
            ? 'flex bg-white p-0.5 rounded-lg border border-gray-200 shadow-sm overflow-x-auto w-fit'
            : 'flex bg-white p-1 rounded-xl border border-gray-200 shadow-sm overflow-x-auto w-fit';

    const btnClass =
        density === 'compact'
            ? 'flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-all whitespace-nowrap border border-transparent'
            : 'flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all whitespace-nowrap border border-transparent';

    const countSizeClass = density === 'compact' ? 'w-4 h-4 text-[9px]' : 'w-5 h-5 text-[10px]';

    return (
        <div className={`${shellClass} ${className}`}>
            {tabs.map(tab => (
                <button
                    type="button"
                    key={tab.id}
                    data-testid={getTabButtonTestId?.(tab.id)}
                    onClick={() => onTabChange(tab.id)}
                    className={`${btnClass} ${activeTab === tab.id
                        ? activeTabClass
                        : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                        }`}
                >
                    {tab.icon}
                    {tab.label}
                    {tab.count !== undefined && tab.count > 0 && (
                        <span className={`ml-0.5 flex items-center justify-center ${countSizeClass} text-white rounded-full font-bold ${tab.countColor || 'bg-red-500'}`}>
                            {tab.count}
                        </span>
                    )}
                </button>
            ))}
        </div>
    );
};

export default TabSelector;
