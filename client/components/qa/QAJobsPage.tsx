import React, { useCallback, useEffect, useState } from 'react';
import { FlaskConical, Loader2, RefreshCcw, Trash2 } from 'lucide-react';
import { api } from '../../services/api';
import { QATestRun } from '../../types';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import JobDetailDrawer from './inventoryDetail/JobDetailDrawer';
import RunnerControlPanel from './RunnerControlPanel';
import StandardCardList from '../uicontrols/StandardCardList';
import CardListActionButton from '../uicontrols/CardListActionButton';
import CardListFooterPager from '../uicontrols/CardListFooterPager';

const QA_RUN_STATUSES = ['queued', 'running', 'passed', 'failed', 'timeout', 'cancelled'];

const getBadgeClass = (value?: string | null) => {
    const normalized = String(value || '').toLowerCase();
    if (normalized.includes('pass')) return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    if (normalized.includes('fail')) return 'bg-red-50 text-red-700 border-red-200';
    if (normalized.includes('cancel')) return 'bg-slate-100 text-slate-700 border-slate-200';
    if (normalized.includes('timeout')) return 'bg-amber-50 text-amber-700 border-amber-200';
    if (normalized.includes('running')) return 'bg-blue-50 text-blue-700 border-blue-200';
    if (normalized.includes('queued')) return 'bg-indigo-50 text-indigo-700 border-indigo-200';
    return 'bg-gray-100 text-gray-700 border-gray-200';
};

const formatDateTime = (value?: string | null) => (value ? new Date(value).toLocaleString() : '-');
const renderResultSummary = (summary: unknown) => {
    if (summary == null) return '-';
    if (typeof summary === 'string') return summary;
    try {
        return JSON.stringify(summary, null, 2);
    } catch {
        return String(summary);
    }
};
const getArtifactOpenUrl = (artifact: { filePath?: string | null; fileUrl?: string | null }) => {
    const filePath = String(artifact.filePath || '').trim();
    if (filePath) return `/api/oss/proxy?key=${encodeURIComponent(filePath)}`;
    return String(artifact.fileUrl || '').trim();
};

interface QAJobsPageProps {
    embedded?: boolean;
}

