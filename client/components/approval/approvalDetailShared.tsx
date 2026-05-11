import React from 'react';
import { Banknote, Copy, FileText } from 'lucide-react';
import { ApprovalCenterRecordDetail } from '../../types';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { getPrivateAvatarProxyUrl } from '../../utils/avatar';
import ApprovalWorkflowShell, {
    ApprovalWorkflowStep,
    ApprovalWorkflowStepState
} from './ApprovalWorkflowShell';

/** Lowercase approval-center record status → badge (matches detail API). */
export const getApprovalDetailStatusBadgeClass = (status: string) => {
    const s = String(status || '').toLowerCase();
    switch (s) {
        case 'pending':
            return 'bg-yellow-100 text-yellow-800 border-yellow-200';
        case 'approved':
            return 'bg-green-100 text-green-800 border-green-200';
        case 'rejected':
            return 'bg-red-100 text-red-800 border-red-200';
        case 'withdraw':
            return 'bg-gray-100 text-gray-800 border-gray-200';
        default:
            return 'bg-gray-100 text-gray-800 border-gray-200';
    }
};

export const buildFallbackApprovalSteps = (
    detail: ApprovalCenterRecordDetail,
    t: (key: string, fallback?: string) => string
): ApprovalWorkflowStep[] => {
    const st = detail.status;
    const s2: ApprovalWorkflowStepState =
        st === 'pending' ? 'current' : st === 'approved' ? 'done' : st === 'rejected' ? 'rejected' : 'done';
    const s3: ApprovalWorkflowStepState =
        st === 'pending' ? 'upcoming' : st === 'approved' ? 'done' : st === 'rejected' ? 'upcoming' : 'done';
    return [
        {
            key: 'submitted',
            label: t('approvalCenter.drawer.node.submitted') || 'Submitted',
            assigneeName: detail.submittedMemberName || detail.creator,
            state: 'done'
        },
        {
            key: 'review',
            label: t('approvalCenter.drawer.node.review') || 'Review',
            assigneeName: detail.reviewMemberName,
            state: s2
        },
        {
            key: 'final',
            label: t('approvalCenter.drawer.node.final') || 'Final',
            assigneeName: detail.finalMemberName,
            state: s3
        }
    ];
};

export const mapDetailToWorkflowSteps = (
    d: ApprovalCenterRecordDetail,
    t: (key: string, fallback?: string) => string
): ApprovalWorkflowStep[] => {
    if (d.approvalSteps && d.approvalSteps.length > 0) {
        return d.approvalSteps.map((s) => ({
            key: s.key,
            label: s.label,
            assigneeName: s.assigneeName,
            state: s.state as ApprovalWorkflowStepState
        }));
    }
    return buildFallbackApprovalSteps(d, t);
};

export const formatApprovalDetailDate = (d: string | null | undefined) => {
    if (!d) return '-';
    const date = new Date(d);
    if (Number.isNaN(date.getTime())) return String(d);
    return date.toLocaleString();
};

type TFn = (key: string, fallback?: string) => string;

function formatSnapshotKeyLabel(raw: string): string {
    const s = String(raw || '').trim();
    if (!s) return raw;
    return s
        .replace(/([A-Z])/g, ' $1')
        .replace(/_/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/^./, (c) => c.toUpperCase());
}

const CopyableFieldRow: React.FC<{ label: string; value: string | null | undefined }> = ({ label, value }) => {
    const v = value != null && String(value).trim() !== '' ? String(value).trim() : '';
    const { showNotification } = useNotification();
    const { t } = useLanguage();
    if (!v) return null;
    return (
        <div className="flex items-start gap-3 justify-between">
            <div className="min-w-0 flex-1">
                <div className="text-xs text-gray-500">{label}</div>
                <div className="mt-1 text-sm text-gray-900 break-all whitespace-pre-wrap">{v}</div>
            </div>
            <button
                type="button"
                className="shrink-0 inline-flex items-center justify-center p-1.5 rounded-lg border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 hover:text-blue-600 hover:border-blue-200"
                onClick={async () => {
                    try {
                        await navigator.clipboard.writeText(v);
                        showNotification(t('common.copied') || 'Copied', 'success');
                    } catch {
                        showNotification(t('common.copyFailed') || 'Failed to copy', 'error');
                    }
                }}
                aria-label={t('approvalCenter.drawer.payment.copyAria') || 'Copy'}
            >
                <Copy size={16} strokeWidth={2} aria-hidden />
            </button>
        </div>
    );
};

