import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { Send, CheckCircle, XCircle, Banknote, Undo2, Trash2, Loader2, Eye, FileText, FileIcon, Image, X, Users } from 'lucide-react';
import { api } from '../../../services/api';
import { useAuth } from '../../../contexts/useAuth';
import { useLanguage } from '../../../contexts/useLanguage';
import {
    fillTemplate,
    translateRecordStatus,
    canCurrentUserActOnPendingAdvanceStep
} from './employeeLoanLabels';
import PriceInput from '../../uicontrols/PriceInput';
import ConfirmDialog from '../../uicontrols/ConfirmDialog';
import StandardCombox from '../../uicontrols/StandardCombox';
import { formatCurrency, digitToChinese } from '../../../utils/formatters';
import StandardDrawer from '../../uicontrols/StandardDrawer';
import PrivateOssFilePreview from '../../uicontrols/PrivateOssFilePreview';
import {
    ApprovalDetailSummarySection,
    ApprovalEmployeeLoanPaymentDetailSection,
    mapDetailToWorkflowSteps
} from '../../approval/approvalDetailShared';
import ApprovalChainCard from '../../approval/ApprovalChainCard';
import { ApprovalCenterRecordDetail } from '../../../types';
import { buildInlineOssPreviewUrl } from '../../../utils/previewEncryptedFile';

export interface EmployeeLoanAdvanceRow {
    id: string;
    purpose?: string;
    amount?: number;
    currency?: string;
    repaymentNote?: string;
    needWriteoff?: boolean;
    invoiceTotalAmount?: number;
    invoiceFileIds?: number[];
    status?: string;
    userId?: number;
    remainingAmount?: number;
    /** Same as remainingAmount — unsettled balance after posted payment orders. */
    unsettledAmount?: number;
    /** Cumulative amount allocated by posted payment orders (amount − unsettled when paid/closed). */
    settledByWriteoffsAmount?: number;
    counterpartyEntityId?: number | null;
    counterpartyAccountId?: number | null;
    payeeSnapshot?: { displayPayee?: string; entityName?: string };
    advanceApprovals?: Array<{
        stepOrder: number;
        status: string;
        approverId?: number | null;
        approverName?: string | null;
        approverRole?: string | null;
    }>;
    rejectionReason?: string | null;
}

type LibraryInvoice = {
    id: number;
    file_name?: string | null;
    file_url?: string | null;
    amount?: string | number | null;
    invoice_date?: string | null;
    invoice_number?: string | null;
    seller?: string | null;
    parse_failed?: boolean | null;
    employee_loan_writeoff_id?: number | null;
    employee_loan_writeoff_invoice_status?: string | null;
    employee_loan_advance_id?: number | null;
};

type DrawerTab = 'loan-basic' | 'counterparty' | 'invoice';

interface EmployeeLoanDrawerProps {
    open: boolean;
    advance: EmployeeLoanAdvanceRow | null;
    isNew: boolean;
    onClose: () => void;
    onSaved: () => void;
    /** After first save of a new draft: keep drawer open and register the created row (parent updates route / state). */
    onAdvanceCreated?: (row: EmployeeLoanAdvanceRow) => void;
}

