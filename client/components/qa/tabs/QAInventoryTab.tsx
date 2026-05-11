import React, { useEffect, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import CardListFooterPager from '../../uicontrols/CardListFooterPager';
import { QAInventory } from '../../../types';

interface QAInventoryTabProps {
    inventories: QAInventory[];
    invSearchCommitted: string;
    onCommitInvSearch: (query: string) => void;
    pagination: { page: number; limit: number; total: number; totalPages: number };
    onPageChange: (page: number) => void;
    onPageSizeChange: (limit: number) => void;
    openCreateInventoryDrawer: () => void;
    t: (key: string) => string;
    navigate: (to: string) => void;
    formatDate: (value?: string | null) => string;
    getInventoryIteration: (inventory: QAInventory) => string;
    getStatusBadgeClass: (status?: string | null) => string;
    renderOwner: (item: { assignedTo?: string | null; assignedToName?: string | null; createdByName?: string | null }) => React.ReactNode;
}

const QAInventoryTab: React.FC<QAInventoryTabProps> = ({
    inventories,
    invSearchCommitted,
    onCommitInvSearch,
    pagination,
    onPageChange,
    onPageSizeChange,
    openCreateInventoryDrawer,
    t,
    navigate,
    formatDate,
    getInventoryIteration,
    getStatusBadgeClass,
    renderOwner
}) => {
    const [localSearch, setLocalSearch] = useState(invSearchCommitted);

    useEffect(() => {
        setLocalSearch(invSearchCommitted);
    }, [invSearchCommitted]);

    useEffect(() => {
        const handle = window.setTimeout(() => {
            if (localSearch.trim() === invSearchCommitted.trim()) return;
            onCommitInvSearch(localSearch.trim());
        }, 400);
        return () => window.clearTimeout(handle);
    }, [localSearch, invSearchCommitted, onCommitInvSearch]);

    return (
        <div className="bg-white rounded-xl shadow-md overflow-hidden flex flex-col animate-fade-in">
            <div className="p-5 border-b border-gray-100 bg-gradient-to-r from-indigo-50 to-blue-50">
                <div className="flex flex-col md:flex-row gap-4 justify-between items-start md:items-center">
                    <div>
                        <h2 className="text-xl font-bold text-gray-800">{t('qa.tab.testInventory')}</h2>
                        <p className="text-sm text-gray-600 mt-1">{t('qa.page.subtitle')}</p>
                    </div>
                    <div className="flex items-center gap-3 w-full md:w-auto">
                        <div className="relative w-full md:w-80">
                            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" size={18} />
                            <input
                                type="text"
                                value={localSearch}
                                onChange={(e) => setLocalSearch(e.target.value)}
                                placeholder={t('qa.inventory.searchPlaceholder') || 'Search by name, iteration, or owner...'}
                                className="w-full pl-10 pr-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                            />
                        </div>
                        <button
                            type="button"
                            onClick={openCreateInventoryDrawer}
                            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors font-medium whitespace-nowrap"
                        >
                            <Plus size={18} />
                            {t('qa.inventory.create')}
                        </button>
                    </div>
                </div>
            </div>
            <div className="overflow-x-auto flex-1">
                <table className="w-full text-left border-collapse">
                    <thead>
                        <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10 border-b border-gray-200">
                            <th className="px-6 py-4 font-medium">{t('qa.inventory.table.name')}</th>
                            <th className="px-6 py-4 font-medium">{t('qa.inventory.table.iteration')}</th>
                            <th className="px-6 py-4 font-medium">{t('qa.inventory.table.owner')}</th>
                            <th className="px-6 py-4 font-medium">{t('qa.inventory.table.caseCount')}</th>
                            <th className="px-6 py-4 font-medium">{t('qa.inventory.table.startDate') || 'Start Date'}</th>
                            <th className="px-6 py-4 font-medium">{t('qa.inventory.table.endDate') || 'End Date'}</th>
                            <th className="px-6 py-4 font-medium">{t('qa.inventory.table.status')}</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                        {inventories.length === 0 ? (
                            <tr>
                                <td colSpan={7} className="px-6 py-12 text-center text-gray-500">{t('qa.inventory.empty')}</td>
                            </tr>
                        ) : inventories.map((item) => (
                            <tr
                                key={item.id}
                                onClick={() => navigate(`/qa/inventory/${item.id}`)}
                                className="group hover:bg-gray-50 cursor-pointer transition-colors"
                            >
                                <td className="px-6 py-4 text-sm text-gray-900 min-w-[200px]">
                                    <div className="font-medium">{item.title || '-'}</div>
                                </td>
                                <td className="px-6 py-4 text-sm text-gray-700">{getInventoryIteration(item) || '-'}</td>
                                <td className="px-6 py-4 min-w-[150px]">{renderOwner(item)}</td>
                                <td className="px-6 py-4 text-sm text-gray-700 whitespace-nowrap">
                                    {Array.isArray(item.linkedTestCaseIds) ? item.linkedTestCaseIds.length : 0}
                                </td>
                                <td className="px-6 py-4 text-sm text-gray-700 whitespace-nowrap">{formatDate(item.startDate)}</td>
                                <td className="px-6 py-4 text-sm text-gray-700 whitespace-nowrap">{formatDate(item.endDate)}</td>
                                <td className="px-6 py-4 text-sm whitespace-nowrap">
                                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${getStatusBadgeClass(item.status)}`}>
                                        {item.status || '-'}
                                    </span>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            <CardListFooterPager
                className="px-6 py-4 border-t border-gray-100 bg-gray-50 text-xs text-gray-500 flex flex-wrap justify-between items-center gap-4"
                totalItems={pagination.total}
                currentPage={pagination.page}
                pageSize={pagination.limit || 20}
                leftSummary={
                    <span className="flex flex-wrap items-center gap-4">
                        <span>{t('qa.environment.showing').replace('{count}', String(inventories.length))}</span>
                        <span>{t('qa.environment.total').replace('{count}', String(pagination.total))}</span>
                    </span>
                }
                onPageChange={onPageChange}
                onPageSizeChange={onPageSizeChange}
                labels={{
                    showing: t('common.showing'),
                    to: t('common.to'),
                    of: t('common.of'),
                    results: t('common.results'),
                    page: t('common.page'),
                    go: t('customerList.pagination.go'),
                }}
            />
        </div>
    );
};

export default QAInventoryTab;
