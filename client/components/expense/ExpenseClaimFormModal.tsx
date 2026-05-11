import React, { useState, useRef } from 'react';
import { FileText, X, Upload, Loader2, FileIcon, Trash2, Eye, Image, RefreshCw } from 'lucide-react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { ExpenseClaim, ExpenseCategory } from '../../types';
import { api } from '../../services/api';
import DatePicker from '../uicontrols/DatePicker';
import StandardDrawer from '../uicontrols/StandardDrawer';
import StandardCombox from '../uicontrols/StandardCombox';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import { useLanguage } from '../../contexts/useLanguage';
import { useAuth } from '../../contexts/useAuth';
import PrivateOssFilePreview, { resolvePrivateOssPreviewUrl } from '../uicontrols/PrivateOssFilePreview';
import StorageQuotaConfirmDialog from '../uicontrols/StorageQuotaConfirmDialog';
import { useStorageQuotaUpload } from '../../hooks/useStorageQuotaUpload';
import { hasPageActionPermission } from '../../utils/accessControl';
import { PAGE_EXPENSE } from '../../constants/permissions';

const resolveInvoiceParseEndpoint = (fileName: string, fileType: string): '/api/parse-invoice-image' | '/api/parse-invoice-text' => {
    const normalizedType = String(fileType || '').toLowerCase();
    const normalizedName = String(fileName || '').toLowerCase();
    const isImage = normalizedType.startsWith('image/') || /\.(jpg|jpeg|png|gif|webp|bmp)$/i.test(normalizedName);
    return isImage ? '/api/parse-invoice-image' : '/api/parse-invoice-text';
};

interface ExpenseClaimFormModalProps {
    isOpen: boolean;
    onClose: () => void;
    editingClaim: ExpenseClaim | null;
    isEditMode: boolean;
    setIsEditMode: (mode: boolean) => void;
    formData: Partial<ExpenseClaim>;
    setFormData: (data: Partial<ExpenseClaim> | ((prev: Partial<ExpenseClaim>) => Partial<ExpenseClaim>)) => void;
    categories: ExpenseCategory[];
    onSubmit: (e: React.FormEvent) => void;
    isSaving: boolean;
    onDelete?: (id: string) => void;
    showNotification: (msg: string, type: 'success' | 'error' | 'info') => void;
    chinaCities: string[];
}

