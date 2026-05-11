import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { ApprovalCenterApprovalStep, ExpenseReport, ExpenseReportInvoice } from '../../types';
import { api } from '../../services/api';
import { reportUsage } from '../../utils/reportUsage';
import { Calendar, FileText, CheckCircle2, AlertCircle, Clock, XCircle, FileStack, Loader2, Edit2, Eye, FileIcon, Image, UserRound, Landmark } from 'lucide-react';
import { digitToChinese } from '../../utils/formatters';
import { getPrivateAvatarProxyUrl } from '../../utils/avatar';
import { useAuth } from '../../contexts/useAuth';
import { useLanguage } from '../../contexts/useLanguage';

import DeleteConfirmationModal from './DeleteConfirmationModal';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import StandardDrawer from '../uicontrols/StandardDrawer';
import PrivateOssFilePreview from '../uicontrols/PrivateOssFilePreview';
import { useDialog } from '../../hooks/useDialog';
import { buildInlineOssPreviewUrl } from '../../utils/previewEncryptedFile';
import ApprovalChainCard from '../approval/ApprovalChainCard';

interface ExpenseReportDrawerProps {
    report: ExpenseReport | null;
    isOpen: boolean;
    onClose: () => void;
    onActionComplete?: () => void;
    initialEditMode?: boolean;
}

interface ReportOwnerBankInfo {
    bankCardNumber?: string;
    bankName?: string;
    socialSecurityPaymentLocation?: string;
    socialSecurityContributionBase?: string;
}

interface ReportApprovalActors {
    managerName?: string | null;
    accountantName?: string | null;
    rejectedByName?: string | null;
    managerAvatarUrl?: string | null;
    accountantAvatarUrl?: string | null;
    rejectedByAvatarUrl?: string | null;
    currentApproverAvatarUrl?: string | null;
}

const resolveReportInvoicePreviewUrl = (invoice: ExpenseReportInvoice): string => {
    const invoiceId = Number(invoice.invoiceId);
    if (Number.isFinite(invoiceId) && invoiceId > 0) {
        return `/api/invoices/${invoiceId}/preview`;
    }

    const directUrl = String(invoice.url || '').trim();
    if (directUrl) {
        if (directUrl.startsWith('/api/')) return directUrl;
        if (/^\/\d+\/preview/.test(directUrl)) return `/api/invoices${directUrl}`;
        if (/^\/invoices\/\d+\/preview/.test(directUrl)) return `/api${directUrl}`;
        return buildInlineOssPreviewUrl(directUrl, invoice.name || 'Attachment');
    }

    const filePath = String(invoice.filePath || '').trim();
    if (filePath) {
        return buildInlineOssPreviewUrl(filePath, invoice.name || 'Attachment');
    }

    return '';
};

const buildFallbackApprovalSteps = (
    report: ExpenseReport,
    actors: ReportApprovalActors
): ApprovalCenterApprovalStep[] => {
    const managerName = actors.managerName || '-';
    const accountantName = actors.accountantName || '-';
    const approvalStage = String(report.approvalStage || '');
    const status = String(report.status || '');

    let managerState: ApprovalCenterApprovalStep['state'] = 'upcoming';
    let accountantState: ApprovalCenterApprovalStep['state'] = 'upcoming';

    if (status === 'Draft') {
        managerState = 'upcoming';
        accountantState = 'upcoming';
    } else if (status === 'Submitted') {
        if (approvalStage === 'Accountant') {
            managerState = 'done';
            accountantState = 'current';
        } else {
            managerState = 'current';
            accountantState = 'upcoming';
        }
    } else if (status === 'Approved' || status === 'Paid') {
        managerState = 'done';
        accountantState = 'done';
    } else if (status === 'Rejected') {
        if (actors.rejectedByName && actors.rejectedByName === actors.accountantName) {
            managerState = 'done';
            accountantState = 'rejected';
        } else {
            managerState = 'rejected';
            accountantState = 'upcoming';
        }
    }

    return [
        {
            key: 'manager',
            label: 'Manager',
            assigneeName: managerName,
            assigneeAvatarUrl: actors.managerAvatarUrl || null,
            state: managerState
        },
        {
            key: 'accountant',
            label: 'Accountant',
            assigneeName: accountantName,
            assigneeAvatarUrl: actors.accountantAvatarUrl || null,
            state: accountantState
        }
    ];
};

