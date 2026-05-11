import CardListSearhBox from './CardListSearhBox';
import React from 'react';

interface CardListToolBarProps {
    title: string;
    subtitle?: string;
    searchPlaceholder: string;
    searchTerm: string;
    onSearchChange: (value: string) => void;
    actions?: React.ReactNode;
    filters?: React.ReactNode;
}

const CardListToolBar: React.FC<CardListToolBarProps> = ({
    title,
    subtitle,
    searchPlaceholder,
    searchTerm,
    onSearchChange,
    actions,
    filters
}) => {
    return (
        <div className="border-b border-gray-100 bg-gradient-to-r from-indigo-50 to-blue-50">
            <div className="p-5 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
                    <div className="min-w-0">
                        <h2 className="text-xl font-bold text-gray-800">{title}</h2>
                        {subtitle ? <p className="text-sm text-gray-500 mt-0.5">{subtitle}</p> : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 lg:justify-end w-full lg:w-auto">
                        <CardListSearhBox
                            value={searchTerm}
                            onChange={onSearchChange}
                            placeholder={searchPlaceholder}
                        />
                        {actions}
                    </div>
                </div>
            </div>
            {filters ? <div className="px-5 py-3 border-t border-gray-100 bg-white">{filters}</div> : null}
        </div>
    );
};

export default CardListToolBar;
