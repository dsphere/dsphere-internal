import React, { useState, useEffect } from 'react';
import { Invoice, ExpenseCategory } from '../../types';
import { FileText, Calendar, Building2, Tag, AlertCircle, CheckCircle2, File, Save, RefreshCw, Wallet } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { api } from '../../services/api';
import DatePicker from '../uicontrols/DatePicker';
import StandardDrawer from '../uicontrols/StandardDrawer';
import StandardCombox from '../uicontrols/StandardCombox';
import { useNotification } from '../../contexts/useNotification';
import { buildInlineOssPreviewUrl } from '../../utils/previewEncryptedFile';
import PrivateOssFilePreview from '../uicontrols/PrivateOssFilePreview';

interface InvoiceDrawerProps {
    invoice: Invoice | null;
    isOpen: boolean;
    onClose: () => void;
    onUpdate?: () => void;
    onRetryParse?: (invoiceId: number) => void;
}

const InvoiceDrawer: React.FC<InvoiceDrawerProps> = ({ invoice, isOpen, onClose, onUpdate, onRetryParse }) => {
    const { t } = useLanguage();
    const { showNotification } = useNotification();
    const [previewFile, setPreviewFile] = useState<{ url: string; name: string; type: string } | null>(null);

    const [editForm, setEditForm] = useState({
        invoice_number: '',
        invoice_date: '',
        currency: 'CNY',
        amount: '',
        seller: '',
        invoice_type: '',
        city: '',
        category: '',
        subcategory: '',
        notes: ''
    });
    const [categories, setCategories] = useState<ExpenseCategory[]>([]);
    const [isSaving, setIsSaving] = useState(false);

    const resolveInvoicePreviewUrl = (currentInvoice: Invoice) => {
        const pathOrUrl = String(currentInvoice.file_path || currentInvoice.file_url || '').trim();
        if (!pathOrUrl) return '';
        if (currentInvoice.id != null && Number(currentInvoice.id) > 0) {
            return `/api/invoices/${currentInvoice.id}/preview`;
        }
        return buildInlineOssPreviewUrl(pathOrUrl, currentInvoice.file_name || '');
    };

    const formatDateOnly = (value?: string | null) => {
        if (!value) return '';
        if (typeof value === 'string' && value.includes('T')) {
            return value.split('T')[0];
        }
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return value;
        return date.toISOString().split('T')[0];
    };

    // Load categories when drawer opens
    useEffect(() => {
        if (isOpen) {
            loadCategories();
            if (invoice) {
                setEditForm({
                    invoice_number: invoice.invoice_number || '',
                    invoice_date: formatDateOnly(invoice.invoice_date),
                    currency: 'CNY',
                    amount: invoice.amount?.toString() || '',
                    seller: invoice.seller || '',
                    invoice_type: invoice.invoice_type || '',
                    city: invoice.city || '',
                    category: invoice.category || '',
                    subcategory: invoice.subcategory || '',
                    notes: invoice.notes || ''
                });
            }
        }
    }, [isOpen, invoice]);

    const subcategoryOptions = categories
        .filter((cat) => (cat.name || '').trim() === (editForm.category || '').trim())
        .map((cat) => (cat.subcategory || '').trim())
        .filter(Boolean);
    const categoryOptions = Array.from(
        new Set(categories.map((cat) => (cat.name || '').trim()).values())
    ).filter(Boolean);

    const loadCategories = async () => {
        try {
            const fetchedCategories = await api.getExpenseCategories();
            setCategories(fetchedCategories);
        } catch (err) {
            console.error('Failed to load categories', err);
        }
    };

    const handleSave = async () => {
        if (!invoice) return;

        try {
            setIsSaving(true);
            await api.updateInvoice(invoice.id, {
                ...editForm,
                invoice_date: formatDateOnly(editForm.invoice_date) || null,
                amount: editForm.amount ? parseFloat(editForm.amount) : null
            });
            showNotification(t('expense.invoices.updateSuccess'), 'success');
            if (onUpdate) onUpdate();
            onClose();
        } catch (err) {
            console.error('Failed to update invoice', err);
            showNotification('Failed to update invoice', 'error');
        } finally {
            setIsSaving(false);
        }
    };

    const handlePreview = () => {
        if (!invoice) return;
        const previewUrl = resolveInvoicePreviewUrl(invoice);
        if (!previewUrl) {
            showNotification(t('expense.notification.loadFailed') || 'Preview is unavailable for this invoice.', 'error');
            return;
        }
        setPreviewFile({ url: previewUrl, name: invoice.file_name, type: invoice.file_type || '' });
    };

    if (!invoice) return null;

    const getStatusBadge = () => {
        if (invoice.is_used) {
            return (
                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-sm font-medium bg-green-100 text-green-700">
                    <CheckCircle2 size={16} />
                    {t('expense.invoices.status.used')}
                </span>
            );
        }
        if (invoice.parse_failed) {
            return (
                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-sm font-medium bg-red-100 text-red-700">
                    <AlertCircle size={16} />
                    {t('expense.invoices.status.parseFailed')}
                </span>
            );
        }
        return (
            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-sm font-medium bg-gray-100 text-gray-600">
                <File size={16} />
                {t('expense.invoices.status.unused')}
            </span>
        );
    };
    const sectionTitleClass = "text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2";
    const fieldLabelClass = "flex items-center gap-2 text-gray-500 text-xs mb-1";
    const fieldInputClass = "w-full h-10 border border-gray-300 rounded-lg px-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none";
    const fieldComboxClass = "[&_button]:h-10 [&_button]:min-h-[40px]";

    return (
        <>
            <StandardDrawer
                isOpen={isOpen}
                onClose={onClose}
                title={t('expense.invoices.title')}
                subtitle={`ID: ${invoice.id}`}
                widthClass="MiddleDrawerWidth"
                headerIcon={<FileText className="text-gray-400" size={22} />}
                footerRightActions={[
                    {
                        id: 'close',
                        label: t('expense.common.close'),
                        onClick: onClose,
                        variant: 'secondary',
                        disabled: isSaving
                    },
                    {
                        id: 'save',
                        label: isSaving ? t('expense.common.saving') : t('expense.common.save'),
                        onClick: () => {
                            void handleSave();
                        },
                        variant: 'primary',
                        disabled: isSaving,
                        icon: isSaving ? (
                            <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        ) : (
                            <Save size={16} />
                        )
                    }
                ]}
            >
                    <div className="space-y-6">
                    {/* File Preview Card */}
                    <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm">
                        <div className="flex items-center justify-between mb-4">
                            <h4 className={sectionTitleClass}>
                                <FileText size={16} className="text-gray-400" />
                                {t('expense.invoices.table.fileName')}
                            </h4>
                            {getStatusBadge()}
                        </div>
                        <div className="flex items-center gap-4">
                            <div className="p-4 bg-gray-50 rounded-lg text-gray-500 border border-gray-200">
                                <FileText size={32} />
                            </div>
                            <div className="flex-1">
                                <div className="font-medium text-gray-800 mb-1">{invoice.file_name}</div>
                                <div className="text-xs text-gray-500">
                                    {invoice.file_type} • {invoice.file_size ? `${(invoice.file_size / 1024).toFixed(2)} KB` : t('expense.invoices.drawer.unknownSize')}
                                </div>
                                {invoice.md5 && (
                                    <div className="text-xs text-gray-400 font-mono mt-1">{t('expense.invoices.drawer.md5Prefix')}{invoice.md5.substring(0, 16)}...</div>
                                )}
                            </div>
                            <button
                                onClick={handlePreview}
                                className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors shadow-sm"
                            >
                                {t('expense.common.preview')}
                            </button>
                        </div>
                    </div>

                    {/* Parse Failure Warning */}
                    {Boolean(invoice.parse_failed) && (
                        <div className="bg-red-50 border border-red-200 rounded-xl p-4">
                            <div className="flex items-start gap-3">
                                <AlertCircle className="text-red-600 flex-shrink-0 mt-0.5" size={20} />
                                <div className="flex-1">
                                    <h5 className="font-semibold text-red-900 mb-1">
                                        {t('expense.invoices.parseFailedTitle') || 'Invoice Parsing Failed'}
                                    </h5>
                                    <p className="text-sm text-red-700 mb-3">
                                        {t('expense.invoices.parseFailedMessage') || 'The system could not automatically extract invoice details. You can manually edit the fields below or retry parsing.'}
                                    </p>
                                    <button
                                        onClick={() => {
                                            if (onRetryParse && invoice) {
                                                onRetryParse(invoice.id);
                                                onClose(); // Close drawer to show modal
                                            }
                                        }}
                                        className="px-4 py-2 bg-red-600 text-white text-sm font-medium rounded-lg hover:bg-red-700 transition-colors flex items-center gap-2"
                                    >
                                        <RefreshCw size={16} />
                                        {t('expense.common.retry') || 'Retry Parsing'}
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Invoice Details */}
                    <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm space-y-4">
                        <h4 className={sectionTitleClass}>
                            <Tag size={16} className="text-gray-400" />
                            {t('expense.invoices.drawer.sectionDetails')}
                        </h4>

                        <div className="grid grid-cols-2 gap-4">
                            {/* Invoice Number - Editable */}
                            <div className="col-span-2">
                                <div className={fieldLabelClass}>
                                    <FileText size={14} />
                                    {t('expense.invoices.drawer.invoiceNumber')}
                                </div>
                                <input
                                    type="text"
                                    value={editForm.invoice_number}
                                    onChange={(e) => setEditForm(prev => ({ ...prev, invoice_number: e.target.value }))}
                                    className={`${fieldInputClass} font-mono`}
                                    placeholder={t('expense.invoices.drawer.placeholderInvoiceNumber')}
                                />
                            </div>

                            {/* Invoice Date - Editable */}
                            <div>
                                <div className={fieldLabelClass}>
                                    <Calendar size={14} />
                                    {t('expense.invoices.table.date')}
                                </div>
                                <DatePicker
                                    value={editForm.invoice_date}
                                    onChange={(value) => setEditForm(prev => ({ ...prev, invoice_date: formatDateOnly(value) }))}
                                    placeholder={t('expense.claimModal.selectDate') || 'Select date'}
                                    triggerClassName="h-10 px-3 py-0 flex items-center gap-2"
                                />
                            </div>

                            {/* Currency - Editable (default RMB) */}
                            <div>
                                <div className={fieldLabelClass}>
                                    <Wallet size={14} />
                                    {t('expense.claimModal.currency')}
                                </div>
                                <StandardCombox
                                    options={[
                                        { value: 'CNY', label: t('expense.currency.cny') || 'RMB (CNY)' },
                                        { value: 'USD', label: t('expense.currency.usd') || 'USD' },
                                        { value: 'EUR', label: t('expense.currency.eur') || 'EUR' }
                                    ]}
                                    value={editForm.currency}
                                    onChange={(next) => {
                                        if (typeof next === 'string') {
                                            setEditForm(prev => ({ ...prev, currency: next }));
                                        }
                                    }}
                                    className={fieldComboxClass}
                                />
                            </div>

                            {/* Amount - Editable */}
                            <div>
                                <div className={fieldLabelClass}>
                                    <Wallet size={14} />
                                    {t('expense.invoices.table.amount')}
                                </div>
                                <div className="relative">
                                    <Wallet size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                    <input
                                        type="number"
                                        step="0.01"
                                        value={editForm.amount}
                                        onChange={(e) => setEditForm(prev => ({ ...prev, amount: e.target.value }))}
                                        className="w-full h-10 border border-gray-300 rounded-lg pl-9 pr-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                                        placeholder={t('expense.invoices.drawer.amountPlaceholder') || '0.00'}
                                    />
                                </div>
                            </div>

                            {/* Seller - Editable */}
                            <div className="col-span-2">
                                <div className={fieldLabelClass}>
                                    <Building2 size={14} />
                                    {t('expense.invoices.table.seller')}
                                </div>
                                <input
                                    type="text"
                                    value={editForm.seller}
                                    onChange={(e) => setEditForm(prev => ({ ...prev, seller: e.target.value }))}
                                    className={fieldInputClass}
                                    placeholder={t('expense.invoices.drawer.placeholderSeller')}
                                />
                            </div>

                            {/* Invoice Type - Editable */}
                            <div>
                                <div className={fieldLabelClass}>
                                    <Tag size={14} />
                                    {t('expense.invoices.drawer.type')}
                                </div>
                                <input
                                    type="text"
                                    value={editForm.invoice_type}
                                    onChange={(e) => setEditForm(prev => ({ ...prev, invoice_type: e.target.value }))}
                                    className={fieldInputClass}
                                    placeholder={t('expense.invoices.drawer.placeholderType')}
                                />
                            </div>

                            {/* City - Editable */}
                            <div>
                                <div className={fieldLabelClass}>
                                    <Building2 size={14} />
                                    {t('expense.invoices.drawer.city')}
                                </div>
                                <input
                                    type="text"
                                    value={editForm.city}
                                    onChange={(e) => setEditForm(prev => ({ ...prev, city: e.target.value }))}
                                    className={fieldInputClass}
                                    placeholder={t('expense.invoices.drawer.placeholderCity')}
                                />
                            </div>

                            {/* Category - Editable */}
                            <div>
                                <div className={fieldLabelClass}>
                                    <Tag size={14} />
                                    {t('expense.invoices.table.category')}
                                </div>
                                <StandardCombox
                                    options={[
                                        { value: '', label: t('expense.invoices.drawer.selectCategory') },
                                        ...categoryOptions.map((catName) => ({
                                            value: catName,
                                            label: catName
                                        }))
                                    ]}
                                    value={editForm.category}
                                    onChange={(next) => {
                                        if (typeof next !== 'string') return;
                                        const nextCategory = next;
                                        setEditForm(prev => ({
                                            ...prev,
                                            category: nextCategory,
                                            subcategory: nextCategory !== prev.category ? '' : prev.subcategory
                                        }));
                                    }}
                                    className={fieldComboxClass}
                                />
                            </div>

                            {/* Subcategory - Editable */}
                            <div>
                                <div className={fieldLabelClass}>
                                    <Tag size={14} />
                                    {t('expense.invoices.drawer.subcategory')}
                                </div>
                                <StandardCombox
                                    options={[
                                        { value: '', label: t('expense.invoices.drawer.selectSubcategory') },
                                        ...subcategoryOptions.map((subcat) => ({
                                            value: subcat,
                                            label: subcat
                                        }))
                                    ]}
                                    value={editForm.subcategory}
                                    onChange={(next) => {
                                        if (typeof next === 'string') {
                                            setEditForm(prev => ({ ...prev, subcategory: next }));
                                        }
                                    }}
                                    disabled={!editForm.category}
                                    className={fieldComboxClass}
                                />
                            </div>
                        </div>
                    </div>

                    {/* Notes - Editable */}
                    <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm">
                        <h4 className={sectionTitleClass}>
                            <File size={16} className="text-gray-400" />
                            {t('expense.invoices.drawer.sectionNotes')}
                        </h4>
                        <textarea
                            value={editForm.notes}
                            onChange={(e) => setEditForm(prev => ({ ...prev, notes: e.target.value }))}
                            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none resize-none min-h-[100px]"
                            placeholder={t('expense.invoices.drawer.placeholderNotes')}
                        />
                    </div>

                    {/* Metadata */}
                    <div className="bg-gray-100 p-4 rounded-lg border border-gray-200">
                        <div className="grid grid-cols-2 gap-3 text-xs">
                            <div>
                                <span className="text-gray-500">{t('expense.invoices.drawer.created')}</span>
                                <span className="ml-2 text-gray-700 font-medium">
                                    {invoice.created_at ? new Date(invoice.created_at).toLocaleString() : '-'}
                                </span>
                            </div>
                            <div>
                                <span className="text-gray-500">{t('expense.invoices.drawer.updated')}</span>
                                <span className="ml-2 text-gray-700 font-medium">
                                    {invoice.updated_at ? new Date(invoice.updated_at).toLocaleString() : '-'}
                                </span>
                            </div>
                        </div>
                    </div>
                    </div>
            </StandardDrawer>
            <PrivateOssFilePreview file={previewFile} onClose={() => setPreviewFile(null)} />
        </>
    );
};

export default InvoiceDrawer;