interface ApprovalDetailSummarySectionProps {
    detail: ApprovalCenterRecordDetail;
    t: TFn;
    getWorkflowTypeLabel: (value: string) => string;
    getStatusLabel: (value: string) => string;
    cardClassName?: string;
    titleInsideCard?: boolean;
    hideTitle?: boolean;
}

export const ApprovalDetailSummarySection: React.FC<ApprovalDetailSummarySectionProps> = ({
    detail,
    t,
    getWorkflowTypeLabel,
    getStatusLabel,
    cardClassName,
    titleInsideCard,
    hideTitle
}) => (
    <div>
        {!titleInsideCard && !hideTitle ? (
            <div className="text-xs font-semibold text-gray-700 mb-3">
                {t('approvalCenter.drawer.section.summary') || 'Summary'}
            </div>
        ) : null}
        <div className={cardClassName || 'rounded-xl border border-gray-200 bg-white p-4'}>
            {titleInsideCard && !hideTitle ? (
                <div className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-4 inline-flex items-center gap-2">
                    <FileText size={16} className="text-gray-400" />
                    {t('approvalCenter.drawer.section.summary') || 'Summary'}
                </div>
            ) : null}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                <div>
                    <div className="text-xs text-gray-500">{t('approvalCenter.column.workflowType') || 'Workflow Type'}</div>
                    <div className="mt-1 text-gray-900">{getWorkflowTypeLabel(detail.workflowType)}</div>
                </div>
                <div>
                    <div className="text-xs text-gray-500">{t('approvalCenter.column.status') || 'Status'}</div>
                    <div className="mt-1">
                        <span
                            className={`inline-flex items-center px-2.5 py-1 rounded-full border text-xs font-medium ${getApprovalDetailStatusBadgeClass(detail.status)}`}
                        >
                            {getStatusLabel(detail.status)}
                        </span>
                    </div>
                </div>
                <div>
                    <div className="text-xs text-gray-500">{t('approvalCenter.column.createdDate') || 'Created Date'}</div>
                    <div className="mt-1 text-gray-900">{formatApprovalDetailDate(detail.createdDate)}</div>
                </div>
                <div>
                    <div className="text-xs text-gray-500">{t('approvalCenter.column.pendingDate') || 'Pending Date'}</div>
                    <div className="mt-1 text-gray-900">{formatApprovalDetailDate(detail.pendingDate)}</div>
                </div>
                <div className="md:col-span-2">
                    <div className="text-xs text-gray-500">{t('approvalCenter.column.creator') || 'Creator'}</div>
                    <div className="mt-1 inline-flex items-center gap-2 text-gray-900">
                        {(() => {
                            const dUrl = getPrivateAvatarProxyUrl(detail.creatorAvatarUrl);
                            const dName = detail.creator || '?';
                            const dInitials = dName.slice(0, 2).toUpperCase();
                            return dUrl && dUrl.length > 10 ? (
                                <img
                                    src={dUrl}
                                    alt={detail.creator || 'User'}
                                    className="w-6 h-6 rounded-full object-cover border border-gray-100"
                                />
                            ) : (
                                <div className="w-6 h-6 rounded-full bg-gray-100 text-gray-600 flex items-center justify-center text-[10px] font-semibold border border-gray-200">
                                    {dInitials}
                                </div>
                            );
                        })()}
                        <span>{detail.creator || '-'}</span>
                    </div>
                </div>
            </div>
        </div>
    </div>
);

