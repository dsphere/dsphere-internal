import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Send, CheckCircle, XCircle, FileSpreadsheet, Undo2, Banknote, ExternalLink } from 'lucide-react';
import { api } from '../../../services/api';
import { useAuth } from '../../../contexts/useAuth';
import { useLanguage } from '../../../contexts/useLanguage';
import {
    fillTemplate,
    translateRecordStatus,
    translateStepStatus,
    canCurrentUserActOnPendingWriteoffStep
} from './employeeLoanLabels';
import PriceInput from '../../uicontrols/PriceInput';
import ConfirmDialog from '../../uicontrols/ConfirmDialog';
import StandardDrawer from '../../uicontrols/StandardDrawer';
import WriteoffAllocationEditor, {
    AllocationLine,
    EligibleAdvance
} from './components/WriteoffAllocationEditor';
import WriteoffInvoiceAiPanel, { InvoiceAiSnapshot } from './components/WriteoffInvoiceAiPanel';
export interface WriteoffRow {
    id: string;
    userId?: number;
    totalAmount?: number;
    status?: string;
    description?: string | null;
    invoiceAttachmentRefs?: Array<{ url: string; fileName: string }>;
    invoiceAiSnapshot?: InvoiceAiSnapshot | null;
    /** Lines include `advance` when loaded from API (joined pre-payment / 预付款单). */
    allocations?: AllocationLine[];
    writeoffApprovals?: Array<{ stepOrder: number; status: string; approverName?: string | null; approverRole?: string | null }>;
    rejectionReason?: string | null;
    postedAt?: string | null;
}

const WriteoffLinkedAdvancesCard: React.FC<{
    allocations: AllocationLine[];
    onOpenAdvance: (advanceId: number) => void;
}> = ({ allocations, onOpenAdvance }) => {
    const { t } = useLanguage();
    return (
        <div className="border border-emerald-200 rounded-lg p-4 bg-emerald-50/50">
            <div className="flex items-center gap-2 mb-3">
                <Banknote className="text-emerald-700 shrink-0" size={18} />
                <h3 className="text-sm font-semibold text-gray-800">
                    {t('employeeLoan.writeoffDrawer.linkedAdvancesTitle')}
                </h3>
            </div>
            <ul className="space-y-3">
                {allocations.map((row) => (
                    <li
                        key={`${row.advanceId}-${row.sequenceOrder}`}
                        className="rounded-md border border-gray-200 bg-white p-3 text-sm shadow-sm"
                    >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                                <p className="font-medium text-gray-800">
                                    <span className="text-gray-500">{t('employeeLoan.col.id')}</span> #{row.advanceId}
                                    <span className="font-normal text-gray-700">
                                        {' '}
                                        — {row.advance?.purpose?.trim() || '—'}
                                    </span>
                                </p>
                                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600">
                                    {row.advance?.originalAmount != null && Number.isFinite(row.advance.originalAmount) ? (
                                        <span>
                                            {t('employeeLoan.writeoffDrawer.advanceOriginal')}:{' '}
                                            {Number(row.advance.originalAmount).toFixed(2)}{' '}
                                            {row.advance.currency || 'CNY'}
                                        </span>
                                    ) : null}
                                    <span>
                                        {t('employeeLoan.writeoffDrawer.advanceAllocated')}:{' '}
                                        {Number(row.allocatedAmount).toFixed(2)}{' '}
                                        {row.advance?.currency || 'CNY'}
                                    </span>
                                    {row.advance?.status ? (
                                        <span>
                                            {t('employeeLoan.writeoffDrawer.advanceStatus')}:{' '}
                                            {translateRecordStatus(t, String(row.advance.status))}
                                        </span>
                                    ) : null}
                                    {row.advance?.remainingAmount != null && Number.isFinite(row.advance.remainingAmount) ? (
                                        <span>
                                            {t('employeeLoan.writeoffDrawer.advanceRemainingAfter')}:{' '}
                                            {Number(row.advance.remainingAmount).toFixed(2)}{' '}
                                            {row.advance?.currency || 'CNY'}
                                        </span>
                                    ) : null}
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => onOpenAdvance(row.advanceId)}
                                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-emerald-200 bg-white px-2.5 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-50"
                            >
                                {t('employeeLoan.writeoffDrawer.openAdvance')}
                                <ExternalLink size={14} className="opacity-80" />
                            </button>
                        </div>
                    </li>
                ))}
            </ul>
        </div>
    );
};