const ExpenseClaimFormModal: React.FC<ExpenseClaimFormModalProps> = ({
    isOpen,
    onClose,
    editingClaim,
    isEditMode,
    setIsEditMode,
    formData,
    setFormData,
    categories,
    onSubmit,
    isSaving,
    onDelete,
    showNotification,
    chinaCities
}) => {
    const { t } = useLanguage();
    const { user } = useAuth();
    const navigate = useNavigate();
    const {
        quotaDialogOpen,
        closeQuotaDialog,
        preflightFiles,
        preflightFileSizes,
        handleUploadErrorBody,
    } = useStorageQuotaUpload();
    const [isUploading, setIsUploading] = useState(false);
    const [previewFile, setPreviewFile] = useState<{ url: string; name: string; type: string } | null>(null);
    const [retryParseModal, setRetryParseModal] = useState<{ isOpen: boolean; attachmentIndex: number | null }>({ isOpen: false, attachmentIndex: null });
    const [storageNotConfiguredDialogOpen, setStorageNotConfiguredDialogOpen] = useState(false);
    const [pastedImage, setPastedImage] = useState<string | null>(null);
    const [isRetryParsing, setIsRetryParsing] = useState(false);
    const [validationErrors, setValidationErrors] = useState<{ date?: string; amount?: string; category?: string }>({});
    const retryImageInputRef = useRef<HTMLInputElement>(null);

    if (!isOpen) return null;
    const isNewClaimDrawer = !editingClaim;
    const canOpenExpenseSettings = hasPageActionPermission(user, PAGE_EXPENSE.CLAIMS_SETTINGS_BUTTON);

    const getCurrencySymbol = (code: string) => {
        switch (code) {
            case 'CNY': return '¥';
            case 'EUR': return '€';
            default: return '$';
        }
    };

    const getLocalizedValue = (prefix: string, value: string | null | undefined) => {
        if (!value) return '-';
        const key = `${prefix}.${value}`;
        const translated = t(key);
        return translated === key ? value : translated;
    };

    const toChineseUppercaseCurrency = (value: number | string | null | undefined) => {
        const amount = Number(value);
        if (!Number.isFinite(amount) || amount < 0) return '';
        if (amount === 0) return '零元整';
        const digits = ['零', '壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌', '玖'];
        const units = ['', '拾', '佰', '仟'];
        const bigUnits = ['', '万', '亿', '兆'];
        const decimalUnits = ['角', '分'];
        const fixed = amount.toFixed(2);
        const [intPartRaw, decPartRaw] = fixed.split('.');
        let intPart = intPartRaw.replace(/^0+/, '');
        if (!intPart) intPart = '0';
        let intResult = '';
        if (intPart !== '0') {
            const groups: string[] = [];
            for (let i = intPart.length; i > 0; i -= 4) {
                groups.unshift(intPart.slice(Math.max(0, i - 4), i));
            }
            const groupText = groups.map((group, groupIndex) => {
                let segment = '';
                let zeroPending = false;
                for (let i = 0; i < group.length; i++) {
                    const num = Number(group[i]);
                    const unitIdx = group.length - i - 1;
                    if (num === 0) {
                        zeroPending = segment !== '';
                    } else {
                        if (zeroPending) {
                            segment += '零';
                            zeroPending = false;
                        }
                        segment += digits[num] + units[unitIdx];
                    }
                }
                if (!segment) return '';
                return segment + bigUnits[groups.length - groupIndex - 1];
            }).filter(Boolean);
            intResult = groupText.join('').replace(/零+/g, '零').replace(/零(万|亿|兆)/g, '$1').replace(/亿万/g, '亿').replace(/零$/g, '');
        } else {
            intResult = '零';
        }
        const decNums = decPartRaw.split('').map((d) => Number(d));
        let decResult = '';
        for (let i = 0; i < decNums.length; i++) {
            const n = decNums[i];
            if (n > 0) {
                decResult += digits[n] + decimalUnits[i];
            }
        }
        if (!decResult) return `${intResult}元整`;
        if (decNums[0] === 0 && decNums[1] > 0) {
            decResult = `零${digits[decNums[1]]}${decimalUnits[1]}`;
        }
        return `${intResult}元${decResult}`;
    };

    const categoryOptions = Array.from(
        new Set(categories.map((cat) => (cat.name || '').trim()).values())
    ).filter(Boolean);
    const hasCategoryOptions = categoryOptions.length > 0;
    const subcategoryOptions = categories
        .filter((cat) => (cat.name || '').trim() === (formData.category || '').trim())
        .map((cat) => (cat.subcategory || '').trim())
        .filter(Boolean);

    const validateForm = () => {
        const nextErrors: { date?: string; amount?: string; category?: string } = {};
        if (!String(formData.date || '').trim()) {
            nextErrors.date = t('expense.validation.requiredDate');
        }
        const amountValue = Number(formData.amount || 0);
        if (!Number.isFinite(amountValue) || amountValue <= 0) {
            nextErrors.amount = t('expense.validation.positiveAmount');
        }
        if (!String(formData.category || '').trim()) {
            nextErrors.category = t('expense.validation.categoryRequired');
        }
        setValidationErrors(nextErrors);
        return Object.keys(nextErrors).length === 0;
    };

    const handleFormSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!isEditMode) return;
        if (!validateForm()) return;
        onSubmit(e);
    };

    const isAbsoluteUrl = (value: unknown): boolean => {
        const raw = String(value || '').trim();
        if (!raw || raw.startsWith('/')) return false;
        try {
            const parsed = new URL(raw);
            return parsed.protocol === 'http:' || parsed.protocol === 'https:';
        } catch {
            return false;
        }
    };

    const openStorageNotConfiguredDialog = () => {
        setStorageNotConfiguredDialogOpen(true);
    };

    const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setIsUploading(true);
        try {
            const allowed = await preflightFiles([file]);
            if (!allowed) return;

            // Upload file using simple /api/upload endpoint (same as ticket attachments)
            const uploadData = new FormData();
            uploadData.append('file', file);
            uploadData.append('folder', 'invoices');

            const response = await fetch('/api/upload', {
                method: 'POST',
                body: uploadData,
                credentials: 'include'
            });

            const rawText = await response.text();
            let result: Record<string, unknown> = {};
            try {
                result = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
            } catch {
                result = {};
            }

            if (!response.ok) {
                if (handleUploadErrorBody(result)) return;
                throw new Error('Upload failed');
            }

            const uploadJson = result as {
                ossUrl?: string;
                md5?: string;
                url?: string;
                parsed?: Record<string, unknown>;
            };

            const newAttachment: any = {
                name: file.name,
                url: uploadJson.ossUrl,  // Store full OSS URL instead of relative path
                md5: uploadJson.md5,
                size: file.size,
                type: file.type,
                // Invoice Parsing Data (will be filled by auto-parse for images)
                invoiceAmount: uploadJson.parsed?.amount,
                invoiceDate: uploadJson.parsed?.date,
                invoiceSeller: uploadJson.parsed?.seller,
                invoiceNumber: uploadJson.parsed?.invoiceNumber,
                invoiceType: uploadJson.parsed?.type,
                invoiceCity: uploadJson.parsed?.city
            };

            const updates: any = {
                attachments: [...(formData.attachments || []), newAttachment]
            };


            // Auto-parse invoice files (images and PDFs) after upload
            const isImage = file.type?.startsWith('image/') || /\.(jpg|jpeg|png|gif|webp)$/i.test(file.name);
            const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
            const shouldAutoParse = isImage || isPdf;

            if (shouldAutoParse) {
                console.log('[Upload] Auto-parsing invoice file:', file.name, 'Type:', file.type);
                const parseUrl = String(uploadJson.url || '').trim();
                if (!isAbsoluteUrl(parseUrl)) {
                    const attachmentIndex = updates.attachments.length - 1;
                    updates.attachments[attachmentIndex].parseFailed = true;
                    openStorageNotConfiguredDialog();
                    setFormData(prev => ({ ...prev, ...updates }));
                    return;
                }

                try {
                    // Call parse API for invoice files
                    const parseResponse = await fetch(resolveInvoiceParseEndpoint(file.name, file.type), {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                        },
                        body: JSON.stringify({
                            fileUrl: parseUrl, // Use signed URL for parsing
                            fileName: file.name,
                            fileType: file.type
                        }),
                    });

                    if (parseResponse.ok) {
                        const parsedData = await parseResponse.json();
                        console.log('[Upload] Auto-parse completed:', parsedData);

                        // Check if parsing actually succeeded (has amount)
                        const parseSucceeded = parsedData.amount && parsedData.amount > 0;
                        console.log('[Upload] Parse succeeded:', parseSucceeded, 'Amount:', parsedData.amount);

                        // Update the attachment with parsed data
                        const attachmentIndex = updates.attachments.length - 1;
                        updates.attachments[attachmentIndex] = {
                            ...updates.attachments[attachmentIndex],
                            invoiceAmount: parsedData.amount,
                            invoiceDate: parsedData.date,
                            invoiceSeller: parsedData.seller,
                            invoiceNumber: parsedData.invoiceNumber,
                            invoiceType: parsedData.type,
                            invoiceCity: parsedData.city,
                            parseFailed: !parseSucceeded // Mark as failed if no valid amount
                        };

                        console.log('[Upload] Updated attachment:', updates.attachments[attachmentIndex]);

                        if (parseSucceeded) {
                            // Calculate total invoice amount from all attachments
                            const totalInvoiceAmount = updates.attachments.reduce((sum: number, att: any) =>
                                sum + (Number(att.invoiceAmount) || 0), 0
                            );

                            // Auto-fill form data
                            if (totalInvoiceAmount > 0) {
                                updates.amount = totalInvoiceAmount;
                            }
                            if (parsedData.date && !formData.date) {
                                updates.date = parsedData.date;
                            }
                            if (parsedData.city && !formData.city) {
                                updates.city = parsedData.city;
                            }

                            showNotification(t('expense.notification.invoiceParsed'), 'success');
                        } else {
                            showNotification(t('expense.notification.parseFailed'), 'error');
                        }
                    } else {
                        console.warn('[Upload] Auto-parse failed:', await parseResponse.text());

                        // Mark attachment as parse failed
                        const attachmentIndex = updates.attachments.length - 1;
                        updates.attachments[attachmentIndex].parseFailed = true;

                        showNotification(t('expense.notification.parseFailed'), 'error');
                    }
                } catch (parseError) {
                    console.error('[Upload] Auto-parse error:', parseError);

                    // Mark attachment as parse failed
                    const attachmentIndex = updates.attachments.length - 1;
                    updates.attachments[attachmentIndex].parseFailed = true;

                    showNotification(t('expense.notification.parseFailed'), 'error');
                }
            } else {
                // For other file types, just show upload success
                showNotification(t('expense.notification.invoiceUploaded'), 'success');
            }

            setFormData(prev => ({ ...prev, ...updates }));

        } catch (e) {
            console.error(e);
            showNotification(t('expense.notification.uploadFailed'), 'error');
        } finally {
            setIsUploading(false);
            // Reset input
            e.target.value = '';
        }
    };

    const removeAttachment = (index: number) => {
        setFormData(prev => {
            const currentAttachments = prev.attachments || [];
            const toRemove = currentAttachments[index];
            const newAttachments = currentAttachments.filter((_, i) => i !== index);

            let updates: any = { attachments: newAttachments };

            // If the removed item had a parsed amount, recalculate the total
            if (toRemove?.invoiceAmount) {
                const newTotal = newAttachments.reduce((sum, att) => sum + (Number(att.invoiceAmount) || 0), 0);
                updates.amount = newTotal;
            }

            return { ...prev, ...updates };
        });
    };

    const handleRetryParse = (index: number) => {
        setRetryParseModal({ isOpen: true, attachmentIndex: index });
        setPastedImage(null);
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

    const handleSubmitRetryParse = async () => {
        if (!pastedImage || retryParseModal.attachmentIndex === null) return;

        setIsRetryParsing(true);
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

            const retryUploadJson = uploadResult as { url?: string };
            const parseUrl = String(retryUploadJson.url || '').trim();
            if (!isAbsoluteUrl(parseUrl)) {
                openStorageNotConfiguredDialog();
                return;
            }

            // Parse the uploaded image
            const parseResponse = await fetch('/api/parse-invoice-image', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    fileUrl: parseUrl,
                    fileName: 'retry-invoice.jpg',
                    fileType: 'image/jpeg'
                }),
            });

            if (parseResponse.ok) {
                const parsedData = await parseResponse.json();
                const parseSucceeded = parsedData.amount && parsedData.amount > 0;

                // Update the attachment with parsed data
                setFormData(prev => {
                    const currentAttachments = [...(prev.attachments || [])];
                    currentAttachments[retryParseModal.attachmentIndex!] = {
                        ...currentAttachments[retryParseModal.attachmentIndex!],
                        invoiceAmount: parsedData.amount,
                        invoiceDate: parsedData.date,
                        invoiceSeller: parsedData.seller,
                        invoiceNumber: parsedData.invoiceNumber,
                        invoiceType: parsedData.type,
                        invoiceCity: parsedData.city,
                        parseFailed: !parseSucceeded
                    };

                    if (!parseSucceeded) {
                        return { ...prev, attachments: currentAttachments };
                    }

                    // Calculate total invoice amount
                    const totalInvoiceAmount = currentAttachments.reduce((sum: number, att: any) =>
                        sum + (Number(att.invoiceAmount) || 0), 0
                    );

                    const updates: any = { attachments: currentAttachments };
                    if (totalInvoiceAmount > 0) {
                        updates.amount = totalInvoiceAmount;
                    }
                    if (parsedData.date && !prev.date) {
                        updates.date = parsedData.date;
                    }
                    if (parsedData.city && !prev.city) {
                        updates.city = parsedData.city;
                    }

                    return { ...prev, ...updates };
                });

                if (parseSucceeded) {
                    showNotification(t('expense.notification.invoiceParsed'), 'success');
                } else {
                    showNotification(t('expense.notification.parseFailed'), 'error');
                }

                // Close modal
                setRetryParseModal({ isOpen: false, attachmentIndex: null });
                setPastedImage(null);
            } else {
                throw new Error('Parse failed');
            }
        } catch (error) {
            console.error('[RetryParse] Error:', error);
            showNotification(t('expense.notification.parseFailed'), 'error');
        } finally {
            setIsRetryParsing(false);
        }
    };

    const handleSubmitFromFooter = () => {
        if (!isEditMode) return;
        if (!validateForm()) return;
        onSubmit({ preventDefault: () => { } } as React.FormEvent);
    };

    const renderReadOnlyField = (label: string, value: React.ReactNode, className?: string) => (
        <div className={className}>
            <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{label}</div>
            <div className="mt-1 text-sm text-gray-900 leading-6 break-words">{value || '-'}</div>
        </div>
    );

    return (
        <>
            <StandardDrawer
                isOpen={isOpen}
                onClose={onClose}
                title={editingClaim ? (isEditMode ? t('expense.claimModal.editTitle') : t('expense.claimModal.viewTitle')) : t('expense.claimModal.newTitle')}
                headerIcon={<FileText size={24} className="text-white" />}
                readOnly={Boolean(editingClaim && !isEditMode)}
                onEdit={editingClaim && !isEditMode ? () => setIsEditMode(true) : undefined}
                readOnlyLabel={t('expense.common.readOnly') || 'Read Only'}
                editLabel={t('expense.common.edit')}
                footerDeleteAction={
                    editingClaim && onDelete
                        ? {
                            label: t('expense.common.delete'),
                            icon: <Trash2 size={18} />,
                            onClick: () => onDelete(editingClaim.id)
                        }
                        : undefined
                }
                footerRightActions={
                    isEditMode
                        ? [
                            {
                                label: t('expense.common.cancel'),
                                onClick: onClose,
                                variant: 'secondary'
                            },
                            {
                                label: isSaving ? t('expense.common.saving') : (editingClaim ? t('expense.claimModal.updateClaim') : t('expense.claimModal.submitClaim')),
                                onClick: handleSubmitFromFooter,
                                variant: 'primary',
                                disabled: isSaving
                            }
                        ]
                        : [
                            {
                                label: t('expense.common.close'),
                                onClick: onClose,
                                variant: 'secondary'
                            }
                        ]
                }
            >
                <form onSubmit={handleFormSubmit} className="space-y-6">
                        {Object.keys(validationErrors).length > 0 && (
                            <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-sm text-red-700">
                                {t('expense.validation.summary')}
                            </div>
                        )}

                        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                            <h4 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-2">{t('expense.claimModal.basicDetails')}</h4>
                            {isEditMode ? (
                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <DatePicker
                                            label={t('expense.claims.table.date')}
                                            value={formData.date || ''}
                                            onChange={value => {
                                                setFormData({ ...formData, date: value });
                                                setValidationErrors(prev => ({ ...prev, date: undefined }));
                                            }}
                                            placeholder={t('expense.claimModal.selectDate') || 'Select date'}
                                        />
                                        {validationErrors.date && <p className="text-xs text-red-600 mt-1">{validationErrors.date}</p>}
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('expense.claims.table.city')}</label>
                                        <StandardCombox
                                            options={[
                                                { value: '', label: t('expense.claimModal.selectCity') },
                                                ...chinaCities.map((city) => ({
                                                    value: city,
                                                    label: getLocalizedValue('expense.city', city)
                                                }))
                                            ]}
                                            value={formData.city || ''}
                                            onChange={(next) => {
                                                if (typeof next === 'string') {
                                                    setFormData({ ...formData, city: next });
                                                }
                                            }}
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('expense.claims.table.category')}</label>
                                        {hasCategoryOptions ? (
                                            <StandardCombox
                                                options={[
                                                    { value: '', label: t('expense.claimModal.selectCategory') },
                                                    ...categoryOptions.map((catName) => ({
                                                        value: catName,
                                                        label: getLocalizedValue('expense.category', catName)
                                                    }))
                                                ]}
                                                value={formData.category || ''}
                                                onChange={(next) => {
                                                    if (typeof next !== 'string') return;
                                                    setFormData({
                                                        ...formData,
                                                        category: next,
                                                        subcategory: next !== formData.category ? '' : (formData.subcategory || '')
                                                    });
                                                    setValidationErrors(prev => ({ ...prev, category: undefined }));
                                                }}
                                            />
                                        ) : (
                                            <input
                                                type="text"
                                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                                                value={formData.category || ''}
                                                onChange={e => {
                                                    setFormData({
                                                        ...formData,
                                                        category: e.target.value,
                                                        subcategory: formData.subcategory || ''
                                                    });
                                                    setValidationErrors(prev => ({ ...prev, category: undefined }));
                                                }}
                                                placeholder={t('expense.claimModal.customCategoryPlaceholder') || 'Enter category'}
                                            />
                                        )}
                                        {!hasCategoryOptions && (
                                            <div className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 flex items-center justify-between gap-2">
                                                <span>{t('expense.claimModal.noCategoriesConfigured') || 'No category options configured yet.'}</span>
                                                {canOpenExpenseSettings && (
                                                    <button
                                                        type="button"
                                                        className="text-amber-900 font-medium underline hover:text-amber-950"
                                                        onClick={() => navigate('/expense/settings')}
                                                    >
                                                        {t('expense.claimModal.goToCategorySettings') || 'Open Category Settings'}
                                                    </button>
                                                )}
                                            </div>
                                        )}
                                        {validationErrors.category && <p className="text-xs text-red-600 mt-1">{validationErrors.category}</p>}
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('expense.claimModal.subcategory')}</label>
                                        {hasCategoryOptions ? (
                                            <StandardCombox
                                                options={[
                                                    { value: '', label: t('expense.claimModal.selectSubcategory') },
                                                    ...subcategoryOptions.map((subcat) => ({
                                                        value: subcat,
                                                        label: subcat
                                                    }))
                                                ]}
                                                value={formData.subcategory || ''}
                                                disabled={!formData.category}
                                                onChange={(next) => {
                                                    if (typeof next === 'string') {
                                                        setFormData({ ...formData, subcategory: next });
                                                    }
                                                }}
                                            />
                                        ) : (
                                            <input
                                                type="text"
                                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
                                                value={formData.subcategory || ''}
                                                onChange={e => setFormData({ ...formData, subcategory: e.target.value })}
                                                placeholder={t('expense.settings.categories.subcategoryPlaceholder') || 'Subcategory (optional)'}
                                            />
                                        )}
                                    </div>
                                </div>
                            ) : (
                                <div className="grid grid-cols-2 gap-4">
                                    {renderReadOnlyField(t('expense.claims.table.date'), formData.date || '-')}
                                    {renderReadOnlyField(t('expense.claims.table.city'), getLocalizedValue('expense.city', formData.city))}
                                    {renderReadOnlyField(t('expense.claims.table.category'), getLocalizedValue('expense.category', formData.category))}
                                    {renderReadOnlyField(t('expense.claimModal.subcategory'), formData.subcategory || '-')}
                                </div>
                            )}
                        </div>

                        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                            <h4 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-2">{t('expense.claimModal.financials')}</h4>
                            {isEditMode ? (
                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('expense.claimModal.currency')}</label>
                                        {isNewClaimDrawer ? (
                                            <input
                                                type="text"
                                                readOnly
                                                className="w-full px-3 py-2 border border-gray-300 rounded-lg bg-gray-50 text-gray-600"
                                                value={formData.currency || 'CNY'}
                                            />
                                        ) : (
                                            <StandardCombox
                                                options={[
                                                    { value: 'CNY', label: t('expense.currency.cny') || 'RMB (CNY)' },
                                                    { value: 'USD', label: t('expense.currency.usd') || 'USD' },
                                                    { value: 'EUR', label: t('expense.currency.eur') || 'EUR' }
                                                ]}
                                                value={formData.currency}
                                                onChange={(next) => {
                                                    if (typeof next === 'string') {
                                                        setFormData({ ...formData, currency: next });
                                                    }
                                                }}
                                            />
                                        )}
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('expense.claims.table.amount')}</label>
                                        <div className="relative">
                                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 font-bold">
                                                {getCurrencySymbol(formData.currency || 'CNY')}
                                            </span>
                                            <input
                                                type="number"
                                                step="0.01"
                                                min="0"
                                                required
                                                readOnly={isNewClaimDrawer}
                                                className={`w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg outline-none transition-all ${isNewClaimDrawer ? 'bg-gray-50 text-gray-600' : 'focus:ring-2 focus:ring-blue-500 focus:border-blue-500'}`}
                                                value={formData.amount}
                                                onChange={e => {
                                                    setFormData({ ...formData, amount: parseFloat(e.target.value) });
                                                    setValidationErrors(prev => ({ ...prev, amount: undefined }));
                                                }}
                                            />
                                        </div>
                                        <p className="text-xs text-gray-500 mt-1">
                                            {t('expense.claimModal.amountInChineseUppercase') || '大写金额'}: {toChineseUppercaseCurrency(formData.amount) || '-'}
                                        </p>
                                        {validationErrors.amount && <p className="text-xs text-red-600 mt-1">{validationErrors.amount}</p>}
                                    </div>
                                </div>
                            ) : (
                                <div className="grid grid-cols-2 gap-4">
                                    {renderReadOnlyField(
                                        t('expense.claims.table.amount'),
                                        `${getCurrencySymbol(formData.currency || 'CNY')} ${Number.isFinite(Number(formData.amount)) ? Number(formData.amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '-'}`
                                    )}
                                    {renderReadOnlyField(
                                        t('expense.claimModal.currency'),
                                        (() => {
                                            const currency = String(formData.currency || 'CNY');
                                            if (currency === 'CNY') return t('expense.currency.cny') || 'RMB (CNY)';
                                            if (currency === 'EUR') return t('expense.currency.eur') || 'EUR';
                                            return t('expense.currency.usd') || 'USD';
                                        })()
                                    )}
                                </div>
                            )}
                        </div>

                        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                            <h4 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-2 flex justify-between items-center">
                                <span>{t('expense.claimModal.attachments')}</span>
                                {isUploading && <span className="text-xs text-blue-600 animate-pulse">{t('expense.claimModal.uploading')}</span>}
                            </h4>

                            <div className="space-y-3">
                                {/* Upload Button */}
                                {isEditMode && !isNewClaimDrawer && (
                                    <div className="relative group">
                                        <input
                                            type="file"
                                            accept=".pdf,.jpg,.jpeg,.png"
                                            onChange={handleFileUpload}
                                            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                                            disabled={isUploading}
                                        />
                                        <div className={`border-2 border-dashed border-gray-300 rounded-lg p-6 flex flex-col items-center justify-center text-gray-500 hover:bg-gray-50 transition-colors ${isUploading ? 'bg-gray-50' : ''}`}>
                                            {isUploading ? (
                                                <div className="flex flex-col items-center animate-pulse">
                                                    <Loader2 size={32} className="text-blue-600 animate-spin mb-2" />
                                                    <span className="text-sm font-medium text-blue-600">{t('expense.claimModal.uploading')}</span>
                                                    <span className="text-xs text-gray-400 mt-1">{t('expense.claimModal.parsingInfo')}</span>
                                                </div>
                                            ) : (
                                                <>
                                                    <Upload size={32} className="mb-2 text-gray-400 group-hover:text-blue-500 transition-colors" />
                                                    <span className="text-sm font-medium">{t('expense.claimModal.uploadPrompt')}</span>
                                                    <span className="text-xs text-gray-400 mt-1">{t('expense.claimModal.uploadHint')}</span>
                                                </>
                                            )}
                                        </div>
                                    </div>
                                )}

                                {/* File List */}
                                {formData.attachments && formData.attachments.length > 0 && (
                                    <div className="space-y-2 mt-4">
                                        {formData.attachments.map((file, idx) => (
                                            <div key={idx} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg border border-gray-100 group">
                                                <div className="flex items-center gap-3 overflow-hidden">
                                                    <div className={`p-2 bg-white rounded border border-gray-200 ${file.type?.includes('pdf')
                                                        ? 'text-red-600'
                                                        : file.type?.includes('image') || /\.(jpg|jpeg|png|gif|webp)$/i.test(file.name)
                                                            ? 'text-green-600'
                                                            : 'text-blue-600'
                                                        }`}>
                                                        {file.type?.includes('pdf') ? (
                                                            <FileText size={18} />
                                                        ) : file.type?.includes('image') || /\.(jpg|jpeg|png|gif|webp)$/i.test(file.name) ? (
                                                            <Image size={18} />
                                                        ) : (
                                                            <FileIcon size={18} />
                                                        )}
                                                    </div>
                                                    <div className="flex flex-col min-w-0">
                                                        <div className="flex items-center gap-2">
                                                            <span className="text-sm font-medium text-gray-700 truncate">
                                                                {file.name}
                                                            </span>
                                                            {(() => {
                                                                console.log('[Render] File:', file.name, 'parseFailed:', file.parseFailed);
                                                                return Boolean(file.parseFailed) && (
                                                                    <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-red-100 text-red-800 border border-red-200">
                                                                        {t('expense.claimModal.parseFailed') || (t('expense.common.parseFailed') || 'Parse Failed')}
                                                                    </span>
                                                                );
                                                            })()}
                                                        </div>
                                                        <span className="text-xs text-gray-400">
                                                            {file.size ? (file.size / 1024).toFixed(1) + ' KB' : (t('expense.common.unknownSize') || 'Unknown size')}
                                                        </span>
                                                        {Boolean(
                                                            file.invoiceNumber ||
                                                            file.invoiceSeller ||
                                                            file.invoiceDate ||
                                                            file.invoiceType ||
                                                            file.invoiceCity ||
                                                            (Number(file.invoiceAmount) > 0)
                                                        ) && (
                                                            <div className="mt-2 text-xs text-gray-500 bg-blue-50/50 p-2 rounded border border-blue-100 grid grid-cols-2 gap-x-4 gap-y-1">
                                                                {file.invoiceType && <div className="col-span-2 font-bold text-blue-800 border-b border-blue-100 pb-1 mb-1">{file.invoiceType}</div>}
                                                                {file.invoiceNumber && <div title={t('expense.claimModal.invoiceNumber') || 'Invoice Number'}><span className="font-semibold">{t('expense.claimModal.invoiceNumber')}:</span> {file.invoiceNumber}</div>}
                                                                {file.invoiceDate && <div title={t('expense.claimModal.invoiceDate') || 'Invoice Date'}><span className="font-semibold">{t('expense.claimModal.invoiceDate')}:</span> {file.invoiceDate}</div>}
                                                                {Number(file.invoiceAmount) > 0 && <div title={t('expense.claimModal.invoiceAmount') || 'Invoice Amount'}><span className="font-semibold">{t('expense.claimModal.invoiceAmount')}:</span> {file.invoiceAmount}</div>}
                                                                {file.invoiceCity && <div title={t('expense.claimModal.invoiceCity') || 'Invoice City'}><span className="font-semibold">{t('expense.claimModal.invoiceCity')}:</span> {file.invoiceCity}</div>}
                                                                {file.invoiceSeller && <div className="col-span-2 truncate" title={file.invoiceSeller}><span className="font-semibold">{t('expense.claimModal.invoiceSeller')}:</span> {file.invoiceSeller}</div>}
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={() => setPreviewFile({ url: resolvePrivateOssPreviewUrl(file, String(user?.id || '')), name: file.name, type: file.type || '' })}
                                                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-blue-600 bg-blue-50 border border-blue-100 rounded hover:bg-blue-100 transition-colors"
                                                        title={t('expense.claimModal.preview') || 'Preview'}
                                                    >
                                                        <Eye size={18} />
                                                        <span>{t('expense.claimModal.preview') || 'Preview'}</span>
                                                    </button>
                                                    {isEditMode && Boolean(file.parseFailed) && (
                                                        <button
                                                            type="button"
                                                            onClick={() => handleRetryParse(idx)}
                                                            className="text-orange-600 hover:text-orange-700 p-1.5 rounded-full hover:bg-orange-50 transition-colors"
                                                            title={t('expense.claimModal.retryParse') || 'Retry Parse'}
                                                        >
                                                            <RefreshCw size={18} />
                                                        </button>
                                                    )}
                                                    {isEditMode && (
                                                        <button
                                                            type="button"
                                                            onClick={() => removeAttachment(idx)}
                                                            className="text-gray-400 hover:text-red-500 p-1.5 rounded-full hover:bg-red-50 transition-colors"
                                                            title={t('expense.common.delete') || 'Delete'}
                                                        >
                                                            <Trash2 size={16} />
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>

                        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                            <h4 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-2">{t('expense.claims.table.description')}</h4>
                            {isEditMode ? (
                                <div>
                                    <textarea
                                        rows={4}
                                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all resize-none"
                                        placeholder={t('expense.claimModal.descriptionPlaceholder')}
                                        value={formData.description}
                                        onChange={e => setFormData({ ...formData, description: e.target.value })}
                                    />
                                </div>
                            ) : (
                                renderReadOnlyField(t('expense.claims.table.description'), formData.description || '-')
                            )}
                        </div>
                </form>
            </StandardDrawer>

            <PrivateOssFilePreview file={previewFile} onClose={() => setPreviewFile(null)} />

            {/* Retry Parse Modal */}
            {retryParseModal.isOpen && typeof document !== 'undefined' && createPortal((
                <>
                    <div className="fixed inset-0 bg-black bg-opacity-50 z-50" onClick={() => setRetryParseModal({ isOpen: false, attachmentIndex: null })} />
                    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                        <div className="bg-white rounded-lg shadow-xl max-w-2xl w-full max-h-[90vh] overflow-hidden">
                            <div className="flex items-center justify-between p-4 border-b border-gray-200">
                                <h3 className="text-lg font-semibold text-gray-900">{t('expense.claimModal.retryParseTitle')}</h3>
                                <button
                                    onClick={() => {
                                        setRetryParseModal({ isOpen: false, attachmentIndex: null });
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
                                        setRetryParseModal({ isOpen: false, attachmentIndex: null });
                                        setPastedImage(null);
                                    }}
                                    className="px-4 py-2 text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
                                >
                                    {t('expense.common.cancel')}
                                </button>
                                <button
                                    onClick={handleSubmitRetryParse}
                                    disabled={!pastedImage || isRetryParsing}
                                    className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center gap-2"
                                >
                                    {isRetryParsing ? (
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
            ), document.body)}

            <StorageQuotaConfirmDialog isOpen={quotaDialogOpen} onClose={closeQuotaDialog} />
            <ConfirmDialog
                isOpen={storageNotConfiguredDialogOpen}
                onConfirm={() => setStorageNotConfiguredDialogOpen(false)}
                title={t('expense.claimModal.storageNotConfiguredTitle')}
                message={t('expense.claimModal.storageNotConfiguredMessage')}
                variant="warning"
                confirmText={t('dialog.ok.btn')}
            />
        </>
    );
};

export default ExpenseClaimFormModal;
