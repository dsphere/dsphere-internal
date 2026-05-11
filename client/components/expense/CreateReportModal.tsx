import React, { useState } from 'react';
import { FileStack, ChevronDown, ChevronRight, Eye, FileText, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { ExpenseClaim } from '../../types';
import { useLanguage } from '../../contexts/useLanguage';
import StandardDrawer from '../uicontrols/StandardDrawer';
import { useAuth } from '../../contexts/useAuth';

interface CreateReportModalProps {
    isOpen: boolean;
    onClose: () => void;
    selectedCount: number;
    includedClaims: ExpenseClaim[];
    reportConfig: { title: string; description: string };
    setReportConfig: (config: { title: string; description: string }) => void;
    onSubmit: (e: React.FormEvent) => void;
}

const CreateReportModal: React.FC<CreateReportModalProps> = ({
    isOpen,
    onClose,
    selectedCount,
    includedClaims,
    reportConfig,
    setReportConfig,
    onSubmit
}) => {
    const { t } = useLanguage();
    const { user } = useAuth();
    const [expandedClaims, setExpandedClaims] = useState<Set<string>>(new Set());
    const [previewFile, setPreviewFile] = useState<{ url: string; name: string; type?: string } | null>(null);

    const toggleClaimExpanded = (claimId: string) => {
        setExpandedClaims((prev) => {
            const next = new Set(prev);
            if (next.has(claimId)) next.delete(claimId);
            else next.add(claimId);
            return next;
        });
    };

    const getCurrencySymbol = (code: string) => {
        switch ((code || '').toUpperCase()) {
            case 'CNY': return '¥';
            case 'EUR': return '€';
            default: return '$';
        }
    };

    const parseClaimAttachments = (claim: ExpenseClaim): any[] => {
        const source = (claim as any)?.attachments;
        if (!source) return [];
        if (Array.isArray(source)) return source;
        if (typeof source === 'string') {
            try {
                const parsed = JSON.parse(source);
                return Array.isArray(parsed) ? parsed : [];
            } catch {
                return [];
            }
        }
        return [];
    };

    const resolvePreviewUrl = (file: any): string => {
        const candidates = [
            file?.signedUrl,
            file?.previewUrl,
            file?.preview_url,
            file?.fileUrl,
            file?.file_url,
            file?.url,
            file?.ossUrl,
            file?.oss_url
        ].filter((v) => typeof v === 'string' && v.trim().length > 0) as string[];
        const first = candidates[0] || '';
        if (!first) return '';

        const malformedInvoicePreviewMatch = first.match(/^\/?(\d+)\/preview(?:\?.*)?$/);
        if (malformedInvoicePreviewMatch) {
            const invoiceId = malformedInvoicePreviewMatch[1];
            const queryPart = first.includes('?') ? first.slice(first.indexOf('?')) : '';
            const normalized = `/api/invoices/${invoiceId}/preview${queryPart}`;
            if (!normalized.includes('auth_user_id=')) {
                const joinChar = normalized.includes('?') ? '&' : '?';
                return `${normalized}${joinChar}auth_user_id=${user?.id || ''}`;
            }
            return normalized;
        }

        if (first.includes('/api/invoices/') && !first.includes('auth_user_id=')) {
            const joinChar = first.includes('?') ? '&' : '?';
            return `${first}${joinChar}auth_user_id=${user?.id || ''}`;
        }

        const parseAliyunKey = (urlValue: string): string => {
            try {
                const parsed = new URL(urlValue);
                if (!parsed.hostname.includes('aliyuncs.com')) return '';
                return decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
            } catch {
                return '';
            }
        };

        const isHttp = /^https?:\/\//i.test(first);
        if (isHttp) {
            const key = parseAliyunKey(first);
            if (key) return `/api/oss/proxy?key=${encodeURIComponent(key)}`;
            return first;
        }

        if (!first.startsWith('/api/')) {
            const key = first.replace(/^\/+/, '');
            if (key) return `/api/oss/proxy?key=${encodeURIComponent(key)}`;
        }

        return first;
    };

    const inferAttachmentType = (file: any): string => {
        const rawType = String(file?.type || file?.mimeType || '').trim().toLowerCase();
        if (rawType) return rawType;
        const fileName = String(file?.name || file?.fileName || '').toLowerCase();
        if (/\.pdf$/.test(fileName)) return 'application/pdf';
        if (/\.(png|jpe?g|gif|webp|bmp|svg)$/.test(fileName)) return 'image/*';
        return '';
    };

    const handleSubmitFromFooter = () => {
        onSubmit({ preventDefault: () => { } } as React.FormEvent);
    };

    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={onClose}
            title={t('expense.createReport.title')}
            headerIcon={<FileStack size={24} className="text-white" />}
            footerRightActions={[
                {
                    label: t('expense.common.cancel'),
                    onClick: onClose,
                    variant: 'secondary'
                },
                {
                    label: t('expense.createReport.submit'),
                    onClick: handleSubmitFromFooter,
                    variant: 'primary',
                    disabled: !reportConfig.title.trim()
                }
            ]}
        >
            <form onSubmit={onSubmit} className="space-y-6">
                <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('expense.createReport.reportTitle')}</label>
                    <input
                        type="text"
                        required
                        autoFocus
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-shadow"
                        placeholder={t('expense.createReport.reportTitlePlaceholder')}
                        value={reportConfig.title}
                        onChange={e => setReportConfig({ ...reportConfig, title: e.target.value })}
                    />
                </div>

                <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('expense.createReport.description')}</label>
                    <textarea
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none resize-none h-32"
                        placeholder={t('expense.createReport.descriptionPlaceholder')}
                        value={reportConfig.description || ''}
                        onChange={e => setReportConfig({ ...reportConfig, description: e.target.value })}
                    />
                </div>

                <div className="border border-gray-200 rounded-lg overflow-hidden">
                    <div className="px-4 py-2 bg-gray-50 border-b border-gray-200 flex items-center justify-between">
                        <p className="text-sm font-semibold text-gray-700">
                            {t('expense.createReport.selectedClaims') || 'Selected Claims'}
                        </p>
                        <span className="text-xs font-semibold text-gray-600 bg-white border border-gray-200 px-2 py-0.5 rounded-full">
                            {selectedCount} {t('expense.reportDrawer.items') || 'Items'}
                        </span>
                    </div>
                    <div className="max-h-72 overflow-y-auto divide-y divide-gray-100">
                        {includedClaims.length === 0 ? (
                            <div className="px-4 py-3 text-sm text-gray-500">{t('expense.claims.noClaims')}</div>
                        ) : (
                            includedClaims.map((claim) => {
                                const attachments = parseClaimAttachments(claim);
                                const isExpanded = expandedClaims.has(claim.id);
                                return (
                                    <div key={claim.id} className="px-4 py-3">
                                        <button
                                            type="button"
                                            onClick={() => toggleClaimExpanded(claim.id)}
                                            className="w-full flex items-start justify-between gap-3 text-left"
                                        >
                                            <div className="flex items-start gap-2 min-w-0">
                                                {isExpanded ? <ChevronDown size={16} className="text-gray-500 mt-0.5 shrink-0" /> : <ChevronRight size={16} className="text-gray-500 mt-0.5 shrink-0" />}
                                                <div className="min-w-0">
                                                    <p className="text-sm font-medium text-gray-800 truncate">
                                                        {claim.description || t('expense.claims.table.description')}
                                                    </p>
                                                    <p className="text-xs text-gray-500 mt-0.5">
                                                        {claim.date?.slice(0, 10)} {claim.city ? `• ${claim.city}` : ''} {`• ${attachments.length} ${(t('expense.claimModal.attachments') || 'attachments').toLowerCase()}`}
                                                    </p>
                                                </div>
                                            </div>
                                            <p className="text-sm font-semibold text-gray-800 whitespace-nowrap">
                                                {getCurrencySymbol(claim.currency)} {Number(claim.amount || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                            </p>
                                        </button>

                                        {isExpanded && (
                                            <div className="mt-3 ml-6 space-y-2">
                                                {attachments.length === 0 ? (
                                                    <div className="text-xs text-gray-500">{t('expense.claims.noClaims')}</div>
                                                ) : (
                                                    attachments.map((att, idx) => {
                                                        const previewUrl = resolvePreviewUrl(att);
                                                        return (
                                                            <div key={`${claim.id}-${idx}`} className="bg-blue-50/50 rounded-lg p-3 border border-blue-100 text-xs">
                                                                <div className="flex items-center justify-between gap-2 mb-1.5">
                                                                    <div className="min-w-0 flex items-center gap-2">
                                                                        <FileText size={12} className="text-blue-500 shrink-0" />
                                                                        <span className="font-medium text-blue-700 truncate" title={att.name}>{att.name || (t('expense.claimModal.attachments') || 'Attachment')}</span>
                                                                    </div>
                                                                    {previewUrl && (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => setPreviewFile({ url: previewUrl, name: att.name || 'Attachment', type: inferAttachmentType(att) })}
                                                                            className="flex items-center gap-1 text-blue-600 hover:text-blue-800 hover:bg-blue-100 px-2 py-0.5 rounded transition-colors"
                                                                        >
                                                                            <Eye size={12} />
                                                                            <span className="font-semibold">{t('expense.reportDrawer.preview')}</span>
                                                                        </button>
                                                                    )}
                                                                </div>
                                                                {(att.invoiceNumber || att.invoiceSeller || att.invoiceAmount || att.invoiceDate || att.invoiceType || att.invoiceCity) && (
                                                                    <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-gray-600">
                                                                        {att.invoiceNumber && <div><span className="text-gray-400">{t('expense.claimModal.invoiceNumber')}:</span> {att.invoiceNumber}</div>}
                                                                        {att.invoiceDate && <div><span className="text-gray-400">{t('expense.claimModal.invoiceDate')}:</span> {att.invoiceDate}</div>}
                                                                        {att.invoiceAmount && <div><span className="text-gray-400">{t('expense.claimModal.invoiceAmount')}:</span> {att.invoiceAmount}</div>}
                                                                        {att.invoiceCity && <div><span className="text-gray-400">{t('expense.claimModal.invoiceCity')}:</span> {att.invoiceCity}</div>}
                                                                        {att.invoiceSeller && <div className="col-span-2"><span className="text-gray-400">{t('expense.claimModal.invoiceSeller')}:</span> {att.invoiceSeller}</div>}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        );
                                                    })
                                                )}
                                            </div>
                                        )}
                                    </div>
                                );
                            })
                        )}
                    </div>
                </div>
            </form>
            {previewFile && typeof document !== 'undefined' && createPortal((
                <>
                    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[60]" onClick={() => setPreviewFile(null)} />
                    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
                        <div className="bg-white rounded-xl shadow-2xl w-full max-w-6xl h-[90vh] flex flex-col">
                            <div className="px-6 py-4 border-b border-gray-200 flex justify-between items-center bg-gray-50 rounded-t-xl">
                                <h3 className="text-lg font-semibold text-gray-800 truncate flex items-center gap-2">
                                    <FileText size={20} className="text-blue-600" />
                                    {previewFile.name}
                                </h3>
                                <button
                                    onClick={() => setPreviewFile(null)}
                                    className="p-2 rounded-full hover:bg-gray-200 text-gray-500 hover:text-gray-700 transition-colors"
                                >
                                    <X size={20} />
                                </button>
                            </div>
                            <div className="flex-1 overflow-hidden bg-gray-100 rounded-b-xl">
                                {previewFile.type?.includes('image') ? (
                                    <div className="w-full h-full flex items-center justify-center p-4">
                                        <img src={previewFile.url} alt={previewFile.name} className="max-w-full max-h-full object-contain rounded-lg shadow-lg" />
                                    </div>
                                ) : (
                                    <iframe src={previewFile.url} className="w-full h-full border-0" title={previewFile.name} />
                                )}
                            </div>
                        </div>
                    </div>
                </>
            ), document.body)}
        </StandardDrawer>
    );
};

export default CreateReportModal;
