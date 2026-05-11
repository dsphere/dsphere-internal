import React from 'react';
import { QADashboard } from '../../../types';

interface QADashboardTabProps {
    dashboard: QADashboard;
    statusCounts: Record<string, number>;
    t: (key: string) => string;
}

const QADashboardTab: React.FC<QADashboardTabProps> = ({ dashboard, statusCounts, t }) => {
    return (
        <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
                    <div className="text-sm text-gray-500">{t('qa.dashboard.total')}</div>
                    <div className="text-3xl font-bold text-gray-900 mt-1">{dashboard.total}</div>
                </div>
                <div className="bg-white rounded-xl border border-amber-200 shadow-sm p-4">
                    <div className="text-sm text-gray-500">{t('qa.dashboard.inTesting') || 'In Testing'}</div>
                    <div className="text-3xl font-bold text-amber-600 mt-1">{statusCounts['In Testing'] || 0}</div>
                </div>
                <div className="bg-white rounded-xl border border-emerald-200 shadow-sm p-4">
                    <div className="text-sm text-gray-500">{t('qa.dashboard.passed') || 'Passed'}</div>
                    <div className="text-3xl font-bold text-emerald-600 mt-1">{statusCounts.Passed || 0}</div>
                </div>
                <div className="bg-white rounded-xl border border-red-200 shadow-sm p-4">
                    <div className="text-sm text-gray-500">{t('qa.dashboard.failed') || 'Failed'}</div>
                    <div className="text-3xl font-bold text-red-600 mt-1">{statusCounts.Failed || 0}</div>
                </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
                    <h3 className="text-sm font-semibold text-gray-700 mb-3">{t('qa.dashboard.lifecycle')}</h3>
                    <div className="space-y-2">
                        {(dashboard.byStatus || []).map((s) => (
                            <div key={s.status} className="flex items-center justify-between text-sm">
                                <span className="text-gray-600">{s.status}</span>
                                <span className="font-semibold text-gray-900">{s.count}</span>
                            </div>
                        ))}
                    </div>
                </div>
                <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
                    <h3 className="text-sm font-semibold text-gray-700 mb-3">{t('qa.dashboard.priority')}</h3>
                    <div className="space-y-2">
                        {(dashboard.byPriority || []).map((p) => (
                            <div key={p.priority} className="flex items-center justify-between text-sm">
                                <span className="text-gray-600">{p.priority}</span>
                                <span className="font-semibold text-gray-900">{p.count}</span>
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default QADashboardTab;
