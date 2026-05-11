import { useMemo } from 'react';
import { ProductLine, QADashboard, QAInventory, RDTask } from '../../../types';

interface UseQADerivedViewParams {
    /** Legacy optional field kept for compatibility after dashboard removal from QAPage. */
    dashboard?: QADashboard;
    inventories: QAInventory[];
    projectIterationNames: string[];
    productLines: ProductLine[];
    rdTasks: RDTask[];
    t: (key: string) => string;
}

export const useQADerivedView = ({
    inventories,
    projectIterationNames,
    productLines,
    rdTasks,
    t
}: UseQADerivedViewParams) => {
    const productLineNameMap = useMemo(
        () => new Map(productLines.map((line) => [String(line.id), line.name])),
        [productLines]
    );

    const productLineMetaMap = useMemo(
        () => new Map(productLines.map((line) => [String(line.id), line])),
        [productLines]
    );

    const inventoryIterationOptions = useMemo(
        () => Array.from(new Set(
            [
                ...rdTasks.map((task) => (task.iterationName || '').trim()),
                ...inventories.map((inventory) => (inventory.iteration || '').trim()),
                ...projectIterationNames.map((name) => String(name || '').trim())
            ]
                .filter(Boolean)
        )).sort((a, b) => a.localeCompare(b)),
        [rdTasks, inventories, projectIterationNames]
    );

    const stripHtml = (value?: string) => {
        if (!value) return '';
        return value
            .replace(/<[^>]*>/g, ' ')
            .replace(/&nbsp;/gi, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    };

    const getStatusBadgeClass = (status?: string | null) => {
        const normalized = String(status || '').toLowerCase();
        if (normalized.includes('pass')) return 'bg-emerald-50 text-emerald-700 border-emerald-200';
        if (normalized.includes('fail')) return 'bg-red-50 text-red-700 border-red-200';
        if (normalized.includes('block')) return 'bg-amber-50 text-amber-700 border-amber-200';
        if (normalized.includes('testing')) return 'bg-blue-50 text-blue-700 border-blue-200';
        if (normalized.includes('ready')) return 'bg-indigo-50 text-indigo-700 border-indigo-200';
        if (normalized.includes('draft')) return 'bg-gray-100 text-gray-700 border-gray-200';
        if (normalized.includes('archived')) return 'bg-slate-100 text-slate-700 border-slate-200';
        return 'bg-gray-100 text-gray-700 border-gray-200';
    };

    const getLinkedTasks = (inventory: QAInventory): RDTask[] =>
        (inventory.linkedRdTaskIds || [])
            .map((id) => rdTasks.find((task) => String(task.id) === String(id)))
            .filter(Boolean) as RDTask[];

    const getInventoryIteration = (inventory: QAInventory) => {
        const directIteration = (inventory.iteration || '').trim();
        if (directIteration) return directIteration;
        const iterations = Array.from(
            new Set(
                getLinkedTasks(inventory)
                    .map((task) => (task.iterationName || '').trim())
                    .filter(Boolean)
            )
        );
        return iterations.length > 0 ? iterations.join(', ') : t('qa.inventory.unassigned');
    };

    const formatDate = (value?: string | null) => {
        if (!value) return '-';
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return '-';
        return date.toLocaleDateString();
    };

    return {
        productLineNameMap,
        productLineMetaMap,
        inventoryIterationOptions,
        stripHtml,
        getStatusBadgeClass,
        getInventoryIteration,
        formatDate
    };
};
