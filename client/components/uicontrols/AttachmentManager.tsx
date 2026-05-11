import React, { useState, useEffect, useRef, useImperativeHandle, useId } from 'react';
import { Loader2, Plus, FileText, File as FileIcon, Paperclip, X, Download, Eye } from 'lucide-react';
import { api } from '../../services/api';

interface AttachmentManagerLabels {
    title: string;
    uploading: string;
    addFile: string;
    supportPaste: string;
    newFile: string;
    noAttachments?: string;
    preview: string;
    download: string;
    remove: string;
}

interface AttachmentManagerProps {
    attachments: string[];
    onAttachmentsChange: (urls: string[]) => void;
    readOnly?: boolean;
    uploadFolder?: string;
    onUploadStateChange?: (isUploading: boolean) => void;
    labels: AttachmentManagerLabels;
    onPreview?: (file: { url: string; name: string; type: string }) => void;
    onUploadSuccess?: (results: { file: File, response: any }[]) => void;
    showAddButton?: boolean;
}

export interface AttachmentManagerHandle {
    openFilePicker: () => void;
}

const AttachmentManager = React.forwardRef<AttachmentManagerHandle, AttachmentManagerProps>(({
    attachments,
    onAttachmentsChange,
    readOnly = false,
    uploadFolder = 'attachments',
    onUploadStateChange,
    labels,
    onPreview,
    onUploadSuccess,
    showAddButton = true
}, ref) => {
    const [isUploading, setIsUploading] = useState(false);
    const [uploadingFiles, setUploadingFiles] = useState<File[]>([]);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const fileInputId = useId();

    useImperativeHandle(ref, () => ({
        openFilePicker: () => {
            if (!readOnly && !isUploading) {
                fileInputRef.current?.click();
            }
        }
    }), [readOnly, isUploading]);

    const handleUploadStateChange = (state: boolean) => {
        setIsUploading(state);
        onUploadStateChange?.(state);
    };

    const processFiles = async (files: File[]) => {
        if (files.length === 0) return;

        handleUploadStateChange(true);
        setUploadingFiles(prev => [...prev, ...files]);

        try {
            // Upload files to server/OSS
            const uploadPromises = files.map(file =>
                api.uploadFile(file, uploadFolder)
            );
            const results = await Promise.all(uploadPromises);

            if (onUploadSuccess) {
                onUploadSuccess(files.map((f, i) => ({ file: f, response: results[i] })));
            } else {
                // Store the proxy URL instead of the direct signed URL
                // Format: /api/oss/proxy?key=folder/filename&name=original.ext
                const uploadedUrls = results.map((res, idx) => `/api/oss/proxy?key=${encodeURIComponent(res.filePath)}&name=${encodeURIComponent(files[idx].name)}`);

                const newAttachments = [...(attachments || []), ...uploadedUrls];
                onAttachmentsChange(newAttachments);
            }

            // Cleanup queue
            setUploadingFiles(prev => prev.filter(f => !files.includes(f)));
        } catch (error) {
            console.error('Upload failed:', error);
            // Optionally show toast
        } finally {
            handleUploadStateChange(false);
            setUploadingFiles(prev => prev.filter(f => !files.includes(f)));
        }
    };

    const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = e.target.files;
        if (files && files.length > 0) {
            await processFiles(Array.from(files));
            e.target.value = '';
        }
    };

    // Listen for paste events
    useEffect(() => {
        const handlePaste = async (e: ClipboardEvent) => {
            if (readOnly) return;

            // Ignore if pasting into an input/textarea
            if ((e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'TEXTAREA') {
                return;
            }

            const items = e.clipboardData?.items;
            if (!items) return;

            const filesToUpload: File[] = [];
            for (let i = 0; i < items.length; i++) {
                if (items[i].kind === 'file') {
                    const file = items[i].getAsFile();
                    if (file) {
                        // Fix generic filenames from clipboard (e.g. image.png)
                        if (file.name === 'image.png') {
                            const timestamp = new Date().toISOString().replace(/[-:.]/g, '').slice(0, 14);
                            const newName = `Paste_${timestamp}_${i + 1}.png`;
                            filesToUpload.push(new File([file], newName, { type: file.type }));
                        } else {
                            filesToUpload.push(file);
                        }
                    }
                }
            }

            if (filesToUpload.length > 0) {
                e.preventDefault();
                await processFiles(filesToUpload);
            }
        };

        document.addEventListener('paste', handlePaste);
        return () => {
            document.removeEventListener('paste', handlePaste);
        };
    }, [readOnly, attachments]); // Dependencies for closure stability

    const removeAttachment = (indexToRemove: number) => {
        const newAttachments = (attachments || []).filter((_, index) => index !== indexToRemove);
        onAttachmentsChange(newAttachments);
    };

    /**
     * Trigger a real file download.
     *
     * For proxy URLs (/api/oss/proxy?key=...), append download=1 so the
     * server generates a signed URL with Content-Disposition: attachment.
     * OSS then forces the browser to download the file regardless of type,
     * avoiding the proxy.json issue caused by <a download> + cross-origin redirect.
     */
    const handleDownload = (url: string, fileName: string) => {
        let downloadUrl = url;
        if (url.includes('/api/oss/proxy')) {
            const sep = url.includes('?') ? '&' : '?';
            downloadUrl = `${url}${sep}download=1`;
        }
        const a = document.createElement('a');
        a.href = downloadUrl;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
    };

    return (
        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
            {!readOnly && (
                <input
                    id={fileInputId}
                    ref={fileInputRef}
                    type="file"
                    multiple
                    className="hidden"
                    onChange={handleFileUpload}
                />
            )}
            <div className="flex justify-between items-center mb-4">
                <h3 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
                    <Paperclip size={20} />
                    {labels.title} ({attachments?.length || 0})
                    {!readOnly && (
                        <span className="ml-2 text-xs font-normal text-blue-600 bg-blue-50 px-2 py-0.5 rounded-full border border-blue-100 hidden sm:inline-flex items-center gap-1">
                            {labels.supportPaste}
                        </span>
                    )}
                </h3>
                {!readOnly && showAddButton && (
                    isUploading ? (
                        <span className="text-gray-400 text-sm flex items-center gap-2">
                            <Loader2 size={16} className="animate-spin" /> {labels.uploading}
                        </span>
                    ) : (
                        <label htmlFor={fileInputId} className="cursor-pointer px-3 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium flex items-center gap-2">
                            <Plus size={16} /> {labels.addFile}
                        </label>
                    )
                )}
            </div>

            {((attachments && attachments.length > 0) || uploadingFiles.length > 0) ? (
                <div className="space-y-2">
                    {/* Uploading Files */}
                    {uploadingFiles.map((file, idx) => (
                        <div key={`upload-${idx}`} className="flex items-center gap-3 p-3 bg-gray-50 rounded-lg border border-gray-200 opacity-75">
                            <Loader2 size={20} className="animate-spin text-blue-500" />
                            <div className="flex-1 min-w-0">
                                <p className="text-sm font-medium text-gray-700 truncate">{file.name}</p>
                                <p className="text-xs text-gray-500">{labels.uploading}</p>
                            </div>
                        </div>
                    ))}

                    {/* Existing Attachments */}
                    {attachments?.map((url, idx) => {
                        // Handle both proxy URLs (key=...) and direct URLs
                        let fileName = `Attachment ${idx + 1}`;
                        let isPdf = false;

                        if (url.startsWith('blob:')) {
                            fileName = `${labels.newFile} ${idx + 1}`;
                            isPdf = url.includes('pdf');
                        } else if (url.includes('key=')) {
                            try {
                                const urlObj = new URL(url, window.location.origin);
                                const key = urlObj.searchParams.get('key');
                                const nameParam = urlObj.searchParams.get('name');

                                if (nameParam) {
                                    fileName = nameParam;
                                } else if (key) {
                                    fileName = key.split('/').pop() || fileName;
                                }

                                if (key && key.toLowerCase().endsWith('.pdf')) {
                                    isPdf = true;
                                } else if (fileName.toLowerCase().endsWith('.pdf')) {
                                    isPdf = true;
                                }
                            } catch (e) {
                                fileName = decodeURIComponent(url.split('/').pop() || fileName);
                            }
                        } else {
                            fileName = decodeURIComponent(url.split('/').pop() || fileName);
                            isPdf = url.toLowerCase().endsWith('.pdf');
                        }

                        const lowerName = fileName.toLowerCase();
                        const isVideo = /\.(mp4|webm|ogg|mov|avi|wmv|flv|mkv|m4v)$/.test(lowerName);
                        const fileType = isPdf ? 'application/pdf' : isVideo ? 'video/mp4' : (lowerName.match(/\.(gif|jpe?g|png|webp|bmp|svg)$/) ? 'image/jpeg' : 'application/octet-stream');

                        return (
                            <div key={idx} className="group flex items-center gap-3 p-3 bg-gray-50 rounded-lg border border-gray-200 hover:bg-gray-100 transition-colors">
                                {isPdf ? <FileText size={20} className="text-red-500" /> : isVideo ? <FileIcon size={20} className="text-purple-500" /> : <FileIcon size={20} className="text-gray-500" />}
                                <div className="flex-1 min-w-0">
                                    <p className="text-sm font-medium text-gray-900 truncate">
                                        {fileName}
                                    </p>
                                </div>

                                {/* Action Buttons - Visible on Hover */}
                                <div className="flex items-center gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                                    <button
                                        type="button"
                                        onClick={() => onPreview ? onPreview({ url, name: fileName, type: fileType }) : window.open(url, '_blank')}
                                        className="flex items-center gap-1 px-2 py-1 bg-blue-100 hover:bg-blue-200 text-blue-700 rounded text-xs font-medium transition-colors"
                                        title={labels.preview}
                                    >
                                        <Eye size={12} />
                                        <span>{labels.preview}</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleDownload(url, fileName)}
                                        className="flex items-center gap-1 px-2 py-1 bg-green-100 hover:bg-green-200 text-green-700 rounded text-xs font-medium transition-colors"
                                        title={labels.download}
                                    >
                                        <Download size={12} />
                                        <span>{labels.download}</span>
                                    </button>
                                    {!readOnly && (
                                        <button
                                            type="button"
                                            onClick={() => removeAttachment(idx)}
                                            className="flex items-center gap-1 px-2 py-1 bg-red-100 hover:bg-red-200 text-red-700 rounded text-xs font-medium transition-colors"
                                            title={labels.remove}
                                        >
                                            <X size={12} />
                                            <span>{labels.remove}</span>
                                        </button>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            ) : (
                <div className="text-center py-8 bg-gray-50 rounded-lg border border-dashed border-gray-300">
                    <Paperclip size={48} className="mx-auto text-gray-300 mb-3" />
                    <p className="text-gray-500 text-sm">{labels.noAttachments || 'No attachments'}</p>
                </div>
            )}
        </div>
    );
});

AttachmentManager.displayName = 'AttachmentManager';

export default AttachmentManager;
