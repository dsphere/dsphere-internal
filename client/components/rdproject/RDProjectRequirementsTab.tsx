import React, { useState, useEffect } from 'react';
import { useLanguage } from '../../contexts/useLanguage';
import { api } from '../../services/api';
import { ClipboardList, Loader2 } from 'lucide-react';
import { formatDateForDisplay } from '../../utils/dateDisplay';

interface RDProjectRequirementsTabProps {
    projectId: string;
    productLineId?: string | null;
}

interface RequirementRow {
    id: string;
    title: string;
    priority: string;
    status: string;
    productManagerName?: string | null;
    expectedDeliveryDate?: string | null;
}

const RDProjectRequirementsTab: React.FC<RDProjectRequirementsTabProps> = ({ projectId, productLineId }) => {
    const { t } = useLanguage();
    const [requirements, setRequirements] = useState<RequirementRow[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        let mounted = true;
        (async () => {
            if (!productLineId) {
                setRequirements([]);
                setLoading(false);
                return;
            }
            try {
                const data = await api.getRDProjectRequirements(projectId);
                if (!mounted) return;
                setRequirements(Array.isArray(data) ? data : []);
            } catch (error) {
                console.error('Failed to load project requirements:', error);
                if (mounted) setRequirements([]);
            } finally {
                if (mounted) setLoading(false);
            }
        })();
        return () => { mounted = false; };
    }, [projectId, productLineId]);

    const getPriorityBadgeClass = (priority: string) => {
        const p = String(priority || '').trim();
        if (p === 'Critical') return 'bg-red-50 text-red-700 border-red-100';
        if (p === 'High') return 'bg-orange-50 text-orange-700 border-orange-100';
        if (p === 'Medium') return 'bg-blue-50 text-blue-700 border-blue-100';
        if (p === 'Low') return 'bg-gray-50 text-gray-700 border-gray-100';
        return 'bg-gray-50 text-gray-700 border-gray-100';
    };

    const getStatusBadgeClass = (status: string) => {
        const s = String(status || '').trim();
        if (s === 'Completed') return 'bg-green-100 text-green-700 border-green-200';
        if (s === 'Cancelled') return 'bg-gray-100 text-gray-600 border-gray-200';
        if (s === 'In Progress') return 'bg-blue-100 text-blue-700 border-blue-200';
        if (s === 'Pending') return 'bg-amber-100 text-amber-700 border-amber-200';
        return 'bg-gray-100 text-gray-700 border-gray-200';
    };

    if (loading) {
        return (
            <div className="p-6 flex items-center justify-center min-h-[200px]">
                <div className="flex items-center gap-2 text-sm text-gray-600">
                    <Loader2 size={18} className="animate-spin" />
                    {t('common.loadingGeneric')}
                </div>
            </div>
        );
    }

    if (!productLineId) {
        return (
            <div className="p-6 flex flex-col items-center justify-center min-h-[200px] text-center">
                <ClipboardList size={40} className="text-gray-300 mb-3" />
                <p className="text-sm text-gray-600">{t('rdproject.requirements.noProductLine')}</p>
            </div>
        );
    }

    if (requirements.length === 0) {
        return (
            <div className="p-6 flex flex-col items-center justify-center min-h-[200px] text-center">
                <ClipboardList size={40} className="text-gray-300 mb-3" />
                <p className="text-sm text-gray-600">{t('rdproject.requirements.empty')}</p>
            </div>
        );
    }

    return (
        <div className="p-6">
            <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="min-w-full text-sm">
                        <thead className="bg-gray-50 text-gray-700 border-b border-gray-200">
                            <tr>
                                <th className="px-6 py-4 text-left font-semibold">{t('rdtask.page.table.title')}</th>
                                <th className="px-6 py-4 w-28 text-left font-semibold">{t('rdtask.page.table.priority')}</th>
                                <th className="px-6 py-4 w-32 text-left font-semibold">{t('rdtask.page.table.status')}</th>
                                <th className="px-6 py-4 w-40 text-left font-semibold">{t('requirement.table.manager') || 'Product Manager'}</th>
                                <th className="px-6 py-4 w-36 text-left font-semibold">{t('rdtask.page.table.dueDate')}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {requirements.map((req) => (
                                <tr key={req.id} className="hover:bg-gray-50/50 transition-colors">
                                    <td className="px-6 py-4 font-medium text-gray-900">{req.title || '-'}</td>
                                    <td className="px-6 py-4">
                                        <span className={`inline-flex px-2 py-0.5 rounded text-xs font-medium border ${getPriorityBadgeClass(req.priority)}`}>
                                            {req.priority || '-'}
                                        </span>
                                    </td>
                                    <td className="px-6 py-4">
                                        <span className={`inline-flex px-2 py-0.5 rounded text-xs font-medium border ${getStatusBadgeClass(req.status)}`}>
                                            {req.status || '-'}
                                        </span>
                                    </td>
                                    <td className="px-6 py-4 text-gray-700">{req.productManagerName || '-'}</td>
                                    <td className="px-6 py-4 text-gray-700">
                                        {req.expectedDeliveryDate ? formatDateForDisplay(req.expectedDeliveryDate) : '-'}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
};

export default RDProjectRequirementsTab;
