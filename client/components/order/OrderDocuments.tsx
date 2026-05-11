
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { useAuth } from '../../contexts/useAuth';
import {
    FileText, Download, Search, File, Image, FileSpreadsheet, FilePlus,
    ExternalLink, Loader2, Link as LinkIcon, Eye, Trash2
} from 'lucide-react';
import { api } from '../../services/api';
import ProjectDocumentDrawer from '../project/ProjectDocumentDrawer';
import PDFPreviewModal from '../uicontrols/PDFPreviewModal';
import ImagePreviewOverlay from '../uicontrols/ImagePreviewOverlay';
import OfficeFilePreviewModal from '../uicontrols/OfficeFilePreviewModal';
import TextFilePreviewModal from '../uicontrols/TextFilePreviewModal';
import { encryptFile } from '../../utils/fileEncryption';
import { fetchAndDecryptFile, isEncryptedFile, buildInlineOssPreviewUrl, getFileName, revokeObjectURL } from '../../utils/previewEncryptedFile';

interface OrderDocumentsProps {
    orderId: string;
}

const DOCUMENT_TYPES = ['Quote', 'Invoice', 'Contract', 'License', 'Other'];

const getDocTypeLabel = (type: string, t: (key: string) => string) => t(`order.documents.type.${type}`);

const ORDER_DOC_TYPE_OPTIONS = (t: (key: string) => string) => DOCUMENT_TYPES.map(type => ({ value: type, label: getDocTypeLabel(type, t) }));