const EmployeeLoanDrawer: React.FC<EmployeeLoanDrawerProps> = ({
    open,
    advance,
    isNew,
    onClose,
    onSaved,
    onAdvanceCreated
}) => {
    const { t } = useLanguage();
    const { user } = useAuth();
    const [loading, setLoading] = useState(false);
    const [detail, setDetail] = useState<EmployeeLoanAdvanceRow | null>(null);
    const [purpose, setPurpose] = useState('');
    const [amount, setAmount] = useState<number | ''>('');
    const [currency, setCurrency] = useState('CNY');
    const [repaymentNote, setRepaymentNote] = useState('');
    const [rejectOpen, setRejectOpen] = useState(false);
    const [rejectReason, setRejectReason] = useState('');
    const [withdrawOpen, setWithdrawOpen] = useState(false);
    const [deleteOpen, setDeleteOpen] = useState(false);
    const [entityOptions, setEntityOptions] = useState<Array<{ value: string; label: string }>>([]);
    const [accountOptions, setAccountOptions] = useState<Array<{ value: string; label: string }>>([]);
    const [entityId, setEntityId] = useState('');
    const [accountId, setAccountId] = useState('');
    const [cpLoading, setCpLoading] = useState(false);
    const [submitError, setSubmitError] = useState('');
    const [counterpartyName, setCounterpartyName] = useState('');
    const [counterpartyRemark, setCounterpartyRemark] = useState('');
    const [counterpartyAccounts, setCounterpartyAccounts] = useState<any[]>([]);
    const [activeTab, setActiveTab] = useState<DrawerTab>('loan-basic');
    const [invoiceFileIds, setInvoiceFileIds] = useState<number[]>([]);
    const [invoiceRows, setInvoiceRows] = useState<LibraryInvoice[]>([]);
    const [invoicePickerValue, setInvoicePickerValue] = useState('');
    const [invoiceLoading, setInvoiceLoading] = useState(false);
    const [invoiceLoadFailed, setInvoiceLoadFailed] = useState(false);
    const [previewFile, setPreviewFile] = useState<{ url: string; name: string; type: string } | null>(null);
    const [approvalCenterDetail, setApprovalCenterDetail] = useState<ApprovalCenterRecordDetail | null>(null);
    const [approvalCenterLoading, setApprovalCenterLoading] = useState(false);
    const actionInFlightRef = useRef(false);

    const loadDetail = useCallback(async () => {
        if (!advance?.id || isNew) {
            setDetail(null);
            return;
        }
        setLoading(true);
        try {
            const full = await api.getEmployeeLoanAdvanceById(String(advance.id));
            setDetail(full);
            setPurpose(full.purpose || '');
            setAmount(typeof full.amount === 'number' ? full.amount : Number(full.amount) || '');
            setCurrency(full.currency || 'CNY');
            setRepaymentNote(full.repaymentNote || '');
            setEntityId(
                full.counterpartyEntityId != null && full.counterpartyEntityId !== ''
                    ? String(full.counterpartyEntityId)
                    : ''
            );
            setAccountId(
                full.counterpartyAccountId != null && full.counterpartyAccountId !== ''
                    ? String(full.counterpartyAccountId)
                    : ''
            );
            const linkedInvoiceIds = Array.isArray(full.invoiceFileIds)
                ? full.invoiceFileIds
                      .map((x: unknown) => Number(x))
                      .filter((x: number) => Number.isFinite(x) && x > 0)
                : [];
            setInvoiceFileIds(linkedInvoiceIds);
        } catch (e) {
            console.error(e);
        } finally {
            setLoading(false);
        }
    }, [advance?.id, isNew]);

    useEffect(() => {
        if (!open) return;
        if (isNew) {
            setDetail(null);
            setActiveTab('loan-basic');
            setPurpose('');
            setAmount('');
            setCurrency('CNY');
            setRepaymentNote('');
            setEntityId('');
            setAccountId('');
            setCounterpartyName('');
            setCounterpartyRemark('');
            setCounterpartyAccounts([]);
            setInvoiceFileIds([]);
            setInvoicePickerValue('');
            return;
        }
        setActiveTab('loan-basic');
        setInvoicePickerValue('');
        void loadDetail();
    }, [open, isNew, loadDetail]);

    const loadEntityOptions = useCallback(async () => {
        setCpLoading(true);
        try {
            const rows = await api.getCounterpartyEntitiesForExpense();
            setEntityOptions(
                (Array.isArray(rows) ? rows : []).map((r: { id: number; name: string }) => ({
                    value: String(r.id),
                    label: r.name
                }))
            );
        } catch (e) {
            console.error(e);
        } finally {
            setCpLoading(false);
        }
    }, []);

    const loadAccountOptions = useCallback(async (eid: string) => {
        if (!eid) {
            setAccountOptions([]);
            return;
        }
        setCpLoading(true);
        try {
            const rows = await api.getCounterpartyEntityAccounts(eid);
            const mapped = (Array.isArray(rows) ? rows : []).map(
                (r: {
                    id: number;
                    accountType: string;
                    bankName?: string | null;
                    branchName?: string | null;
                    accountNumber?: string | null;
                    accountNumberMasked?: string | null;
                    alipayLogonId?: string | null;
                    alipayLogonIdMasked?: string | null;
                }) => {
                    const tail =
                        r.accountType === 'BANK'
                            ? r.accountNumber || r.accountNumberMasked || ''
                            : r.alipayLogonId || r.alipayLogonIdMasked || '';
                    const label =
                        r.accountType === 'BANK'
                            ? [r.bankName, r.branchName, tail].filter(Boolean).join(' · ')
                            : `Alipay ${tail}`;
                    return { value: String(r.id), label };
                }
            );
            setAccountOptions(mapped);
            setCounterpartyAccounts(Array.isArray(rows) ? rows : []);
            setAccountId((prev) => {
                const ids = mapped.map((o) => o.value);
                if (prev && ids.includes(prev)) return prev;
                return ids[0] ?? '';
            });
        } catch (e) {
            console.error(e);
            setAccountOptions([]);
            setAccountId('');
            setCounterpartyAccounts([]);
        } finally {
            setCpLoading(false);
        }
    }, []);

    const status = detail?.status || advance?.status || '';
    const resolvedAdvanceId = detail?.id ?? advance?.id;
    // New draft has no status yet; empty string must be editable (was incorrectly read-only).
    const canEdit = isNew || status === 'draft' || status === 'rejected';
    const canEditInvoice = canEdit || Boolean(resolvedAdvanceId);
    // Submitted/approved/paid advances are read-only and should show approval progress view.
    const showApprovalCenterReadOnlyView = !isNew && Boolean(resolvedAdvanceId) && !canEdit;

    useEffect(() => {
        if (!open) return;
        void loadEntityOptions();
    }, [open, loadEntityOptions]);

    useEffect(() => {
        if (!entityId) {
            setAccountOptions([]);
            setAccountId('');
            return;
        }
        void loadAccountOptions(entityId);
    }, [entityId, loadAccountOptions]);

    useEffect(() => {
        if (!open) return;
        let cancelled = false;
        setInvoiceLoading(true);
        setInvoiceLoadFailed(false);
        void api
            .getInvoices()
            .then((rows) => {
                if (cancelled) return;
                setInvoiceRows(Array.isArray(rows) ? rows : []);
            })
            .catch((err) => {
                console.error('Failed to load invoice list for advance', err);
                if (cancelled) return;
                setInvoiceRows([]);
                setInvoiceLoadFailed(true);
            })
            .finally(() => {
                if (!cancelled) setInvoiceLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [open]);

    const userRoles = [
        ...(Array.isArray((user as any)?.roles) ? (user as any).roles : []),
        ...(user?.role ? [user.role] : [])
    ]
        .map((r) => String(r || '').trim().toLowerCase())
        .filter(Boolean);
    const isFin = userRoles.some((r) =>
        ['admin', 'accountant', '财务', 'finance'].includes(r)
    );
    const isAdmin = userRoles.includes('admin');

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

    const canActOnPendingAdvanceApproval = useMemo(() => {
        if (status !== 'pending_approval') return false;
        const uid = user?.id != null ? parseInt(String(user.id), 10) : NaN;
        return canCurrentUserActOnPendingAdvanceStep(detail?.advanceApprovals, uid, userRoleNamesRaw);
    }, [status, detail?.advanceApprovals, user?.id, userRoleNamesRaw]);

    const isAdvanceOwner = useMemo(() => {
        const uid = user?.id != null ? parseInt(String(user.id), 10) : NaN;
        const ownerId = detail?.userId ?? advance?.userId;
        if (!Number.isFinite(uid) || ownerId == null) return false;
        return Number(ownerId) === uid;
    }, [user?.id, detail?.userId, advance?.userId]);

    const canDeleteDraft = useMemo(() => {
        if (isNew || !resolvedAdvanceId) return false;
        if (status !== 'draft') return false;
        return isAdvanceOwner || isAdmin;
    }, [isNew, resolvedAdvanceId, status, isAdvanceOwner, isAdmin]);

    const handleEntityValueChange = (v: string) => {
        if (v === '') {
            setEntityId('');
            setAccountId('');
            setCounterpartyName('');
            setCounterpartyRemark('');
            setCounterpartyAccounts([]);
            return;
        }
        if (v !== entityId) setAccountId('');
        setEntityId(v);
        void loadCounterpartySummary(v);
    };

    const handleAccountValueChange = (v: string) => {
        setAccountId(v === '' ? '' : v);
    };

    const loadCounterpartySummary = useCallback(async (eid: string) => {
        if (!eid) {
            setCounterpartyName('');
            setCounterpartyRemark('');
            return;
        }
        try {
            const full = await api.getCounterpartyEntityById(String(eid));
            setCounterpartyName(String(full?.name || ''));
            setCounterpartyRemark(String(full?.remark || ''));
        } catch (e) {
            console.error(e);
        }
    }, []);

    useEffect(() => {
        if (!entityId) {
            setCounterpartyName('');
            setCounterpartyRemark('');
            return;
        }
        void loadCounterpartySummary(entityId);
    }, [entityId, loadCounterpartySummary]);

    const handleSave = async () => {
        if (!purpose.trim()) return;
        const amt = typeof amount === 'number' ? amount : parseFloat(String(amount));
        if (!Number.isFinite(amt) || amt <= 0) return;
        setSubmitError('');
        setLoading(true);
        try {
            let resolvedEntityId = entityId ? parseInt(entityId, 10) : undefined;
            let resolvedAccountId = accountId ? parseInt(accountId, 10) : undefined;

            const body = {
                purpose: purpose.trim(),
                amount: amt,
                currency,
                repaymentNote: repaymentNote.trim() || undefined,
                invoiceFileIds,
                counterpartyEntityId: resolvedEntityId,
                counterpartyAccountId: resolvedAccountId
            };
            if (isNew) {
                const created = await api.createEmployeeLoanAdvance(body);
                if (created && typeof created === 'object' && created.id != null) {
                    setDetail(created as EmployeeLoanAdvanceRow);
                    onAdvanceCreated?.(created as EmployeeLoanAdvanceRow);
                }
                onSaved();
            } else if (advance?.id) {
                await api.updateEmployeeLoanAdvance(String(advance.id), body);
                onSaved();
                await loadDetail();
            }
        } catch (e) {
            console.error(e);
        } finally {
            setLoading(false);
        }
    };

    const handleSaveInvoiceOnly = async () => {
        if (!resolvedAdvanceId) return;
        setSubmitError('');
        setLoading(true);
        try {
            await api.updateEmployeeLoanAdvance(String(resolvedAdvanceId), { invoiceFileIds });
            onSaved();
            await loadDetail();
        } catch (e: unknown) {
            console.error(e);
            const msg =
                e && typeof e === 'object' && 'message' in e
                    ? String((e as { message?: string }).message)
                    : 'Save failed';
            setSubmitError(msg);
        } finally {
            setLoading(false);
        }
    };

    const handleSubmit = async () => {
        if (!resolvedAdvanceId) return;
        setSubmitError('');
        setLoading(true);
        try {
            // Re-read latest status to avoid re-submitting a stale draft in the open drawer.
            const latest = await api.getEmployeeLoanAdvanceById(String(resolvedAdvanceId));
            const latestStatus = String(latest?.status || '').trim().toLowerCase();
            if (latest && typeof latest === 'object') {
                setDetail(latest as EmployeeLoanAdvanceRow);
            }
            if (latestStatus !== 'draft' && latestStatus !== 'rejected') {
                setSubmitError('Only draft or rejected advances can be submitted');
                onSaved();
                return;
            }
            await api.submitEmployeeLoanAdvance(String(resolvedAdvanceId));
            await loadDetail();
            onSaved();
        } catch (e: unknown) {
            const msg =
                e && typeof e === 'object' && 'message' in e
                    ? String((e as { message?: string }).message)
                    : 'Submit failed';
            setSubmitError(msg);
        } finally {
            setLoading(false);
        }
    };

    const handleApprove = async () => {
        if (!resolvedAdvanceId) return;
        setLoading(true);
        try {
            await api.approveEmployeeLoanAdvance(String(resolvedAdvanceId));
            await loadDetail();
            onSaved();
        } catch (e) {
            console.error(e);
        } finally {
            setLoading(false);
        }
    };

    const handleReject = async () => {
        if (!resolvedAdvanceId || actionInFlightRef.current) return;
        actionInFlightRef.current = true;
        setLoading(true);
        try {
            await api.rejectEmployeeLoanAdvance(String(resolvedAdvanceId), rejectReason.trim());
            setRejectOpen(false);
            setRejectReason('');
            await loadDetail();
            onSaved();
        } catch (e) {
            console.error(e);
        } finally {
            actionInFlightRef.current = false;
            setLoading(false);
        }
    };

    const handleConfirmPaid = async () => {
        if (!resolvedAdvanceId) return;
        setLoading(true);
        try {
            await api.confirmEmployeeLoanAdvancePaid(String(resolvedAdvanceId));
            await loadDetail();
            onSaved();
        } catch (e) {
            console.error(e);
        } finally {
            setLoading(false);
        }
    };

    const handleWithdraw = async () => {
        if (!resolvedAdvanceId || actionInFlightRef.current) return;
        actionInFlightRef.current = true;
        setLoading(true);
        setSubmitError('');
        try {
            const latest = await api.getEmployeeLoanAdvanceById(String(resolvedAdvanceId));
            const latestStatus = String(latest?.status || '').trim().toLowerCase();
            if (latest && typeof latest === 'object') {
                setDetail(latest as EmployeeLoanAdvanceRow);
            }
            if (latestStatus !== 'pending_approval') {
                setSubmitError('Only advances pending approval can be withdrawn');
                onSaved();
                return;
            }
            await api.withdrawEmployeeLoanAdvance(String(resolvedAdvanceId));
            setWithdrawOpen(false);
            await loadDetail();
            onSaved();
        } catch (e: unknown) {
            const msg =
                e && typeof e === 'object' && 'message' in e
                    ? String((e as { message?: string }).message)
                    : 'Failed to withdraw advance';
            setSubmitError(msg);
        } finally {
            actionInFlightRef.current = false;
            setLoading(false);
        }
    };

    const handleDeleteDraft = async () => {
        if (!resolvedAdvanceId || actionInFlightRef.current) return;
        actionInFlightRef.current = true;
        setLoading(true);
        try {
            await api.deleteEmployeeLoanAdvance(String(resolvedAdvanceId));
            setDeleteOpen(false);
            onSaved();
            onClose();
        } catch (e) {
            console.error(e);
        } finally {
            actionInFlightRef.current = false;
            setLoading(false);
        }
    };

    const entityLabel = entityId ? entityOptions.find((o) => o.value === entityId)?.label ?? '' : '';
    const accountLabel = accountId ? accountOptions.find((o) => o.value === accountId)?.label ?? '' : '';
    const selectedAccount = useMemo(
        () => counterpartyAccounts.find((a: any) => String(a.id) === String(accountId)) ?? null,
        [counterpartyAccounts, accountId]
    );
    const resolvedCounterpartyDisplayName =
        counterpartyName || entityLabel || detail?.payeeSnapshot?.entityName || '';
    const invoiceById = useMemo(() => {
        const map = new Map<number, LibraryInvoice>();
        for (const row of invoiceRows) {
            const id = Number(row.id);
            if (Number.isFinite(id) && id > 0) map.set(id, row);
        }
        return map;
    }, [invoiceRows]);
    const selectedInvoices = useMemo(
        () =>
            invoiceFileIds.map(
                (id) =>
                    invoiceById.get(id) || {
                        id,
                        file_name: `#${id}`
                    }
            ),
        [invoiceFileIds, invoiceById]
    );
    const selectedInvoiceTotal = useMemo(() => {
        let sum = 0;
        for (const invoice of selectedInvoices) {
            const n = Number(invoice.amount || 0);
            if (Number.isFinite(n)) sum += n;
        }
        return sum;
    }, [selectedInvoices]);
    const normalizedAmount =
        typeof amount === 'number' ? amount : Number.isFinite(parseFloat(String(amount))) ? parseFloat(String(amount)) : 0;
    const derivedNeedWriteoff =
        invoiceFileIds.length > 0 && selectedInvoiceTotal + 0.001 >= normalizedAmount && normalizedAmount > 0
            ? false
            : true;
    const selectedInvoiceSet = useMemo(() => new Set(invoiceFileIds), [invoiceFileIds]);
    const invoicePickerOptions = useMemo(
        () =>
            invoiceRows
                .filter((invoice) => {
                    const id = Number(invoice.id);
                    if (!Number.isFinite(id) || id <= 0) return false;
                    if (selectedInvoiceSet.has(id)) return false;
                    if (invoice.parse_failed) return false;
                    const linkedAdvanceId =
                        invoice.employee_loan_advance_id != null
                            ? Number(invoice.employee_loan_advance_id)
                            : null;
                    const currentAdvanceId =
                        resolvedAdvanceId != null ? Number(resolvedAdvanceId) : null;
                    const linkedToOtherAdvance =
                        linkedAdvanceId != null &&
                        Number.isFinite(linkedAdvanceId) &&
                        linkedAdvanceId > 0 &&
                        (currentAdvanceId == null || linkedAdvanceId !== currentAdvanceId);
                    if (linkedToOtherAdvance) return false;
                    const writeoffStatus = String(invoice.employee_loan_writeoff_invoice_status || '').trim().toLowerCase();
                    if (writeoffStatus === 'in_flow' || writeoffStatus === 'posted') return false;
                    return true;
                })
                .map((invoice) => {
                    const amountText =
                        invoice.amount != null && invoice.amount !== ''
                            ? Number(invoice.amount).toLocaleString(undefined, {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2
                              })
                            : '—';
                    const seller = String(invoice.seller || invoice.file_name || '').trim() || `ID ${invoice.id}`;
                    const invoiceNo = String(invoice.invoice_number || '').trim();
                    const dateText =
                        invoice.invoice_date && !Number.isNaN(Date.parse(String(invoice.invoice_date)))
                            ? new Date(String(invoice.invoice_date)).toLocaleDateString()
                            : '';
                    return {
                        value: String(invoice.id),
                        label: `${seller}${invoiceNo ? ` · #${invoiceNo}` : ''} · ${amountText}${dateText ? ` · ${dateText}` : ''}`
                    };
                }),
        [invoiceRows, selectedInvoiceSet, resolvedAdvanceId]
    );
    const unselectedLabel = useMemo(() => {
        const localized = t('common.unselected');
        return localized && localized !== 'common.unselected' ? localized : 'Unassigned';
    }, [t]);
    const entitySelectOptions = useMemo(
        () => [{ value: '', label: unselectedLabel }, ...entityOptions],
        [entityOptions, unselectedLabel]
    );
    const accountSelectOptions = useMemo(
        () => [{ value: '', label: unselectedLabel }, ...accountOptions],
        [accountOptions, unselectedLabel]
    );
    const resolveAdvanceInvoicePreviewUrl = useCallback((invoice: LibraryInvoice) => {
        const invoiceId = Number(invoice.id);
        if (Number.isFinite(invoiceId) && invoiceId > 0) {
            return `/api/invoices/${invoiceId}/preview`;
        }
        const directUrl = String(invoice.file_url || '').trim();
        if (!directUrl) return '';
        if (directUrl.startsWith('/api/')) return directUrl;
        if (/^\/\d+\/preview/.test(directUrl)) return `/api/invoices${directUrl}`;
        if (/^\/invoices\/\d+\/preview/.test(directUrl)) return `/api${directUrl}`;
        return buildInlineOssPreviewUrl(directUrl, String(invoice.file_name || 'Attachment'));
    }, []);
    const drawerTabs: Array<{ id: DrawerTab; label: string; icon: React.ReactNode }> = useMemo(
        () => [
            {
                id: 'loan-basic',
                label: t('employeeLoan.advanceDrawer.tab.loanBasic') || 'Loan Basic',
                icon: <Banknote size={14} />
            },
            {
                id: 'counterparty',
                label: t('employeeLoan.advanceDrawer.tab.counterparty') || 'Counterparty',
                icon: <Users size={14} />
            },
            {
                id: 'invoice',
                label: t('employeeLoan.advanceDrawer.tab.invoice') || 'Invoice',
                icon: <FileText size={14} />
            }
        ],
        [t]
    );
    const getWorkflowTypeLabel = useCallback(
        (value: string) => {
            if (value === 'payment') return t('approvalCenter.workflowType.payment') || 'payment';
            if (value === 'leave') return t('approvalCenter.workflowType.leave') || 'leave';
            if (value === 'expense') return t('approvalCenter.workflowType.expense') || 'expense';
            if (value === 'sick' || value === 'sick_leave') {
                return t('approvalCenter.workflowType.sick') || 'Sick leave';
            }
            return value || 'unknown';
        },
        [t]
    );

    const getStatusLabel = useCallback(
        (value: string) => t(`approvalCenter.status.${value?.toLowerCase()}`) || value,
        [t]
    );
    const approvalProgressSteps = useMemo(() => {
        if (!approvalCenterDetail) {
            const raw = Array.isArray(detail?.advanceApprovals) ? detail.advanceApprovals : [];
            if (raw.length === 0) return [];
            const sorted = [...raw].sort((a, b) => Number(a.stepOrder || 0) - Number(b.stepOrder || 0));
            let seenPending = false;
            return sorted.map((step, index) => {
                const statusText = String(step.status || '').trim().toLowerCase();
                let state: 'done' | 'current' | 'upcoming' | 'rejected' = 'upcoming';
                if (statusText === 'approved') {
                    state = 'done';
                } else if (statusText === 'rejected') {
                    state = 'rejected';
                } else if (statusText === 'pending') {
                    state = seenPending ? 'upcoming' : 'current';
                    if (!seenPending) seenPending = true;
                }
                return {
                    key: `advance-approval-step-${step.stepOrder ?? index + 1}`,
                    label: step.approverRole || `Step ${step.stepOrder ?? index + 1}`,
                    assigneeName: step.approverName || '-',
                    assigneeAvatarUrl: null,
                    state
                };
            });
        }
        const rawSteps = approvalCenterDetail.approvalSteps || [];
        const avatarByKey = new Map(rawSteps.map((step) => [step.key, step.assigneeAvatarUrl || null]));
        return mapDetailToWorkflowSteps(approvalCenterDetail, t).map((step, index) => ({
            ...step,
            assigneeName: step.assigneeName || '-',
            assigneeAvatarUrl: avatarByKey.get(step.key) || rawSteps[index]?.assigneeAvatarUrl || null
        }));
    }, [approvalCenterDetail, t]);

    useEffect(() => {
        if (!open || !showApprovalCenterReadOnlyView || !resolvedAdvanceId) {
            setApprovalCenterDetail(null);
            return;
        }
        let cancelled = false;
        setApprovalCenterLoading(true);
        void api.common
            .getApprovalCenterRecordDetail('payment', String(resolvedAdvanceId))
            .then((d) => {
                if (!cancelled) setApprovalCenterDetail(d as ApprovalCenterRecordDetail);
            })
            .catch(() => {
                if (!cancelled) setApprovalCenterDetail(null);
            })
            .finally(() => {
                if (!cancelled) setApprovalCenterLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [open, showApprovalCenterReadOnlyView, resolvedAdvanceId]);

    const drawerFooterLeftActions = useMemo(() => {
        if (!canDeleteDraft) return undefined;
        return [
            {
                id: 'delete-draft',
                label: t('employeeLoan.advanceDrawer.delete'),
                onClick: () => setDeleteOpen(true),
                variant: 'danger' as const,
                icon: <Trash2 size={16} />,
                disabled: loading
            }
        ];
    }, [canDeleteDraft, loading, t]);

    const drawerFooterRightActions = useMemo(() => {
        const actions: Array<{
            id: string;
            label: string;
            onClick: () => void | Promise<void>;
            variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
            icon?: React.ReactNode;
            disabled?: boolean;
        }> = [];

        actions.push({
            id: 'close',
            label: t('expense.common.close'),
            onClick: onClose,
            variant: 'secondary'
        });

        if (canEdit) {
            actions.push({
                id: 'save-draft',
                label: t('employeeLoan.advanceDrawer.saveDraft'),
                onClick: () => void handleSave(),
                variant: 'primary',
                disabled: loading
            });
        } else if (resolvedAdvanceId && !showApprovalCenterReadOnlyView) {
            actions.push({
                id: 'save-invoices',
                label: t('employeeLoan.advanceDrawer.saveInvoice'),
                onClick: () => void handleSaveInvoiceOnly(),
                variant: 'primary',
                disabled: loading
            });
        }

        if (!isNew && canEdit && resolvedAdvanceId) {
            actions.push({
                id: 'submit',
                label: t('employeeLoan.advanceDrawer.submit'),
                onClick: () => void handleSubmit(),
                variant: 'primary',
                icon: <Send size={16} />,
                disabled: loading
            });
        }

        if (!isNew && resolvedAdvanceId && status === 'pending_approval' && isAdvanceOwner) {
            actions.push({
                id: 'withdraw',
                label: t('employeeLoan.advanceDrawer.withdraw'),
                onClick: () => setWithdrawOpen(true),
                variant: 'secondary',
                icon: <Undo2 size={16} />,
                disabled: loading
            });
        }

        if (!isNew && resolvedAdvanceId && status === 'pending_approval' && canActOnPendingAdvanceApproval) {
            actions.push(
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

        if (!isNew && resolvedAdvanceId && status === 'approved_pending_payment' && isFin) {
            actions.push({
                id: 'confirm-paid',
                label: t('employeeLoan.advanceDrawer.confirmPaid'),
                onClick: () => void handleConfirmPaid(),
                variant: 'primary',
                disabled: loading
            });
        }

        return actions;
    }, [
        canEdit,
        canActOnPendingAdvanceApproval,
        handleApprove,
        handleConfirmPaid,
        handleSave,
        handleSaveInvoiceOnly,
        handleSubmit,
        isAdvanceOwner,
        isFin,
        isNew,
        loading,
        onClose,
        resolvedAdvanceId,
        status,
        t
    ]);

    if (!open) return null;

    return (
        <>
            <StandardDrawer
                isOpen={open}
                onClose={onClose}
                title={t('employeeLoan.advanceDrawer.title')}
                subtitle={
                    !isNew && resolvedAdvanceId
                        ? `${t('employeeLoan.advanceDrawer.metaId')}: ${resolvedAdvanceId} ${t('employeeLoan.advanceDrawer.metaSep')} ${t('employeeLoan.advanceDrawer.metaStatus')}: ${translateRecordStatus(t, String(status || ''))}`
                        : undefined
                }
                headerIcon={<Banknote className="text-gray-400" size={22} />}
                widthClass="w-full md:w-[760px]"
                zIndexClass="z-[60]"
                footerLeftActions={drawerFooterLeftActions}
                footerRightActions={drawerFooterRightActions}
                headerTabItems={
                    showApprovalCenterReadOnlyView
                        ? undefined
                        : drawerTabs.map((tab) => ({
                              id: tab.id,
                              label: tab.label,
                              icon: tab.icon,
                              isActive: activeTab === tab.id,
                              onClick: () => setActiveTab(tab.id)
                          }))
                }
            >
                {showApprovalCenterReadOnlyView ? (
                    approvalCenterLoading ? (
                        <div className="py-10 text-center text-gray-500">
                            <Loader2 className="inline-block animate-spin mr-2" size={16} />
                            {t('expense.common.loading')}
                        </div>
                    ) : approvalCenterDetail || approvalProgressSteps.length > 0 ? (
                        <div className="space-y-5">
                            <ApprovalChainCard
                                title={t('approvalCenter.drawer.stepsHeading') || 'Approval progress'}
                                steps={approvalProgressSteps}
                                emptyText={t('expense.common.noData') || 'No approval workflow steps available.'}
                                rejectionTitle={t('expense.reportDrawer.rejectedTitle') || 'Rejected'}
                                rejectionReasonLabel={t('expense.reportDrawer.rejectionReason') || 'Reason'}
                                rejectionReason={approvalCenterDetail?.rejectionReason || detail?.rejectionReason || null}
                            />
                            {approvalCenterDetail ? (
                                <div className="space-y-5">
                                    <ApprovalDetailSummarySection
                                        detail={approvalCenterDetail}
                                        t={t}
                                        getWorkflowTypeLabel={getWorkflowTypeLabel}
                                        getStatusLabel={getStatusLabel}
                                        cardClassName="bg-white p-6 rounded-xl border border-gray-200 shadow-sm"
                                        titleInsideCard
                                    />
                                    <ApprovalEmployeeLoanPaymentDetailSection
                                        detail={approvalCenterDetail}
                                        t={t}
                                        cardClassName="bg-white p-6 rounded-xl border border-gray-200 shadow-sm"
                                        titleInsideCard
                                    />
                                </div>
                            ) : null}
                            <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
                                <div className="px-6 py-4 border-b border-gray-100 bg-gray-50 flex justify-between items-center">
                                    <h4 className="font-semibold text-gray-700 inline-flex items-center gap-2">
                                        <FileText size={16} className="text-gray-400" />
                                        {t('expense.claimModal.attachments') || 'Related Invoices'}
                                    </h4>
                                    <span className="text-xs font-medium bg-gray-200 text-gray-600 px-2 py-1 rounded-full">
                                        {selectedInvoices.length} {t('expense.reportDrawer.items') || 'Items'}
                                    </span>
                                </div>
                                {selectedInvoices.length === 0 ? (
                                    <div className="p-8 text-center text-gray-500 text-sm">
                                        {t('employeeLoan.advanceDrawer.invoiceListEmpty')}
                                    </div>
                                ) : (
                                    <div className="divide-y divide-gray-100">
                                        {selectedInvoices.map((invoice, idx) => {
                                            const previewUrl = resolveAdvanceInvoicePreviewUrl(invoice);
                                            const fileName = String(invoice.file_name || `invoice-${invoice.id}.pdf`);
                                            const lower = fileName.toLowerCase();
                                            const fileType = lower.endsWith('.pdf')
                                                ? 'application/pdf'
                                                : /\.(jpg|jpeg|png|gif|webp)$/i.test(lower)
                                                  ? 'image/*'
                                                  : '';
                                            return (
                                                <div key={`readonly-${invoice.id}-${idx}`} className="px-6 py-4">
                                                    <div className="flex items-center justify-between p-3 bg-gray-50 rounded-lg border border-gray-100">
                                                        <div className="flex items-center gap-3 overflow-hidden">
                                                            <div
                                                                className={`p-2 bg-white rounded border border-gray-200 ${
                                                                    fileType.includes('pdf')
                                                                        ? 'text-red-600'
                                                                        : fileType.includes('image')
                                                                          ? 'text-green-600'
                                                                          : 'text-blue-600'
                                                                }`}
                                                            >
                                                                {fileType.includes('pdf') ? (
                                                                    <FileText size={18} />
                                                                ) : fileType.includes('image') ? (
                                                                    <Image size={18} />
                                                                ) : (
                                                                    <FileIcon size={18} />
                                                                )}
                                                            </div>
                                                            <div className="min-w-0">
                                                                <div className="text-sm font-medium text-gray-700 truncate">
                                                                    {fileName}
                                                                </div>
                                                                {Boolean(invoice.invoice_number || invoice.seller || invoice.amount || invoice.invoice_date) ? (
                                                                    <div className="mt-1 text-xs text-gray-500 bg-blue-50/50 p-2 rounded border border-blue-100 grid grid-cols-2 gap-x-4 gap-y-1">
                                                                        {invoice.invoice_number ? (
                                                                            <div>
                                                                                <span className="font-semibold">{t('expense.claimModal.invoiceNumber')}:</span> {invoice.invoice_number}
                                                                            </div>
                                                                        ) : null}
                                                                        {invoice.invoice_date ? (
                                                                            <div>
                                                                                <span className="font-semibold">{t('expense.claimModal.invoiceDate')}:</span> {invoice.invoice_date}
                                                                            </div>
                                                                        ) : null}
                                                                        {invoice.amount != null ? (
                                                                            <div>
                                                                                <span className="font-semibold">{t('expense.claimModal.invoiceAmount')}:</span> {invoice.amount}
                                                                            </div>
                                                                        ) : null}
                                                                        {invoice.seller ? (
                                                                            <div className="col-span-2 truncate" title={String(invoice.seller)}>
                                                                                <span className="font-semibold">{t('expense.claimModal.invoiceSeller')}:</span> {invoice.seller}
                                                                            </div>
                                                                        ) : null}
                                                                    </div>
                                                                ) : null}
                                                            </div>
                                                        </div>
                                                        <div className="flex items-center gap-2">
                                                            {previewUrl ? (
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        setPreviewFile({
                                                                            url: previewUrl,
                                                                            name: fileName,
                                                                            type: fileType
                                                                        })
                                                                    }
                                                                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-blue-600 bg-blue-50 border border-blue-100 rounded hover:bg-blue-100 transition-colors"
                                                                    title={t('expense.claimModal.preview') || 'Preview'}
                                                                >
                                                                    <Eye size={18} />
                                                                    <span>{t('expense.claimModal.preview') || 'Preview'}</span>
                                                                </button>
                                                            ) : null}
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                            {(status === 'paid' || status === 'closed') && detail?.amount != null && (
                                <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 space-y-2 text-sm text-gray-700">
                                    <p className="font-medium text-gray-800">
                                        {t('employeeLoan.advanceDrawer.balanceSummaryTitle')}
                                    </p>
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs sm:text-sm">
                                        <div>
                                            <span className="text-gray-500 block">
                                                {t('employeeLoan.advanceDrawer.totalAdvanceLabel')}
                                            </span>
                                            <span className="font-mono text-gray-900">
                                                {Number(detail.amount).toFixed(2)} {detail.currency || 'CNY'}
                                            </span>
                                        </div>
                                        <div>
                                            <span className="text-gray-500 block">
                                                {t('employeeLoan.advanceDrawer.settledByWriteoffsLabel')}
                                            </span>
                                            <span className="font-mono text-gray-900">
                                                {Number(
                                                    detail.settledByWriteoffsAmount ??
                                                        Math.max(
                                                            0,
                                                            Number(detail.amount) -
                                                                Number(detail.unsettledAmount ?? detail.remainingAmount ?? 0)
                                                        )
                                                ).toFixed(2)}{' '}
                                                {detail.currency || 'CNY'}
                                            </span>
                                        </div>
                                        <div>
                                            <span className="text-gray-500 block">
                                                {t('employeeLoan.advanceDrawer.unsettledAmountLabel')}
                                            </span>
                                            <span className="font-mono font-medium text-gray-900">
                                                {Number(detail.unsettledAmount ?? detail.remainingAmount ?? 0).toFixed(2)}{' '}
                                                {detail.currency || 'CNY'}
                                            </span>
                                        </div>
                                    </div>
                                    <p className="text-xs text-gray-500 pt-1 border-t border-gray-200">
                                        {t('employeeLoan.advanceDrawer.unsettledAmountHint')}
                                    </p>
                                </div>
                            )}
                        </div>
                    ) : (
                        <div className="py-6 text-center text-sm text-gray-500">
                            {t('common.loadFailed') || 'Failed to load'}
                        </div>
                    )
                ) : (
                    <div className="flex-1 overflow-y-auto space-y-4">
                        {loading && <p className="text-sm text-gray-500">{t('expense.common.loading')}</p>}
                        <div className="space-y-4">

                            {activeTab === 'loan-basic' ? (
                                <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm space-y-4">
                                    <h4 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-4 flex items-center gap-2">
                                        <Banknote size={16} className="text-gray-400" />
                                        {t('employeeLoan.advanceDrawer.loanAdvanceDetail') || 'Loan Advance Detail'}
                                    </h4>
                                    <div>
                                        <label className="block text-xs font-medium text-gray-500 mb-1">
                                            {t('employeeLoan.advanceDrawer.purpose')}
                                        </label>
                                        <textarea
                                            className="w-full border border-gray-300 rounded px-3 py-2 text-sm text-gray-800 focus:ring-2 focus:ring-blue-500 outline-none min-h-[96px]"
                                            value={purpose}
                                            onChange={(e) => setPurpose(e.target.value)}
                                            disabled={!canEdit || loading}
                                        />
                                    </div>
                                    <div className="grid grid-cols-1 md:grid-cols-2 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-x-4 gap-y-2">
                                        <div className="min-w-0 flex flex-col">
                                            <label className="block text-xs font-medium text-gray-500 mb-1">
                                                {t('employeeLoan.col.amount')}{' '}
                                                <span className="text-red-500" aria-hidden>
                                                    *
                                                </span>
                                            </label>
                                            <PriceInput
                                                label={undefined}
                                                value={amount === '' ? '' : amount}
                                                onChange={(e) => {
                                                    const v = e.target.value;
                                                    setAmount(v === '' ? '' : parseFloat(v));
                                                }}
                                                disabled={!canEdit || loading}
                                                showChinese={false}
                                                className="min-w-0"
                                            />
                                        </div>
                                        <div className="min-w-0 flex flex-col">
                                            <label className="block text-xs font-medium text-gray-500 mb-1">
                                                {t('employeeLoan.advanceDrawer.currency')}
                                            </label>
                                            <StandardCombox
                                                options={[
                                                    { value: 'CNY', label: 'CNY' },
                                                    { value: 'USD', label: 'USD' }
                                                ]}
                                                value={currency}
                                                onChange={(next) => {
                                                    if (next === 'CNY' || next === 'USD') setCurrency(next);
                                                }}
                                                placeholder={t('employeeLoan.advanceDrawer.currencyPlaceholder')}
                                                disabled={!canEdit || loading}
                                                className="min-w-0"
                                            />
                                        </div>
                                    </div>
                                    {(() => {
                                        const hasAmt =
                                            amount !== '' &&
                                            amount != null &&
                                            !Number.isNaN(Number(amount));
                                        const showCn =
                                            canEdit &&
                                            !loading &&
                                            hasAmt &&
                                            Number(amount) >= 0;
                                        if (!showCn) return null;
                                        return (
                                            <div className="grid grid-cols-1 md:grid-cols-2 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-x-4">
                                                <div className="flex flex-col items-end gap-0.5 px-1 animate-fade-in">
                                                    <div className="flex items-center gap-2">
                                                        <span className="text-xs text-gray-400 font-mono">
                                                            ¥{formatCurrency(Number(amount))}
                                                        </span>
                                                        <span className="text-[10px] text-blue-700 font-medium bg-blue-50 border border-blue-100 px-1.5 py-0.5 rounded-md">
                                                            {digitToChinese(Number(amount))}
                                                        </span>
                                                    </div>
                                                </div>
                                                <div className="hidden md:block min-h-0" aria-hidden />
                                            </div>
                                        );
                                    })()}
                                    <div>
                                        <label className="block text-xs font-medium text-gray-500 mb-1">
                                            {t('employeeLoan.advanceDrawer.repaymentNote')}
                                        </label>
                                        <textarea
                                            className="w-full border border-gray-300 rounded px-3 py-2 text-sm outline-none min-h-[64px]"
                                            value={repaymentNote}
                                            onChange={(e) => setRepaymentNote(e.target.value)}
                                            disabled={!canEdit || loading}
                                        />
                                    </div>
                                </div>
                            ) : null}

                            {activeTab === 'counterparty' ? (
                                <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm space-y-4">
                                    <h4 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-4 flex items-center gap-2">
                                        <Users size={16} className="text-gray-400" />
                                        {t('employeeLoan.advanceDrawer.tab.counterparty') || 'Counterparty'}
                                    </h4>
                                    <label className="block text-xs font-medium text-gray-500 -mb-2">
                                        {t('employeeLoan.advanceDrawer.counterpartyEntity')}
                                    </label>
                                    <StandardCombox
                                        options={entitySelectOptions}
                                        value={entityId}
                                        onChange={(next) => {
                                            if (typeof next === 'string') handleEntityValueChange(next);
                                        }}
                                        placeholder={t('employeeLoan.advanceDrawer.counterpartyPlaceholder')}
                                        disabled={!canEdit || loading || cpLoading}
                                    />
                                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                        <label className="text-xs font-medium text-gray-500">
                                            {t('employeeLoan.advanceDrawer.counterpartyAccount')}
                                        </label>
                                        {accountOptions.length > 1 ? (
                                            <span className="text-xs font-normal text-amber-600" role="status">
                                                {t('employeeLoan.advanceDrawer.counterpartyAccountMultiHint')}
                                            </span>
                                        ) : null}
                                    </div>
                                    <StandardCombox
                                        options={accountSelectOptions}
                                        value={accountId}
                                        onChange={(next) => {
                                            if (typeof next === 'string') handleAccountValueChange(next);
                                        }}
                                        placeholder={t('employeeLoan.advanceDrawer.counterpartyPlaceholder')}
                                        disabled={!canEdit || loading || cpLoading || !entityId}
                                    />
                                    <div className="bg-gray-50 p-4 rounded-lg border border-gray-200 space-y-3">
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
                                            <div>
                                                <p className="text-xs text-gray-500 mb-1">
                                                    {t('employeeLoan.advanceDrawer.counterpartyEntity')}
                                                </p>
                                                <p className="text-gray-800 break-all">
                                                    {resolvedCounterpartyDisplayName || '—'}
                                                </p>
                                            </div>
                                            <div>
                                                <p className="text-xs text-gray-500 mb-1">
                                                    {t('employeeLoan.advanceDrawer.counterpartyAccount')}
                                                </p>
                                                <p className="text-gray-800 break-all">{accountLabel || '—'}</p>
                                            </div>
                                            <div>
                                                <p className="text-xs text-gray-500 mb-1">
                                                    {t('employeeLoan.advanceDrawer.newEntityRemark')}
                                                </p>
                                                <p className="text-gray-800 break-all">{counterpartyRemark || '—'}</p>
                                            </div>
                                            <div>
                                                <p className="text-xs text-gray-500 mb-1">
                                                    {t('employeeLoan.advanceDrawer.accountHolder')}
                                                </p>
                                                <p className="text-gray-800 break-all">
                                                    {String(selectedAccount?.accountHolder || '—')}
                                                </p>
                                            </div>
                                            <div>
                                                <p className="text-xs text-gray-500 mb-1">
                                                    {t('employeeLoan.advanceDrawer.bankName')}
                                                </p>
                                                <p className="text-gray-800 break-all">
                                                    {String(selectedAccount?.bankName || '—')}
                                                </p>
                                            </div>
                                            <div>
                                                <p className="text-xs text-gray-500 mb-1">
                                                    {t('employeeLoan.advanceDrawer.accountNumber')}
                                                </p>
                                                <p className="text-gray-800 break-all">
                                                    {String(
                                                        selectedAccount?.accountNumberMasked ||
                                                            selectedAccount?.accountNumber ||
                                                            selectedAccount?.alipayLogonIdMasked ||
                                                            selectedAccount?.alipayLogonId ||
                                                            '—'
                                                    )}
                                                </p>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            ) : null}

                            {activeTab === 'invoice' ? (
                                <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm space-y-4">
                                    <h4 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-1 flex items-center gap-2">
                                        <FileText size={16} className="text-gray-400" />
                                        {t('employeeLoan.advanceDrawer.invoiceCardTitle')}
                                    </h4>
                                    <div className="space-y-3">
                                        <label className="block text-xs font-medium text-gray-500">
                                            {t('employeeLoan.advanceDrawer.invoicePickerLabel')}
                                        </label>
                                        {invoiceLoading ? (
                                            <p className="text-xs text-gray-500">{t('expense.common.loading')}</p>
                                        ) : (
                                            <StandardCombox
                                                options={invoicePickerOptions}
                                                value={invoicePickerValue}
                                                onChange={(next) => {
                                                    if (typeof next !== 'string') return;
                                                    const id = Number(next);
                                                    if (!Number.isFinite(id) || id <= 0) return;
                                                    setInvoiceFileIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
                                                    setInvoicePickerValue('');
                                                }}
                                                placeholder={t('employeeLoan.invoiceAi.libraryPlaceholder')}
                                                disabled={!canEditInvoice || loading || invoiceLoading}
                                            />
                                        )}
                                        {invoiceLoadFailed ? (
                                            <p className="text-xs text-red-600">{t('employeeLoan.advanceDrawer.invoiceListLoadFailed')}</p>
                                        ) : null}
                                        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
                                                <div className="px-6 py-4 border-b border-gray-100 bg-gray-50 flex justify-between items-center">
                                                    <h4 className="font-semibold text-gray-700">
                                                        {t('expense.claimModal.attachments') || 'Related Invoices'}
                                                    </h4>
                                                    <span className="text-xs font-medium bg-gray-200 text-gray-600 px-2 py-1 rounded-full">
                                                        {selectedInvoices.length} {t('expense.reportDrawer.items') || 'Items'}
                                                    </span>
                                                </div>
                                                {selectedInvoices.length === 0 ? (
                                                    <div className="p-8 text-center text-gray-500 text-sm">
                                                        {t('employeeLoan.advanceDrawer.invoiceListEmpty')}
                                                    </div>
                                                ) : (
                                                    <div className="divide-y divide-gray-100">
                                                        {selectedInvoices.map((invoice, idx) => {
                                                            const previewUrl = resolveAdvanceInvoicePreviewUrl(invoice);
                                                            const fileName = String(invoice.file_name || `invoice-${invoice.id}.pdf`);
                                                            const lower = fileName.toLowerCase();
                                                            const fileType = lower.endsWith('.pdf')
                                                                ? 'application/pdf'
                                                                : /\.(jpg|jpeg|png|gif|webp)$/i.test(lower)
                                                                  ? 'image/*'
                                                                  : '';
                                                            return (
                                                                <div key={`${invoice.id}-${idx}`} className="px-6 py-4">
                                                                    <div className="flex items-center justify-between p-3 bg-gray-50 rounded-lg border border-gray-100">
                                                                        <div className="flex items-center gap-3 overflow-hidden">
                                                                            <div
                                                                                className={`p-2 bg-white rounded border border-gray-200 ${
                                                                                    fileType.includes('pdf')
                                                                                        ? 'text-red-600'
                                                                                        : fileType.includes('image')
                                                                                          ? 'text-green-600'
                                                                                          : 'text-blue-600'
                                                                                }`}
                                                                            >
                                                                                {fileType.includes('pdf') ? (
                                                                                    <FileText size={18} />
                                                                                ) : fileType.includes('image') ? (
                                                                                    <Image size={18} />
                                                                                ) : (
                                                                                    <FileIcon size={18} />
                                                                                )}
                                                                            </div>
                                                                            <div className="min-w-0">
                                                                                <div className="text-sm font-medium text-gray-700 truncate">
                                                                                    {fileName}
                                                                                </div>
                                                                                {Boolean(invoice.invoice_number || invoice.seller || invoice.amount || invoice.invoice_date) ? (
                                                                                    <div className="mt-1 text-xs text-gray-500 bg-blue-50/50 p-2 rounded border border-blue-100 grid grid-cols-2 gap-x-4 gap-y-1">
                                                                                        {invoice.invoice_number ? (
                                                                                            <div>
                                                                                                <span className="font-semibold">{t('expense.claimModal.invoiceNumber')}:</span> {invoice.invoice_number}
                                                                                            </div>
                                                                                        ) : null}
                                                                                        {invoice.invoice_date ? (
                                                                                            <div>
                                                                                                <span className="font-semibold">{t('expense.claimModal.invoiceDate')}:</span> {invoice.invoice_date}
                                                                                            </div>
                                                                                        ) : null}
                                                                                        {invoice.amount != null ? (
                                                                                            <div>
                                                                                                <span className="font-semibold">{t('expense.claimModal.invoiceAmount')}:</span> {invoice.amount}
                                                                                            </div>
                                                                                        ) : null}
                                                                                        {invoice.seller ? (
                                                                                            <div className="col-span-2 truncate" title={String(invoice.seller)}>
                                                                                                <span className="font-semibold">{t('expense.claimModal.invoiceSeller')}:</span> {invoice.seller}
                                                                                            </div>
                                                                                        ) : null}
                                                                                    </div>
                                                                                ) : null}
                                                                            </div>
                                                                        </div>
                                                                        <div className="flex items-center gap-2">
                                                                            {previewUrl ? (
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() =>
                                                                                        setPreviewFile({
                                                                                            url: previewUrl,
                                                                                            name: fileName,
                                                                                            type: fileType
                                                                                        })
                                                                                    }
                                                                                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-blue-600 bg-blue-50 border border-blue-100 rounded hover:bg-blue-100 transition-colors"
                                                                                    title={t('expense.claimModal.preview') || 'Preview'}
                                                                                >
                                                                                    <Eye size={18} />
                                                                                    <span>{t('expense.claimModal.preview') || 'Preview'}</span>
                                                                                </button>
                                                                            ) : null}
                                                                            {canEditInvoice ? (
                                                                                <button
                                                                                    type="button"
                                                                                    className="p-1.5 rounded-md text-gray-500 hover:bg-red-50 hover:text-red-600"
                                                                                    onClick={() =>
                                                                                        setInvoiceFileIds((prev) =>
                                                                                            prev.filter((x) => Number(x) !== Number(invoice.id))
                                                                                        )
                                                                                    }
                                                                                    aria-label={t('employeeLoan.invoiceAi.removeAttachment')}
                                                                                >
                                                                                    <X size={16} />
                                                                                </button>
                                                                            ) : null}
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                )}
                                        </div>
                                        <div className="rounded-md border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-700">
                                            <p>
                                                {t('employeeLoan.advanceDrawer.selectedInvoiceTotal')}:{' '}
                                                <span className="font-semibold">
                                                    {selectedInvoiceTotal.toFixed(2)} {currency || 'CNY'}
                                                </span>
                                            </p>
                                            <p className="mt-1">
                                                {t('employeeLoan.col.needWriteoff')}:{' '}
                                                <span className="font-semibold">
                                                    {derivedNeedWriteoff
                                                        ? t('employeeLoan.needWriteoff.yes')
                                                        : t('employeeLoan.needWriteoff.no')}
                                                </span>
                                            </p>
                                            {!derivedNeedWriteoff ? (
                                                <p className="mt-1 text-emerald-700">
                                                    {t('employeeLoan.advanceDrawer.autoNoNeedWriteoffHint')}
                                                </p>
                                            ) : null}
                                        </div>
                                    </div>
                                </div>
                            ) : null}
                        </div>
                        {detail?.rejectionReason && (
                            <p className="text-sm text-red-600">
                                {fillTemplate(t, 'employeeLoan.advanceDrawer.rejectionReason', {
                                    reason: String(detail.rejectionReason || '')
                                })}
                            </p>
                        )}
                        {submitError ? <p className="text-sm text-red-600">{submitError}</p> : null}
                    </div>
                )}
            </StandardDrawer>
            <PrivateOssFilePreview file={previewFile} onClose={() => setPreviewFile(null)} />
            <ConfirmDialog
                isOpen={withdrawOpen}
                title={t('employeeLoan.advanceDrawer.withdrawTitle')}
                message={t('employeeLoan.advanceDrawer.withdrawMessage')}
                variant="info"
                confirmText={t('employeeLoan.advanceDrawer.withdraw')}
                cancelText={t('dialog.cancel.btn')}
                onCancel={() => setWithdrawOpen(false)}
                onConfirm={() => void handleWithdraw()}
                isLoading={loading}
            />
            <ConfirmDialog
                isOpen={deleteOpen}
                title={t('employeeLoan.advanceDrawer.deleteTitle')}
                message={t('employeeLoan.advanceDrawer.deleteMessage')}
                variant="danger"
                confirmText={t('employeeLoan.advanceDrawer.delete')}
                cancelText={t('dialog.cancel.btn')}
                onCancel={() => setDeleteOpen(false)}
                onConfirm={() => void handleDeleteDraft()}
                isLoading={loading}
            />
            <ConfirmDialog
                isOpen={rejectOpen}
                title={t('employeeLoan.advanceDrawer.rejectTitle')}
                message={t('employeeLoan.advanceDrawer.rejectMessage')}
                confirmText={t('employeeLoan.advanceDrawer.reject')}
                onCancel={() => setRejectOpen(false)}
                onConfirm={() => void handleReject()}
                isLoading={loading}
            >
                <textarea
                    className="w-full border border-gray-300 rounded-md p-2 text-sm"
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder={t('employeeLoan.advanceDrawer.rejectReasonPlaceholder')}
                />
            </ConfirmDialog>
        </>
    );
};

export default EmployeeLoanDrawer;
