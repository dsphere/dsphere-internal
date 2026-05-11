import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, Plus, RefreshCw, FileText, Clock3, ExternalLink } from 'lucide-react';
import { api } from '../../services/api';
import { ProductManualDocument, ProductManualJob, ProductLine } from '../../types';
import { useNotification } from '../../contexts/useNotification';
import { useLanguage } from '../../contexts/useLanguage';
import StandardDrawer from '../uicontrols/StandardDrawer';

interface ProductManualTabProps {
    productLine: ProductLine;
}

const ProductManualTab: React.FC<ProductManualTabProps> = ({ productLine }) => {
    const { showNotification } = useNotification();
    const { t } = useLanguage();
    const [jobs, setJobs] = useState<ProductManualJob[]>([]);
    const [manuals, setManuals] = useState<ProductManualDocument[]>([]);
    const [loading, setLoading] = useState(false);
    const [creating, setCreating] = useState(false);
    const [previewOpen, setPreviewOpen] = useState(false);
    const [previewLoading, setPreviewLoading] = useState(false);
    const [previewError, setPreviewError] = useState('');
    const [previewTitle, setPreviewTitle] = useState('');
    const [previewFileLabel, setPreviewFileLabel] = useState('');
    const [previewFileUrl, setPreviewFileUrl] = useState('');
    const [previewContent, setPreviewContent] = useState('');

    const loadData = async () => {
        if (!productLine?.id) return;
        setLoading(true);
        try {
            const [jobsRows, manualRows] = await Promise.all([
                api.listProductManualJobs({ productLineId: String(productLine.id), limit: 50 }),
                api.listProductManualDocuments({ productLineId: String(productLine.id), limit: 50 })
            ]);
            setJobs(Array.isArray(jobsRows) ? jobsRows : []);
            setManuals(Array.isArray(manualRows) ? manualRows : []);
        } catch (error) {
            console.error('Failed to load product manuals:', error);
            showNotification(t('roadmap.productManual.loadError') || 'Failed to Load Product Manual Data', 'error');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        void loadData();
    }, [productLine?.id]);

    const latestManual = useMemo(() => manuals[0] || null, [manuals]);
    const statusText = (value?: string | null) => {
        const status = String(value || '').trim().toLowerCase();
        if (!status) return '-';
        const translated = t(`roadmap.productManual.status.${status}`);
        if (translated && translated !== `roadmap.productManual.status.${status}`) return translated;
        return status;
    };

    const queueScanJob = async () => {
        if (!productLine?.id) return;
        setCreating(true);
        try {
            await api.createProductManualJob({
                productLineId: String(productLine.id),
                productLineName: String(productLine.name || ''),
                projectName: String(productLine.git_repo || ''),
                mode: 'queue'
            });
            showNotification(t('roadmap.productManual.queueSuccess') || 'Product Manual Job Queued', 'success');
            await loadData();
        } catch (error: any) {
            console.error('Failed to queue product manual job:', error);
            showNotification(error?.message || t('roadmap.productManual.queueError') || 'Failed to Queue Product Manual Job', 'error');
        } finally {
            setCreating(false);
        }
    };

    const openFilePreview = async (manual: ProductManualDocument, kind: 'markdown' | 'context') => {
        setPreviewOpen(true);
        setPreviewLoading(true);
        setPreviewError('');
        setPreviewContent('');
        const label = kind === 'markdown'
            ? (t('roadmap.productManual.markdownFile') || 'Markdown File')
            : (t('roadmap.productManual.contextFile') || 'Context File');
        setPreviewTitle(manual.title || `v${manual.version}`);
        setPreviewFileLabel(label);
        setPreviewFileUrl(kind === 'markdown'
            ? String(manual.manualMarkdownFileUrl || '')
            : String(manual.manualContextFileUrl || '')
        );
        try {
            const detail = await api.getProductManualDocumentById(String(manual.id || ''));
            if (kind === 'markdown') {
                const markdownText = String(detail?.manualMarkdown || '').trim();
                setPreviewContent(markdownText || '-');
                setPreviewFileUrl(String(detail?.manualMarkdownFileUrl || manual.manualMarkdownFileUrl || ''));
            } else {
                const contextObj = detail?.manualContextJson;
                const jsonText = contextObj ? JSON.stringify(contextObj, null, 2) : '';
                setPreviewContent(jsonText || '-');
                setPreviewFileUrl(String(detail?.manualContextFileUrl || manual.manualContextFileUrl || ''));
            }
        } catch (error) {
            console.error('Failed to load manual preview:', error);
            setPreviewError(t('roadmap.productManual.previewLoadError') || 'Failed to Load File Preview');
        } finally {
            setPreviewLoading(false);
        }
    };

    return (
        <div className="space-y-4">
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 flex items-center justify-between">
                <div>
                    <h3 className="text-base font-semibold text-gray-800">{t('roadmap.productManual.title') || 'Product Manual'}</h3>
                    <p className="text-sm text-gray-600 mt-1">
                        {t('roadmap.productManual.subtitle') || 'Queue Product Scan Jobs And Use Approved Manuals For AI Grounding.'}
                    </p>
                    {latestManual ? (
                        <p className="text-xs text-gray-500 mt-2">
                            {(t('roadmap.productManual.latestVersion') || 'Latest Approved Version')}: v{latestManual.version} ({latestManual.updatedAt ? new Date(latestManual.updatedAt).toLocaleString() : '-'})
                        </p>
                    ) : null}
                </div>
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => void loadData()}
                        className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-gray-200 text-sm text-gray-700 hover:bg-gray-50"
                    >
                        <RefreshCw size={16} />
                        {t('common.refresh') || 'Refresh'}
                    </button>
                    <button
                        type="button"
                        onClick={queueScanJob}
                        disabled={creating}
                        className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-indigo-600 text-white text-sm hover:bg-indigo-700 disabled:opacity-60"
                    >
                        {creating ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
                        {t('roadmap.productManual.queueScan') || 'Queue Scan Job'}
                    </button>
                </div>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
                    <div className="px-4 py-3 border-b border-gray-100 flex items-center gap-2 text-sm font-semibold text-gray-700">
                        <Clock3 size={16} className="text-indigo-600" />
                        {t('roadmap.productManual.jobHistory') || 'Job History'}
                    </div>
                    <div className="max-h-[420px] overflow-auto">
                        {loading ? (
                            <div className="px-4 py-8 text-sm text-gray-500 flex items-center justify-center gap-2">
                                <Loader2 size={16} className="animate-spin" />
                                {t('roadmap.loading') || 'Loading'}
                            </div>
                        ) : jobs.length === 0 ? (
                            <div className="px-4 py-8 text-sm text-gray-500 text-center">{t('roadmap.productManual.noJobs') || 'No Jobs'}</div>
                        ) : (
                            <table className="w-full text-left">
                                <thead className="bg-gray-50 border-b border-gray-100 text-xs uppercase text-gray-500">
                                    <tr>
                                        <th className="px-4 py-2 font-medium">{t('roadmap.productManual.status') || 'Status'}</th>
                                        <th className="px-4 py-2 font-medium">{t('roadmap.productManual.progress') || 'Progress'}</th>
                                        <th className="px-4 py-2 font-medium">{t('roadmap.productManual.createdAt') || 'Created At'}</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100">
                                    {jobs.map((job) => (
                                        <tr key={job.id}>
                                            <td className="px-4 py-2 text-sm text-gray-700">{statusText(job.status)}</td>
                                            <td className="px-4 py-2 text-sm text-gray-700">{job.progressPercent || 0}%</td>
                                            <td className="px-4 py-2 text-sm text-gray-500">{job.createdAt ? new Date(job.createdAt).toLocaleString() : '-'}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )}
                    </div>
                </div>

                <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
                    <div className="px-4 py-3 border-b border-gray-100 flex items-center gap-2 text-sm font-semibold text-gray-700">
                        <FileText size={16} className="text-indigo-600" />
                        {t('roadmap.productManual.manualVersions') || 'Manual Versions'}
                    </div>
                    <div className="max-h-[420px] overflow-auto">
                        {loading ? (
                            <div className="px-4 py-8 text-sm text-gray-500 flex items-center justify-center gap-2">
                                <Loader2 size={16} className="animate-spin" />
                                {t('roadmap.loading') || 'Loading'}
                            </div>
                        ) : manuals.length === 0 ? (
                            <div className="px-4 py-8 text-sm text-gray-500 text-center">{t('roadmap.productManual.noManuals') || 'No Manuals'}</div>
                        ) : (
                            <table className="w-full text-left">
                                <thead className="bg-gray-50 border-b border-gray-100 text-xs uppercase text-gray-500">
                                    <tr>
                                        <th className="px-4 py-2 font-medium">{t('roadmap.productManual.documentTitle') || 'Title'}</th>
                                        <th className="px-4 py-2 font-medium">{t('roadmap.productManual.markdownFile') || 'Markdown File'}</th>
                                        <th className="px-4 py-2 font-medium">{t('roadmap.productManual.contextFile') || 'Context File'}</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100">
                                    {manuals.map((manual) => (
                                        <tr key={manual.id}>
                                            <td className="px-4 py-2 text-sm text-gray-700">
                                                <div className="flex items-center gap-2">
                                                    <span className="truncate">{manual.title || '-'}</span>
                                                    <span className="inline-flex items-center rounded-full bg-gray-100 border border-gray-200 px-2 py-0.5 text-xs text-gray-700 shrink-0">
                                                        v{manual.version}
                                                    </span>
                                                </div>
                                            </td>
                                            <td className="px-4 py-2 text-sm text-gray-700">
                                                {manual.manualMarkdownFilePath || manual.manualMarkdownFileUrl ? (
                                                    <button
                                                        type="button"
                                                        onClick={() => void openFilePreview(manual, 'markdown')}
                                                        className="text-indigo-600 hover:text-indigo-700 hover:underline max-w-[220px] truncate"
                                                        title={manual.manualMarkdownFilePath || manual.manualMarkdownFileUrl || ''}
                                                    >
                                                        {manual.manualMarkdownFilePath || manual.manualMarkdownFileUrl}
                                                    </button>
                                                ) : '-'}
                                            </td>
                                            <td className="px-4 py-2 text-sm text-gray-700">
                                                {manual.manualContextFilePath || manual.manualContextFileUrl ? (
                                                    <button
                                                        type="button"
                                                        onClick={() => void openFilePreview(manual, 'context')}
                                                        className="text-indigo-600 hover:text-indigo-700 hover:underline max-w-[220px] truncate"
                                                        title={manual.manualContextFilePath || manual.manualContextFileUrl || ''}
                                                    >
                                                        {manual.manualContextFilePath || manual.manualContextFileUrl}
                                                    </button>
                                                ) : '-'}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )}
                    </div>
                </div>
            </div>

            <StandardDrawer
                isOpen={previewOpen}
                onClose={() => setPreviewOpen(false)}
                title={t('roadmap.productManual.filePreviewTitle') || 'File Preview'}
                subtitle={`${previewTitle} - ${previewFileLabel}`}
                widthClass="w-full md:w-[750px]"
                zIndexClass="z-[120]"
                headerIcon={<FileText size={20} />}
                headerActions={previewFileUrl ? (
                    <a
                        href={previewFileUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-white hover:text-blue-100 px-2 py-1 rounded"
                    >
                        <ExternalLink size={14} />
                        {t('roadmap.productManual.openFile') || 'Open File'}
                    </a>
                ) : null}
            >
                <div className="space-y-3">
                    <div className="text-xs text-gray-500 truncate">{previewFileUrl || '-'}</div>
                    {previewLoading ? (
                        <div className="text-sm text-gray-500 flex items-center justify-center gap-2 h-[320px]">
                            <Loader2 size={16} className="animate-spin" />
                            {t('roadmap.loading') || 'Loading'}
                        </div>
                    ) : previewError ? (
                        <div className="text-sm text-red-600">{previewError}</div>
                    ) : (
                        <pre className="text-xs text-gray-800 whitespace-pre-wrap break-words bg-white border border-gray-200 rounded-lg p-4 overflow-auto min-h-[320px]">
                            {previewContent}
                        </pre>
                    )}
                </div>
            </StandardDrawer>
        </div>
    );
};

export default ProductManualTab;
