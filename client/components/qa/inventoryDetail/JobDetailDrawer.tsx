import React, { useEffect, useState } from 'react';
import { Download, FlaskConical, Loader2 } from 'lucide-react';
import { QATestRun, QATestRunArtifact } from '../../../types';
import StandardDrawer from '../../uicontrols/StandardDrawer';

interface JobDetailDrawerProps {
    isOpen: boolean;
    t: (key: string) => string;
    jobDetailLoading: boolean;
    selectedJobId: string | null;
    selectedJobDetail: QATestRun | null;
    getBadgeClass: (value?: string | null) => string;
    formatDateTime: (value?: string | null) => string;
    renderResultSummary: (summary: unknown) => string;
    getCaseName: (testCaseId: string) => string;
    getArtifactOpenUrl: (artifact: { filePath?: string | null; fileUrl?: string | null }) => string;
    onPreviewArtifact: (artifact: QATestRunArtifact) => void;
    onDownloadArtifact: (artifact: QATestRunArtifact) => void;
    onClose: () => void;
}

const JobDetailDrawer: React.FC<JobDetailDrawerProps> = ({
    isOpen,
    t,
    jobDetailLoading,
    selectedJobId,
    selectedJobDetail,
    getBadgeClass,
    formatDateTime,
    renderResultSummary,
    getCaseName,
    getArtifactOpenUrl,
    onPreviewArtifact,
    onDownloadArtifact,
    onClose
}) => {
    const [activeTab, setActiveTab] = useState<'detail' | 'result' | 'artifacts'>('detail');

    useEffect(() => {
        if (isOpen) setActiveTab('detail');
    }, [isOpen]);

    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={onClose}
            title={t('qa.jobDetail.title') || 'Job Detail'}
            widthClass="MiddleDrawerWidth"
            headerIcon={<FlaskConical size={18} />}
            headerGradientClass="bg-gradient-to-r from-blue-600 to-blue-700"
            zIndexClass="z-50"
            headerTabItems={[
                {
                    id: 'detail',
                    label: t('qa.jobDetail.tab.detail') || 'Detail',
                    isActive: activeTab === 'detail',
                    onClick: () => setActiveTab('detail')
                },
                {
                    id: 'result',
                    label: t('qa.jobDetail.tab.result') || 'Result',
                    isActive: activeTab === 'result',
                    onClick: () => setActiveTab('result')
                },
                {
                    id: 'artifacts',
                    label: t('qa.jobDetail.tab.artifacts') || 'Artifacts',
                    isActive: activeTab === 'artifacts',
                    onClick: () => setActiveTab('artifacts')
                }
            ]}
            footerRightActions={[
                {
                    id: 'close',
                    label: t('common.close') || 'Close',
                    onClick: onClose,
                    variant: 'secondary'
                }
            ]}
        >
            <div className="space-y-5">
                {jobDetailLoading ? (
                    <div className="flex items-center justify-center h-40 text-gray-500">
                        <span className="inline-flex items-center gap-2">
                            <Loader2 size={18} className="animate-spin" />
                            {t('qa.jobDetail.loading') || 'Loading job detail...'}
                        </span>
                    </div>
                ) : !selectedJobDetail ? (
                    <div className="text-sm text-gray-500">
                        {t('qa.jobDetail.noDetailForRun') || 'No detail available for run'} {selectedJobId || '-'}.
                    </div>
                ) : activeTab === 'detail' ? (
                    <div className="bg-white p-4 rounded-xl border border-gray-200 space-y-4">
                        <div>
                            <p className="text-xs text-gray-500 mb-1">{t('qa.jobDetail.runId') || 'Run ID'}</p>
                            <div className="text-sm text-gray-900 font-mono break-all">{selectedJobDetail.id}</div>
                        </div>
                        <div>
                            <p className="text-xs text-gray-500 mb-1">{t('qa.inventory.testCaseTable.caseName') || 'Case Name'}</p>
                            <div className="text-sm text-gray-900">{getCaseName(String(selectedJobDetail.testCaseId))}</div>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                                <p className="text-xs text-gray-500 mb-1">{t('qa.inventory.table.status') || 'Status'}</p>
                                <div>
                                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium uppercase border ${getBadgeClass(selectedJobDetail.status)}`}>
                                        {selectedJobDetail.status}
                                    </span>
                                </div>
                            </div>
                            <div>
                                <p className="text-xs text-gray-500 mb-1">{t('qa.jobDetail.runner') || 'Runner'}</p>
                                <div className="text-sm text-gray-900">{selectedJobDetail.runnerMachineName || '-'}</div>
                            </div>
                            <div>
                                <p className="text-xs text-gray-500 mb-1">{t('qa.jobDetail.createdAt') || 'Created At'}</p>
                                <div className="text-sm text-gray-900">{formatDateTime(selectedJobDetail.createdAt)}</div>
                            </div>
                            <div>
                                <p className="text-xs text-gray-500 mb-1">{t('qa.jobDetail.startedAt') || 'Started At'}</p>
                                <div className="text-sm text-gray-900">{formatDateTime(selectedJobDetail.startedAt)}</div>
                            </div>
                            <div>
                                <p className="text-xs text-gray-500 mb-1">{t('qa.jobDetail.endedAt') || 'Ended At'}</p>
                                <div className="text-sm text-gray-900">{formatDateTime(selectedJobDetail.endedAt)}</div>
                            </div>
                            <div>
                                <p className="text-xs text-gray-500 mb-1">{t('qa.table.updatedAt') || 'Updated At'}</p>
                                <div className="text-sm text-gray-900">{formatDateTime(selectedJobDetail.updatedAt)}</div>
                            </div>
                        </div>
                    </div>
                ) : activeTab === 'result' ? (
                    <div className="bg-white p-4 rounded-xl border border-gray-200">
                        <p className="text-xs text-gray-500 mb-1">{t('qa.jobDetail.resultSummary') || 'Result Summary'}</p>
                        <pre className="text-xs text-gray-800 bg-gray-50 border border-gray-200 rounded-lg p-3 whitespace-pre-wrap break-all max-h-80 overflow-auto">
                            {renderResultSummary(selectedJobDetail.resultSummary)}
                        </pre>
                    </div>
                ) : activeTab === 'artifacts' ? (
                    <div className="bg-white p-4 rounded-xl border border-gray-200">
                        <p className="text-xs text-gray-500 mb-2">{t('qa.jobDetail.artifacts') || 'Artifacts'}</p>
                        {Array.isArray(selectedJobDetail.artifacts) && selectedJobDetail.artifacts.length > 0 ? (
                            <div className="space-y-2">
                                {selectedJobDetail.artifacts.map((artifact) => (
                                    <div key={artifact.id} className="border border-gray-200 rounded-lg p-3 bg-gray-50">
                                        <div className="flex items-start justify-between gap-3">
                                            <div className="min-w-0">
                                                <div className="text-sm text-gray-900 font-medium break-all">{artifact.fileName}</div>
                                                <div className="text-xs text-gray-500 mt-0.5">{artifact.artifactType}</div>
                                                <div className="text-xs text-gray-500 mt-0.5">
                                                    {artifact.createdAt ? new Date(artifact.createdAt).toLocaleString() : '-'}
                                                </div>
                                            </div>
                                            {getArtifactOpenUrl(artifact) ? (
                                                <div className="shrink-0 inline-flex items-center gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={() => onPreviewArtifact(artifact)}
                                                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-blue-300 text-blue-700 hover:bg-blue-50"
                                                    >
                                                        {t('common.preview') || 'Preview'}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => onDownloadArtifact(artifact)}
                                                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-violet-300 text-violet-700 hover:bg-violet-50"
                                                    >
                                                        <Download size={12} />
                                                        {t('common.download') || 'Download'}
                                                    </button>
                                                </div>
                                            ) : (
                                                <span className="text-xs text-gray-400 shrink-0">{artifact.filePath || '-'}</span>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <div className="text-sm text-gray-500">{t('qa.jobDetail.noArtifacts') || 'No artifacts.'}</div>
                        )}
                    </div>
                ) : null}
            </div>
        </StandardDrawer>
    );
};

export default JobDetailDrawer;
