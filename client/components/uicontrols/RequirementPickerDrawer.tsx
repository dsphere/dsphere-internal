import React, { useEffect, useMemo, useState } from 'react';
import { ClipboardList, Search } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { ProductRequirement } from '../../types';
import StandardDrawer from './StandardDrawer';

interface RequirementPickerDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    productLines: Array<{ id: string; name: string }>;
    requirements: ProductRequirement[];
    selectedRequirementIds: string[];
    onApply: (selectedIds: string[]) => void;
    title?: string;
}

const RequirementPickerDrawer: React.FC<RequirementPickerDrawerProps> = ({
    isOpen,
    onClose,
    productLines,
    requirements,
    selectedRequirementIds,
    onApply,
    title = 'Requirement Picker'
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
        setLocalSelectedIds(selectedRequirementIds);
        setBaselineSelectedIds(selectedRequirementIds);
    }, [isOpen, selectedRequirementIds]);

    const requirementBelongsToLine = (requirement: ProductRequirement, lineId: string) => {
        const lineIds = Array.isArray(requirement.productLineIds)
            ? requirement.productLineIds.map((id) => String(id))
            : [];
        if (lineIds.includes(lineId)) return true;
        const dynamicLineId = (requirement as any).productLineId;
        return dynamicLineId != null && String(dynamicLineId) === lineId;
    };

    const filteredRequirements = useMemo(() => {
        const keyword = search.trim().toLowerCase();
        return (requirements || []).filter((requirement) => {
            if (productLineId !== 'all' && !requirementBelongsToLine(requirement, productLineId)) {
                return false;
            }
            if (!keyword) return true;
            return (
                String(requirement.title || '').toLowerCase().includes(keyword) ||
                String(requirement.id || '').toLowerCase().includes(keyword) ||
                String(requirement.productManagerName || '').toLowerCase().includes(keyword)
            );
        });
    }, [requirements, productLineId, search]);

    const pendingAddCount = useMemo(() => {
        const baseline = new Set(baselineSelectedIds);
        return localSelectedIds.filter((id) => !baseline.has(id)).length;
    }, [localSelectedIds, baselineSelectedIds]);

    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={onClose}
            title={title}
            subtitle={`${t('requirement.picker.alreadyLinked', 'Already linked')}: ${baselineSelectedIds.length} | ${t('requirement.picker.pendingAdd', 'Pending add')}: ${pendingAddCount}`}
            widthClass="WideDrawerWidth"
            headerIcon={<ClipboardList size={20} />}
            footerRightActions={[
                {
                    id: 'cancel',
                    label: t('common.cancel', 'Cancel'),
                    onClick: onClose,
                    variant: 'secondary',
                },
                {
                    id: 'add',
                    label: t('common.add', 'Add'),
                    onClick: () => {
                        onApply(localSelectedIds);
                        onClose();
                    },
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
                            placeholder={t('requirement.picker.searchPlaceholder', 'Search by title, manager, or ID')}
                            className="w-full pl-9 pr-3 py-2 border border-gray-200 bg-white rounded-lg text-sm text-gray-800 placeholder:text-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none"
                        />
                    </div>
                </div>
                <div className="flex flex-1 min-h-0 bg-gray-50/50">
                    <aside className="w-64 border-r border-gray-200 bg-gray-50 shrink-0 overflow-y-auto">
                        <div className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider border-b border-gray-200">
                            {t('requirement.picker.catalog', 'Product Lines')}
                        </div>
                        <div className="p-2 space-y-1">
                            <button
                                onClick={() => setProductLineId('all')}
                                className={`w-full text-left px-3 py-2 rounded text-sm flex items-center justify-between ${productLineId === 'all' ? 'bg-blue-100 text-blue-700' : 'text-gray-700 hover:bg-gray-100'}`}
                            >
                                <span>{t('requirement.picker.all', 'All Product Lines')}</span>
                                <span className="text-xs">{requirements.length}</span>
                            </button>
                            {productLines.map((line) => {
                                const count = requirements.filter((requirement) => requirementBelongsToLine(requirement, String(line.id))).length;
                                return (
                                    <button
                                        key={line.id}
                                        onClick={() => setProductLineId(String(line.id))}
                                        className={`w-full text-left px-3 py-2 rounded text-sm flex items-center justify-between ${productLineId === String(line.id) ? 'bg-blue-100 text-blue-700' : 'text-gray-700 hover:bg-gray-100'}`}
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
                                    <th className="px-6 py-4 font-medium">{t('requirement.picker.link', 'Link')}</th>
                                    <th className="px-6 py-4 font-medium w-[30%]">{t('requirement.form.title', 'Title')}</th>
                                    <th className="px-6 py-4 font-medium">{t('requirement.table.manager', 'Manager')}</th>
                                    <th className="px-6 py-4 font-medium">{t('requirement.form.status', 'Status')}</th>
                                    <th className="px-6 py-4 font-medium">{t('requirement.form.priority', 'Priority')}</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                                {filteredRequirements.map((requirement) => {
                                    const checked = localSelectedIds.includes(requirement.id);
                                    return (
                                        <tr key={requirement.id} className="hover:bg-blue-50/30">
                                            <td className="px-6 py-4 text-sm text-gray-700">
                                                <input
                                                    type="checkbox"
                                                    checked={checked}
                                                    onChange={() => {
                                                        setLocalSelectedIds((prev) =>
                                                            checked ? prev.filter((id) => id !== requirement.id) : [...prev, requirement.id]
                                                        );
                                                    }}
                                                    className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                                                />
                                            </td>
                                            <td className="px-6 py-4 text-sm text-gray-700 w-[30%]">
                                                <div className="font-medium text-gray-800 truncate max-w-[320px]" title={requirement.title}>
                                                    {requirement.title}
                                                </div>
                                                <div className="text-xs text-gray-500">{requirement.id}</div>
                                            </td>
                                            <td className="px-6 py-4 text-sm text-gray-700">{requirement.productManagerName || '-'}</td>
                                            <td className="px-6 py-4 text-sm text-gray-700">{requirement.status || '-'}</td>
                                            <td className="px-6 py-4 text-sm text-gray-700">{requirement.priority || '-'}</td>
                                        </tr>
                                    );
                                })}
                                {filteredRequirements.length === 0 && (
                                    <tr>
                                        <td colSpan={5} className="px-6 py-14 text-center text-sm text-gray-400">
                                            {t('requirement.picker.none', 'No product requirements found.')}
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

export default RequirementPickerDrawer;
