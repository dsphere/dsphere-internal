import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../contexts/useAuth';
import { useLanguage } from '../../contexts/useLanguage';
import ExpenseReportList from './ExpenseReportList';

const ExpenseClaimList: React.FC = () => {
    const { t } = useLanguage();
    const { user } = useAuth();
    const [searchParams, setSearchParams] = useSearchParams();

    const userRoles = [
        ...(Array.isArray(user?.roles) ? user.roles : []),
        ...(user?.role ? [user.role] : [])
    ].map((role) => String(role || '').trim().toLowerCase()).filter(Boolean);
    const showApprovalTab = userRoles.some((role) => ['admin', 'accountant', 'manager'].includes(role));

    const currentView = searchParams.get('claimView') || 'myReports';
    const reportView = currentView === 'approvalRequests' && showApprovalTab ? 'approvalRequests' : 'myReports';
    const embeddedReportTab = reportView === 'approvalRequests' ? 'approval' : 'my';

    const tabs: Array<{ id: 'myReports' | 'approvalRequests'; label: string }> = [
        { id: 'myReports', label: t('expense.reports.tabs.myReports') }
    ];
    if (showApprovalTab) {
        tabs.push({ id: 'approvalRequests', label: t('expense.reports.tabs.approvalRequests') });
    }

    const handleViewChange = (nextView: 'myReports' | 'approvalRequests') => {
        setSearchParams(prev => {
            const next = new URLSearchParams(prev);
            next.set('claimView', nextView);
            next.set('tab', nextView === 'approvalRequests' ? 'approval' : 'my');
            next.delete('reportId');
            next.delete('edit');
            return next;
        }, { replace: true });
    };

    return (
        <div className="bg-white rounded-xl shadow-md overflow-hidden flex flex-col relative animate-fade-in">
            <div className="p-5 border-b border-gray-100 bg-gradient-to-r from-indigo-50 to-blue-50">
                <h2 className="text-xl font-bold text-gray-800">{t('expense.reports.title')}</h2>
                <p className="text-sm text-gray-600 mt-1">
                    {t('expense.reports.subtitle') || 'Manage your reports and approval queue in one place'}
                </p>
            </div>
            {tabs.length > 1 && (
                <div className="border-b border-gray-200 bg-white px-5">
                    <div className="flex gap-6">
                        {tabs.map((tab) => {
                            const isActive = reportView === tab.id;
                            return (
                                <button
                                    key={tab.id}
                                    onClick={() => handleViewChange(tab.id)}
                                    className={`py-3 px-1 border-b-2 font-medium text-sm transition-colors whitespace-nowrap ${isActive
                                        ? 'border-indigo-600 text-indigo-600'
                                        : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                                        }`}
                                >
                                    {tab.label}
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}
            <ExpenseReportList hideInternalTabs embedded forcedTab={embeddedReportTab} />
        </div>
    );
};

export default ExpenseClaimList;
