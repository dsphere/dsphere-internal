import React, { useState, useEffect, useRef } from 'react';
import { Invoice, ExpenseCategory } from '../../types';
import { api } from '../../services/api';
import { reportUsage } from '../../utils/reportUsage';
import { useAuth } from '../../contexts/useAuth';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { Search, Upload, Trash2, FileText, CheckCircle2, XCircle, AlertCircle, RefreshCw, File, Loader2, X, Settings, Clock } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import StorageQuotaConfirmDialog from '../uicontrols/StorageQuotaConfirmDialog';
import { useStorageQuotaUpload } from '../../hooks/useStorageQuotaUpload';
import { STORAGE_QUOTA_EXCEEDED_CODE } from '../../utils/storageQuotaUpload';
import InvoiceDrawer from './InvoiceDrawer';
import ExpenseClaimFormModal from './ExpenseClaimFormModal';
import InvoiceEmailConfigModal from './InvoiceEmailConfigModal';
import { buildInlineOssPreviewUrl } from '../../utils/previewEncryptedFile';
import { hasPageActionPermission } from '../../utils/accessControl';
import { PAGE_EXPENSE } from '../../constants/permissions';

/** Not selectable for expense claim: used in claim or bound to employee loan payment order. */
const invoiceLockedForClaim = (inv: Invoice): boolean => {
    if (inv.is_used) return true;
    if (inv.employee_loan_advance_id != null) return true;
    const st = inv.employee_loan_writeoff_invoice_status;
    return st === 'posted' || st === 'in_flow';
};

/** Parse-failed invoices must be fixed before creating claims. */
const invoiceUnparsedForClaim = (inv: Invoice): boolean => Boolean(inv.parse_failed);

