import React from 'react';
import { QAInventory } from '../../../types';
import MemberAvatarName from '../shared/MemberAvatarName';

interface InventoryOverviewTabProps {
    t: (key: string) => string;
    form: Partial<QAInventory>;
    lifecycleMetrics: {
        linkedCount: number;
        executedCount: number;
        passCount: number;
        failCount: number;
        blockedCount: number;
        passRate: number;
    };
    getBadgeClass: (value?: string | null) => string;
    ownerAvatarUrl?: string;
}

const InventoryOverviewTab: React.FC<InventoryOverviewTabProps> = ({
    t,
    form,
    lifecycleMetrics,
    getBadgeClass,
    ownerAvatarUrl
}) => (
    <div className="p-5 h-full overflow-auto">
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 mb-5">
            <div className="border border-gray-200 rounded-lg p-3 bg-gray-50">
                <div className="text-xs text-gray-500">{t('qa.inventory.metrics.linkedCases')}</div>
                <div className="text-xl font-semibold text-gray-900 mt-1">{lifecycleMetrics.linkedCount}</div>
            </div>
            <div className="border border-gray-200 rounded-lg p-3 bg-gray-50">
                <div className="text-xs text-gray-500">{t('qa.inventory.metrics.executed')}</div>
                <div className="text-xl font-semibold text-gray-900 mt-1">{lifecycleMetrics.executedCount}</div>
            </div>
            <div className="border border-gray-200 rounded-lg p-3 bg-green-50 border-green-100">
                <div className="text-xs text-green-700">{t('qa.inventory.metrics.passRate')}</div>
                <div className="text-xl font-semibold text-green-800 mt-1">{lifecycleMetrics.passRate}%</div>
            </div>
            <div className="border border-gray-200 rounded-lg p-3 bg-emerald-50 border-emerald-100">
                <div className="text-xs text-emerald-700">{t('qa.inventory.metrics.passed')}</div>
                <div className="text-xl font-semibold text-emerald-800 mt-1">{lifecycleMetrics.passCount}</div>
            </div>
            <div className="border border-gray-200 rounded-lg p-3 bg-red-50 border-red-100">
                <div className="text-xs text-red-700">{t('qa.inventory.metrics.failed')}</div>
                <div className="text-xl font-semibold text-red-800 mt-1">{lifecycleMetrics.failCount}</div>
            </div>
            <div className="border border-gray-200 rounded-lg p-3 bg-amber-50 border-amber-100">
                <div className="text-xs text-amber-700">{t('qa.inventory.metrics.blocked')}</div>
                <div className="text-xl font-semibold text-amber-800 mt-1">{lifecycleMetrics.blockedCount}</div>
            </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="text-sm text-gray-600"><span className="font-medium text-gray-800">{t('qa.inventory.table.productLine')}:</span> {form.productLineName || '-'}</div>
            <div className="text-sm text-gray-600 flex items-center gap-2">
                <span className="font-medium text-gray-800">{t('qa.inventory.table.owner')}:</span>
                <MemberAvatarName
                    name={form.assignedToName}
                    avatarUrl={ownerAvatarUrl}
                    size="xs"
                    textClassName="text-gray-600 text-sm"
                />
            </div>
            <div className="text-sm text-gray-600"><span className="font-medium text-gray-800">{t('qa.inventory.table.startDate')}:</span> {form.startDate || '-'}</div>
            <div className="text-sm text-gray-600"><span className="font-medium text-gray-800">{t('qa.inventory.table.endDate')}:</span> {form.endDate || '-'}</div>
            <div className="text-sm text-gray-600"><span className="font-medium text-gray-800">{t('qa.inventory.table.iteration')}:</span> {form.iteration || '-'}</div>
            <div className="text-sm text-gray-600">
                <span className="font-medium text-gray-800">{t('qa.inventory.table.status')}:</span>{' '}
                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${getBadgeClass(form.status)}`}>
                    {form.status || '-'}
                </span>
            </div>
            <div className="text-sm text-gray-600 md:col-span-2">
                <span className="font-medium text-gray-800">{t('qa.inventory.table.involvedMembers')}:</span>{' '}
                {(form.involvedMemberNames || form.involvedMembers || []).length > 0
                    ? (form.involvedMemberNames || form.involvedMembers || []).join(', ')
                    : '-'}
            </div>
        </div>
    </div>
);

export default InventoryOverviewTab;
