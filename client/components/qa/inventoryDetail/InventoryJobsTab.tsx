import React from 'react';
import { Loader2, Play, Trash2 } from 'lucide-react';
import CardListFooterPager from '../../uicontrols/CardListFooterPager';
import { QATestRun } from '../../../types';

interface InventoryJobsTabProps {
    t: (key: string) => string;
    jobsLoading: boolean;
    inventoryJobs: QATestRun[];
    creatingJobCaseId: string | null;
    jobActionLoadingId: string | null;
    getBadgeClass: (value?: string | null) => string;
    getCaseName: (testCaseId: string) => string;
    onOpenJobDetail: (jobId: string) => void;
    onCreateJobForCase: (testCaseId: string) => void;
    onDeleteJobClick: (jobId: string) => void;
}

const InventoryJobsTab: React.FC<InventoryJobsTabProps> = ({
    t,
    jobsLoading,
    inventoryJobs,
    creatingJobCaseId,
    jobActionLoadingId,
    getBadgeClass,
    getCaseName,
    onOpenJobDetail,
    onCreateJobForCase,
    onDeleteJobClick
}) => (
    <div className="h-full flex flex-col animate-fade-in">
        <div className="overflow-x-auto flex-1">
            <table className="w-full text-left border-collapse">
                <thead>
                    <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10 border-b border-gray-200">
                        <th className="px-6 py-4 font-medium">{t('qa.jobDetail.runId') || 'Run ID'}</th>
                        <th className="px-6 py-4 font-medium">{t('qa.inventory.testCaseTable.caseName')}</th>
                        <th className="px-6 py-4 font-medium">{t('qa.inventory.table.status')}</th>
                        <th className="px-6 py-4 font-medium">{t('qa.jobDetail.runner') || 'Runner'}</th>
                        <th className="px-6 py-4 font-medium">{t('qa.table.updatedAt')}</th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                    {jobsLoading ? (
                        <tr>
                            <td colSpan={5} className="px-6 py-10 text-center text-gray-500">
                                <span className="inline-flex items-center gap-2">
                                    <Loader2 size={16} className="animate-spin" />
                                    {t('qa.inventory.jobsLoading') || 'Loading jobs...'}
                                </span>
                            </td>
                        </tr>
                    ) : inventoryJobs.length === 0 ? (
                        <tr>
                            <td colSpan={5} className="px-6 py-12 text-center text-gray-500">{t('qa.inventory.noJobsFound') || 'No jobs found for this inventory.'}</td>
                        </tr>
                    ) : inventoryJobs.map((job) => (
                        <tr
                            key={job.id}
                            className="hover:bg-gray-50 transition-colors cursor-pointer group"
                            onClick={() => onOpenJobDetail(String(job.id))}
                        >
                            <td className="px-6 py-4 text-sm text-gray-700 font-mono">{String(job.id).slice(0, 8)}...</td>
                            <td className="px-6 py-4 text-sm text-gray-800">{getCaseName(String(job.testCaseId))}</td>
                            <td className="px-6 py-4 text-sm">
                                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium uppercase border ${getBadgeClass(job.status)}`}>
                                    {job.status}
                                </span>
                            </td>
                            <td className="px-6 py-4 text-sm text-gray-700">{job.runnerMachineName || '-'}</td>
                            <td className="px-6 py-4 text-sm text-gray-500 relative">
                                {job.updatedAt ? new Date(job.updatedAt).toLocaleString() : '-'}
                                <div className="absolute right-6 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity duration-200 inline-flex items-center gap-2">
                                    <button
                                        type="button"
                                        disabled={creatingJobCaseId === String(job.testCaseId)}
                                        onClick={(event) => {
                                            event.stopPropagation();
                                            onCreateJobForCase(String(job.testCaseId));
                                        }}
                                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 hover:border-blue-300 shadow-sm disabled:opacity-60"
                                    >
                                        {creatingJobCaseId === String(job.testCaseId)
                                            ? <Loader2 size={12} className="animate-spin" />
                                            : <Play size={12} />}
                                        {creatingJobCaseId === String(job.testCaseId) ? (t('qa.inventory.jobQueuing') || 'Queuing...') : (t('qa.inventory.jobRerun') || 'Re-run')}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={(event) => {
                                            event.stopPropagation();
                                            onOpenJobDetail(String(job.id));
                                        }}
                                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-gray-50 text-gray-700 border border-gray-200 hover:bg-gray-100 hover:border-gray-300 shadow-sm"
                                    >
                                        {t('common.details') || 'Detail'}
                                    </button>
                                    <button
                                        type="button"
                                        disabled={jobActionLoadingId === String(job.id)}
                                        onClick={(event) => {
                                            event.stopPropagation();
                                            onDeleteJobClick(String(job.id));
                                        }}
                                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-red-50 text-red-700 border border-red-200 hover:bg-red-100 hover:border-red-300 shadow-sm disabled:opacity-60"
                                    >
                                        {jobActionLoadingId === String(job.id)
                                            ? <Loader2 size={12} className="animate-spin" />
                                            : <Trash2 size={12} />}
                                        {jobActionLoadingId === String(job.id) ? (t('common.deleting') || 'Deleting...') : (t('common.delete') || 'Delete')}
                                    </button>
                                </div>
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
        <CardListFooterPager
            hideRightNav
            className="px-6 py-4 border-t border-gray-100 bg-gray-50 text-xs text-gray-500 flex justify-between items-center"
            totalItems={inventoryJobs.length}
            currentPage={1}
            pageSize={Math.max(1, inventoryJobs.length || 1)}
            labels={{
                showing: t('common.showing'),
                to: t('common.to'),
                of: t('common.of'),
                results: t('common.results'),
                page: t('common.page'),
                go: t('customerList.pagination.go'),
            }}
            leftSummary={
                <span className="flex flex-wrap items-center gap-4">
                    <span>{t('qa.environment.showing').replace('{count}', String(inventoryJobs.length))}</span>
                    <span>{t('qa.environment.total').replace('{count}', String(inventoryJobs.length))}</span>
                </span>
            }
        />
    </div>
);

export default InventoryJobsTab;