const QAJobsPage: React.FC<QAJobsPageProps> = ({ embedded = false }) => {
    const { t } = useLanguage();
    const { showNotification, showApiError } = useNotification();
    const [loading, setLoading] = useState(true);
    const [rows, setRows] = useState<QATestRun[]>([]);
    const [status, setStatus] = useState('');
    const [page, setPage] = useState(1);
    const [limit, setLimit] = useState(20);
    const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
    const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
    const [jobDetailLoading, setJobDetailLoading] = useState(false);
    const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
    const [selectedJobDetail, setSelectedJobDetail] = useState<QATestRun | null>(null);
    const [isJobDetailDrawerOpen, setIsJobDetailDrawerOpen] = useState(false);
    const getRunStatusLabel = useCallback((value?: string | null) => {
        const normalized = String(value || '').trim().toLowerCase();
        if (!normalized) return '-';
        return t(`qa.runStatus.${normalized}`) || value || normalized;
    }, [t]);

    const loadData = useCallback(async () => {
        try {
            setLoading(true);
            const result = await api.getQATestRuns({
                page,
                limit,
                status: status || undefined
            });
            setRows(Array.isArray(result?.data) ? result.data : []);
            setPagination({
                page: Number(result?.pagination?.page || page),
                limit: Number(result?.pagination?.limit || limit),
                total: Number(result?.pagination?.total || 0),
                totalPages: Number(result?.pagination?.totalPages || 1)
            });
        } catch (error) {
            console.error('Failed to load QA jobs page:', error);
            showApiError(error, t('qa.jobs.loadFailed') || 'Failed to load jobs');
        } finally {
            setLoading(false);
        }
    }, [limit, page, showNotification, status, t]);

    useEffect(() => {
        void loadData();
    }, [loadData]);

    const openJobDetailDrawer = async (jobId: string) => {
        setSelectedJobId(jobId);
        setSelectedJobDetail(null);
        setIsJobDetailDrawerOpen(true);
        setJobDetailLoading(true);
        try {
            const detail = await api.getQATestRunById(jobId);
            setSelectedJobDetail(detail);
        } catch (error) {
            console.error('Failed to load QA run detail:', error);
            showNotification((error as Error)?.message || t('qa.inventory.loadRunDetailFailed'), 'error');
        } finally {
            setJobDetailLoading(false);
        }
    };

    const handleDeleteJob = async (jobId: string) => {
        try {
            setActionLoadingId(jobId);
            await api.deleteQATestRun(jobId);
            if (selectedJobId === jobId) {
                setIsJobDetailDrawerOpen(false);
                setSelectedJobId(null);
                setSelectedJobDetail(null);
            }
            await loadData();
            showNotification(t('qa.inventory.jobDeleted'), 'success');
        } catch (error) {
            console.error('Failed to delete QA run:', error);
            showNotification((error as Error)?.message || t('qa.inventory.deleteJobFailed'), 'error');
        } finally {
            setActionLoadingId(null);
        }
    };

    const handlePreviewArtifact = async (artifact: { fileName?: string | null; filePath?: string | null; fileUrl?: string | null }) => {
        const sourceUrl = getArtifactOpenUrl(artifact);
        if (!sourceUrl) return;
        window.open(sourceUrl, '_blank', 'noopener,noreferrer');
    };
    const handleDownloadArtifact = async (artifact: { fileName?: string | null; filePath?: string | null; fileUrl?: string | null }) => {
        const sourceUrl = getArtifactOpenUrl(artifact);
        if (!sourceUrl) return;
        const fileName = String(artifact.fileName || 'artifact');
        const response = await fetch(sourceUrl);
        const blob = await response.blob();
        const objectUrl = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = objectUrl;
        link.download = fileName;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.URL.revokeObjectURL(objectUrl);
    };

    const filterBar = (
        <>
            <select
                value={status}
                onChange={(e) => {
                    setStatus(e.target.value);
                    setPage(1);
                }}
                className="px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none"
            >
                <option value="">{t('common.all') || 'All'}</option>
                {QA_RUN_STATUSES.map((value) => (
                    <option key={value} value={value}>{getRunStatusLabel(value)}</option>
                ))}
            </select>
        </>
    );

    const tableContent = (
        <>
                <div className="overflow-x-auto flex-1">
                    <table className="w-full text-left border-collapse">
                        <thead>
                            <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10 border-b border-gray-200">
                                <th className="px-6 py-4 font-medium">{t('qa.jobDetail.runId') || 'Run ID'}</th>
                                <th className="px-6 py-4 font-medium">{t('qa.table.title') || 'Title'}</th>
                                <th className="px-6 py-4 font-medium">{t('qa.inventory.table.status') || 'Status'}</th>
                                <th className="px-6 py-4 font-medium">{t('qa.jobDetail.runner') || 'Runner'}</th>
                                <th className="px-6 py-4 font-medium">{t('qa.table.updatedAt') || 'Updated'}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {loading ? (
                                <tr>
                                    <td colSpan={5} className="px-6 py-12 text-center text-gray-500">
                                        <span className="inline-flex items-center gap-2">
                                            <Loader2 size={16} className="animate-spin" />
                                            {t('qa.inventory.jobsLoading') || 'Loading jobs...'}
                                        </span>
                                    </td>
                                </tr>
                            ) : rows.length === 0 ? (
                                <tr>
                                    <td colSpan={5} className="px-6 py-12 text-center text-gray-500">
                                        {t('qa.inventory.noJobsFound') || 'No jobs found.'}
                                    </td>
                                </tr>
                            ) : rows.map((job) => (
                                <tr
                                    key={job.id}
                                    className="group hover:bg-gray-50 transition-colors cursor-pointer"
                                    onClick={() => void openJobDetailDrawer(String(job.id))}
                                >
                                    <td className="px-6 py-4 text-xs text-gray-600 font-mono">{String(job.id).slice(0, 8)}...</td>
                                    <td className="px-6 py-4 text-sm text-gray-800 relative pr-40">
                                        <div className="truncate">{job.testCaseTitle || '-'}</div>
                                        <div className="absolute right-4 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity duration-200 inline-flex items-center gap-2">
                                            <button
                                                type="button"
                                                disabled={actionLoadingId === String(job.id)}
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    void handleDeleteJob(String(job.id));
                                                }}
                                                className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-red-50 text-red-700 border border-red-200 hover:bg-red-100 hover:border-red-300 disabled:opacity-60 shadow-sm"
                                                title={t('common.delete') || 'Delete'}
                                            >
                                                {actionLoadingId === String(job.id) ? <Loader2 size={12} className="animate-spin" /> : <Trash2 size={12} />}
                                                <span className="whitespace-nowrap">{t('common.delete') || 'Delete'}</span>
                                            </button>
                                        </div>
                                    </td>
                                    <td className="px-6 py-4 text-sm">
                                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium uppercase border ${getBadgeClass(job.status)}`}>
                                            {getRunStatusLabel(job.status)}
                                        </span>
                                    </td>
                                    <td className="px-6 py-4 text-sm text-gray-700">{job.runnerMachineName || '-'}</td>
                                    <td className="px-6 py-4 text-xs text-gray-600">{formatDateTime(job.updatedAt)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                <CardListFooterPager
                    className="px-6 py-4 border-t border-gray-100 bg-gray-50 text-xs text-gray-500 flex items-center justify-between gap-4"
                    totalItems={pagination.total}
                    currentPage={pagination.page}
                    pageSize={pagination.limit}
                    pageSizeOptions={[20, 50, 100]}
                    onPageChange={setPage}
                    onPageSizeChange={(size) => {
                        setLimit(size);
                        setPage(1);
                    }}
                    leftSummary={
                        <span>{(t('qa.environment.total') || 'Total: {count}').replace('{count}', String(pagination.total))}</span>
                    }
                    labels={{
                        showing: t('common.showing'),
                        to: t('common.to'),
                        of: t('common.of'),
                        results: t('common.results'),
                        page: t('common.page'),
                        go: t('customerList.pagination.go'),
                    }}
                />
        </>
    );

    return (
        <>
        <div className="space-y-6 animate-fade-in">
            {embedded ? null : (
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                        <h1 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
                            <FlaskConical className="text-blue-600" size={28} />
                            {t('qa.jobs.title') || 'QA Jobs'}
                        </h1>
                        <p className="text-gray-500 text-sm mt-1">{t('qa.jobs.subtitle') || 'View and manage QA test run jobs.'}</p>
                    </div>
                </div>
            )}
            <RunnerControlPanel compact />
            {embedded ? (
                <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 px-6">
                        <div className="inline-flex items-center gap-2">{filterBar}</div>
                        <CardListActionButton
                            variant="secondary"
                            icon={<RefreshCcw size={14} />}
                            label={t('common.refresh') || 'Refresh'}
                            onClick={() => void loadData()}
                            disabled={Boolean(actionLoadingId)}
                        />
                    </div>
                    <div className="border border-gray-100 rounded-xl overflow-hidden">
                        {tableContent}
                    </div>
                </div>
            ) : (
                <StandardCardList
                    title={t('qa.jobs.listTitle') || 'Test Runs'}
                    headerActions={(
                        <div className="inline-flex items-center gap-2">
                            <CardListActionButton
                                variant="secondary"
                                icon={<RefreshCcw size={14} />}
                                label={t('common.refresh') || 'Refresh'}
                                onClick={() => void loadData()}
                                disabled={Boolean(actionLoadingId)}
                            />
                        </div>
                    )}
                    filterBar={filterBar}
                >
                    {tableContent}
                </StandardCardList>
            )}
        </div>

        <JobDetailDrawer
            isOpen={isJobDetailDrawerOpen}
            t={t}
            jobDetailLoading={jobDetailLoading}
            selectedJobId={selectedJobId}
            selectedJobDetail={selectedJobDetail}
            getBadgeClass={getBadgeClass}
            formatDateTime={formatDateTime}
            renderResultSummary={renderResultSummary}
            getCaseName={() => selectedJobDetail?.testCaseTitle || '-'}
            getArtifactOpenUrl={getArtifactOpenUrl}
            onPreviewArtifact={(artifact) => { void handlePreviewArtifact(artifact); }}
            onDownloadArtifact={(artifact) => { void handleDownloadArtifact(artifact); }}
            onClose={() => setIsJobDetailDrawerOpen(false)}
        />
        </>
    );
};

export default QAJobsPage;
