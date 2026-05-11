import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { FileText, X, Eye, FileIcon, Image } from 'lucide-react';
import { useLanguage } from '../../../../contexts/useLanguage';
import { api } from '../../../../services/api';
import StandardCombox from '../../../uicontrols/StandardCombox';
import PrivateOssFilePreview from '../../../uicontrols/PrivateOssFilePreview';
import { buildInlineOssPreviewUrl } from '../../../../utils/previewEncryptedFile';

export interface InvoiceAiSnapshot {
    parsedAt?: string;
    amount?: number;
    date?: string;
    seller?: string;
    invoiceNumber?: string;
    city?: string;
    raw?: Record<string, unknown>;
}

type LibraryInvoice = {
    id: number;
    file_name?: string | null;
    file_url?: string | null;
    amount?: string | number | null;
    invoice_date?: string | null;
    invoice_number?: string | null;
    seller?: string | null;
    city?: string | null;
    parse_failed?: boolean | null;
    is_used?: boolean | null;
    employee_loan_writeoff_id?: number | null;
    employee_loan_writeoff_invoice_status?: string | null;
};

const EL_WO_INV_POSTED = 'posted';
const EL_WO_INV_IN_FLOW = 'in_flow';

interface WriteoffInvoiceAiPanelProps {
    onTotalAmountHint: (amount: number | null) => void;
    onSnapshot: (snapshot: InvoiceAiSnapshot | null) => void;
    onAttachmentAdded: (ref: { url: string; fileName: string; fileType?: string }) => void;
    existingAttachmentUrls?: string[];
    recognizedSnapshot?: InvoiceAiSnapshot | null;
    attachments: Array<{ url: string; fileName: string }>;
    onRemoveAttachment: (url: string) => void;
    disabled?: boolean;
    /** Current payment order id when editing; omit or null for new drafts — filters out locked invoices. */
    writeoffId?: string | null;
}

const amountOf = (inv: LibraryInvoice): number => {
    const raw = inv.amount;
    if (raw == null || raw === '') return 0;
    const n = Number(raw);
    return Number.isFinite(n) ? n : 0;
};

/**
 * Searchable invoice library (`StandardCombox`) + multiple invoices allowed.
 * Attachments list + preview live in this panel only.
 */
