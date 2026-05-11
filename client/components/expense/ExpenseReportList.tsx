import React, { useState, useEffect } from 'react';
import { ExpenseReport } from '../../types';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { useAuth } from '../../contexts/useAuth';
import { Search, FileText, Loader2, Calendar, CheckCircle2, Clock, XCircle, AlertCircle, FileStack, Download } from 'lucide-react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';

import ExpenseReportDrawer from './ExpenseReportDrawer';
import CardListFooterPager from '../uicontrols/CardListFooterPager';
import { getPrivateAvatarProxyUrl } from '../../utils/avatar';

interface ExpenseReportListProps {
    hideInternalTabs?: boolean;
    embedded?: boolean;
    forcedTab?: 'my' | 'approval';
}

const ExpenseReportList: React.FC<ExpenseReportListProps> = ({ hideInternalTabs = false, embedded = false, forcedTab }) => {
    const { t, language } = useLanguage();
    const { showNotification } = useNotification();
    const { user } = useAuth();
    const navigate = useNavigate();
    const { id: reportId } = useParams();
    const [searchParams, setSearchParams] = useSearchParams();
    
    const [reports, setReports] = useState<ExpenseReport[]>([]);
    const [loading, setLoading] = useState(true);
    const [selectedReport, setSelectedReport] = useState<ExpenseReport | null>(null);
    const [totalReports, setTotalReports] = useState(0);
    const [tabCounts, setTabCounts] = useState({ my: 0, approval: 0 });
    const [searchInput, setSearchInput] = useState(searchParams.get('q') || '');
    const [downloadingReportId, setDownloadingReportId] = useState<string | null>(null);

    const activeTab = forcedTab || searchParams.get('tab') || 'my';
    const searchTerm = searchParams.get('q') || '';
    const page = Math.max(parseInt(searchParams.get('page') || '1', 10) || 1, 1);
    const [pageSize, setPageSize] = useState(20);
    const currentQuery = searchParams.toString();
    const currentSearch = currentQuery ? `?${currentQuery}` : '';

    const setActiveTab = (tab: string) => {
        if (forcedTab) return;
        setSearchParams(prev => {
            const newParams = new URLSearchParams(prev);
            newParams.set('tab', tab);
            newParams.set('page', '1');
            return newParams;
        }, { replace: true });
    };

    useEffect(() => {
        if (!forcedTab) return;
        if (searchParams.get('tab') === forcedTab) return;
        setSearchParams(prev => {
            const next = new URLSearchParams(prev);
            next.set('tab', forcedTab);
            next.set('page', '1');
            return next;
        }, { replace: true });
    }, [forcedTab, searchParams, setSearchParams]);

    const setPage = (nextPage: number) => {
        setSearchParams(prev => {
            const newParams = new URLSearchParams(prev);
            newParams.set('page', String(Math.max(nextPage, 1)));
            return newParams;
        }, { replace: true });
    };

    useEffect(() => {
        let mounted = true;
        loadData(mounted);
        return () => { mounted = false; };
    }, [page, pageSize, searchTerm, activeTab]);

    useEffect(() => {
        setSearchInput(searchTerm);
    }, [searchTerm]);

    useEffect(() => {
        const timer = setTimeout(() => {
            setSearchParams(prev => {
                const newParams = new URLSearchParams(prev);
                if (searchInput.trim()) newParams.set('q', searchInput.trim());
                else newParams.delete('q');
                newParams.set('page', '1');
                return newParams;
            }, { replace: true });
        }, 250);
        return () => clearTimeout(timer);
    }, [searchInput, setSearchParams]);

    const effectiveReportId = embedded ? (searchParams.get('reportId') || '') : (reportId || '');
    const initialEditMode = embedded ? searchParams.get('edit') === '1' : false;

    useEffect(() => {
        if (effectiveReportId && reports.length > 0) {
            const report = reports.find(r => String(r.id) === String(effectiveReportId));
            if (report) {
                setSelectedReport(report);
            }
        } else {
            setSelectedReport(null);
        }
    }, [effectiveReportId, reports]);

    const loadData = async (mounted: boolean) => {
        try {
            if (mounted) setLoading(true);
            const result = await api.getExpenseReports({
                page,
                limit: pageSize,
                search: searchTerm || undefined,
                tab: activeTab
            });
            if (mounted) {
                setReports(result.data);
                setTotalReports(result.pagination.total);
                setTabCounts(result.counts || { my: 0, approval: 0 });
            }
        } catch (err) {
            console.error('Failed to load expense repors', err);
            if (mounted) showNotification(t('expense.notification.loadReportsFailed'), 'error');
        } finally {
            if (mounted) setLoading(false);
        }
    };

    const getStatusBadge = (status: string) => {
        const statusLabel = t(`expense.status.${status}` as any) || status;
        switch (status) {
            case 'Approved':
            case 'Paid':
                return <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700"><CheckCircle2 size={12} /> {statusLabel}</span>;
            case 'Rejected':
                return <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-700"><XCircle size={12} /> {statusLabel}</span>;
            case 'Submitted':
                return <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-700"><AlertCircle size={12} /> {statusLabel}</span>;
            case 'Draft':
                return <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-700"><FileText size={12} /> {statusLabel}</span>;
            default:
                return <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-700"><Clock size={12} /> {statusLabel}</span>;
        }
    };

    const getCurrencySymbol = (currency?: string) => {
        const code = String(currency || 'CNY').toUpperCase();
        if (code === 'CNY') return '¥';
        if (code === 'USD') return '$';
        if (code === 'EUR') return '€';
        return `${code} `;
    };

    const filteredReports = reports;
    const showApprovalTab = ['Admin', 'Accountant', 'Manager'].includes(user?.role || '') || tabCounts.approval > 0;
    const tabs: { id: string; label: string; count: number; countColor?: string }[] = [
        { id: 'my', label: t('expense.reports.tabs.myReports'), count: tabCounts.my }
    ];

    const handleEditReport = (report: ExpenseReport) => {
        setSelectedReport(report);
        if (embedded) {
            setSearchParams(prev => {
                const next = new URLSearchParams(prev);
                next.set('reportId', String(report.id));
                next.delete('edit');
                return next;
            }, { replace: true });
            return;
        }
        navigate(`/expense/reports/${report.id}${currentSearch}`);
    };

    const handleCloseDrawer = () => {
        if (embedded) {
            setSearchParams(prev => {
                const next = new URLSearchParams(prev);
                next.delete('reportId');
                next.delete('edit');
                return next;
            }, { replace: true });
            return;
        }
        navigate(`/expense/reports${currentSearch}`);
    };

    const handleDownloadReportPdf = async (e: React.MouseEvent, reportId: string) => {
        e.stopPropagation();
        setDownloadingReportId(reportId);
        try {
            await api.downloadExpenseReportPdf(reportId, 'zh');
            showNotification(t('expense.notification.downloadSuccess') || '下载成功', 'success');
        } catch (error) {
            console.error('Failed to download expense report PDF', error);
            showNotification(t('expense.notification.downloadFailed') || '下载失败', 'error');
        } finally {
            setDownloadingReportId(null);
        }
    };

    if (showApprovalTab) {
        tabs.push({ id: 'approval', label: t('expense.reports.tabs.approvalRequests'), count: tabCounts.approval, countColor: 'bg-orange-500' });
    }

    return (
        <div className={`${embedded ? 'flex flex-col relative' : 'bg-white rounded-xl shadow-md overflow-hidden flex flex-col relative animate-fade-in'}`}>
            {!embedded && (
                <div className="p-5 border-b border-gray-100 bg-gradient-to-r from-indigo-50 to-blue-50">
                    <div className="flex flex-col md:flex-row gap-4 justify-between items-start md:items-center">
                        <div>
                            <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2">
                                <FileStack className="text-indigo-600" size={24} />
                                {t('expense.reports.title')}
                            </h2>
                            <p className="text-sm text-gray-600 mt-1">
                                {t('expense.reports.subtitle') || 'Manage your reports and approval queue in one place'}
                            </p>
                        </div>
                        <div className="relative w-full md:w-72">
                            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" size={18} />
                            <input
                                type="text"
                                placeholder={t('expense.reports.search')}
                                className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                                value={searchInput}
                                onChange={(e) => setSearchInput(e.target.value)}
                            />
                        </div>
                    </div>
                </div>
            )}

            {/* Inline Tabs */}
            {!hideInternalTabs && tabs.length > 1 && (
                <div className="border-b border-gray-200 bg-white px-5">
                    <div className="flex gap-6">
                        {tabs.map((tab) => {
                            const isActive = activeTab === tab.id;
                            return (
                                <button
                                    key={tab.id}
                                    onClick={() => setActiveTab(tab.id)}
                                    className={`py-3 px-1 border-b-2 font-medium text-sm transition-colors whitespace-nowrap flex items-center gap-2 ${isActive
                                        ? 'border-indigo-600 text-indigo-600'
                                        : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                                        }`}
                                >
                                    <span>{tab.label}</span>
                                    <span className={`px-1.5 py-0.5 text-xs rounded-full ${isActive ? 'bg-indigo-100 text-indigo-700' : 'bg-gray-100 text-gray-600'}`}>
                                        {tab.count}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* Table */}
            <div className="overflow-x-auto flex-1">
                <table className="w-full text-left border-collapse">
                    <thead>
                        <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10">
                            <th className="px-6 py-4 font-medium">{t('expense.reports.table.date')}</th>
                            <th className="px-6 py-4 font-medium">{t('expense.reports.table.title')}</th>
                            <th className="px-6 py-4 font-medium">{t('expense.reports.table.createdBy')}</th>
                            <th className="px-6 py-4 font-medium">{t('expense.reports.table.status')}</th>
                            <th className="px-6 py-4 font-medium text-right">{t('expense.reports.table.totalAmount')}</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                        {filteredReports.map(report => (
                            <tr
                                key={report.id}
                                className="hover:bg-blue-50/20 transition-colors cursor-pointer group"
                                onClick={() => handleEditReport(report)}
                            >
                                <td className="px-6 py-4">
                                    <div className="flex items-center gap-2 text-gray-700">
                                        <Calendar size={16} className="text-gray-400" />
                                        {new Date(report.createdAt).toLocaleDateString()}
                                    </div>
                                </td>
                                <td className="px-6 py-4">
                                    <div className="font-medium text-gray-800">{report.title}</div>
                                    {report.description && (
                                        <div className="text-xs text-gray-500 mt-1 max-w-xs truncate">{report.description}</div>
                                    )}
                                </td>
                                <td className="px-6 py-4">
                                    <div className="flex items-center gap-2 text-gray-700">
                                        {(() => {
                                            const rUrl = getPrivateAvatarProxyUrl(report.userAvatarUrl);
                                            const rName = report.userName || '?';
                                            const rInitials = rName.slice(0, 2).toUpperCase();
                                            return rUrl && rUrl.length > 10 ? (
                                                <img src={rUrl} alt={report.userName || 'User'} className="w-6 h-6 rounded-full object-cover border border-gray-100" />
                                            ) : (
                                                <div className="w-6 h-6 rounded-full bg-gray-100 text-gray-600 flex items-center justify-center text-[10px] font-semibold border border-gray-200">
                                                    {rInitials}
                                                </div>
                                            );
                                        })()}
                                        {report.userName || 'Unknown'}
                                    </div>
                                </td>
                                <td className="px-6 py-4">
                                    <div className="flex flex-col items-start">
                                        {getStatusBadge(report.status)}
                                    </div>
                                </td>
                                <td className="px-6 py-4 text-right font-mono font-bold text-gray-800 relative">
                                    <span className="group-hover:opacity-0 transition-opacity">
                                        {`${getCurrencySymbol(report.currency)}${Number(report.totalAmount || 0).toLocaleString(language === 'zh' ? 'zh-CN' : 'en-US', {
                                            minimumFractionDigits: 2,
                                            maximumFractionDigits: 2
                                        })}`}
                                    </span>
                                    <div className="absolute inset-y-0 right-6 flex items-center justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                        <button
                                            onClick={(e) => handleDownloadReportPdf(e, String(report.id))}
                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border rounded transition-colors shadow-sm text-gray-700 bg-gray-100 border-gray-200 hover:bg-gray-200"
                                            disabled={downloadingReportId === String(report.id)}
                                        >
                                            {downloadingReportId === String(report.id) ? (
                                                <Loader2 size={14} className="animate-spin text-blue-600" />
                                            ) : (
                                                <Download size={14} />
                                            )}
                                            PDF
                                        </button>
                                    </div>
                                </td>
                            </tr>
                        ))}
                        {!loading && filteredReports.length === 0 && (
                            <tr>
                                <td colSpan={5} className="px-6 py-12 text-center text-gray-500">
                                    {t('expense.reports.noReports')}
                                </td>
                            </tr>
                        )}
                        {loading && (
                            <tr>
                                <td colSpan={5} className="px-6 py-12 text-center text-gray-500">
                                    <div className="flex justify-center items-center gap-2">
                                        <Loader2 className="animate-spin text-blue-600" size={20} />
                                        {t('expense.reports.loading')}
                                    </div>
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>

            <ExpenseReportDrawer
                report={selectedReport}
                isOpen={!!selectedReport}
                onClose={handleCloseDrawer}
                onActionComplete={() => loadData(true)}
                initialEditMode={initialEditMode}
            />

            <CardListFooterPager
                className="px-5 py-3 border-t border-gray-100 flex items-center justify-between bg-white text-sm text-gray-600"
                totalItems={totalReports}
                currentPage={page}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={(size) => {
                    setPageSize(size);
                    setSearchParams((prev) => {
                        const p = new URLSearchParams(prev);
                        p.set('page', '1');
                        return p;
                    }, { replace: true });
                }}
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

export default ExpenseReportList;