/** Generic payment / vendor payment (non-employee-loan) detail grid — kept for forward compatibility. */
export const ApprovalPaymentDetailSection: React.FC<{ detail: ApprovalCenterRecordDetail; t: TFn }> = ({
    detail,
    t
}) => (
    <div>
        <div className="text-xs font-semibold text-gray-700 mb-3">
            {t('approvalCenter.drawer.section.detail') || 'Approval content'}
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                <div className="md:col-span-2">
                    <div className="text-xs text-gray-500">{t('approvalCenter.drawer.payment.item') || 'Payment Item'}</div>
                    <div className="mt-1 text-gray-900 whitespace-pre-wrap">{detail.paymentItem || '-'}</div>
                </div>
                <div>
                    <div className="text-xs text-gray-500">{t('approvalCenter.drawer.payment.type') || 'Payment Type'}</div>
                    <div className="mt-1 text-gray-900">{detail.paymentType || '-'}</div>
                </div>
                <div>
                    <div className="text-xs text-gray-500">{t('approvalCenter.drawer.payment.quantity') || 'Quantity'}</div>
                    <div className="mt-1 text-gray-900">{detail.quantity ?? '-'}</div>
                </div>
                <div>
                    <div className="text-xs text-gray-500">{t('approvalCenter.drawer.payment.amount') || 'Amount'}</div>
                    <div className="mt-1 text-gray-900">{`${detail.currency || ''} ${Number(detail.amount || 0).toLocaleString()}`}</div>
                </div>
                <div className="md:col-span-2">
                    <div className="text-xs text-gray-500">{t('approvalCenter.drawer.payment.description') || 'Description'}</div>
                    <div className="mt-1 text-gray-900 whitespace-pre-wrap">{detail.description || '-'}</div>
                </div>
                <div className="md:col-span-2">
                    <div className="text-xs text-gray-500">{t('approvalCenter.drawer.payment.notes') || 'Notes'}</div>
                    <div className="mt-1 text-gray-900 whitespace-pre-wrap">{detail.notes || '-'}</div>
                </div>
            </div>
        </div>
    </div>
);

/**
 * Employee loan advance — same field order and card chrome as Approval Center payment detail for `workflowType: payment`.
 * Section title 「审批内容」 is rendered by the parent (matches Approval Center drawer).
 */