const ExpenseReportDrawer: React.FC<ExpenseReportDrawerProps> = ({ report, isOpen, onClose, onActionComplete, initialEditMode }) => {
    const { t, language } = useLanguage();
    const { user } = useAuth();
    const { dialogConfig, showError, closeDialog } = useDialog();
    const [reportInvoices, setReportInvoices] = useState<ExpenseReportInvoice[]>([]);
    const [invoicesLoading, setInvoicesLoading] = useState(false);
    const [bankInfo, setBankInfo] = useState<ReportOwnerBankInfo | null>(null);
    const [bankInfoLoading, setBankInfoLoading] = useState(false);
    const [previewFile, setPreviewFile] = useState<{ url: string; name: string; type: string } | null>(null);
    const [isProcessing, setIsProcessing] = useState(false);
    const [isEditing, setIsEditing] = useState(false);
    const [editForm, setEditForm] = useState({ title: '', description: '' });
    const [approvalSteps, setApprovalSteps] = useState<ApprovalCenterApprovalStep[]>([]);
    const [canPostApprovalActions, setCanPostApprovalActions] = useState(false);

    useEffect(() => {
        if (isOpen && report) {
            loadReportInvoices(report.id);
            loadReportOwnerBankInfo(report.id);
            setEditForm({ title: report.title, description: report.description || '' });
            setIsEditing(initialEditMode || false);
            setApprovalSteps([]);
            setCanPostApprovalActions(false);
        } else {
            setReportInvoices([]);
            setBankInfo(null);
            setApprovalSteps([]);
            setCanPostApprovalActions(false);
        }
    }, [isOpen, report]);

    useEffect(() => {
        if (!isOpen || !report) return;
        let cancelled = false;
        api.common.getApprovalCenterRecordDetail('expense', String(report.id))
            .then((detail: any) => {
                if (cancelled) return;
                const list = Array.isArray(detail?.approvalSteps) ? detail.approvalSteps : [];
                if (list.length > 0) {
                    setApprovalSteps(list);
                    setCanPostApprovalActions(detail?.canPostApprovalActions === true);
                    return;
                }
                return api.getExpenseReportApprovalActors(String(report.id))
                    .then((actors) => {
                        if (cancelled) return;
                        setApprovalSteps(buildFallbackApprovalSteps(report, actors || {}));
                        setCanPostApprovalActions(
                            Boolean(
                                report.status === 'Submitted' &&
                                report.currentApproverId &&
                                user &&
                                String(report.currentApproverId) === String(user.id)
                            )
                        );
                    })
                    .catch(() => {
                        if (cancelled) return;
                        setApprovalSteps([]);
                        setCanPostApprovalActions(false);
                    });
            })
            .catch(() => {
                if (cancelled) return;
                api.getExpenseReportApprovalActors(String(report.id))
                    .then((actors) => {
                        if (cancelled) return;
                        setApprovalSteps(buildFallbackApprovalSteps(report, actors || {}));
                        setCanPostApprovalActions(
                            Boolean(
                                report.status === 'Submitted' &&
                                report.currentApproverId &&
                                user &&
                                String(report.currentApproverId) === String(user.id)
                            )
                        );
                    })
                    .catch(() => {
                        if (!cancelled) {
                            setApprovalSteps([]);
                            setCanPostApprovalActions(false);
                        }
                    });
            });
        return () => {
            cancelled = true;
        };
    }, [isOpen, report, user]);

    const loadReportInvoices = async (reportId: string) => {
        try {
            setInvoicesLoading(true);
            const fetchedInvoices = await api.getExpenseReportInvoices(reportId);
            setReportInvoices(Array.isArray(fetchedInvoices) ? fetchedInvoices : []);
        } catch (err) {
            console.error('Failed to load report invoices', err);
            setReportInvoices([]);
        } finally {
            setInvoicesLoading(false);
        }
    };

    const loadReportOwnerBankInfo = async (reportId: string) => {
        try {
            setBankInfoLoading(true);
            const data = await api.getExpenseReportBankAccount(reportId);
            setBankInfo(data || null);
        } catch (error) {
            console.error('Failed to load report owner bank account information', error);
            setBankInfo(null);
        } finally {
            setBankInfoLoading(false);
        }
    };

    const getStatusBadge = (status: string) => {
        switch (status) {
            case 'Approved':
            case 'Paid':
                return <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-sm font-medium bg-green-100 text-green-700"><CheckCircle2 size={16} /> {status}</span>;
            case 'Rejected':
                return <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-sm font-medium bg-red-100 text-red-700"><XCircle size={16} /> {status}</span>;
            case 'Submitted':
                return <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-sm font-medium bg-blue-100 text-blue-700"><AlertCircle size={16} /> {status}</span>;
            case 'Draft':
                return <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-sm font-medium bg-gray-100 text-gray-700"><FileText size={16} /> {status}</span>;
            default:
                return <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-sm font-medium bg-amber-100 text-amber-700"><Clock size={16} /> {status}</span>;
        }
    };

    const handleWithdraw = async () => {
        if (!report) return;
        try {
            setIsProcessing(true);
            await api.withdrawExpenseReport(report.id);
            if (onActionComplete) onActionComplete();
            onClose();
        } catch (e) {
            console.error(e);
        } finally {
            setIsProcessing(false);
        }
    };

    const handleSubmit = async () => {
        if (!report) return;
        try {
            setIsProcessing(true);
            await api.submitExpenseReport(report.id);
            if (onActionComplete) onActionComplete();
            onClose();
        } catch (e) {
            console.error(e);
        } finally {
            setIsProcessing(false);
        }
    };

    const handleDelete = () => {
        setIsDeleteModalOpen(true);
    };

    const confirmDelete = async () => {
        if (!report) return;
        try {
            setIsProcessing(true);
            await api.deleteExpenseReport(report.id);
            if (onActionComplete) onActionComplete();
            onClose();
        } catch (e) {
            console.error(e);
        } finally {
            setIsProcessing(false);
            setIsDeleteModalOpen(false);
        }
    };

    const [showRejectModal, setShowRejectModal] = useState(false);
    const [rejectReason, setRejectReason] = useState('');
    const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
    const [showApproveConfirm, setShowApproveConfirm] = useState(false);
    const [approvalActionLoading, setApprovalActionLoading] = useState<'approve' | 'reject' | null>(null);

    // ... (existing helper methods)

    const handleApprovalAction = async (action: 'approve' | 'reject') => {
        if (!report) return;

        if (action === 'reject') {
            setRejectReason('');
            setShowRejectModal(true);
            return;
        }

        if (action === 'approve') {
            setShowApproveConfirm(true);
            return;
        }
    };

    const confirmApprove = async () => {
        if (!report) return;
        try {
            setIsProcessing(true);
            setApprovalActionLoading('approve');
            await api.approveExpenseReport(report.id);
            if (onActionComplete) onActionComplete();
            onClose();
            setShowApproveConfirm(false);
        } catch (e: any) {
            console.error(e);
            showError('Operation failed: ' + (e.response?.data?.error || e.message));
        } finally {
            setIsProcessing(false);
            setApprovalActionLoading(null);
        }
    };

    const confirmReject = async () => {
        if (!report) return;
        try {
            setIsProcessing(true);
            setApprovalActionLoading('reject');
            await api.rejectExpenseReport(report.id, rejectReason);
            setShowRejectModal(false);
            if (onActionComplete) onActionComplete();
            onClose();
        } catch (e: any) {
            console.error(e);
            showError('Rejection failed: ' + (e.response?.data?.error || e.message));
        } finally {
            setIsProcessing(false);
            setApprovalActionLoading(null);
        }
    };

    const handleSaveUpdate = async () => {
        if (!report) return;
        try {
            setIsProcessing(true);
            await api.updateExpenseReport(report.id, {
                title: editForm.title,
                description: editForm.description
            });
            reportUsage('EXPENSE_CLAIM', 'edit');
            setIsEditing(false);
            if (onActionComplete) onActionComplete();
        } catch (e) {
            console.error(e);
            showError('Update failed: ' + (e as any).message);
        } finally {
            setIsProcessing(false);
        }
    };

    // ... (existing update logic)

    // ... (existing helper methods)

    const showApprovalActions = canPostApprovalActions;
    const displayedApprovalSteps = useMemo(
        () =>
            approvalSteps.map((step) => ({
                key: step.key,
                label: step.label,
                assigneeName: step.assigneeName || '-',
                assigneeAvatarUrl: step.assigneeAvatarUrl || null,
                state: step.state
            })),
        [approvalSteps]
    );
    const relatedInvoices = useMemo(() => reportInvoices, [reportInvoices]);
    const sectionTitleClass = 'text-sm font-semibold text-gray-500 uppercase tracking-wider mb-4 flex items-center gap-2';
    if (!report) return null;

    return (
        <>
            {/* Drawer */}
            <StandardDrawer
                isOpen={isOpen}
                onClose={() => !isProcessing && onClose()}
                title={t('expense.reportDrawer.title')}
                headerIcon={<FileStack size={22} className="text-gray-400" />}
                headerActions={
                    report.status === 'Draft' && user && String(report.userId) === String(user.id) && !isEditing ? (
                        <button
                            type="button"
                            onClick={() => setIsEditing(true)}
                            disabled={isProcessing}
                            className="px-3 py-1.5 rounded-lg bg-white text-blue-700 text-xs font-semibold hover:bg-blue-50 transition-colors disabled:opacity-50 inline-flex items-center gap-1.5"
                        >
                            <Edit2 size={14} />
                            {t('expense.common.edit')}
                        </button>
                    ) : undefined
                }
                footer={
                    <div className="w-full flex justify-between gap-3">
                        <div>
                            {report.status === 'Draft' && user && String(report.userId) === String(user.id) && (
                                <button
                                    onClick={handleDelete}
                                    disabled={isProcessing}
                                    className="px-6 py-2 bg-red-50 text-red-600 border border-red-200 rounded-lg hover:bg-red-100 transition-colors font-medium shadow-sm disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                                >
                                    {isProcessing ? <Loader2 className="animate-spin" size={18} /> : null}
                                    {t('expense.common.delete')}
                                </button>
                            )}
                        </div>
                        <div className="flex gap-3 ml-auto">
                            {showApprovalActions && (
                                <div className="flex gap-2">
                                    <button
                                        onClick={() => handleApprovalAction('reject')}
                                        disabled={isProcessing}
                                        className="px-6 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors font-medium shadow-sm disabled:opacity-50 flex items-center gap-2"
                                    >
                                        {isProcessing && approvalActionLoading === 'reject' ? <Loader2 className="animate-spin" size={18} /> : null}
                                        {t('expense.actions.reject')}
                                    </button>
                                    <button
                                        onClick={() => handleApprovalAction('approve')}
                                        disabled={isProcessing}
                                        className="px-6 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors font-medium shadow-sm disabled:opacity-50 flex items-center gap-2"
                                    >
                                        {isProcessing && approvalActionLoading === 'approve' ? <Loader2 className="animate-spin" size={18} /> : null}
                                        {t('expense.actions.approve')}
                                    </button>
                                </div>
                            )}

                            {report.status === 'Submitted' && user && String(report.userId) === String(user.id) && (
                                <button
                                    onClick={handleWithdraw}
                                    disabled={isProcessing}
                                    className="px-6 py-2 bg-orange-50 text-orange-600 border border-orange-200 rounded-lg hover:bg-orange-100 transition-colors font-medium shadow-sm disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                                >
                                    {isProcessing ? <Loader2 className="animate-spin" size={18} /> : null}
                                    {t('expense.actions.withdraw')}
                                </button>
                            )}

                            {report.status === 'Draft' && user && String(report.userId) === String(user.id) && (
                                <button
                                    onClick={handleSubmit}
                                    disabled={isProcessing}
                                    className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium shadow-sm disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                                >
                                    {isProcessing ? <Loader2 className="animate-spin" size={18} /> : null}
                                    {t('expense.actions.submit')}
                                </button>
                            )}

                            <button
                                onClick={onClose}
                                disabled={isProcessing}
                                className="px-6 py-2 bg-white border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors font-medium shadow-sm disabled:opacity-50"
                            >
                                {t('expense.common.close')}
                            </button>
                        </div>
                    </div>
                }
            >
                <div className="space-y-5">
                    <ApprovalChainCard
                        title={t('expense.reportDrawer.approvalChain')}
                        steps={displayedApprovalSteps}
                        emptyText={t('expense.common.noData') || 'No approval workflow steps available.'}
                        rejectionTitle={t('expense.reportDrawer.rejectedTitle')}
                        rejectionReasonLabel={t('expense.reportDrawer.rejectionReason')}
                        rejectionReason={report.status === 'Rejected' ? (report as any).rejectionReason : undefined}
                    />

                    {/* Submitter Profile */}
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                        <h4 className={sectionTitleClass}>
                            <UserRound size={16} className="text-gray-400" />
                            {t('expense.reportDrawer.submitter') || 'Submitter'}
                        </h4>
                        <div className="flex items-center gap-3">
                            {(() => {
                                const subUrl = getPrivateAvatarProxyUrl(report.userAvatarUrl);
                                const subLabel = String(report.userName || report.userId || '?');
                                const subInitials = subLabel.slice(0, 2).toUpperCase();
                                return subUrl && subUrl.length > 10 ? (
                                    <img
                                        src={subUrl}
                                        alt={report.userName || `User ${report.userId}`}
                                        className="w-10 h-10 rounded-full object-cover border border-gray-100"
                                    />
                                ) : (
                                    <div className="w-10 h-10 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center font-semibold border border-blue-200">
                                        {subInitials}
                                    </div>
                                );
                            })()}
                            <div className="min-w-0">
                                <p className="text-sm font-semibold text-gray-800 truncate">
                                    {report.userName || `User ${report.userId}`}
                                </p>
                            </div>
                        </div>
                    </div>

                    {/* Basic Info */}
                    <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm space-y-4 relative">
                        <h4 className={sectionTitleClass}>
                            <FileText size={16} className="text-gray-400" />
                            {t('expense.reportDrawer.reportDetails') || 'Report Details'}
                        </h4>
                        <div className="flex justify-between items-start">
                            <div className="flex-1 mr-8">
                                {isEditing ? (
                                    <div className="space-y-3">
                                        <div>
                                            <label className="block text-xs font-medium text-gray-500 mb-1">{t('expense.createReport.reportTitle')}</label>
                                            <input
                                                type="text"
                                                className="w-full border border-gray-300 rounded px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                                                value={editForm.title}
                                                onChange={e => setEditForm(prev => ({ ...prev, title: e.target.value }))}
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-xs font-medium text-gray-500 mb-1">{t('expense.createReport.description')}</label>
                                            <textarea
                                                className="w-full border border-gray-300 rounded px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none resize-none h-20"
                                                value={editForm.description}
                                                onChange={e => setEditForm(prev => ({ ...prev, description: e.target.value }))}
                                            />
                                        </div>
                                        <div className="flex gap-2 justify-end">
                                            <button
                                                onClick={() => setIsEditing(false)}
                                                className="px-3 py-1 text-xs text-gray-600 hover:bg-gray-100 rounded"
                                            >
                                                {t('expense.common.cancel')}
                                            </button>
                                            <button
                                                onClick={handleSaveUpdate}
                                                disabled={!editForm.title.trim()}
                                                className="px-3 py-1 text-xs bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50"
                                            >
                                                {t('expense.common.save')}
                                            </button>
                                        </div>
                                    </div>
                                ) : (
                                    <>
                                        <div className="flex items-center gap-2 mb-1">
                                            <h1 className="text-2xl font-bold text-gray-900">{report.title}</h1>
                                        </div>
                                        <p className="text-gray-500 text-sm">{report.description || (t('expense.reportDrawer.noDescription') || 'No description provided.')}</p>
                                    </>
                                )}
                            </div>
                            {!isEditing && (
                                <div>
                                    {getStatusBadge(report.status)}
                                </div>
                            )}
                        </div>

                        {!isEditing && (
                            <div className="grid grid-cols-2 gap-4 mt-4 text-sm">
                                <div className="flex items-center gap-2 text-gray-600">
                                    <Calendar size={16} className="text-gray-400" />
                                    <span>{t('expense.invoices.drawer.created')} {new Date(report.createdAt).toLocaleDateString()}</span>
                                </div>
                                <div className="flex flex-col items-end">
                                    <div className="flex items-center gap-1">
                                        <span className="font-semibold text-gray-900 text-lg">
                                            {new Intl.NumberFormat(language === 'zh' ? 'zh-CN' : 'en-US', {
                                                style: 'currency',
                                                currency: report.currency || 'CNY',
                                                minimumFractionDigits: 2
                                            }).format(Number(report.totalAmount))}
                                        </span>
                                    </div>
                                    {report.currency === 'CNY' && (
                                        <span className="text-xs text-gray-500 font-medium">
                                            {digitToChinese(report.totalAmount)}
                                        </span>
                                    )}
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Current User Bank Account Information */}
                    <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm">
                        <h4 className={sectionTitleClass}>
                            <Landmark size={16} className="text-gray-400" />
                            {t('hr.tab.bankAccount')}
                        </h4>
                        {bankInfoLoading ? (
                            <div className="text-sm text-gray-500">{t('expense.common.loading')}</div>
                        ) : (
                            <div className="grid grid-cols-2 gap-4 text-sm">
                                <div>
                                    <div className="text-xs font-medium text-gray-500 mb-1">{t('hr.field.bankCardNumber')}</div>
                                    <div className="text-gray-800 break-all">{bankInfo?.bankCardNumber || '-'}</div>
                                </div>
                                <div>
                                    <div className="text-xs font-medium text-gray-500 mb-1">{t('hr.field.bankName')}</div>
                                    <div className="text-gray-800">{bankInfo?.bankName || '-'}</div>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Related Invoices */}
                    <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
                        <div className="px-6 py-4 border-b border-gray-100 bg-gray-50 flex justify-between items-center">
                            <h4 className="font-semibold text-gray-700 inline-flex items-center gap-2">
                                <FileText size={16} className="text-gray-400" />
                                {t('expense.claimModal.attachments') || 'Related Invoices'}
                            </h4>
                            <span className="text-xs font-medium bg-gray-200 text-gray-600 px-2 py-1 rounded-full">
                                {relatedInvoices.length} {t('expense.reportDrawer.items') || 'Items'}
                            </span>
                        </div>
                        {invoicesLoading ? (
                            <div className="p-8 text-center text-gray-500">{t('expense.common.loading')}</div>
                        ) : relatedInvoices.length === 0 ? (
                            <div className="p-8 text-center text-gray-500">{t('expense.claims.noClaims')}</div>
                        ) : (
                            <div className="divide-y divide-gray-100">
                                {relatedInvoices.map((invoice, idx) => {
                                    const previewUrl = resolveReportInvoicePreviewUrl(invoice);
                                    return (
                                        <div key={`${invoice.id || invoice.invoiceId || idx}`} className="px-6 py-4">
                                            <div className="flex items-center justify-between p-3 bg-gray-50 rounded-lg border border-gray-100">
                                                <div className="flex items-center gap-3 overflow-hidden">
                                                    <div className={`p-2 bg-white rounded border border-gray-200 ${invoice.type?.includes('pdf')
                                                        ? 'text-red-600'
                                                        : invoice.type?.includes('image') || /\.(jpg|jpeg|png|gif|webp)$/i.test(invoice.name || '')
                                                            ? 'text-green-600'
                                                            : 'text-blue-600'
                                                        }`}>
                                                        {invoice.type?.includes('pdf') ? (
                                                            <FileText size={18} />
                                                        ) : invoice.type?.includes('image') || /\.(jpg|jpeg|png|gif|webp)$/i.test(invoice.name || '') ? (
                                                            <Image size={18} />
                                                        ) : (
                                                            <FileIcon size={18} />
                                                        )}
                                                    </div>
                                                    <div className="min-w-0">
                                                        <div className="text-sm font-medium text-gray-700 truncate">{invoice.name || 'Attachment'}</div>
                                                        {Boolean(invoice.invoiceNumber || invoice.invoiceSeller || invoice.invoiceAmount || invoice.invoiceDate || invoice.invoiceType || invoice.invoiceCity) && (
                                                            <div className="mt-1 text-xs text-gray-500 bg-blue-50/50 p-2 rounded border border-blue-100 grid grid-cols-2 gap-x-4 gap-y-1">
                                                                {invoice.invoiceType && <div className="col-span-2 font-bold text-blue-800 border-b border-blue-100 pb-1 mb-1">{invoice.invoiceType}</div>}
                                                                {invoice.invoiceNumber && <div><span className="font-semibold">{t('expense.claimModal.invoiceNumber')}:</span> {invoice.invoiceNumber}</div>}
                                                                {invoice.invoiceDate && <div><span className="font-semibold">{t('expense.claimModal.invoiceDate')}:</span> {invoice.invoiceDate}</div>}
                                                                {invoice.invoiceAmount && <div><span className="font-semibold">{t('expense.claimModal.invoiceAmount')}:</span> {invoice.invoiceAmount}</div>}
                                                                {invoice.invoiceCity && <div><span className="font-semibold">{t('expense.claimModal.invoiceCity')}:</span> {invoice.invoiceCity}</div>}
                                                                {invoice.invoiceSeller && <div className="col-span-2 truncate" title={invoice.invoiceSeller}><span className="font-semibold">{t('expense.claimModal.invoiceSeller')}:</span> {invoice.invoiceSeller}</div>}
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    {previewUrl && (
                                                        <button
                                                            type="button"
                                                            onClick={() => setPreviewFile({ url: previewUrl, name: invoice.name || 'Attachment', type: invoice.type || '' })}
                                                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-blue-600 bg-blue-50 border border-blue-100 rounded hover:bg-blue-100 transition-colors"
                                                            title={t('expense.claimModal.preview') || 'Preview'}
                                                        >
                                                            <Eye size={18} />
                                                            <span>{t('expense.claimModal.preview') || 'Preview'}</span>
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </div>
            </StandardDrawer>
            <PrivateOssFilePreview file={previewFile} onClose={() => setPreviewFile(null)} />
            {/* Rejection Reason Modal */}
            {showRejectModal && typeof document !== 'undefined' && createPortal((
                <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
                    <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setShowRejectModal(false)} />
                    <div className="relative bg-white rounded-xl shadow-2xl w-full max-w-md p-6 animate-scale-in">
                        <div className="flex items-center gap-3 text-red-600 mb-4">
                            <AlertCircle size={24} />
                            <h3 className="text-lg font-bold">{t('expense.rejectModal.title')}</h3>
                        </div>

                        <p className="text-gray-600 text-sm mb-4">
                            {t('expense.rejectModal.description')}
                        </p>

                        <textarea
                            className="w-full border border-gray-300 rounded-lg p-3 text-sm focus:ring-2 focus:ring-red-500 focus:border-red-500 outline-none resize-none min-h-[100px] mb-4"
                            placeholder={t('expense.rejectModal.placeholder')}
                            value={rejectReason}
                            onChange={(e) => setRejectReason(e.target.value)}
                            autoFocus
                        />

                        <div className="flex justify-end gap-3">
                            <button
                                onClick={() => setShowRejectModal(false)}
                                disabled={isProcessing}
                                className="px-4 py-2 text-gray-700 hover:bg-gray-100 rounded-lg transition-colors text-sm font-medium"
                            >
                                {t('expense.common.cancel')}
                            </button>
                            <button
                                onClick={confirmReject}
                                disabled={isProcessing || !rejectReason.trim()}
                                className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                            >
                                {isProcessing && approvalActionLoading === 'reject' ? <Loader2 size={16} className="animate-spin" /> : null}
                                {t('expense.rejectModal.confirm')}
                            </button>
                        </div>
                    </div>
                </div>
            ), document.body)}
            {/* Delete Confirmation Modal */}
            <DeleteConfirmationModal
                isOpen={isDeleteModalOpen}
                onClose={() => setIsDeleteModalOpen(false)}
                onConfirm={confirmDelete}
                title={t('expense.deleteModal.reportTitle')}
                message={t('expense.deleteModal.reportMessage')}
            />
            {/* Approve Confirmation Modal */}
            <ConfirmDialog
                isOpen={showApproveConfirm}
                onCancel={() => setShowApproveConfirm(false)}
                onConfirm={confirmApprove}
                title={t('expense.reportDrawer.approveTitle')}
                message={t('expense.reportDrawer.approveConfirmMessage')}
                variant="info"
                confirmText={t('expense.actions.approve')}
                isLoading={isProcessing && approvalActionLoading === 'approve'}
            />

            {/* Error Dialog */}
            <ConfirmDialog {...dialogConfig} onCancel={closeDialog} />
        </>
    );
};

export default ExpenseReportDrawer;
