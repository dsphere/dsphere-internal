import React, { useEffect, useState, useRef } from 'react';
import { Upload, FileText, Download, Trash2, Eye, X, File, Image as ImageIcon, FileSpreadsheet, Loader2 } from 'lucide-react';
import { useLanguage } from '../../../../contexts/useLanguage';
import { api } from '../../../../services/api';
import { useDialog } from '../../../../hooks/useDialog';
import ConfirmDialog from '../../../uicontrols/ConfirmDialog';

interface RoadmapAttachmentsProps {
    roadmapId: string | null;
    attachments: any[];
    onAttachmentsChange: (attachments: any[]) => void;
    showUploadButton?: boolean;
    requestUploadSignal?: number;
}

const RoadmapAttachments: React.FC<RoadmapAttachmentsProps> = ({
    roadmapId,
    attachments,
    onAttachmentsChange,
    showUploadButton = true,
    requestUploadSignal = 0
}) => {
    const { t: rawT } = useLanguage();
    const t = (key: string) => {
        const value = rawT(key);
        if (value && value !== key) return value;
        const tail = key.split('.').pop() || key;
        return tail.replace(/([A-Z])/g, ' $1').replace(/[_-]/g, ' ').trim();
    };
    const { dialogConfig, showError, showSuccess, showDialog, closeDialog } = useDialog();
    const fileInputRef = useRef<HTMLInputElement>(null);
    const lastRequestUploadSignalRef = useRef(requestUploadSignal);
    const [uploading, setUploading] = useState(false);
    const [previewFile, setPreviewFile] = useState<any | null>(null);

    const handleFileSelect = () => {
        fileInputRef.current?.click();
    };

    useEffect(() => {
        if (!requestUploadSignal) {
            lastRequestUploadSignalRef.current = requestUploadSignal;
            return;
        }
        if (requestUploadSignal === lastRequestUploadSignalRef.current) return;
        lastRequestUploadSignalRef.current = requestUploadSignal;
        handleFileSelect();
    }, [requestUploadSignal]);

    const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = e.target.files;
        if (!files || files.length === 0) return;

        if (!roadmapId) {
            showError(t('roadmap.attachments.saveFirst'));
            return;
        }

        setUploading(true);
        try {
            const file = files[0];
            const formData = new FormData();
            formData.append('file', file);
            formData.append('roadmapId', roadmapId);

            const response = await api.uploadRoadmapAttachment(roadmapId, formData);
            onAttachmentsChange([...attachments, response]);
            showSuccess(t('common.uploadSuccess'));
        } catch (error) {
            console.error('Upload failed:', error);
            showError(t('common.uploadFailed'));
        } finally {
            setUploading(false);
            if (fileInputRef.current) {
                fileInputRef.current.value = '';
            }
        }
    };

    const handleDelete = (attachment: any) => {
        showDialog(
            t('roadmap.attachments.deleteTitle'),
            t('roadmap.attachments.deleteConfirm').replace('{fileName}', attachment.fileName || ''),
            'danger',
            () => confirmDelete(attachment),
            t('common.delete')
        );
    };

    const confirmDelete = async (attachment: any) => {
        try {
            await api.deleteRoadmapAttachment(attachment.id);
            onAttachmentsChange(attachments.filter(a => a.id !== attachment.id));
            closeDialog();
            showSuccess(t('roadmap.attachments.deleteSuccess'));
        } catch (error) {
            console.error('Delete failed:', error);
            closeDialog();
            showError(t('roadmap.attachments.deleteError'));
        }
    };

    const handleDownload = (attachment: any) => {
        if (attachment.filePath) {
            window.open(`/api/oss/proxy?key=${encodeURIComponent(attachment.filePath)}`, '_blank');
        }
    };

    const handlePreview = (attachment: any) => {
        setPreviewFile(attachment);
    };

    const getFileIcon = (fileType: string | null) => {
        switch (fileType) {
            case 'pdf': return <FileText size={20} className="text-red-500" />;
            case 'doc': return <FileText size={20} className="text-blue-500" />;
            case 'xls': return <FileSpreadsheet size={20} className="text-green-500" />;
            case 'img': return <ImageIcon size={20} className="text-purple-500" />;
            default: return <File size={20} className="text-gray-500" />;
        }
    };

    const formatFileSize = (bytes: number) => {
        if (bytes < 1024) return bytes + ' B';
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
        return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    };

    const canPreview = (fileType: string | null) => {
        return fileType === 'pdf' || fileType === 'img';
    };

    return (
        <>
            <div className="space-y-6 animate-fade-in">
                {showUploadButton && (
                    <div className="flex justify-end items-center">
                        <button
                            onClick={handleFileSelect}
                            disabled={!roadmapId || uploading}
                            className="flex items-center gap-2 px-3 py-1.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {uploading ? (
                                <>
                                    <Loader2 size={16} className="animate-spin" />
                                    {t('common.uploading')}
                                </>
                            ) : (
                                <>
                                    <Upload size={16} /> {t('roadmap.attachments.upload')}
                                </>
                            )}
                        </button>
                    </div>
                )}

                <input
                    ref={fileInputRef}
                    type="file"
                    onChange={handleFileChange}
                    className="hidden"
                    accept="*/*"
                />

                {!roadmapId && (
                    <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 text-sm text-blue-700">
                        <p className="font-medium">{t('roadmap.common.note')}</p>
                        <p>{t('roadmap.attachments.saveFirst')}</p>
                    </div>
                )}

                {attachments.length === 0 ? (
                    <div
                        onClick={roadmapId ? handleFileSelect : undefined}
                        className={`text-center py-12 bg-white rounded-lg border border-dashed border-gray-300 ${roadmapId ? 'group hover:border-blue-400 hover:bg-blue-50/50 transition-colors cursor-pointer' : 'opacity-50'}`}
                    >
                        <div className="p-4 rounded-full bg-blue-50 text-blue-500 inline-block mb-3 group-hover:scale-110 transition-transform">
                            <Upload size={24} />
                        </div>
                        <h4 className="font-medium text-gray-700 mb-1">{t('roadmap.attachments.dropzone')}</h4>
                        <p className="text-sm text-gray-500">{t('roadmap.attachments.supportedTypes')}</p>
                    </div>
                ) : (
                    <div className="space-y-2">
                        {attachments.map(attachment => (
                            <div
                                key={attachment.id}
                                className="group flex items-center gap-4 p-4 bg-white border border-gray-200 rounded-lg hover:shadow-md hover:border-blue-200 transition-all"
                            >
                                {/* Icon */}
                                <div className="flex-shrink-0">
                                    {getFileIcon(attachment.fileType)}
                                </div>

                                {/* Info */}
                                <div className="flex-1 min-w-0">
                                    <h4 className="font-medium text-gray-900 truncate">{attachment.fileName}</h4>
                                    <div className="flex items-center gap-3 text-xs text-gray-500 mt-1">
                                        <span>{formatFileSize(attachment.fileSize || 0)}</span>
                                        <span>•</span>
                                        <span>{new Date(attachment.createdAt).toLocaleDateString()}</span>
                                    </div>
                                </div>

                                {/* Actions */}
                                <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                    {canPreview(attachment.fileType) && (
                                        <button
                                            onClick={() => handlePreview(attachment)}
                                            className="flex items-center gap-1.5 px-3 py-1.5 text-sm text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                                        >
                                            <Eye size={16} />
                                            <span>{t('roadmap.attachments.preview')}</span>
                                        </button>
                                    )}
                                    <button
                                        onClick={() => handleDownload(attachment)}
                                        className="flex items-center gap-1.5 px-3 py-1.5 text-sm text-green-600 hover:bg-green-50 rounded-lg transition-colors"
                                    >
                                        <Download size={16} />
                                        <span>{t('roadmap.attachments.download')}</span>
                                    </button>
                                    <button
                                        onClick={() => handleDelete(attachment)}
                                        className="flex items-center gap-1.5 px-3 py-1.5 text-sm text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                    >
                                        <Trash2 size={16} />
                                        <span>{t('roadmap.common.delete')}</span>
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* Preview Modal */}
            {previewFile && (
                <>
                    {/* Backdrop */}
                    <div
                        className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[80]"
                        onClick={() => setPreviewFile(null)}
                    />

                    {/* Modal */}
                    <div className="fixed inset-0 z-[81] flex items-center justify-center p-4">
                        <div className="bg-white rounded-xl shadow-2xl max-w-6xl w-full max-h-[90vh] flex flex-col">
                            {/* Header */}
                            <div className="flex items-center justify-between p-4 border-b border-gray-200">
                                <div className="flex-1 min-w-0">
                                    <h3 className="text-lg font-bold text-gray-900 truncate">{previewFile.fileName}</h3>
                                    <p className="text-sm text-gray-500 mt-1">
                                        {formatFileSize(previewFile.fileSize || 0)}
                                    </p>
                                </div>
                                <button
                                    onClick={() => setPreviewFile(null)}
                                    className="ml-4 p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
                                >
                                    <X size={24} />
                                </button>
                            </div>

                            {/* Content */}
                            <div className="flex-1 overflow-auto bg-gray-50 p-4">
                                {previewFile.fileType === 'pdf' ? (
                                    <iframe
                                        src={`/api/oss/proxy?key=${encodeURIComponent(previewFile.filePath)}`}
                                        className="w-full h-full min-h-[600px] rounded-lg border border-gray-200"
                                        title={previewFile.fileName}
                                    />
                                ) : previewFile.fileType === 'img' ? (
                                    <div className="flex items-center justify-center h-full">
                                        <img
                                            src={`/api/oss/proxy?key=${encodeURIComponent(previewFile.filePath)}`}
                                            alt={previewFile.fileName}
                                            className="max-w-full max-h-full object-contain rounded-lg shadow-lg"
                                        />
                                    </div>
                                ) : (
                                    <div className="flex flex-col items-center justify-center h-full text-gray-500 py-16">
                                        <FileText size={64} className="mb-4 opacity-50" />
                                        <p className="text-lg font-medium mb-2">{t('roadmap.attachments.previewUnavailable')}</p>
                                        <p className="text-sm mb-4">{t('roadmap.attachments.previewUnsupported')}</p>
                                        <button
                                            onClick={() => handleDownload(previewFile)}
                                            className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                                        >
                                            <Download size={16} />
                                            {t('roadmap.attachments.downloadFile')}
                                        </button>
                                    </div>
                                )}
                            </div>

                            {/* Footer */}
                            <div className="p-4 border-t border-gray-200 bg-gray-50 flex justify-end">
                                <button
                                    onClick={() => handleDownload(previewFile)}
                                    className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                                >
                                    <Download size={16} />
                                    {t('roadmap.attachments.download')}
                                </button>
                            </div>
                        </div>
                    </div>
                </>
            )}

            {/* Confirm Dialog */}
            <ConfirmDialog {...dialogConfig} onCancel={closeDialog} />
        </>
    );
};

export default RoadmapAttachments;