export const ApprovalEmployeeLoanPaymentDetailSection: React.FC<{
    detail: ApprovalCenterRecordDetail;
    t: TFn;
    cardClassName?: string;
    titleInsideCard?: boolean;
}> = ({ detail, t, cardClassName, titleInsideCard }) => {
    const repayment =
        detail.repaymentNote != null && String(detail.repaymentNote).trim() !== ''
            ? String(detail.repaymentNote)
            : (detail.notes || '');
    const counterparty =
        detail.counterpartyDisplay != null && String(detail.counterpartyDisplay).trim() !== ''
            ? String(detail.counterpartyDisplay)
            : (detail.description || '');
    const previewRaw = (detail.payeePreviewLine || '').trim();
    const showPreview = previewRaw.length > 0 && previewRaw !== counterparty.trim();
    const cp = detail.counterpartyDetail;

    return (
        <div className={cardClassName || 'rounded-xl border border-gray-200 bg-white p-4'}>
            {titleInsideCard ? (
                <div className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-4 inline-flex items-center gap-2">
                    <Banknote size={16} className="text-gray-400" />
                    {t('approvalCenter.drawer.section.detail') || 'Approval content'}
                </div>
            ) : null}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                <div className="md:col-span-2">
                    <div className="text-xs text-gray-500">{t('employeeLoan.advanceDrawer.purpose')}</div>
                    <div className="mt-1 text-gray-900 whitespace-pre-wrap">{detail.paymentItem || '-'}</div>
                </div>
                <div>
                    <div className="text-xs text-gray-500">{t('approvalCenter.drawer.payment.amount') || 'Amount'}</div>
                    <div className="mt-1 text-gray-900">{`${detail.currency || ''} ${Number(detail.amount || 0).toLocaleString()}`}</div>
                </div>
                <div>
                    <div className="text-xs text-gray-500">{t('employeeLoan.advanceDrawer.currency')}</div>
                    <div className="mt-1 text-gray-900">{detail.currency || 'CNY'}</div>
                </div>
                <div className="md:col-span-2">
                    <div className="text-xs text-gray-500">{t('employeeLoan.advanceDrawer.repaymentNote')}</div>
                    <div className="mt-1 text-gray-900 whitespace-pre-wrap">{repayment || '—'}</div>
                </div>
                <div className="md:col-span-2">
                    <div className="rounded-xl border border-gray-100 bg-gray-50/80 p-4">
                        <div className="text-xs font-semibold text-gray-700 mb-3">
                            {t('employeeLoan.advanceDrawer.counterpartyEntity')}
                        </div>
                        {cp ? (
                            <div className="space-y-4">
                                <CopyableFieldRow
                                    label={t('approvalCenter.drawer.payment.entityName')}
                                    value={cp.entityName}
                                />
                                <CopyableFieldRow
                                    label={t('approvalCenter.drawer.payment.bankCardNumber')}
                                    value={cp.accountNumber}
                                />
                                <CopyableFieldRow
                                    label={t('approvalCenter.drawer.payment.alipayAccount')}
                                    value={cp.alipayLogonId}
                                />
                                <CopyableFieldRow
                                    label={t('employeeLoan.advanceDrawer.bankName')}
                                    value={cp.bankName}
                                />
                                <CopyableFieldRow
                                    label={t('approvalCenter.drawer.payment.branchName')}
                                    value={cp.branchName}
                                />
                                <CopyableFieldRow
                                    label={t('employeeLoan.advanceDrawer.accountHolder')}
                                    value={cp.accountHolder}
                                />
                                <CopyableFieldRow
                                    label={t('approvalCenter.drawer.payment.cnapsCode')}
                                    value={cp.cnapsCode}
                                />
                                <CopyableFieldRow
                                    label={t('approvalCenter.drawer.payment.bankRegion')}
                                    value={cp.bankRegion}
                                />
                                <CopyableFieldRow
                                    label={t('approvalCenter.drawer.payment.entityType')}
                                    value={cp.entityType}
                                />
                                <CopyableFieldRow
                                    label={t('approvalCenter.drawer.payment.entityId')}
                                    value={cp.entityId}
                                />
                                <CopyableFieldRow
                                    label={t('approvalCenter.drawer.payment.entityRemark')}
                                    value={cp.entityRemark}
                                />
                                <CopyableFieldRow
                                    label={t('approvalCenter.drawer.payment.accountId')}
                                    value={cp.accountId}
                                />
                                <CopyableFieldRow
                                    label={t('approvalCenter.drawer.payment.accountType')}
                                    value={cp.accountType}
                                />
                                <CopyableFieldRow
                                    label={t('approvalCenter.drawer.payment.displayPayeeLine')}
                                    value={cp.displayPayeeLine}
                                />
                                {(cp.snapshotFields || []).map((sf) => (
                                    <CopyableFieldRow
                                        key={sf.key}
                                        label={
                                            t('approvalCenter.drawer.payment.snapshotField').replace(
                                                '{key}',
                                                formatSnapshotKeyLabel(sf.key)
                                            ) || formatSnapshotKeyLabel(sf.key)
                                        }
                                        value={sf.value}
                                    />
                                ))}
                            </div>
                        ) : (
                            <div className="space-y-4">
                                <CopyableFieldRow
                                    label={t('employeeLoan.advanceDrawer.counterpartyEntity')}
                                    value={counterparty}
                                />
                                {showPreview ? (
                                    <CopyableFieldRow
                                        label={t('employeeLoan.advanceDrawer.counterpartyPayeePreview')}
                                        value={previewRaw}
                                    />
                                ) : null}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};

export { ApprovalWorkflowShell };
