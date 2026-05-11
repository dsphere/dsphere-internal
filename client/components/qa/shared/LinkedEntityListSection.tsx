import React from 'react';

export type LinkedEntityItem = {
    id: string;
    title: string;
    status?: string | null;
};

type LinkedEntityListSectionProps = {
    items: LinkedEntityItem[];
    isReadonly: boolean;
    emptyText: string;
    deleteText: string;
    getStatusBadgeClass: (status?: string | null) => string;
    onOpenItem: (id: string) => void;
    onRemoveItem: (id: string) => void;
};

const LinkedEntityListSection: React.FC<LinkedEntityListSectionProps> = ({
    items,
    isReadonly,
    emptyText,
    deleteText,
    getStatusBadgeClass,
    onOpenItem,
    onRemoveItem
}) => (
    <div className="space-y-6">
        {items.length === 0 ? (
            <div className="text-sm text-gray-500 border border-dashed border-gray-300 rounded-lg p-4">
                {emptyText}
            </div>
        ) : (
            <div className="max-h-[520px] overflow-auto border border-gray-200 rounded-lg divide-y divide-gray-100">
                {items.map((item) => (
                    <div
                        key={item.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => onOpenItem(item.id)}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                onOpenItem(item.id);
                            }
                        }}
                        className="group flex items-center justify-between gap-3 px-3 py-2 text-sm hover:bg-gray-50 cursor-pointer"
                    >
                        <div className="min-w-0">
                            <div className="font-medium text-gray-800 truncate">{item.title}</div>
                            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border mt-1 ${getStatusBadgeClass(item.status)}`}>
                                {item.status || '-'}
                            </span>
                        </div>
                        {!isReadonly && (
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onRemoveItem(item.id);
                                }}
                                className="px-2 py-1 text-xs border border-red-200 text-red-600 rounded hover:bg-red-50 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
                            >
                                {deleteText}
                            </button>
                        )}
                    </div>
                ))}
            </div>
        )}
    </div>
);

export default LinkedEntityListSection;