const WriteoffInvoiceAiPanel: React.FC<WriteoffInvoiceAiPanelProps> = ({
    onTotalAmountHint,
    onSnapshot,
    onAttachmentAdded,
    existingAttachmentUrls = [],
    recognizedSnapshot = null,
    attachments,
    onRemoveAttachment,
    disabled,
    writeoffId = null
}) => {
    const { t } = useLanguage();
    const [pickerValue, setPickerValue] = useState('');
    const [lastError, setLastError] = useState<string | null>(null);
    const [libraryLoading, setLibraryLoading] = useState(false);
    const [libraryRows, setLibraryRows] = useState<LibraryInvoice[]>([]);
    const [libraryError, setLibraryError] = useState<string | null>(null);
    const [previewFile, setPreviewFile] = useState<{ url: string; name: string; type?: string } | null>(null);

    const existingSet = useMemo(() => new Set(existingAttachmentUrls.filter(Boolean)), [existingAttachmentUrls]);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            setLibraryLoading(true);
            setLibraryError(null);
            try {
                const rows = await api.getInvoices();
                if (!cancelled) setLibraryRows(Array.isArray(rows) ? rows : []);
            } catch {
                if (!cancelled) {
                    setLibraryRows([]);
                    setLibraryError(t('employeeLoan.invoiceAi.libraryLoadFailed'));
                }
            } finally {
                if (!cancelled) setLibraryLoading(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [t, writeoffId]);

    const invoiceAvailableForPicker = useCallback(
        (inv: LibraryInvoice) => {
            const st = inv.employee_loan_writeoff_invoice_status;
            const wid = inv.employee_loan_writeoff_id;
            if (Boolean(inv.parse_failed)) return false;
            if (st === EL_WO_INV_POSTED) return false;
            if (st === EL_WO_INV_IN_FLOW) {
                if (writeoffId != null && wid != null && String(wid) === String(writeoffId)) return true;
                return false;
            }
            return true;
        },
        [writeoffId]
    );

    const selectedLibraryInvoices = useMemo(() => {
        const out: LibraryInvoice[] = [];
        for (const att of attachments) {
            const row = libraryRows.find((r) => r.file_url && String(r.file_url).trim() === att.url);
            if (row) out.push(row);
        }
        return out;
    }, [attachments, libraryRows]);

    const libraryOptions = useMemo(() => {
        const taken = new Set(selectedLibraryInvoices.map((i) => i.id));
        return libraryRows
            .filter((inv) => !taken.has(inv.id) && invoiceAvailableForPicker(inv))
            .map((inv) => {
                const amt =
                    inv.amount != null && inv.amount !== ''
                        ? Number(inv.amount).toLocaleString(undefined, {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2
                          })
                        : '—';
                const dateStr =
                    inv.invoice_date && !Number.isNaN(Date.parse(String(inv.invoice_date)))
                        ? new Date(inv.invoice_date).toLocaleDateString()
                        : '';
                const seller = String(inv.seller || inv.file_name || '').trim() || `ID ${inv.id}`;
                const invNo = inv.invoice_number ? String(inv.invoice_number) : '';
                return {
                    value: String(inv.id),
                    label: `${seller}${invNo ? ` · #${invNo}` : ''} · ${amt}${dateStr ? ` · ${dateStr}` : ''}`
                };
            });
    }, [libraryRows, selectedLibraryInvoices, invoiceAvailableForPicker]);

    const onSnapshotRef = useRef(onSnapshot);
    const onTotalHintRef = useRef(onTotalAmountHint);
    useEffect(() => {
        onSnapshotRef.current = onSnapshot;
        onTotalHintRef.current = onTotalAmountHint;
    });

    const prevAttachmentCountRef = useRef<number | null>(null);

    useEffect(() => {
        const count = attachments.length;
        const prev = prevAttachmentCountRef.current;

        if (count === 0) {
            if (prev !== null && prev > 0) {
                onSnapshotRef.current(null);
            }
            prevAttachmentCountRef.current = count;
            return;
        }
        prevAttachmentCountRef.current = count;

        const libInvoices: LibraryInvoice[] = [];
        for (const att of attachments) {
            const row = libraryRows.find((r) => r.file_url && String(r.file_url).trim() === att.url);
            if (row) libInvoices.push(row);
        }

        const libSum = libInvoices.reduce((s, i) => s + amountOf(i), 0);
        const total = libSum;
        if (total > 0 && Number.isFinite(total)) {
            onTotalHintRef.current(total);
        }

        const sellers = [...new Set(libInvoices.map((i) => String(i.seller || '').trim()).filter(Boolean))];
        const numbers = libInvoices.map((i) => i.invoice_number).filter(Boolean).map(String);

        const snapshot: InvoiceAiSnapshot = {
            parsedAt: new Date().toISOString(),
            amount: total > 0 ? total : undefined,
            date:
                libInvoices[0]?.invoice_date != null
                    ? String(libInvoices[0].invoice_date)
                    : undefined,
            seller:
                sellers.length === 1
                    ? sellers[0]
                    : sellers.length > 1
                      ? sellers.join(' · ')
                      : undefined,
            invoiceNumber: numbers.length > 0 ? numbers.join(', ') : undefined,
            city: libInvoices[0]?.city ?? undefined,
            raw: {
                libraryInvoiceIds: libInvoices.map((i) => i.id),
                source: 'writeoff_invoice_panel'
            } as Record<string, unknown>
        };
        onSnapshotRef.current(snapshot);
    }, [attachments, libraryRows]);

    const addLibraryInvoice = (inv: LibraryInvoice) => {
        const url = String(inv.file_url || '').trim();
        if (!url) {
            setLastError(t('employeeLoan.invoiceAi.uploadFailed'));
            return;
        }
        if (selectedLibraryInvoices.some((x) => x.id === inv.id)) {
            setLastError(null);
            return;
        }

        if (existingSet.has(url)) {
            setLastError(null);
            return;
        }
        setLastError(null);
        onAttachmentAdded({
            url,
            fileName: String(inv.file_name || `invoice-${inv.id}.pdf`),
            fileType: undefined
        });
    };

    const resolveAttachmentPreviewUrl = (attachment: { url: string; fileName: string }) => {
        const url = String(attachment.url || '').trim();
        if (!url) return '';
        if (url.startsWith('/api/')) return url;
        if (/^\/\d+\/preview/.test(url)) return `/api/invoices${url}`;
        if (/^\/invoices\/\d+\/preview/.test(url)) return `/api${url}`;
        return buildInlineOssPreviewUrl(url, attachment.fileName);
    };

    const invoiceByAttachmentUrl = useMemo(() => {
        const map = new Map<string, LibraryInvoice>();
        libraryRows.forEach((row) => {
            const key = String(row.file_url || '').trim();
            if (key) map.set(key, row);
        });
        return map;
    }, [libraryRows]);

    return (
        <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-medium text-gray-700">
                <FileText size={18} className="text-gray-400" />
                {t('employeeLoan.invoiceAi.title')}
            </div>
            <p className="text-xs text-gray-500">{t('employeeLoan.invoiceAi.hint')}</p>

            <div className="space-y-1">
                <label className="block text-xs font-medium text-gray-600">{t('employeeLoan.invoiceAi.pickFromLibrary')}</label>
                <p className="text-xs text-gray-500">{t('employeeLoan.invoiceAi.addMoreHint')}</p>
                {libraryLoading ? (
                    <p className="text-xs text-gray-500">{t('expense.common.loading')}</p>
                ) : libraryRows.length === 0 ? (
                    <p className="text-xs text-amber-700">{t('employeeLoan.invoiceAi.libraryEmpty')}</p>
                ) : (
                    <StandardCombox
                        options={libraryOptions}
                        value={pickerValue}
                        onChange={(next) => {
                            if (typeof next !== 'string') return;
                            const inv = libraryRows.find((r) => String(r.id) === next);
                            if (inv) addLibraryInvoice(inv);
                            setPickerValue('');
                        }}
                        placeholder={t('employeeLoan.invoiceAi.libraryPlaceholder')}
                        disabled={disabled || libraryLoading}
                    />
                )}
                {libraryError ? <p className="text-xs text-red-600">{libraryError}</p> : null}
            </div>

            {attachments.length > 0 && (
                <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
                    <div className="px-6 py-4 border-b border-gray-100 bg-gray-50 flex justify-between items-center">
                        <h4 className="font-semibold text-gray-700">
                            {t('expense.claimModal.attachments') || 'Related Invoices'}
                        </h4>
                        <span className="text-xs font-medium bg-gray-200 text-gray-600 px-2 py-1 rounded-full">
                            {attachments.length} {t('expense.reportDrawer.items') || 'Items'}
                        </span>
                    </div>
                    <div className="divide-y divide-gray-100">
                        {attachments.map((a, i) => {
                            const linkedInvoice = invoiceByAttachmentUrl.get(String(a.url || '').trim());
                            const previewUrl = resolveAttachmentPreviewUrl(a);
                            const fileType = String(linkedInvoice?.file_name || a.fileName || '').toLowerCase().endsWith('.pdf')
                                ? 'application/pdf'
                                : '';
                            return (
                                <div key={`${a.url}-${i}`} className="px-6 py-4">
                                    <div className="flex items-center justify-between p-3 bg-gray-50 rounded-lg border border-gray-100">
                                        <div className="flex items-center gap-3 overflow-hidden">
                                            <div className={`p-2 bg-white rounded border border-gray-200 ${fileType.includes('pdf')
                                                ? 'text-red-600'
                                                : /\.(jpg|jpeg|png|gif|webp)$/i.test(a.fileName || '')
                                                    ? 'text-green-600'
                                                    : 'text-blue-600'
                                                }`}>
                                                {fileType.includes('pdf') ? (
                                                    <FileText size={18} />
                                                ) : /\.(jpg|jpeg|png|gif|webp)$/i.test(a.fileName || '') ? (
                                                    <Image size={18} />
                                                ) : (
                                                    <FileIcon size={18} />
                                                )}
                                            </div>
                                            <div className="min-w-0">
                                                <div className="text-sm font-medium text-gray-700 truncate">{a.fileName || 'Attachment'}</div>
                                                {linkedInvoice && Boolean(linkedInvoice.invoice_number || linkedInvoice.seller || linkedInvoice.amount || linkedInvoice.invoice_date || linkedInvoice.city) && (
                                                    <div className="mt-1 text-xs text-gray-500 bg-blue-50/50 p-2 rounded border border-blue-100 grid grid-cols-2 gap-x-4 gap-y-1">
                                                        {linkedInvoice.invoice_number && <div><span className="font-semibold">{t('expense.claimModal.invoiceNumber')}:</span> {linkedInvoice.invoice_number}</div>}
                                                        {linkedInvoice.invoice_date && <div><span className="font-semibold">{t('expense.claimModal.invoiceDate')}:</span> {linkedInvoice.invoice_date}</div>}
                                                        {linkedInvoice.amount != null && <div><span className="font-semibold">{t('expense.claimModal.invoiceAmount')}:</span> {linkedInvoice.amount}</div>}
                                                        {linkedInvoice.city && <div><span className="font-semibold">{t('expense.claimModal.invoiceCity')}:</span> {linkedInvoice.city}</div>}
                                                        {linkedInvoice.seller && <div className="col-span-2 truncate" title={String(linkedInvoice.seller)}><span className="font-semibold">{t('expense.claimModal.invoiceSeller')}:</span> {linkedInvoice.seller}</div>}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            {previewUrl && (
                                                <button
                                                    type="button"
                                                    onClick={() => setPreviewFile({ url: previewUrl, name: a.fileName || 'Attachment', type: fileType })}
                                                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-blue-600 bg-blue-50 border border-blue-100 rounded hover:bg-blue-100 transition-colors"
                                                    title={t('expense.claimModal.preview') || 'Preview'}
                                                    disabled={disabled}
                                                >
                                                    <Eye size={18} />
                                                    <span>{t('expense.claimModal.preview') || 'Preview'}</span>
                                                </button>
                                            )}
                                            {!disabled && (
                                                <button
                                                    type="button"
                                                    onClick={() => onRemoveAttachment(a.url)}
                                                    className="p-1.5 rounded-md text-gray-500 hover:bg-red-50 hover:text-red-600"
                                                    aria-label={t('employeeLoan.invoiceAi.removeAttachment')}
                                                >
                                                    <X size={16} />
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {attachments.length === 0 &&
                recognizedSnapshot &&
                (recognizedSnapshot.seller ||
                    recognizedSnapshot.invoiceNumber ||
                    recognizedSnapshot.date ||
                    recognizedSnapshot.amount != null) && (
                    <div className="rounded-md border border-gray-100 bg-gray-50 p-3 text-xs text-gray-700 space-y-1">
                        <p className="font-medium text-gray-800">{t('employeeLoan.invoiceAi.selectedSummary')}</p>
                        <p>
                            {[recognizedSnapshot.seller, recognizedSnapshot.invoiceNumber, recognizedSnapshot.date]
                                .filter(Boolean)
                                .join(' · ')}
                        </p>
                        {recognizedSnapshot.amount != null && Number.isFinite(Number(recognizedSnapshot.amount)) ? (
                            <p className="text-gray-600">
                                {Number(recognizedSnapshot.amount).toLocaleString(undefined, {
                                    minimumFractionDigits: 2,
                                    maximumFractionDigits: 2
                                })}{' '}
                                CNY
                            </p>
                        ) : null}
                    </div>
                )}

            {lastError && <p className="text-xs text-red-600">{lastError}</p>}
            <PrivateOssFilePreview file={previewFile} onClose={() => setPreviewFile(null)} />
        </div>
    );
};

export default WriteoffInvoiceAiPanel;