const OrderDocuments: React.FC<OrderDocumentsProps> = ({ orderId }) => {
    const { t } = useLanguage();
    const { showNotification } = useNotification();
    const { user } = useAuth();
    const [searchParams, setSearchParams] = useSearchParams();
    const [documents, setDocuments] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState('');
    const [filterType, setFilterType] = useState<string>('all');
    const [documentToDelete, setDocumentToDelete] = useState<any>(null);
    const [deleting, setDeleting] = useState(false);

    const [pdfOpen, setPdfOpen] = useState(false);
    const [pdfUrl, setPdfUrl] = useState('');
    const [pdfTitle, setPdfTitle] = useState('');
    const [imgOpen, setImgOpen] = useState(false);
    const [imgUrl, setImgUrl] = useState('');
    const [imgAlt, setImgAlt] = useState('');
    const [officeOpen, setOfficeOpen] = useState(false);
    const [officeUrl, setOfficeUrl] = useState('');
    const [officeFileName, setOfficeFileName] = useState('');
    const [textOpen, setTextOpen] = useState(false);
    const [textUrl, setTextUrl] = useState('');
    const [textTitle, setTextTitle] = useState('');

    const [decryptingId, setDecryptingId] = useState<string | null>(null);

    const documentId = searchParams.get('documentId');
    const isDrawerOpen = documentId !== null;

    const editingDocument = useMemo(() =>
        documentId && documentId !== 'new'
            ? documents.find(d => d.id === documentId) || null
            : null
    , [documents, documentId]);

    const updateParams = (newParams: Record<string, string | null>) => {
        setSearchParams(prev => {
            const next = new URLSearchParams(prev);
            Object.entries(newParams).forEach(([key, value]) => {
                if (value === null) next.delete(key);
                else next.set(key, value);
            });
            return next;
        }, { replace: true });
    };

    useEffect(() => {
        loadDocuments();
    }, [orderId]);

    const loadDocuments = async () => {
        try {
            setLoading(true);
            const data = await api.getOrderDocuments(orderId);
            setDocuments(data || []);
        } catch (error) {
            console.error('Failed to load documents:', error);
        } finally {
            setLoading(false);
        }
    };

    const handleSave = async (formData: any, file?: File) => {
        if (editingDocument?.id) {
            const updated = await api.updateOrderDocument(editingDocument.id, formData);
            setDocuments(prev => prev.map(d => d.id === editingDocument.id ? updated : d));
        } else if (file) {
            const encryptedBlob = await encryptFile(file);
            const encryptedName = `${file.name}.encrypted`;
            const encryptedFile = new (window.File as any)(
                [encryptedBlob], encryptedName, { type: 'application/octet-stream' }
            ) as File;
            const created = await api.uploadOrderDocument(orderId, encryptedFile, {
                ...formData,
                encrypted: true
            });
            setDocuments(prev => [created, ...prev]);
        } else {
            const created = await api.createOrderUrlDocument(orderId, formData);
            setDocuments(prev => [created, ...prev]);
        }
        updateParams({ documentId: null });
    };

    const handleDownload = useCallback(async (doc: any) => {
        if (doc.sourceType === 'URL') {
            window.open(doc.url, '_blank');
            return;
        }
        if (!doc.filePath) return;

        if (isEncryptedFile(doc) || doc.encrypted) {
            try {
                const ext = getExtFromName(doc.name || '');
                const mime = ext === 'pdf' ? 'application/pdf' : 'application/octet-stream';
                const blobUrl = await fetchAndDecryptFile(doc, mime);
                const a = document.createElement('a');
                a.href = blobUrl;
                a.download = doc.name || 'download';
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                setTimeout(() => revokeObjectURL(blobUrl), 5000);
            } catch (err) {
                console.error('Failed to decrypt for download:', err);
                showNotification(t('order.documents.decryptFailedDownload'), 'error');
            }
        } else {
            window.open(buildInlineOssPreviewUrl(doc.filePath, doc.name), '_blank');
        }
    }, [showNotification]);

    const IMAGE_EXT = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp'];
    const OFFICE_EXT = ['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx'];
    const TEXT_EXT = ['txt', 'log', 'md', 'csv', 'json', 'xml', 'yml', 'yaml', 'ini', 'cfg', 'conf', 'sh', 'bat', 'env', 'html', 'htm', 'css', 'js', 'ts', 'sql'];

    const getExtFromName = (name: string): string => {
        const stripped = name.replace(/\.encrypted$/i, '');
        const parts = stripped.split('.');
        return parts.length > 1 ? parts[parts.length - 1].toLowerCase() : '';
    };

    const handlePreview = useCallback(async (doc: any) => {
        if (!doc.filePath && doc.sourceType !== 'URL') return;
        const ext = getExtFromName(doc.name || '');

        if (isEncryptedFile(doc) || doc.encrypted) {
            setDecryptingId(doc.id);
            try {
                let mime = 'application/octet-stream';
                if (ext === 'pdf' || doc.fileType === 'pdf') mime = 'application/pdf';
                else if (IMAGE_EXT.includes(ext) || doc.fileType === 'img') mime = `image/${ext === 'jpg' ? 'jpeg' : ext}`;

                const blobUrl = await fetchAndDecryptFile(doc, mime);

                if (ext === 'pdf' || doc.fileType === 'pdf') {
                    setPdfUrl(blobUrl); setPdfTitle(doc.name); setPdfOpen(true);
                } else if (IMAGE_EXT.includes(ext) || doc.fileType === 'img') {
                    setImgUrl(blobUrl); setImgAlt(doc.name); setImgOpen(true);
                } else {
                    window.open(blobUrl, '_blank');
                }
            } catch (err) {
                console.error('Failed to decrypt for preview:', err);
                showNotification(t('order.documents.decryptFailedPreview'), 'error');
            } finally {
                setDecryptingId(null);
            }
            return;
        }

        const path = doc.sourceType === 'URL' ? doc.url : doc.filePath;
        if (!path) return;
        const inlineUrl = doc.sourceType === 'URL' ? path : buildInlineOssPreviewUrl(path, doc.name);

        if (ext === 'pdf' || doc.fileType === 'pdf') {
            setPdfUrl(inlineUrl); setPdfTitle(doc.name); setPdfOpen(true);
        } else if (IMAGE_EXT.includes(ext) || doc.fileType === 'img') {
            setImgUrl(inlineUrl); setImgAlt(doc.name); setImgOpen(true);
        } else if (OFFICE_EXT.includes(ext) || ['doc', 'xls', 'ppt'].includes(doc.fileType || '')) {
            setOfficeUrl(inlineUrl); setOfficeFileName(doc.name); setOfficeOpen(true);
        } else if (TEXT_EXT.includes(ext)) {
            setTextUrl(inlineUrl); setTextTitle(doc.name); setTextOpen(true);
        } else {
            window.open(inlineUrl, '_blank', 'noopener,noreferrer');
        }
    }, [showNotification]);

    const handleDeleteConfirm = async () => {
        if (!documentToDelete?.id) return;
        setDeleting(true);
        try {
            await api.deleteOrderDocument(documentToDelete.id);
            setDocumentToDelete(null);
            await loadDocuments();
            showNotification(t('project.documents.success.deleted') || 'Document deleted successfully', 'success');
        } catch (err: any) {
            const msg = err?.data?.error ?? err?.message ?? 'Failed to delete document';
            showNotification(msg, 'error');
        } finally {
            setDeleting(false);
        }
    };

    const getFileIcon = (fileType: string | null, sourceType: string) => {
        if (sourceType === 'URL') return <LinkIcon size={20} className="text-blue-500" />;
        switch (fileType) {
            case 'pdf': return <FileText size={20} className="text-red-500" />;
            case 'doc': return <FileText size={20} className="text-blue-500" />;
            case 'xls': return <FileSpreadsheet size={20} className="text-green-500" />;
            case 'img': return <Image size={20} className="text-purple-500" />;
            default: return <File size={20} className="text-gray-500" />;
        }
    };

    const getTypeBadge = (type: string) => {
        const colors: Record<string, string> = {
            'Quote': 'bg-blue-100 text-blue-700 border-blue-200',
            'Invoice': 'bg-orange-100 text-orange-700 border-orange-200',
            'Contract': 'bg-red-100 text-red-700 border-red-200',
            'License': 'bg-purple-100 text-purple-700 border-purple-200',
            'Other': 'bg-gray-100 text-gray-700 border-gray-200',
        };
        return colors[type] || colors['Other'];
    };

    const getCreatorDisplayName = (uploadedBy: unknown) => {
        const raw = String(uploadedBy || '').trim();
        return raw || (t('project.documents.unknownUploader') || 'Unknown');
    };

    const formatFileSize = (bytes: string | null) => {
        if (!bytes) return t('order.documents.na');
        const size = parseInt(bytes);
        if (size < 1024) return size + ' B';
        if (size < 1024 * 1024) return (size / 1024).toFixed(1) + ' KB';
        return (size / (1024 * 1024)).toFixed(1) + ' MB';
    };

    const filteredDocuments = documents.filter(doc => {
        const matchesSearch = doc.name.toLowerCase().includes(searchQuery.toLowerCase());
        const matchesFilter = filterType === 'all' || doc.type === filterType;
        return matchesSearch && matchesFilter;
    });

    return (
        <>
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden h-full flex flex-col">
                <div className="p-4 border-b border-gray-200 space-y-3">
                    <div className="flex gap-3">
                        <div className="flex-1 relative">
                            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                            <input
                                type="text"
                                placeholder={t('project.documents.search') || 'Search documents...'}
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                            />
                        </div>
                        <div className="flex items-center gap-1 bg-gray-50 rounded-lg p-1 border border-gray-200 overflow-x-auto">
                            <button
                                onClick={() => setFilterType('all')}
                                className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap transition-all ${filterType === 'all' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-600 hover:text-gray-900'}`}
                            >
                                {t('project.documents.filter.all') || 'All'}
                            </button>
                            {DOCUMENT_TYPES.map(type => (
                                <button
                                    key={type}
                                    onClick={() => setFilterType(type)}
                                    className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap transition-all ${filterType === type ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-600 hover:text-gray-900'}`}
                                >
                                    {t(`order.documents.type.${type}`)}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>

                <div className="flex-1 overflow-y-auto p-4">
                    {loading ? (
                        <div className="flex justify-center py-16">
                            <Loader2 className="animate-spin text-gray-400" size={32} />
                        </div>
                    ) : filteredDocuments.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-16 text-gray-400">
                            <FilePlus size={48} className="mb-3 opacity-50" />
                            <p className="text-sm">
                                {documents.length === 0 ? (t('project.documents.empty') || 'No documents yet') : (t('project.documents.noMatch') || 'No matching documents')}
                            </p>
                        </div>
                    ) : (
                        <div className="space-y-2">
                            {filteredDocuments.map(doc => (
                                <div
                                    key={doc.id}
                                    className="group flex items-center gap-4 p-4 bg-white border border-gray-200 rounded-lg hover:shadow-md hover:border-blue-200 transition-all"
                                >
                                    <div className="flex-shrink-0">
                                        {getFileIcon(doc.fileType, doc.sourceType)}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-2 mb-1">
                                            <h4 className="font-medium text-gray-900 truncate">{doc.name}</h4>
                                            <span className={`text-[10px] px-2 py-0.5 rounded-full border font-medium ${getTypeBadge(doc.type)}`}>
                                                {doc.type}
                                            </span>
                                            {doc.encrypted && (
                                                <span className="text-[10px] px-2 py-0.5 rounded-full border font-medium bg-emerald-50 text-emerald-700 border-emerald-200">
                                                    Encrypted
                                                </span>
                                            )}
                                            {doc.sourceType === 'URL' && (
                                                <span className="text-[10px] px-2 py-0.5 rounded-full border font-medium bg-blue-50 text-blue-700 border-blue-200">
                                                    URL
                                                </span>
                                            )}
                                        </div>
                                        <div className="flex items-center gap-3 text-xs text-gray-500">
                                            {doc.sourceType === 'Upload' && <span>{formatFileSize(doc.fileSize)}</span>}
                                            {doc.sourceType === 'Upload' && <span>&bull;</span>}
                                            <span>{t('project.documents.addedBy') || 'Added by'} {getCreatorDisplayName(doc.uploadedBy)}</span>
                                            <span>&bull;</span>
                                            <span>{new Date(doc.createdAt).toLocaleDateString()}</span>
                                        </div>
                                        {doc.comments && (
                                            <p className="text-xs text-gray-600 mt-1 line-clamp-1">{doc.comments}</p>
                                        )}
                                    </div>
                                    <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                        <button
                                            onClick={() => handlePreview(doc)}
                                            disabled={decryptingId === doc.id}
                                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-600 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100 transition-colors disabled:opacity-50"
                                            title={t('common.preview') || 'Preview'}
                                        >
                                            {decryptingId === doc.id ? <Loader2 size={12} className="animate-spin" /> : <Eye size={12} />}
                                            {t('common.preview') || 'Preview'}
                                        </button>
                                        <button
                                            onClick={() => handleDownload(doc)}
                                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-teal-600 bg-teal-50 border border-teal-200 rounded hover:bg-teal-100 transition-colors"
                                            title={doc.sourceType === 'URL' ? t('order.documents.openUrl') : (t('common.download') || 'Download')}
                                        >
                                            {doc.sourceType === 'URL' ? <ExternalLink size={12} /> : <Download size={12} />}
                                            {doc.sourceType === 'URL' ? t('order.documents.openUrl') : (t('common.download') || 'Download')}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setDocumentToDelete(doc)}
                                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded hover:bg-red-100 transition-colors"
                                            title={t('project.documents.delete') || 'Delete'}
                                        >
                                            <Trash2 size={12} />
                                            {t('project.documents.delete') || 'Delete'}
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                <div className="p-3 bg-gray-50 border-t border-gray-200 text-xs text-center text-gray-500">
                    {filteredDocuments.length} {filteredDocuments.length !== 1 ? t('order.documents.documents') : t('order.documents.document')}
                    {filteredDocuments.length > 0 && filteredDocuments.some(d => d.sourceType === 'Upload') && (
                        <span> &bull; {t('order.documents.totalSize')}: {(
                            filteredDocuments
                                .filter(d => d.sourceType === 'Upload')
                                .reduce((acc, doc) => acc + (parseInt(doc.fileSize || '0')), 0) / (1024 * 1024)
                        ).toFixed(1)} MB</span>
                    )}
                </div>
            </div>

            <ProjectDocumentDrawer
                isOpen={isDrawerOpen}
                onClose={() => updateParams({ documentId: null })}
                initialData={editingDocument}
                onSave={handleSave}
                typeOptions={ORDER_DOC_TYPE_OPTIONS(t)}
                labelOverrides={{
                    addTitle: t('order.documents.add'),
                    editTitle: t('order.documents.edit'),
                    description: t('order.documents.description'),
                    nameLabel: t('project.documents.form.name') || 'Name',
                    typeLabel: t('project.documents.form.type') || 'Type',
                    saveLabel: t('project.documents.save') || 'Save',
                    previewButtonLabel: t('order.documents.preview'),
                    removeButtonLabel: t('order.documents.remove'),
                    emptyStateLabel: t('order.documents.noUploadedFiles'),
                    uploadedFilesLabel: t('order.documents.uploadedFiles'),
                    dragDropText: t('order.documents.dragDropText'),
                    encryptingUploadingText: t('order.documents.encryptingUploading'),
                }}
            />

            <PDFPreviewModal isOpen={pdfOpen} url={pdfUrl} onClose={() => { setPdfOpen(false); setPdfUrl(''); }} title={pdfTitle} />
            <ImagePreviewOverlay isOpen={imgOpen} imageUrl={imgUrl} imageAlt={imgAlt} onClose={() => { setImgOpen(false); setImgUrl(''); }} />
            <OfficeFilePreviewModal isOpen={officeOpen} url={officeUrl} fileName={officeFileName} onClose={() => { setOfficeOpen(false); setOfficeUrl(''); }} title={officeFileName} />
            <TextFilePreviewModal isOpen={textOpen} url={textUrl} onClose={() => { setTextOpen(false); setTextUrl(''); }} title={textTitle} />

            {documentToDelete && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40" onClick={() => !deleting && setDocumentToDelete(null)}>
                    <div className="bg-white rounded-xl shadow-xl border border-gray-200 w-full max-w-md p-5" onClick={(e) => e.stopPropagation()}>
                        <h3 className="text-lg font-semibold text-gray-900 mb-2">{t('project.documents.deleteConfirmTitle') || 'Delete File'}</h3>
                        <p className="text-sm text-gray-600 mb-4">
                            {(t('project.documents.deleteConfirm') || 'Are you sure you want to delete "{name}"? This action cannot be undone.').replace('{name}', documentToDelete.name || '')}
                        </p>
                        <div className="flex justify-end gap-2">
                            <button
                                type="button"
                                onClick={() => !deleting && setDocumentToDelete(null)}
                                className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50"
                            >
                                {t('common.cancel') || 'Cancel'}
                            </button>
                            <button
                                type="button"
                                onClick={handleDeleteConfirm}
                                disabled={deleting}
                                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-50"
                            >
                                {deleting ? <Loader2 size={16} className="animate-spin" /> : null}
                                {t('common.confirm') || 'Confirm'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
};

OrderDocuments.displayName = 'OrderDocuments';

export default OrderDocuments;