const InvoiceList: React.FC = () => {
    const { t } = useLanguage();
    const { user } = useAuth();
    const navigate = useNavigate();
    const { showNotification } = useNotification();
    const {
        quotaDialogOpen,
        closeQuotaDialog,
        openQuotaDialog,
        preflightFiles,
        preflightFileSizes,
        handleUploadErrorBody,
    } = useStorageQuotaUpload();

    // Data State
    const [invoices, setInvoices] = useState<Invoice[]>([]);
    const [stats, setStats] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [uploading, setUploading] = useState(false);
    const [parsingInvoiceIds, setParsingInvoiceIds] = useState<Set<number>>(new Set());

    // Selection State
    const [selectedInvoiceIds, setSelectedInvoiceIds] = useState<Set<number>>(new Set());

    // Delete State
    const [deletingId, setDeletingId] = useState<number | null>(null);
    const [deleteModalOpen, setDeleteModalOpen] = useState(false);
    const [batchDeleteConfirmOpen, setBatchDeleteConfirmOpen] = useState(false);

    // Preview State
    const [previewFile, setPreviewFile] = useState<{ url: string; name: string; type: string } | null>(null);

    // Drawer State
    const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
    const [isDrawerOpen, setIsDrawerOpen] = useState(false);

    // Reparse Modal State
    const [reparseModal, setReparseModal] = useState<{ isOpen: boolean; invoiceId: number | null }>({ isOpen: false, invoiceId: null });
    const [pastedImage, setPastedImage] = useState<string | null>(null);
    const [isReparsing, setIsReparsing] = useState(false);
    const retryImageInputRef = useRef<HTMLInputElement>(null);

    const fileInputRef = useRef<HTMLInputElement>(null);

    // Expense Claim Modal State
    const [isExpenseClaimModalOpen, setIsExpenseClaimModalOpen] = useState(false);
    const [expenseClaimFormData, setExpenseClaimFormData] = useState<any>({});
    const [categories, setCategories] = useState<ExpenseCategory[]>([]);
    const [isSavingClaim, setIsSavingClaim] = useState(false);

    // Email Config Modal State
    const [isEmailConfigOpen, setIsEmailConfigOpen] = useState(false);
    const [warnDialogOpen, setWarnDialogOpen] = useState(false);
    const [warnDialogMessage, setWarnDialogMessage] = useState('');

    // China Cities
    const chinaCities = [
        "Beijing", "Shanghai", "Guangzhou", "Shenzhen", "Chengdu", "Hangzhou", "Wuhan",
        "Xi'an", "Chongqing", "Tianjin", "Suzhou", "Nanjing", "Zhengzhou", "Changsha",
        "Dongguan", "Shenyang", "Qingdao", "Hefei", "Foshan"
    ].sort();

    useEffect(() => {
        if (user) {
            loadData();
        }
    }, [!!user]);

    /** Same-origin preview route streams with Content-Disposition: inline (avoids OSS redirect → download). */
    const resolveInvoicePreviewUrl = (invoice: Invoice): string => {
        const pathOrUrl = String(invoice.file_path || invoice.file_url || '').trim();
        if (!pathOrUrl) return '';
        if (invoice.id != null && Number(invoice.id) > 0) {
            return `/api/invoices/${invoice.id}/preview`;
        }
        return buildInlineOssPreviewUrl(pathOrUrl, invoice.file_name || '');
    };

    const loadData = async () => {
        try {
            setLoading(true);
            const [fetchedInvoices, fetchedStats, fetchedCategories] = await Promise.all([
                api.getInvoices(),
                api.getInvoiceStats(),
                api.getExpenseCategories()
            ]);
            setInvoices(fetchedInvoices);
            setStats(fetchedStats);
            setCategories(fetchedCategories);
        } catch (err) {
            console.error('Failed to load invoices', err);
            showNotification(t('expense.notification.loadClaimsFailed'), 'error');
        } finally {
            setLoading(false);
        }
    };

    const handleUploadClick = () => {
        if (fileInputRef.current) {
            fileInputRef.current.click();
        }
    };

    const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = e.target.files;
        console.log('[InvoiceUpload] File input changed, files:', files);

        if (!files || files.length === 0) {
            console.log('[InvoiceUpload] No files selected');
            return;
        }

        // Convert to array BEFORE resetting input
        const fileArray = Array.from(files);
        console.log(`[InvoiceUpload] Starting upload of ${fileArray.length} file(s)`, fileArray.map(f => f.name));

        // Reset input so same files can be selected again
        e.target.value = '';

        try {
            setUploading(true);

            const preOk = await preflightFiles(fileArray);
            if (!preOk) return;

            showNotification(
                fileArray.length === 1
                    ? t('expense.invoices.uploading') || 'Uploading invoice...'
                    : `${t('expense.invoices.uploadingMultiple') || 'Uploading'} ${fileArray.length} ${t('expense.invoices.files') || 'files'}...`,
                'info'
            );

            // Process all files in parallel
            const uploadPromises = fileArray.map(async (file, index) => {
                try {
                    console.log(`[InvoiceUpload] Uploading file ${index + 1}/${fileArray.length}: ${file.name}`);

                    // 1. Upload File
                    const uploadResult: any = await api.uploadFile(file, 'invoices');
                    console.log(`[InvoiceUpload] File uploaded: ${file.name}`, uploadResult);

                    // 2. Create Invoice Record
                    const newInvoice = await api.createInvoice({
                        file_name: file.name,
                        file_path: uploadResult.filePath,
                        file_url: uploadResult.ossUrl || uploadResult.url,
                        file_type: file.type,
                        file_size: file.size,
                        md5: uploadResult.md5,
                        amount: null,
                        invoice_date: null,
                        seller: null,
                        category: '',
                        parse_failed: false
                    });
                    console.log(`[InvoiceUpload] Invoice record created: ${file.name}`, newInvoice);

                    // 3. Trigger Parsing (don't await, let it run in background)
                    parseInvoice(newInvoice, uploadResult.url);

                    return { kind: 'success' as const, invoice: newInvoice };
                } catch (err: any) {
                    if (err?.code === STORAGE_QUOTA_EXCEEDED_CODE) {
                        openQuotaDialog();
                        return { kind: 'failed' as const };
                    }
                    const duplicateMessage =
                        err?.response?.data?.error ||
                        err?.message ||
                        '';
                    if (String(duplicateMessage).toLowerCase().includes('duplicate invoice')) {
                        showNotification(
                            `${file.name}: ${duplicateMessage}`,
                            'warning'
                        );
                        return { kind: 'duplicate' as const };
                    }
                    console.error(`[InvoiceUpload] Failed to upload ${file.name}:`, err);
                    console.error(`[InvoiceUpload] Error details:`, {
                        message: err.message,
                        stack: err.stack,
                        response: err.response
                    });
                    return { kind: 'failed' as const };
                }
            });

            const uploadedResults = await Promise.all(uploadPromises);
            const successfulUploads = uploadedResults
                .filter((result): result is { kind: 'success'; invoice: Invoice } => result.kind === 'success')
                .map((result) => result.invoice);
            const duplicateCount = uploadedResults.filter((result) => result.kind === 'duplicate').length;
            const failedCount = uploadedResults.filter((result) => result.kind === 'failed').length;

            console.log(`[InvoiceUpload] Upload complete: ${successfulUploads.length} succeeded, ${duplicateCount} duplicate, ${failedCount} failed`);

            // Add all successful uploads to list
            if (successfulUploads.length > 0) {
                setInvoices(prev => [...successfulUploads, ...prev]);
            }

            // Show result notification
            if (successfulUploads.length === fileArray.length && duplicateCount === 0 && failedCount === 0) {
                showNotification(
                    fileArray.length === 1
                        ? t('expense.invoices.uploadSuccess')
                        : `${t('expense.invoices.uploadedMultiple') || 'Uploaded'} ${successfulUploads.length} ${t('expense.invoices.files') || 'files'}`,
                    'success'
                );
            } else if (successfulUploads.length > 0 || duplicateCount > 0) {
                const parts: string[] = [];
                if (successfulUploads.length > 0) parts.push(`${successfulUploads.length} uploaded`);
                if (duplicateCount > 0) parts.push(`${duplicateCount} duplicate skipped`);
                if (failedCount > 0) parts.push(`${failedCount} failed`);
                showNotification(
                    `${parts.join(', ')}.`,
                    'warning'
                );
            } else {
                showNotification(
                    `${t('expense.notification.uploadFailed')}. Please check console for details.`,
                    'error'
                );
            }

        } catch (err: any) {
            console.error('[InvoiceUpload] Upload handler error:', err);
            showNotification(
                `${t('expense.notification.uploadFailed')}: ${err.message || 'Unknown error'}`,
                'error'
            );
        } finally {
            setUploading(false);
        }
    };

    const parseInvoice = async (invoice: Invoice, accessUrl: string) => {
        try {
            // Add to parsing set
            setParsingInvoiceIds(prev => new Set(prev).add(invoice.id));
            console.log(`[InvoiceParse] Starting parse for invoice ${invoice.id}: ${invoice.file_name}`);


            const parsedData = await api.parseInvoice(accessUrl, invoice.file_name, invoice.file_type || '');
            const structuredNotes = [
                `Type: ${parsedData.type || '-'}`,
                `Invoice Number: ${parsedData.invoiceNumber || '-'}`,
                `Date: ${parsedData.date || '-'}`,
                `Amount: ${parsedData.amount ?? '-'}`,
                `Seller: ${parsedData.seller || '-'}`,
                `City: ${parsedData.city || '-'}`
            ].join('\n');

            const normalizedType = String(parsedData.type || '').toLowerCase();
            const isReceiptLike =
                normalizedType.includes('receipt') ||
                normalizedType.includes('收据') ||
                normalizedType.includes('小票');

            // For normal invoice docs: invoice number + amount are required.
            // For receipt docs: amount + date are sufficient.
            const hasValidAmount = Boolean(parsedData.amount && Number(parsedData.amount) > 0);
            const hasInvoiceNumber = Boolean(String(parsedData.invoiceNumber || '').trim());
            const hasDate = Boolean(String(parsedData.date || '').trim());
            const parseSucceeded = isReceiptLike
                ? (hasValidAmount && hasDate)
                : (hasValidAmount && hasInvoiceNumber);

            // Update invoice with parsed data
            const updates = {
                amount: parsedData.amount,
                invoice_date: parsedData.date,
                seller: parsedData.seller,
                invoice_number: parsedData.invoiceNumber,
                invoice_type: parsedData.type,
                city: parsedData.city,
                notes: structuredNotes,
                parse_failed: !parseSucceeded
            };

            const updatedInvoice = await api.updateInvoice(invoice.id, updates);

            // Update local state
            setInvoices(prev => prev.map(inv => inv.id === invoice.id ? updatedInvoice : inv));

            console.log(`[InvoiceParse] Parse ${parseSucceeded ? 'succeeded' : 'failed'} for invoice ${invoice.id}`);

            // Refresh stats because amount might have changed
            const newStats = await api.getInvoiceStats();
            setStats(newStats);

        } catch (err) {
            console.error(`[InvoiceParse] Parsing failed for invoice ${invoice.id}:`, err);
            const duplicateMessage = (err as any)?.response?.data?.error || (err as any)?.message || '';
            if (String(duplicateMessage).toLowerCase().includes('duplicate invoice')) {
                try {
                    // Duplicate invoice_number found during parse update:
                    // remove this just-created invoice so the upload is treated as failed.
                    await api.deleteInvoice(invoice.id);
                } catch (deleteErr) {
                    console.error('[InvoiceParse] Failed to delete duplicate invoice record:', deleteErr);
                }
                setInvoices(prev => prev.filter(inv => inv.id !== invoice.id));
                showNotification(`${invoice.file_name}: ${duplicateMessage}`, 'error');
                return;
            }
            // Mark as failed
            await api.updateInvoice(invoice.id, { parse_failed: true });
            setInvoices(prev => prev.map(inv => inv.id === invoice.id ? { ...inv, parse_failed: true } : inv));
        } finally {
            // Remove from parsing set
            setParsingInvoiceIds(prev => {
                const newSet = new Set(prev);
                newSet.delete(invoice.id);
                return newSet;
            });
        }
    };

    const handlePasteImage = async (e: React.ClipboardEvent) => {
        const items = e.clipboardData?.items;
        if (!items) return;

        for (let i = 0; i < items.length; i++) {
            if (items[i].type.indexOf('image') !== -1) {
                const blob = items[i].getAsFile();
                if (blob) {
                    const reader = new FileReader();
                    reader.onload = (event) => {
                        setPastedImage(event.target?.result as string);
                    };
                    reader.readAsDataURL(blob);
                }
                break;
            }
        }
    };

    const handleRetryImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (event) => {
            setPastedImage(event.target?.result as string);
        };
        reader.readAsDataURL(file);
    };

    const handleSubmitReparse = async () => {
        if (!pastedImage || reparseModal.invoiceId === null) return;

        setIsReparsing(true);
        try {
            // Convert base64 to blob
            const response = await fetch(pastedImage);
            const blob = await response.blob();

            const allowed = await preflightFileSizes([blob.size]);
            if (!allowed) return;

            // Upload the image
            const uploadData = new FormData();
            uploadData.append('file', blob, 'retry-invoice.jpg');
            uploadData.append('folder', 'invoices');

            const uploadResponse = await fetch('/api/upload', {
                method: 'POST',
                body: uploadData,
                credentials: 'include'
            });

            const uploadRaw = await uploadResponse.text();
            let uploadResult: Record<string, unknown> = {};
            try {
                uploadResult = uploadRaw ? (JSON.parse(uploadRaw) as Record<string, unknown>) : {};
            } catch {
                uploadResult = {};
            }

            if (!uploadResponse.ok) {
                if (handleUploadErrorBody(uploadResult)) return;
                throw new Error('Upload failed');
            }

            const reparseUpload = uploadResult as { url?: string };

            // Parse the uploaded image
            const parsedData = await api.parseInvoice(reparseUpload.url, 'retry-invoice.jpg', 'image/jpeg');
            const structuredNotes = [
                `Type: ${parsedData.type || '-'}`,
                `Invoice Number: ${parsedData.invoiceNumber || '-'}`,
                `Date: ${parsedData.date || '-'}`,
                `Amount: ${parsedData.amount ?? '-'}`,
                `Seller: ${parsedData.seller || '-'}`,
                `City: ${parsedData.city || '-'}`
            ].join('\n');

            const normalizedType = String(parsedData.type || '').toLowerCase();
            const isReceiptLike =
                normalizedType.includes('receipt') ||
                normalizedType.includes('收据') ||
                normalizedType.includes('小票');
            const hasValidAmount = Boolean(parsedData.amount && Number(parsedData.amount) > 0);
            const hasInvoiceNumber = Boolean(String(parsedData.invoiceNumber || '').trim());
            const hasDate = Boolean(String(parsedData.date || '').trim());
            const parseSucceeded = isReceiptLike
                ? (hasValidAmount && hasDate)
                : (hasValidAmount && hasInvoiceNumber);

            // Update the invoice with parsed data
            const updates = {
                amount: parsedData.amount,
                invoice_date: parsedData.date,
                seller: parsedData.seller,
                invoice_number: parsedData.invoiceNumber,
                invoice_type: parsedData.type,
                city: parsedData.city,
                notes: structuredNotes,
                parse_failed: !parseSucceeded
            };

            const updatedInvoice = await api.updateInvoice(reparseModal.invoiceId, updates);

            // Update local state
            setInvoices(prev => prev.map(inv => inv.id === reparseModal.invoiceId ? updatedInvoice : inv));

            if (parseSucceeded) {
                showNotification(t('expense.invoices.parseSuccess'), 'success');
            } else {
                showNotification(t('expense.invoices.parseError'), 'error');
            }

            // Refresh stats
            const newStats = await api.getInvoiceStats();
            setStats(newStats);

            // Close modal only if parse succeeded
            if (parseSucceeded) {
                setReparseModal({ isOpen: false, invoiceId: null });
                setPastedImage(null);
            } else {
                // Keep modal open so user can try again
                setPastedImage(null);
            }
        } catch (error) {
            console.error('[Reparse] Error:', error);
            showNotification(t('expense.invoices.parseError'), 'error');
        } finally {
            setIsReparsing(false);
        }
    };

    const handleDeleteClick = (id: number) => {
        setDeletingId(id);
        setDeleteModalOpen(true);
    };

    const confirmDelete = async () => {
        if (!deletingId) return;
        try {
            await api.deleteInvoice(deletingId);
            setInvoices(prev => prev.filter(inv => inv.id !== deletingId));
            showNotification(t('expense.invoices.deleteSuccess'), 'success');

            // Refresh stats
            const newStats = await api.getInvoiceStats();
            setStats(newStats);
        } catch (err: any) {
            showNotification(err.message || 'Failed to delete invoice', 'error');
        } finally {
            setDeleteModalOpen(false);
            setDeletingId(null);
        }
    };

    const confirmBatchDelete = async () => {
        if (selectedInvoiceIds.size === 0) return;
        try {
            const idsToDelete = Array.from(selectedInvoiceIds);
            await api.batchDeleteInvoices(idsToDelete);

            // Remove from list
            setInvoices(prev => prev.filter(inv => !selectedInvoiceIds.has(inv.id)));

            showNotification(
                t('expense.invoices.batchDeleteSuccess') || `Successfully deleted ${idsToDelete.length} invoices`,
                'success'
            );

            // Refresh stats
            const newStats = await api.getInvoiceStats();
            setStats(newStats);

            // Clear selection
            setSelectedInvoiceIds(new Set());
        } catch (err: any) {
            showNotification(err.message || 'Failed to delete invoices', 'error');
        } finally {
            setBatchDeleteConfirmOpen(false);
        }
    };



    const getCurrencySymbol = (code: string) => {
        // Default to CNY for parsed invoices usually, or user preference if available
        // Backend doesn't store currency on invoice table yet, assuming CNY or local extraction
        // Adding 'CNY' as default for display
        return '¥';
    };

    // Selection Handlers
    const handleToggleSelection = (invoiceId: number, locked: boolean) => {
        if (locked) return; // Cannot select used / writeoff-locked invoices

        setSelectedInvoiceIds(prev => {
            const newSet = new Set(prev);
            if (newSet.has(invoiceId)) {
                newSet.delete(invoiceId);
            } else {
                newSet.add(invoiceId);
            }
            return newSet;
        });
    };

    const handleSelectAll = () => {
        const selectableInvoices = filteredInvoices.filter(
            (inv) => !invoiceLockedForClaim(inv) && !invoiceUnparsedForClaim(inv)
        );
        if (selectedInvoiceIds.size === selectableInvoices.length) {
            // Deselect all
            setSelectedInvoiceIds(new Set());
        } else {
            // Select all unused
            setSelectedInvoiceIds(new Set(selectableInvoices.map(inv => inv.id)));
        }
    };

    const handleClearSelection = () => {
        setSelectedInvoiceIds(new Set());
    };

    const handleCreateExpenseClaim = () => {
        if (selectedInvoiceIds.size === 0) {
            showNotification(t('expense.invoices.selectAtLeastOne') || 'Please select at least one invoice', 'error');
            return;
        }

        // Get selected invoice data
        const selectedInvoiceData = invoices.filter(inv => selectedInvoiceIds.has(inv.id));
        const unparsedSelected = selectedInvoiceData.filter(invoiceUnparsedForClaim);
        if (unparsedSelected.length > 0) {
            showNotification(
                t('expense.invoices.cannotSelectParseFailed') || 'Unparsed invoices cannot be selected to create an expense claim',
                'error'
            );
            return;
        }

        // Aggregate data
        const totalAmount = selectedInvoiceData.reduce((sum, inv) => sum + (Number(inv.amount) || 0), 0);
        const dates = selectedInvoiceData.map(inv => inv.invoice_date).filter(Boolean);
        const mostRecentDate = dates.length > 0 ? dates.sort().reverse()[0] : new Date().toISOString().split('T')[0];
        const city = selectedInvoiceData.find(inv => inv.city)?.city || '';
        const category = selectedInvoiceData.find(inv => inv.category)?.category || (categories.length > 0 ? categories[0].name : '');

        // Convert invoice files to attachment format
        const attachments = selectedInvoiceData.map(inv => ({
            name: inv.file_name,
            url: resolveInvoicePreviewUrl(inv),
            md5: inv.md5 || '',
            size: inv.file_size || 0,
            type: inv.file_type || '',
            invoiceAmount: Number(inv.amount) || 0,
            invoiceDate: inv.invoice_date,
            invoiceSeller: inv.seller,
            invoiceNumber: inv.invoice_number,
            invoiceType: inv.invoice_type,
            invoiceCity: inv.city,
            parseFailed: inv.parse_failed
        }));

        // Set form data and open modal
        setExpenseClaimFormData({
            amount: totalAmount,
            currency: 'CNY',
            category: category,
            city: city,
            date: mostRecentDate,
            description: `Expense claim from ${selectedInvoiceIds.size} invoice(s)`,
            attachments: attachments
        });

        setIsExpenseClaimModalOpen(true);
    };

    const handleSubmitExpenseClaim = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!user) return;

        setIsSavingClaim(true);
        try {
            const payload = {
                ...expenseClaimFormData,
                userId: user.id
            };
            reportUsage('EXPENSE_CLAIM', 'create');

            // Phase 1: create report directly from selected invoices (no new middle claims).
            const reportTitle = String(payload.description || '').trim() || `Expense Report ${Date.now()}`;
            const createdReport = await api.createExpenseReport({
                title: reportTitle,
                description: String(payload.description || '').trim(),
                invoiceIds: Array.from(selectedInvoiceIds).map((id) => String(id)),
                userId: String(user.id),
                userName: user.name
            });
            await api.submitExpenseReport(String(createdReport.id));

            showNotification(t('expense.notification.reportCreated') || 'Expense report created successfully', 'success');

            // Refresh data and clear selection
            await loadData();
            setSelectedInvoiceIds(new Set());
            setIsExpenseClaimModalOpen(false);
        } catch (e: any) {
            console.error(e);
            const msg = e.response?.data?.error || e.message;
            const statusCode = e?.response?.status;
            const missingFlowConfigured =
                statusCode === 400 &&
                String(msg || '').toLowerCase().includes('expense approval flow is not configured');
            if (missingFlowConfigured) {
                setWarnDialogMessage(String(msg));
                setWarnDialogOpen(true);
                return;
            }
            showNotification(msg || t('expense.notification.saveFailed'), 'error');
        } finally {
            setIsSavingClaim(false);
        }
    };

    // Filtering
    const filteredInvoices = invoices.filter(inv =>
        (inv.file_name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (inv.seller || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (inv.invoice_number || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (inv.notes || '').toLowerCase().includes(searchTerm.toLowerCase())
    );

    // Calculate selection stats
    const selectableInvoicesCount = filteredInvoices.filter(
        (inv) => !invoiceLockedForClaim(inv) && !invoiceUnparsedForClaim(inv)
    ).length;
    const allUnusedSelected = selectableInvoicesCount > 0 && selectedInvoiceIds.size === selectableInvoicesCount;
    const canOpenExpenseSettings = hasPageActionPermission(user, PAGE_EXPENSE.CLAIMS_SETTINGS_BUTTON);

    return (
        <div className="bg-white rounded-xl shadow-md overflow-hidden flex flex-col animate-fade-in relative">
            <input
                type="file"
                ref={fileInputRef}
                className="hidden"
                accept="image/*,application/pdf"
                multiple
                onChange={handleFileChange}
            />

            {/* Header */}
            <div className="p-5 border-b border-gray-100 bg-gradient-to-r from-indigo-50 to-blue-50">
                <div className="flex flex-col md:flex-row gap-4 justify-between items-start md:items-center">
                    <div>
                        <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2">
                            <FileText className="text-indigo-600" size={24} />
                            {t('expense.tab.invoices')}
                        </h2>
                        <p className="text-sm text-gray-600 mt-1">
                            {t('expense.invoices.subtitle') || 'Upload and parse invoices, then convert them to claims'}
                        </p>
                    </div>
                    <div className="flex w-full md:w-auto items-center gap-3">
                        <div className="relative flex-1 md:w-64">
                            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" size={18} />
                            <input
                                type="text"
                                placeholder={t('expense.invoices.search')}
                                className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                            />
                        </div>
                        {canOpenExpenseSettings && (
                            <button
                                onClick={() => navigate('/expense/settings')}
                                className="flex items-center gap-2 bg-white text-gray-600 border border-gray-200 px-4 py-2 rounded-lg hover:bg-gray-50 transition-colors shadow-sm whitespace-nowrap"
                                title={t('expense.settings.title') || 'Expense Settings'}
                            >
                                <Settings size={18} />
                                <span className="hidden sm:inline">{t('expense.settings.title') || 'Expense Settings'}</span>
                            </button>
                        )}
                        <button
                            onClick={() => setIsEmailConfigOpen(true)}
                            className="flex items-center gap-2 bg-white text-gray-600 border border-gray-200 px-4 py-2 rounded-lg hover:bg-gray-50 transition-colors shadow-sm whitespace-nowrap"
                            title={t('expense.invoices.configureEmail') || 'Configure Invoice Email'}
                        >
                            <Settings size={18} />
                            <span className="hidden sm:inline">{t('expense.invoice.emailconfig') || "Mail Config"}</span>
                        </button>

                        <button
                            onClick={handleUploadClick}
                            disabled={uploading}
                            className={`flex items-center gap-2 bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 transition-colors shadow-sm whitespace-nowrap ${uploading ? 'opacity-70 cursor-not-allowed' : ''}`}
                        >
                            {uploading ? (
                                <RefreshCw className="animate-spin" size={18} />
                            ) : (
                                <Upload size={18} />
                            )}
                            <span>{t('expense.invoices.upload')}</span>
                        </button>
                    </div>
                </div>
            </div>

            {/* Stats Bar */}
            {stats && (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 p-5 border-b border-gray-100 bg-gray-50/50">
                    <div className="bg-white p-3 rounded-lg border border-gray-100 shadow-sm">
                        <div className="text-xs text-gray-500 uppercase font-semibold">{t('expense.invoices.stats.total')}</div>
                        <div className="text-2xl font-bold text-gray-800">{stats.total}</div>
                    </div>
                    <div className="bg-white p-3 rounded-lg border border-gray-100 shadow-sm">
                        <div className="text-xs text-gray-500 uppercase font-semibold">{t('expense.invoices.stats.unused')}</div>
                        <div className="text-2xl font-bold text-blue-600">{stats.unused}</div>
                    </div>
                    <div className="bg-white p-3 rounded-lg border border-gray-100 shadow-sm">
                        <div className="text-xs text-gray-500 uppercase font-semibold">{t('expense.invoices.status.parseFailed')}</div>
                        <div className="text-2xl font-bold text-red-500">{stats.parseFailed}</div>
                    </div>
                    <div className="bg-white p-3 rounded-lg border border-gray-100 shadow-sm">
                        <div className="text-xs text-gray-500 uppercase font-semibold">{t('expense.invoices.stats.amount')}</div>
                        <div className="text-2xl font-bold text-green-600">
                            ¥ {stats.totalUnusedAmount?.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                        </div>
                    </div>
                </div>
            )}

            {/* Table */}
            <div className="overflow-x-auto flex-1">
                <table className="w-full text-left border-collapse">
                    <thead>
                        <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10">
                            <th className="px-6 py-4 font-medium w-12">
                                <input
                                    type="checkbox"
                                    checked={allUnusedSelected}
                                    onChange={handleSelectAll}
                                    disabled={selectableInvoicesCount === 0}
                                    className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
                                    title={t('expense.invoices.selectAll') || 'Select All'}
                                />
                            </th>
                            <th className="px-6 py-4 font-medium">{t('expense.invoices.table.fileName')}</th>
                            <th className="px-6 py-4 font-medium">{t('expense.invoices.drawer.type')}</th>
                            <th className="px-6 py-4 font-medium">{t('expense.invoices.table.amount')}</th>
                            <th className="px-6 py-4 font-medium">{t('expense.invoices.table.category')}</th>
                            <th className="px-6 py-4 font-medium">{t('expense.invoices.table.seller')}</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                        {filteredInvoices.map(invoice => {
                            const isSelected = selectedInvoiceIds.has(invoice.id);
                            const locked = invoiceLockedForClaim(invoice);
                            const unparsed = invoiceUnparsedForClaim(invoice);
                            const canSelect = !locked && !unparsed;
                            const elSt = invoice.employee_loan_writeoff_invoice_status;
                            const matchedCategory = categories.find((cat) =>
                                (cat.name || '').trim() === (invoice.category || '').trim() &&
                                (cat.subcategory || '').trim() === (invoice.subcategory || '').trim()
                            );
                            const categoryLabel = invoice.category
                                ? [invoice.category, invoice.subcategory].filter(Boolean).join(' / ')
                                : '-';

                            return (
                                <tr
                                    key={invoice.id}
                                    className={`transition-colors group relative cursor-pointer ${!canSelect
                                        ? 'bg-gray-50'
                                        : isSelected
                                            ? 'bg-blue-50'
                                            : 'hover:bg-gray-50'
                                        }`}
                                    onClick={() => {
                                        setSelectedInvoice(invoice);
                                        setIsDrawerOpen(true);
                                    }}
                                >
                                    <td className="px-6 py-4" onClick={(e) => e.stopPropagation()}>
                                        <input
                                            type="checkbox"
                                            checked={isSelected}
                                            onChange={() => handleToggleSelection(invoice.id, locked)}
                                            disabled={!canSelect}
                                            className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500 cursor-pointer disabled:cursor-not-allowed disabled:opacity-30"
                                            title={!canSelect
                                                ? (locked
                                                    ? (t('expense.invoices.cannotSelectUsed') || 'This invoice is already used')
                                                    : (t('expense.invoices.cannotSelectParseFailed') || 'Unparsed invoices cannot be selected to create an expense claim'))
                                                : ''
                                            }
                                        />
                                    </td>
                                    <td className="px-6 py-4">
                                        <div className="flex items-center gap-3">
                                            <div className="p-2 bg-blue-50 rounded-lg text-blue-600">
                                                <FileText size={20} />
                                            </div>
                                            <div className="flex-1">
                                                <div className="flex items-center gap-2">
                                                    <div className="font-medium text-gray-800" title={invoice.file_name}>
                                                        {invoice.file_name.length > 20
                                                            ? `${invoice.file_name.substring(0, 20)}...`
                                                            : invoice.file_name}
                                                    </div>
                                                    {parsingInvoiceIds.has(invoice.id) && (
                                                        <span className="inline-flex items-center gap-1 text-blue-600 text-xs">
                                                            <RefreshCw size={12} className="animate-spin" />
                                                        </span>
                                                    )}
                                                    {Boolean(invoice.parse_failed) && !Boolean(invoice.is_used) && (
                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-700" title={t('expense.invoices.parseFailed') || 'Parse failed'}>
                                                            <AlertCircle size={12} />
                                                        </span>
                                                    )}
                                                    {elSt === 'posted' ? (
                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-100 text-emerald-800">
                                                            <CheckCircle2 size={12} /> {t('expense.invoices.status.writeoffPosted')}
                                                        </span>
                                                    ) : elSt === 'in_flow' ? (
                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-800">
                                                            <Clock size={12} /> {t('expense.invoices.status.writeoffInFlow')}
                                                        </span>
                                                    ) : invoice.employee_loan_advance_id != null ? (
                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-indigo-100 text-indigo-800">
                                                            <Clock size={12} /> {t('expense.invoices.status.linkedLoanAdvance')}
                                                        </span>
                                                    ) : Boolean(invoice.approval_completed) ? (
                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-100 text-emerald-800">
                                                            <CheckCircle2 size={12} /> {t('expense.invoices.status.payed') || 'Payed'}
                                                        </span>
                                                    ) : Boolean(invoice.is_used) ? (
                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700">
                                                            <CheckCircle2 size={12} /> {t('expense.invoices.status.used')}
                                                        </span>
                                                    ) : (
                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-600">
                                                            <File size={12} /> {t('expense.invoices.status.unused')}
                                                        </span>
                                                    )}
                                                </div>
                                                {invoice.invoice_number && (
                                                    <div className="text-xs text-gray-500">{t('expense.invoices.invoiceNumberShort') || 'No'}: {invoice.invoice_number}</div>
                                                )}
                                                <div className="mt-1">
                                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-blue-50 text-blue-700 border border-blue-100">
                                                        {invoice.invoice_date ? new Date(invoice.invoice_date).toLocaleDateString() : '-'}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                    </td>
                                    <td className="px-6 py-4 text-sm text-gray-700">
                                        {invoice.invoice_type || '-'}
                                    </td>
                                    <td className="px-6 py-4 text-sm font-bold text-gray-800">
                                        {invoice.amount ? `¥ ${Number(invoice.amount).toLocaleString('en-US', { minimumFractionDigits: 2 })}` : '-'}
                                    </td>
                                    <td className="px-6 py-4 text-sm text-gray-700">
                                        <div className="flex items-center gap-2">
                                            {matchedCategory?.subcategory_icon_svg ? (
                                                <span
                                                    className="inline-flex w-6 h-6 items-center justify-center rounded border border-gray-200 bg-white"
                                                    dangerouslySetInnerHTML={{ __html: matchedCategory.subcategory_icon_svg }}
                                                />
                                            ) : null}
                                            <span>{categoryLabel}</span>
                                        </div>
                                    </td>
                                    <td className="px-6 py-4 text-sm text-gray-700">
                                        {invoice.seller || '-'}
                                    </td>

                                    {/* Floating Action Buttons - Show on Hover */}
                                    <td className="absolute right-4 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none group-hover:pointer-events-auto">
                                        <div className="flex items-center gap-2">
                                            {Boolean(invoice.parse_failed) && (
                                                <button
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setReparseModal({ isOpen: true, invoiceId: invoice.id });
                                                        setPastedImage(null);
                                                    }}
                                                    disabled={parsingInvoiceIds.has(invoice.id)}
                                                    className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border rounded transition-colors shadow-sm ${parsingInvoiceIds.has(invoice.id)
                                                        ? 'text-gray-400 bg-gray-50 border-gray-100 cursor-not-allowed'
                                                        : 'text-orange-600 bg-orange-50 border-orange-100 hover:bg-orange-100'
                                                        }`}
                                                    title={parsingInvoiceIds.has(invoice.id)
                                                        ? (t('expense.invoices.parsing') || 'Parsing...')
                                                        : (t('expense.claimModal.retryParse') || 'Retry Parse')
                                                    }
                                                >
                                                    <RefreshCw size={14} />
                                                    {t('expense.claimModal.retryParse') || 'Retry Parse'}
                                                </button>
                                            )}
                                            <button
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setPreviewFile({ url: resolveInvoicePreviewUrl(invoice), name: invoice.file_name, type: invoice.file_type || '' });
                                                }}
                                                disabled={parsingInvoiceIds.has(invoice.id)}
                                                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border rounded transition-colors shadow-sm ${parsingInvoiceIds.has(invoice.id)
                                                    ? 'text-gray-400 bg-gray-50 border-gray-100 cursor-not-allowed'
                                                    : 'text-blue-600 bg-blue-50 border-blue-100 hover:bg-blue-100'
                                                    }`}
                                                title={parsingInvoiceIds.has(invoice.id) ? (t('expense.invoices.parsing') || 'Parsing...') : (t('expense.common.preview') || 'Preview')}
                                            >
                                                {parsingInvoiceIds.has(invoice.id) ? (
                                                    <Loader2 size={14} className="animate-spin" />
                                                ) : (
                                                    <FileText size={14} />
                                                )}
                                                {t('expense.common.preview') || 'Preview'}
                                            </button>


                                            {!locked && (
                                                <button
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleDeleteClick(invoice.id);
                                                    }}
                                                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-600 bg-red-50 border border-red-100 rounded hover:bg-red-100 transition-colors shadow-sm"
                                                    title={t('expense.common.delete')}
                                                >
                                                    <Trash2 size={14} />
                                                    {t('expense.common.delete')}
                                                </button>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            );
                        })}
                        {!loading && filteredInvoices.length === 0 && (
                            <tr>
                                <td colSpan={7} className="px-6 py-12 text-center text-gray-500">
                                    {t('expense.invoices.noInvoices')}
                                </td>
                            </tr>
                        )}
                        {loading && (
                            <tr>
                                <td colSpan={7} className="px-6 py-12 text-center text-gray-500">{t('expense.common.loading')}</td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>

            <ConfirmDialog
                isOpen={deleteModalOpen}
                onCancel={() => setDeleteModalOpen(false)}
                onConfirm={confirmDelete}
                title={t('expense.common.delete')}
                message={t('expense.invoices.deleteConfirm')}
                confirmText={t('expense.common.delete')}
                variant="danger"
            />

            <ConfirmDialog
                isOpen={batchDeleteConfirmOpen}
                onCancel={() => setBatchDeleteConfirmOpen(false)}
                onConfirm={confirmBatchDelete}
                title={t('expense.common.delete')}
                message={t('expense.invoices.batchDeleteConfirm') || `Are you sure you want to delete ${selectedInvoiceIds.size} selected invoices?`}
                confirmText={t('expense.common.delete')}
                variant="danger"
            />
            <ConfirmDialog
                isOpen={warnDialogOpen}
                onCancel={() => setWarnDialogOpen(false)}
                onConfirm={() => setWarnDialogOpen(false)}
                title={t('dialog.warning.title') || 'Warning'}
                message={warnDialogMessage || t('expense.notification.saveFailed')}
                variant="warning"
                confirmText={t('dialog.ok.btn')}
            />

            <InvoiceEmailConfigModal
                isOpen={isEmailConfigOpen}
                onClose={() => setIsEmailConfigOpen(false)}
            />

            {/* Preview Modal */}
            {previewFile && (
                <>
                    <div
                        className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[60]"
                        onClick={() => setPreviewFile(null)}
                    />
                    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
                        <div className="bg-white rounded-xl shadow-2xl w-full max-w-6xl h-[90vh] flex flex-col">
                            {/* Preview Header */}
                            <div className="px-6 py-4 border-b border-gray-200 flex justify-between items-center bg-gray-50 rounded-t-xl">
                                <h3 className="text-lg font-semibold text-gray-800 truncate flex items-center gap-2">
                                    <FileText size={20} className="text-blue-600" />
                                    {previewFile.name}
                                </h3>
                                <button
                                    onClick={() => setPreviewFile(null)}
                                    className="p-2 rounded-full hover:bg-gray-200 text-gray-500 hover:text-gray-700 transition-colors"
                                >
                                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                    </svg>
                                </button>
                            </div>

                            {/* Preview Content */}
                            <div className="flex-1 overflow-hidden bg-gray-100 rounded-b-xl">
                                {previewFile.type?.includes('pdf') || previewFile.name?.toLowerCase().endsWith('.pdf') ? (
                                    <iframe
                                        src={previewFile.url}
                                        className="w-full h-full border-0"
                                        title={previewFile.name}
                                    />
                                ) : (
                                    <div className="w-full h-full flex items-center justify-center p-4">
                                        <img
                                            src={previewFile.url}
                                            alt={previewFile.name}
                                            className="max-w-full max-h-full object-contain"
                                        />
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </>
            )}

            {/* Invoice Drawer */}
            <InvoiceDrawer
                invoice={selectedInvoice}
                isOpen={isDrawerOpen}
                onClose={() => {
                    setIsDrawerOpen(false);
                    setSelectedInvoice(null);
                }}
                onUpdate={() => {
                    loadData();
                }}
                onRetryParse={(invoiceId) => {
                    setReparseModal({ isOpen: true, invoiceId });
                    setPastedImage(null);
                }}
            />

            {/* Reparse Modal */}
            {reparseModal.isOpen && (
                <>
                    <div className="fixed inset-0 bg-black bg-opacity-50 z-50" onClick={() => setReparseModal({ isOpen: false, invoiceId: null })} />
                    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                        <div className="bg-white rounded-lg shadow-xl max-w-2xl w-full max-h-[90vh] overflow-hidden">
                            <div className="flex items-center justify-between p-4 border-b border-gray-200">
                                <h3 className="text-lg font-semibold text-gray-900">{t('expense.claimModal.retryParseTitle')}</h3>
                                <button
                                    onClick={() => {
                                        setReparseModal({ isOpen: false, invoiceId: null });
                                        setPastedImage(null);
                                    }}
                                    className="text-gray-400 hover:text-gray-600 transition-colors"
                                >
                                    <X size={24} />
                                </button>
                            </div>

                            <div className="p-6 space-y-4">
                                <p className="text-sm text-gray-600">
                                    {t('expense.claimModal.retryParseDescription')}
                                </p>
                                {(() => {
                                    const currentInvoice = invoices.find((inv) => inv.id === reparseModal.invoiceId);
                                    if (!currentInvoice) return null;
                                    return (
                                        <div className="flex justify-end">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setPreviewFile({
                                                        url: resolveInvoicePreviewUrl(currentInvoice),
                                                        name: currentInvoice.file_name,
                                                        type: currentInvoice.file_type || ''
                                                    });
                                                }}
                                                className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium text-blue-600 bg-blue-50 border border-blue-100 rounded-lg hover:bg-blue-100 transition-colors"
                                            >
                                                <FileText size={16} />
                                                {t('expense.claimModal.preview') || 'Preview'}
                                            </button>
                                        </div>
                                    );
                                })()}

                                {/* Paste Area */}
                                <div
                                    onPaste={handlePasteImage}
                                    tabIndex={0}
                                    className="border-2 border-dashed border-gray-300 rounded-lg p-8 text-center hover:border-blue-400 focus:border-blue-400 focus:outline-none transition-colors cursor-pointer"
                                >
                                    {pastedImage ? (
                                        <div className="space-y-3">
                                            <img src={pastedImage} alt="Pasted invoice" className="max-h-64 mx-auto rounded border border-gray-200" />
                                            <button
                                                onClick={() => setPastedImage(null)}
                                                className="text-sm text-red-600 hover:text-red-700"
                                            >
                                                {t('expense.claimModal.clearImage')}
                                            </button>
                                        </div>
                                    ) : (
                                        <div className="space-y-3">
                                            <Upload size={48} className="mx-auto text-gray-400" />
                                            <div>
                                                <p className="text-sm font-medium text-gray-700">{t('expense.claimModal.pasteImageHere')}</p>
                                                <p className="text-xs text-gray-500 mt-1">{t('expense.claimModal.orClickUpload')}</p>
                                            </div>
                                        </div>
                                    )}
                                </div>

                                {/* Upload Button */}
                                {!pastedImage && (
                                    <div className="text-center">
                                        <input
                                            ref={retryImageInputRef}
                                            type="file"
                                            accept="image/*"
                                            onChange={handleRetryImageUpload}
                                            className="hidden"
                                        />
                                        <button
                                            onClick={() => retryImageInputRef.current?.click()}
                                            className="px-4 py-2 bg-blue-50 text-blue-600 rounded-lg hover:bg-blue-100 transition-colors text-sm font-medium"
                                        >
                                            {t('expense.claimModal.chooseImageFile')}
                                        </button>
                                    </div>
                                )}
                            </div>

                            <div className="flex items-center justify-end gap-3 p-4 border-t border-gray-200 bg-gray-50">
                                <button
                                    onClick={() => {
                                        setReparseModal({ isOpen: false, invoiceId: null });
                                        setPastedImage(null);
                                    }}
                                    className="px-4 py-2 text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
                                >
                                    {t('expense.common.cancel')}
                                </button>
                                <button
                                    onClick={handleSubmitReparse}
                                    disabled={!pastedImage || isReparsing}
                                    className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center gap-2"
                                >
                                    {isReparsing ? (
                                        <>
                                            <Loader2 size={16} className="animate-spin" />
                                            {t('expense.claimModal.parsing')}
                                        </>
                                    ) : (
                                        t('expense.claimModal.parseInvoice')
                                    )}
                                </button>
                            </div>
                        </div>
                    </div>
                </>
            )}

            {/* Floating Action Bar - Shown when invoices are selected */}
            {selectedInvoiceIds.size > 0 && (
                <div className="fixed bottom-6 left-1/2 transform -translate-x-1/2 bg-white shadow-2xl rounded-lg border border-gray-200 px-6 py-4 flex items-center gap-4 z-40 animate-slide-up">
                    <div className="flex items-center gap-2">
                        <div className="w-8 h-8 bg-blue-100 rounded-full flex items-center justify-center">
                            <span className="text-sm font-bold text-blue-600">{selectedInvoiceIds.size}</span>
                        </div>
                        <span className="text-sm font-medium text-gray-700">
                            {t('expense.invoices.selected')?.replace('{count}', selectedInvoiceIds.size.toString()) || `${selectedInvoiceIds.size} selected`}
                        </span>
                    </div>
                    <div className="h-6 w-px bg-gray-300"></div>
                    <button
                        onClick={() => setBatchDeleteConfirmOpen(true)}
                        className="flex items-center gap-2 px-4 py-2 border border-red-200 text-red-600 bg-red-50 rounded-lg hover:bg-red-100 transition-colors font-medium"
                        title={t('expense.common.delete')}
                    >
                        <Trash2 size={18} />
                        {t('expense.common.delete')}
                    </button>
                    <button
                        onClick={handleCreateExpenseClaim}
                        className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium shadow-sm"
                    >
                        <FileText size={18} />
                        {t('expense.invoices.createClaim') || 'Create Expense Claim'}
                    </button>
                    <button
                        onClick={handleClearSelection}
                        className="flex items-center gap-2 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-100 transition-colors font-medium"
                    >
                        <X size={18} />
                        {t('expense.invoices.clearSelection') || 'Clear'}
                    </button>
                </div>
            )}

            {/* Expense Claim Form Modal */}
            <ExpenseClaimFormModal
                isOpen={isExpenseClaimModalOpen}
                onClose={() => setIsExpenseClaimModalOpen(false)}
                editingClaim={null}
                isEditMode={true}
                setIsEditMode={() => { }}
                formData={expenseClaimFormData}
                setFormData={setExpenseClaimFormData}
                categories={categories}
                onSubmit={handleSubmitExpenseClaim}
                isSaving={isSavingClaim}
                onDelete={() => { }}
                showNotification={showNotification}
                chinaCities={chinaCities}
            />

            <StorageQuotaConfirmDialog isOpen={quotaDialogOpen} onClose={closeQuotaDialog} />
        </div>
    );
};

export default InvoiceList;
