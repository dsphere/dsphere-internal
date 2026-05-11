import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { TicketAttachment } from '../../types';
import { Upload, File, X, Download, Eye, Loader2, FileText, Image as ImageIcon, Plus } from 'lucide-react';
import { api } from '../../services/api';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import StorageQuotaConfirmDialog from '../uicontrols/StorageQuotaConfirmDialog';
import { useLanguage } from '../../contexts/useLanguage';
import { useDialog } from '../../hooks/useDialog';
import { useStorageQuotaUpload } from '../../hooks/useStorageQuotaUpload';

interface AttachmentUploaderProps {
    ticketId?: string;
    attachments: TicketAttachment[];
    onAttachmentsChange: (attachments: TicketAttachment[]) => void;
    readOnly?: boolean;
}

const AttachmentUploader: React.FC<AttachmentUploaderProps> = ({
    ticketId,
    attachments,
    onAttachmentsChange,
    readOnly = false
}) => {
    const { t } = useLanguage();
    const { dialogConfig, showError, closeDialog } = useDialog();
    const {
        quotaDialogOpen,
        closeQuotaDialog,
        preflightFiles,
        handleUploadErrorBody,
    } = useStorageQuotaUpload();
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [uploading, setUploading] = useState(false);
    const [previewFile, setPreviewFile] = useState<TicketAttachment | null>(null);

    // Delete confirmation state
    const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
    const [itemToDelete, setItemToDelete] = useState<TicketAttachment | null>(null);

    // Safe decode helper that handles mixed encoding states
    const safeDecodeFileName = (name: string): string => {
        if (!name) return '';
        try {
            // Try decoding once
            let decoded = decodeURIComponent(name);
            // If it still looks encoded (contains % followed by hex), try decoding again (handle double encoding)
            if (decoded.includes('%') && /%[0-9A-F]{2}/i.test(decoded)) {
                try {
                    decoded = decodeURIComponent(decoded);
                } catch (e) {
                    // Ignore second level error
                }
            }
            return decoded;
        } catch (e) {
            // If direct decoding fails (e.g. malformed URI), return original
            return name;
        }
    };

    const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = e.target.files;
        if (!files || files.length === 0) return;

        // Check file size (10MB limit)
        const MAX_SIZE = 10 * 1024 * 1024;
        const validFiles: File[] = [];
        const invalidFiles: File[] = [];

        Array.from(files).forEach(file => {
            if (file.size > MAX_SIZE) {
                invalidFiles.push(file);
            } else {
                validFiles.push(file);
            }
        });

        if (invalidFiles.length > 0) {
            const names = invalidFiles.map(f => f.name).join(', ');
            showError(`${t('common.error.fileSizeExceeded') || 'File size exceeds 10MB limit'}: ${names}`);

            if (validFiles.length === 0) {
                if (fileInputRef.current) fileInputRef.current.value = '';
                return;
            }
        }

        setUploading(true);
        try {
            const allowed = await preflightFiles(validFiles);
            if (!allowed) return;

            const newAttachments: TicketAttachment[] = [];

            for (let i = 0; i < validFiles.length; i++) {
                const file = validFiles[i];
                const formData = new FormData();
                formData.append('file', file);
                if (ticketId) {
                    formData.append('ticketId', ticketId);
                }

                // Upload file
                const response = await fetch('/api/upload', {
                    method: 'POST',
                    body: formData,
                    credentials: 'include'
                });

                const rawText = await response.text();
                let data: { id?: string; filePath?: string } = {};
                try {
                    data = rawText ? (JSON.parse(rawText) as typeof data) : {};
                } catch {
                    data = {};
                }

                if (!response.ok) {
                    if (handleUploadErrorBody(data)) return;
                    throw new Error('Upload failed');
                }

                newAttachments.push({
                    id: data.id || `temp-${Date.now()}-${i}`,
                    ticketId: ticketId || '',
                    fileName: file.name,
                    filePath: data.filePath,
                    fileSize: file.size,
                    fileType: file.type,
                    createdAt: new Date().toISOString()
                });
            }

            onAttachmentsChange([...attachments, ...newAttachments]);
        } catch (error) {
            console.error('Upload error:', error);
            showError(t('ticket.error.uploadFiles'));
        } finally {
            setUploading(false);
            if (fileInputRef.current) {
                fileInputRef.current.value = '';
            }
        }
    };

    const handleRemoveClick = (e: React.MouseEvent, attachment: TicketAttachment) => {
        e.stopPropagation();
        setItemToDelete(attachment);
        setDeleteConfirmOpen(true);
    };

    const handleConfirmDelete = async () => {
        if (!itemToDelete) return;

        const attachment = itemToDelete;
        const idStr = String(attachment.id);

        // Optimistically remove from UI
        onAttachmentsChange(attachments.filter(a => String(a.id) !== idStr));
        setDeleteConfirmOpen(false);
        setItemToDelete(null);

        try {
            if (idStr && !idStr.startsWith('temp-')) {
                console.log('[AttachmentUploader] Deleting from API:', idStr);
                await api.deleteTicketAttachment(idStr);
            }
        } catch (error) {
            console.error('Error removing attachment:', error);
            // We could revert the UI change here if needed, but for now just logging
            showError(t('ticket.error.removeAttachment'));
        }
    };

    const handleDownload = (e: React.MouseEvent, attachment: TicketAttachment) => {
        e.stopPropagation();
        window.open(`/api/oss/proxy?key=${encodeURIComponent(attachment.filePath)}`, '_blank');
    };

    const handlePreview = (e: React.MouseEvent, attachment: TicketAttachment) => {
        e.stopPropagation();

        const isPDF = attachment.fileType === 'application/pdf' || attachment.fileName.toLowerCase().endsWith('.pdf');
        const isText = attachment.fileType === 'text/plain' || attachment.fileName.toLowerCase().endsWith('.txt');

        if (isPDF || isText) {
            setPreviewFile(attachment);
        } else {
            handleDownload(e, attachment);
        }
    };

    const formatFileSize = (bytes: number): string => {
        if (bytes < 1024) return bytes + ' B';
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
        return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    };

    const getFileIcon = (fileType: string) => {
        if (fileType.startsWith('image/')) return <ImageIcon size={20} className="text-blue-500" />;
        if (fileType === 'application/pdf') return <FileText size={20} className="text-red-500" />;
        return <File size={20} className="text-gray-500" />;
    };

    return (
        <div className="space-y-3">
            {/* Upload Button */}
            {!readOnly && (
                <div className="flex justify-end">
                    {uploading ? (
                        <span className="text-gray-400 text-sm flex items-center gap-2">
                            <Loader2 size={16} className="animate-spin" /> {t('ticket.attachment.uploading')}
                        </span>
                    ) : (
                        <label className="cursor-pointer px-3 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium flex items-center gap-2 inline-flex">
                            <Plus size={16} /> {t('rdtask.drawer.addFile')}
                            <input
                                ref={fileInputRef}
                                type="file"
                                multiple
                                onChange={handleFileSelect}
                                className="hidden"
                                disabled={uploading}
                            />
                        </label>
                    )}
                </div>
            )}

            {/* Attachments List */}
            {attachments.length > 0 && (
                <div className="space-y-2">
                    <p className="text-sm font-medium text-gray-700">
                        {t('ticket.attachment.attachments')} ({attachments.length})
                    </p>
                    <div className="space-y-2">
                        {attachments.map((attachment) => (
                            <div
                                key={attachment.id}
                                className="relative group flex items-center gap-3 p-3 bg-gray-50 rounded-lg border border-gray-200 hover:bg-gray-100 transition-colors overflow-hidden"
                            >
                                {getFileIcon(attachment.fileType)}
                                <div className="flex-1 min-w-0">
                                    <p className="text-sm font-medium text-gray-900 truncate">
                                        {safeDecodeFileName(attachment.fileName)}
                                    </p>
                                    <p className="text-xs text-gray-500">
                                        {formatFileSize(attachment.fileSize)}
                                        {attachment.uploaderName && ` • ${attachment.uploaderName}`}
                                    </p>
                                </div>

                                {/* Overlay Action Buttons - Shown on Hover */}
                                <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                                    <button
                                        type="button"
                                        onClick={(e) => handlePreview(e, attachment)}
                                        className="flex items-center gap-1.5 px-2.5 py-1.5 bg-white/95 hover:bg-white rounded-md transition-all transform hover:scale-105 shadow-md"
                                        title={t('ticket.attachment.preview')}
                                    >
                                        <Eye size={14} className="text-blue-600" />
                                        <span className="text-xs font-medium text-gray-700">{t('ticket.attachment.preview')}</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={(e) => handleDownload(e, attachment)}
                                        className="flex items-center gap-1.5 px-2.5 py-1.5 bg-white/95 hover:bg-white rounded-md transition-all transform hover:scale-105 shadow-md"
                                        title={t('ticket.attachment.download')}
                                    >
                                        <Download size={14} className="text-green-600" />
                                        <span className="text-xs font-medium text-gray-700">{t('ticket.attachment.download')}</span>
                                    </button>
                                    {!readOnly && (
                                        <button
                                            type="button"
                                            onClick={(e) => handleRemoveClick(e, attachment)}
                                            className="flex items-center gap-1.5 px-2.5 py-1.5 bg-white/95 hover:bg-white rounded-md transition-all transform hover:scale-105 shadow-md"
                                            title={t('ticket.attachment.remove')}
                                        >
                                            <X size={14} className="text-red-600" />
                                            <span className="text-xs font-medium text-gray-700">{t('ticket.attachment.remove')}</span>
                                        </button>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* Preview Modal */}
            {previewFile && createPortal(
                <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 animate-fade-in">
                    <div
                        className="fixed inset-0 bg-black/75 transition-opacity"
                        onClick={() => setPreviewFile(null)}
                    />
                    <div className="bg-white rounded-xl w-full max-w-7xl h-[90vh] flex flex-col shadow-2xl z-10 animate-scale-in relative">
                        <div className="flex flex-shrink-0 border-b border-gray-200 px-6 py-4 items-center justify-between bg-white rounded-t-xl">
                            <h3 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
                                {getFileIcon(previewFile.fileType)}
                                {safeDecodeFileName(previewFile.fileName)}
                            </h3>
                            <button
                                type="button"
                                onClick={() => setPreviewFile(null)}
                                className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
                            >
                                <X size={24} />
                            </button>
                        </div>
                        <div className="flex-1 w-full bg-gray-50 overflow-hidden relative">
                            <iframe
                                src={`/api/oss/proxy?key=${encodeURIComponent(previewFile.filePath)}`}
                                className="w-full h-full bg-white border-none block"
                                title={safeDecodeFileName(previewFile.fileName)}
                            />
                        </div>
                    </div>
                </div>,
                document.body
            )}
            {/* Delete Confirmation Dialog */}
            <ConfirmDialog
                isOpen={deleteConfirmOpen}
                title={t('dialog.confirmDelete.title')}
                message={t('dialog.confirmDelete.message')}
                onConfirm={handleConfirmDelete}
                onCancel={() => {
                    setDeleteConfirmOpen(false);
                    setItemToDelete(null);
                }}
                variant="danger"
                confirmText={t('common.delete')}
                cancelText={t('common.cancel')}
            />

            {/* Error Dialog */}
            <ConfirmDialog {...dialogConfig} onCancel={closeDialog} />

            <StorageQuotaConfirmDialog isOpen={quotaDialogOpen} onClose={closeQuotaDialog} />
        </div>
    );
};

export default AttachmentUploader;
