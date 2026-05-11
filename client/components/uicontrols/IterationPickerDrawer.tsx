import React, { useEffect, useMemo, useState } from 'react';
import { History, Search } from 'lucide-react';
import { ProductIteration } from '../../types';
import { useLanguage } from '../../contexts/useLanguage';
import StandardDrawer from './StandardDrawer';

interface IterationPickerDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    catalogProductLines?: Array<{ id: string; name: string }>;
    iterations: ProductIteration[];
    selectedIterationIds: string[];
    onApply: (selectedIds: string[]) => void;
    title?: string;
}

const IterationPickerDrawer: React.FC<IterationPickerDrawerProps> = ({
    isOpen,
    onClose,
    catalogProductLines = [],
    iterations,
    selectedIterationIds,
    onApply,
    title = 'Iteration Picker'
}) => {
    const { t: rawT } = useLanguage();
    const t = (key: string, fallback?: string) => {
        const value = rawT(key);
        if (value && value !== key) return value;
        return fallback || key;
    };

    const [productLineId, setProductLineId] = useState<string>('all');
    const [search, setSearch] = useState('');
    const [localSelectedIds, setLocalSelectedIds] = useState<string[]>([]);
    const [baselineSelectedIds, setBaselineSelectedIds] = useState<string[]>([]);

    useEffect(() => {
        if (!isOpen) return;
        setProductLineId('all');
        setSearch('');
        setLocalSelectedIds(selectedIterationIds);
        setBaselineSelectedIds(selectedIterationIds);
    }, [isOpen, selectedIterationIds]);

    const filteredIterations = useMemo(() => {
        const keyword = search.trim().toLowerCase();
        return (iterations || []).filter((iteration) => {
            if (productLineId !== 'all') {
                const lineIds = Array.isArray(iteration.productLineIds) ? iteration.productLineIds.map((id) => String(id)) : [];
                if (!lineIds.includes(String(productLineId))) return false;
            }
            if (!keyword) return true;
            return (
                String(iteration.name || '').toLowerCase().includes(keyword) ||
                String(iteration.id || '').toLowerCase().includes(keyword) ||
                String(iteration.projectId || '').toLowerCase().includes(keyword)
            );
        });
    }, [iterations, productLineId, search]);

    const pendingAddCount = useMemo(() => {
        const baseline = new Set(baselineSelectedIds);
        return localSelectedIds.filter((id) => !baseline.has(id)).length;
    }, [localSelectedIds, baselineSelectedIds]);

    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={onClose}
            title={title}
            subtitle={`${t('requirement.iterations.alreadyLinked', 'Already linked')}: ${baselineSelectedIds.length} | ${t('requirement.iterations.pendingAdd', 'Pending add')}: ${pendingAddCount}`}
            widthClass="WideDrawerWidth"
            headerIcon={<History size={20} />}
            footerRightActions={[
                {
                    id: 'cancel',
                    label: t('common.cancel', 'Cancel'),
                    onClick: onClose,
                    variant: 'secondary',
                },
                {
                    id: 'apply',
                    label: t('common.apply', 'Apply'),
                    onClick: () => onApply(localSelectedIds),
                    variant: 'primary',
                },
            ]}
        >
            <div className="-mx-6 -mt-6 flex flex-col min-h-0">
                <div className="px-6 py-3 bg-white border-b border-gray-200 shrink-0">
                    <div className="relative w-full md:w-80">
                        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                        <input
                            type="text"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder={t('requirement.iterations.searchPlaceholder', 'Search by iteration, project, or ID')}
                            className="w-full pl-9 pr-3 py-2 border border-gray-200 bg-white rounded-lg text-sm text-gray-800 placeholder:text-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none"
                        />
                    </div>
                </div>
                <div className="flex flex-1 min-h-0 bg-gray-50/50">
                    <aside className="w-64 border-r border-gray-200 bg-gray-50 shrink-0 overflow-y-auto">
                        <div className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider border-b border-gray-200">
                            {t('requirement.iterations.catalog', 'Catalog')}
                        </div>
                        <div className="p-2 space-y-1">
                            <button
                                onClick={() => setProductLineId('all')}
                                className={`w-full text-left px-3 py-2 rounded text-sm flex items-center justify-between ${productLineId === 'all' ? 'bg-blue-100 text-blue-700' : 'text-gray-700 hover:bg-gray-100'}`}
                            >
                                <span>{t('requirement.iterations.allProductLines', 'All Product Lines')}</span>
                                <span className="text-xs">{iterations.length}</span>
                            </button>
                            {catalogProductLines.map((line) => {
                                const count = iterations.filter((iteration) => {
                                    const lineIds = Array.isArray(iteration.productLineIds) ? iteration.productLineIds.map((id) => String(id)) : [];
                                    return lineIds.includes(String(line.id));
                                }).length;
                                return (
                                    <button
                                        key={line.id}
                                        onClick={() => setProductLineId(line.id)}
                                        className={`w-full text-left px-3 py-2 rounded text-sm flex items-center justify-between ${productLineId === line.id ? 'bg-blue-100 text-blue-700' : 'text-gray-700 hover:bg-gray-100'}`}
                                    >
                                        <span className="truncate pr-2">{line.name}</span>
                                        <span className="text-xs">{count}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </aside>
                    <section className="flex-1 min-w-0 overflow-auto bg-white">
                        <table className="w-full text-left border-collapse table-fixed">
                            <thead>
                                <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider border-b border-gray-200">
                                    <th className="px-6 py-4 font-medium">{t('requirement.iterations.link', 'Link')}</th>
                                    <th className="px-6 py-4 font-medium w-[40%]">{t('requirement.iterations.name', 'Iteration')}</th>
                                    <th className="px-6 py-4 font-medium">{t('requirement.iterations.status', 'Status')}</th>
                                    <th className="px-6 py-4 font-medium">{t('requirement.iterations.priority', 'Priority')}</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                                {filteredIterations.map((iteration) => {
                                    const checked = localSelectedIds.includes(iteration.id);
                                    return (
                                        <tr key={iteration.id} className="hover:bg-blue-50/30">
                                            <td className="px-6 py-4 text-sm text-gray-700">
                                                <input
                                                    type="checkbox"
                                                    checked={checked}
                                                    onChange={() => {
                                                        setLocalSelectedIds((prev) =>
                                                            checked ? prev.filter((id) => id !== iteration.id) : [...prev, iteration.id]
                                                        );
                                                    }}
                                                    className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                                                />
                                            </td>
                                            <td className="px-6 py-4 text-sm text-gray-700 w-[40%]">
                                                <div className="font-medium text-gray-800 truncate max-w-[260px]" title={iteration.name}>
                                                    {iteration.name}
                                                </div>
                                                <div className="text-xs text-gray-500">{iteration.id}</div>
                                            </td>
                                            <td className="px-6 py-4 text-sm text-gray-700">
                                                {iteration.status ? (() => {
                                                    const s = iteration.status === 'Pending' ? 'NotStarted' : iteration.status === 'In Progress' ? 'InProgress' : iteration.status === 'Cancelled' ? 'Closed' : iteration.status;
                                                    return t(`iteration.status.${s.charAt(0).toLowerCase() + s.slice(1)}`);
                                                })() : t('common.na')}
                                            </td>
                                            <td className="px-6 py-4 text-sm text-gray-700">{iteration.priority || '-'}</td>
                                        </tr>
                                    );
                                })}
                                {filteredIterations.length === 0 && (
                                    <tr>
                                        <td colSpan={4} className="px-6 py-14 text-center text-sm text-gray-400">
                                            {t('requirement.iterations.emptyPicker', 'No iterations found.')}
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </section>
                </div>
            </div>
        </StandardDrawer>
    );
};

export default IterationPickerDrawer;