interface EmployeeLoanWriteoffDrawerProps {
    open: boolean;
    writeoff: WriteoffRow | null;
    isNew: boolean;
    onClose: () => void;
    onSaved: () => void;
}

const EmployeeLoanWriteoffDrawer: React.FC<EmployeeLoanWriteoffDrawerProps> = ({
    open,
    writeoff,
    isNew,
    onClose,
    onSaved
}) => {
    const { t } = useLanguage();
    const navigate = useNavigate();
    const { user } = useAuth();
    const [loading, setLoading] = useState(false);
    const [detail, setDetail] = useState<WriteoffRow | null>(null);
    const [eligible, setEligible] = useState<EligibleAdvance[]>([]);
    const [totalAmount, setTotalAmount] = useState<number | ''>('');
    const [description, setDescription] = useState('');
    const [allocations, setAllocations] = useState<AllocationLine[]>([]);
    const [attachmentRefs, setAttachmentRefs] = useState<Array<{ url: string; fileName: string }>>([]);
    const [aiSnapshot, setAiSnapshot] = useState<InvoiceAiSnapshot | null>(null);
    const [actionError, setActionError] = useState('');
    const [rejectOpen, setRejectOpen] = useState(false);
    const [rejectReason, setRejectReason] = useState('');
    const [withdrawOpen, setWithdrawOpen] = useState(false);

    const handleRemoveAttachment = useCallback((url: string) => {
        setAttachmentRefs((prev) => prev.filter((a) => a.url !== url));
    }, []);

    const loadEligible = useCallback(async () => {
        try {
            const rows = await api.getEmployeeLoanAdvancesEligibleForWriteoff();
            setEligible(Array.isArray(rows) ? rows : []);
        } catch (e) {
            console.error(e);
            setEligible([]);
        }
    }, []);

    const loadDetail = useCallback(async () => {
        if (!writeoff?.id || isNew) {
            setDetail(null);
            return;
        }
        setLoading(true);
        try {
            const full = await api.getEmployeeLoanWriteoffById(String(writeoff.id));
            setDetail(full);
            setTotalAmount(typeof full.totalAmount === 'number' ? full.totalAmount : Number(full.totalAmount) || '');
            setDescription(full.description || '');
            setAllocations(
                Array.isArray(full.allocations)
                    ? full.allocations.map((a: any) => ({
                          advanceId: Number(a.advanceId),
                          sequenceOrder: Number(a.sequenceOrder),
                          allocatedAmount: Number(a.allocatedAmount),
                          advance: a.advance
                              ? {
                                    purpose: a.advance.purpose ?? null,
                                    currency: a.advance.currency ?? null,
                                    originalAmount:
                                        a.advance.originalAmount != null
                                            ? Number(a.advance.originalAmount)
                                            : null,
                                    status: a.advance.status ?? null,
                                    remainingAmount:
                                        a.advance.remainingAmount != null
                                            ? Number(a.advance.remainingAmount)
                                            : null,
                                    paidAt: a.advance.paidAt ?? null
                                }
                              : undefined
                      }))
                    : []
            );
            setAttachmentRefs(Array.isArray(full.invoiceAttachmentRefs) ? full.invoiceAttachmentRefs : []);
            setAiSnapshot(full.invoiceAiSnapshot || null);
        } catch (e) {
            console.error(e);
        } finally {
            setLoading(false);
        }
    }, [writeoff?.id, isNew]);

    useEffect(() => {
        if (!open) return;
        void loadEligible();
        if (isNew) {
            setDetail(null);
            setTotalAmount('');
            setDescription('');
            setAllocations([]);
            setAttachmentRefs([]);
            setAiSnapshot(null);
            return;
        }
        void loadDetail();
    }, [open, isNew, loadDetail, loadEligible]);

    const status = detail?.status || writeoff?.status || '';
    const canEdit = isNew || status === 'draft' || status === 'rejected';
    const userRoleNamesRaw = useMemo(
        () =>
            [
                ...(Array.isArray((user as any)?.roles) ? (user as any).roles : []),
                ...(user?.role ? [user.role] : [])
            ]
                .map((r) => String(r || '').trim())
                .filter(Boolean),
        [user]
    );

    const canActOnPendingWriteoffApproval = useMemo(() => {
        if (status !== 'pending_approval') return false;
        const uid = user?.id != null ? parseInt(String(user.id), 10) : NaN;
        return canCurrentUserActOnPendingWriteoffStep(detail?.writeoffApprovals, uid, userRoleNamesRaw);
    }, [status, detail?.writeoffApprovals, user?.id, userRoleNamesRaw]);

    const isWriteoffOwner = useMemo(() => {
        const uid = user?.id != null ? parseInt(String(user.id), 10) : NaN;
        const ownerId = detail?.userId ?? writeoff?.userId;
        if (!Number.isFinite(uid) || ownerId == null) return false;
        return Number(ownerId) === uid;
    }, [user?.id, detail?.userId, writeoff?.userId]);

    const sumAlloc = allocations.reduce((s, a) => s + Number(a.allocatedAmount || 0), 0);
    const totalNum = typeof totalAmount === 'number' ? totalAmount : parseFloat(String(totalAmount));
    const canSaveDraft = Number.isFinite(totalNum) && totalNum > 0;
    /** Payment total must be ≥ sum of allocations (equal not required). */
    const allocationWithinTotal =
        Number.isFinite(totalNum) && totalNum > 0 && sumAlloc <= totalNum + 0.02;
    const canSubmitWriteoff = allocations.length > 0 && allocationWithinTotal;
    const submitMissingHints = useMemo(() => {
        const hints: string[] = [];
        if (!Number.isFinite(totalNum) || totalNum <= 0) {
            hints.push(t('employeeLoan.writeoffDrawer.totalAmount'));
        }
        if (allocations.length === 0) {
            hints.push(t('employeeLoan.writeoffDrawer.allocations'));
        } else if (!allocationWithinTotal) {
            hints.push(
                fillTemplate(t, 'employeeLoan.writeoffDrawer.allocationExceedsTotal', {
                    sum: sumAlloc.toFixed(2),
                    total: Number.isFinite(totalNum) ? totalNum.toFixed(2) : '0.00'
                })
            );
        }
        return hints;
    }, [allocationWithinTotal, allocations.length, sumAlloc, t, totalNum]);

    const persistBody = () => ({
        totalAmount: typeof totalAmount === 'number' ? totalAmount : parseFloat(String(totalAmount)),
        description: description.trim() || undefined,
        invoiceAttachmentRefs: attachmentRefs.length ? attachmentRefs : undefined,
        invoiceAiSnapshot: aiSnapshot || undefined,
        allocations: allocations.map((a) => ({
            advanceId: a.advanceId,
            sequenceOrder: a.sequenceOrder,
            allocatedAmount: a.allocatedAmount
        }))
    });

    const handleSave = async () => {
        const totalParsed = typeof totalAmount === 'number' ? totalAmount : parseFloat(String(totalAmount));
        if (!Number.isFinite(totalParsed) || totalParsed <= 0) return;
        setActionError('');
        setLoading(true);
        try {
            const body = persistBody();
            if (isNew) {
                const created = await api.createEmployeeLoanWriteoff(body);
                const newId = created?.id != null ? String(created.id) : null;
                onSaved();
                if (newId) {
                    navigate(`/expense/employee-loans/writeoff/${newId}?panel=writeoffs`);
                } else {
                    onClose();
                }
            } else if (writeoff?.id) {
                await api.updateEmployeeLoanWriteoff(String(writeoff.id), body);
                await loadDetail();
                onSaved();
            }
        } catch (e) {
            console.error(e);
            setActionError(
                e && typeof e === 'object' && 'message' in e
                    ? String((e as { message?: string }).message || '')
                    : t('common.saveFailed') || 'Failed to save'
            );
        } finally {
            setLoading(false);
        }
    };

    const handleSubmit = async () => {
        if (!detail?.id && !writeoff?.id) return;
        const id = detail?.id || writeoff?.id;
        if (!canSubmitWriteoff) {
            setActionError(
                submitMissingHints.length > 0
                    ? submitMissingHints.join(' · ')
                    : t('employeeLoan.advanceDrawer.submitFailed') || 'Failed to submit'
            );
            return;
        }
        setActionError('');
        setLoading(true);
        try {
            // Submit should include the latest edited draft payload.
            // Persist first so backend validation runs on current form values.
            if (canEdit) {
                await api.updateEmployeeLoanWriteoff(String(id), persistBody());
            }
            await api.submitEmployeeLoanWriteoff(String(id));
            await loadDetail();
            onSaved();
        } catch (e) {
            console.error(e);
            setActionError(
                e && typeof e === 'object' && 'message' in e
                    ? String((e as { message?: string }).message || '')
                    : t('employeeLoan.advanceDrawer.submitFailed') || 'Failed to submit'
            );
        } finally {
            setLoading(false);
        }
    };

    const handleApprove = async () => {
        const id = detail?.id || writeoff?.id;
        if (!id) return;
        setActionError('');
        setLoading(true);
        try {
            await api.approveEmployeeLoanWriteoff(String(id));
            await loadDetail();
            onSaved();
        } catch (e) {
            console.error(e);
            setActionError(
                e && typeof e === 'object' && 'message' in e
                    ? String((e as { message?: string }).message || '')
                    : t('employeeLoan.advanceDrawer.approveFailed') || 'Failed to approve'
            );
        } finally {
            setLoading(false);
        }
    };

    const handleReject = async () => {
        const id = detail?.id || writeoff?.id;
        if (!id) return;
        setActionError('');
        setLoading(true);
        try {
            await api.rejectEmployeeLoanWriteoff(String(id), rejectReason.trim());
            setRejectOpen(false);
            setRejectReason('');
            await loadDetail();
            onSaved();
        } catch (e) {
            console.error(e);
            setActionError(
                e && typeof e === 'object' && 'message' in e
                    ? String((e as { message?: string }).message || '')
                    : t('employeeLoan.advanceDrawer.rejectFailed') || 'Failed to reject'
            );
        } finally {
            setLoading(false);
        }
    };

    const handleWithdraw = async () => {
        const id = detail?.id || writeoff?.id;
        if (!id) return;
        setActionError('');
        setLoading(true);
        try {
            await api.withdrawEmployeeLoanWriteoff(String(id));
            setWithdrawOpen(false);
            await loadDetail();
            onSaved();
        } catch (e) {
            console.error(e);
            setActionError(
                e && typeof e === 'object' && 'message' in e
                    ? String((e as { message?: string }).message || '')
                    : t('employeeLoan.advanceDrawer.withdrawFailed') || 'Failed to withdraw'
            );
        } finally {
            setLoading(false);
        }
    };

    const footerRightActions: Array<{
        id: string;
        label: string;
        onClick: () => void;
        variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
        icon?: React.ReactNode;
        disabled?: boolean;
    }> = [
        {
            id: 'close',
            label: t('expense.common.close'),
            onClick: onClose,
            variant: 'secondary'
        }
    ];

    if (canEdit) {
        footerRightActions.push({
            id: 'save-draft',
            label: t('employeeLoan.advanceDrawer.saveDraft'),
            onClick: () => void handleSave(),
            variant: 'primary',
            disabled: loading || !canSaveDraft
        });
    }
    if (!isNew && canEdit && (detail?.id || writeoff?.id)) {
        footerRightActions.push({
            id: 'submit',
            label: t('employeeLoan.advanceDrawer.submit'),
            onClick: () => void handleSubmit(),
            variant: 'primary',
            icon: <Send size={16} />,
            disabled: loading
        });
    }
    if (!isNew && (detail?.id || writeoff?.id) && status === 'pending_approval' && isWriteoffOwner) {
        footerRightActions.push({
            id: 'withdraw',
            label: t('employeeLoan.advanceDrawer.withdraw'),
            onClick: () => setWithdrawOpen(true),
            variant: 'secondary',
            icon: <Undo2 size={16} />,
            disabled: loading
        });
    }
    if (!isNew && (detail?.id || writeoff?.id) && status === 'pending_approval' && canActOnPendingWriteoffApproval) {
        footerRightActions.push(
            {
                id: 'approve',
                label: t('employeeLoan.advanceDrawer.approve'),
                onClick: () => void handleApprove(),
                variant: 'primary',
                icon: <CheckCircle size={16} />,
                disabled: loading
            },
            {
                id: 'reject',
                label: t('employeeLoan.advanceDrawer.reject'),
                onClick: () => setRejectOpen(true),
                variant: 'danger',
                icon: <XCircle size={16} />,
                disabled: loading
            }
        );
    }

    if (!open) return null;

    return (
        <>
            <StandardDrawer
                isOpen={open}
                onClose={onClose}
                title={t('employeeLoan.writeoffDrawer.title')}
                headerIcon={<FileSpreadsheet className="text-blue-600" size={22} />}
                widthClass="w-full md:w-[750px]"
                zIndexClass="z-[60]"
                footerRightActions={footerRightActions}
            >
                <div className="space-y-4">
                    {loading && <p className="text-sm text-gray-500">{t('expense.common.loading')}</p>}
                    {actionError ? (
                        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                            {actionError}
                        </div>
                    ) : null}
                    {!isNew && (detail?.id || writeoff?.id) && (
                        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                            <p className="text-xs text-gray-500">
                                {t('employeeLoan.advanceDrawer.metaId')}: {detail?.id || writeoff?.id}{' '}
                                {t('employeeLoan.advanceDrawer.metaSep')}{' '}
                                {t('employeeLoan.advanceDrawer.metaStatus')}:{' '}
                                <span className="font-medium text-gray-700">
                                    {translateRecordStatus(t, String(status || ''))}
                                </span>
                                {detail?.postedAt && (
                                    <span className="ml-2">
                                        {t('employeeLoan.writeoffDrawer.postedAt')}:{' '}
                                        {new Date(detail.postedAt).toLocaleString()}
                                    </span>
                                )}
                            </p>
                        </div>
                    )}

                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                        <WriteoffInvoiceAiPanel
                            writeoffId={
                                isNew || (detail?.id == null && writeoff?.id == null)
                                    ? null
                                    : String(detail?.id ?? writeoff?.id)
                            }
                            disabled={!canEdit || loading}
                            existingAttachmentUrls={attachmentRefs.map((a) => a.url)}
                            recognizedSnapshot={aiSnapshot}
                            attachments={attachmentRefs}
                            onRemoveAttachment={handleRemoveAttachment}
                            onTotalAmountHint={(amt) => {
                                if (amt != null && Number.isFinite(amt)) setTotalAmount(amt);
                            }}
                            onSnapshot={(s) => setAiSnapshot(s)}
                            onAttachmentAdded={(ref) =>
                                setAttachmentRefs((prev) => [...prev, { url: ref.url, fileName: ref.fileName }])
                            }
                        />
                    </div>

                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                            {t('employeeLoan.writeoffDrawer.description')}
                        </label>
                        <textarea
                            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm min-h-[72px]"
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                            disabled={!canEdit || loading}
                            placeholder={t('employeeLoan.writeoffDrawer.descriptionPlaceholder')}
                        />
                    </div>

                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                        <div className="max-w-xs">
                            <PriceInput
                                label={t('employeeLoan.writeoffDrawer.totalAmount')}
                                value={totalAmount === '' ? '' : totalAmount}
                                onChange={(e) => {
                                    const v = e.target.value;
                                    setTotalAmount(v === '' ? '' : parseFloat(v));
                                }}
                                disabled={!canEdit || loading}
                                required
                            />
                        </div>
                    </div>

                    {status === 'approved' && allocations.length > 0 ? (
                        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                            <WriteoffLinkedAdvancesCard
                                allocations={allocations}
                                onOpenAdvance={(advanceId) => {
                                    onClose();
                                    navigate(`/expense/employee-loans/${advanceId}`);
                                }}
                            />
                        </div>
                    ) : (
                        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-3">
                            <div className="rounded-md border border-gray-200 bg-gray-50 px-3 py-2">
                                <p className="text-xs font-semibold text-gray-700">
                                    {t('employeeLoan.writeoffDrawer.requiredForSubmit') || 'Required for submit'}
                                </p>
                                <ul className="mt-1 space-y-1 text-xs">
                                    <li
                                        className={
                                            Number.isFinite(totalNum) && totalNum > 0
                                                ? 'text-green-700'
                                                : 'text-amber-700'
                                        }
                                    >
                                        {Number.isFinite(totalNum) && totalNum > 0 ? '✓' : '•'}{' '}
                                        {t('employeeLoan.writeoffDrawer.totalAmount')}
                                    </li>
                                    <li className={allocations.length > 0 ? 'text-green-700' : 'text-amber-700'}>
                                        {allocations.length > 0 ? '✓' : '•'}{' '}
                                        {t('employeeLoan.writeoffDrawer.allocations')}
                                    </li>
                                    <li className={allocationWithinTotal ? 'text-green-700' : 'text-amber-700'}>
                                        {allocationWithinTotal ? '✓' : '•'}{' '}
                                        {t('employeeLoan.writeoffDrawer.submitRuleAllocationWithinTotal') ||
                                            'Allocation total does not exceed payment total'}
                                    </li>
                                </ul>
                            </div>
                            <WriteoffAllocationEditor
                                eligible={eligible}
                                allocations={allocations}
                                onChange={setAllocations}
                                disabled={!canEdit || loading}
                                invoiceTotalHint={
                                    typeof totalAmount === 'number' &&
                                    Number.isFinite(totalAmount) &&
                                    totalAmount > 0
                                        ? totalAmount
                                        : null
                                }
                            />
                        </div>
                    )}

                    {allocations.length > 0 &&
                        Number.isFinite(totalNum) &&
                        sumAlloc > totalNum + 0.02 && (
                            <p className="text-sm text-amber-700">
                                {fillTemplate(t, 'employeeLoan.writeoffDrawer.allocationExceedsTotal', {
                                    sum: sumAlloc.toFixed(2),
                                    total: totalNum.toFixed(2)
                                })}
                            </p>
                        )}
                    {!loading && canEdit && !isNew && !canSubmitWriteoff && submitMissingHints.length > 0 ? (
                        <p className="text-sm text-amber-700">
                            {submitMissingHints.join(' · ')}
                        </p>
                    ) : null}

                    {Array.isArray(detail?.writeoffApprovals) && detail.writeoffApprovals.length > 0 && (
                        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                            <p className="text-sm font-medium text-gray-700 mb-2">{t('employeeLoan.writeoffDrawer.approval')}</p>
                            <ul className="space-y-1 text-sm text-gray-600">
                                {detail.writeoffApprovals.map((s) => (
                                    <li key={s.stepOrder}>
                                        {t('employeeLoan.advanceDrawer.step')} {s.stepOrder}:{' '}
                                        {translateStepStatus(t, String(s.status || ''))}
                                        {s.approverName ? ` — ${s.approverName}` : ''}
                                        {s.approverRole ? ` (${s.approverRole})` : ''}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}

                    {detail?.rejectionReason && (
                        <p className="text-sm text-red-600">
                            {fillTemplate(t, 'employeeLoan.advanceDrawer.rejectionReason', {
                                reason: String(detail.rejectionReason || '')
                            })}
                        </p>
                    )}
                </div>
            </StandardDrawer>
            <ConfirmDialog
                isOpen={withdrawOpen}
                title={t('employeeLoan.advanceDrawer.withdrawTitle')}
                message={t('employeeLoan.advanceDrawer.withdrawMessage')}
                variant="info"
                confirmText={t('employeeLoan.advanceDrawer.withdraw')}
                cancelText={t('dialog.cancel.btn')}
                onCancel={() => setWithdrawOpen(false)}
                onConfirm={() => void handleWithdraw()}
            />
            <ConfirmDialog
                isOpen={rejectOpen}
                title={t('employeeLoan.writeoffDrawer.rejectTitle')}
                message={t('employeeLoan.writeoffDrawer.rejectMessage')}
                confirmText={t('employeeLoan.advanceDrawer.reject')}
                onCancel={() => setRejectOpen(false)}
                onConfirm={() => void handleReject()}
            >
                <textarea
                    className="w-full border border-gray-300 rounded-md p-2 text-sm"
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder={t('employeeLoan.writeoffDrawer.rejectReasonPlaceholder')}
                />
            </ConfirmDialog>
        </>
    );
};

export default EmployeeLoanWriteoffDrawer;
