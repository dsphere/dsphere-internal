import React from 'react';
import { createPortal } from 'react-dom';
import { FileIcon, FileText, X } from 'lucide-react';
import { getOssProxyUrl } from '../../utils/previewEncryptedFile';

export interface PrivateOssPreviewFile {
    name: string;
    type?: string;
    signedUrl?: string;
    previewUrl?: string;
    preview_url?: string;
    fileUrl?: string;
    file_url?: string;
    url?: string;
    ossUrl?: string;
    oss_url?: string;
    filePath?: string;
    file_path?: string;
    path?: string;
}

export const resolvePrivateOssPreviewUrl = (file: any, userId?: string): string => {
    const candidates = [
        file?.signedUrl,
        file?.previewUrl,
        file?.preview_url,
        file?.fileUrl,
        file?.file_url,
        file?.url,
        file?.ossUrl,
        file?.oss_url,
        file?.filePath,
        file?.file_path,
        file?.path
    ].filter((v) => typeof v === 'string' && v.trim().length > 0) as string[];

    const first = candidates[0] || '';
    if (!first) return '';

    if (userId && first.startsWith('/api/') && first.includes('/preview') && !first.includes('auth_user_id=')) {
        const joinChar = first.includes('?') ? '&' : '?';
        return `${first}${joinChar}auth_user_id=${userId}`;
    }

    return getOssProxyUrl(first);
};

interface PrivateOssFilePreviewProps {
    file: { url: string; name: string; type?: string } | null;
    onClose: () => void;
}

const PrivateOssFilePreview: React.FC<PrivateOssFilePreviewProps> = ({ file, onClose }) => {
    if (!file || typeof document === 'undefined') return null;
    const isPdf = String(file.type || '').toLowerCase().includes('pdf') || String(file.name || '').toLowerCase().endsWith('.pdf');

    return createPortal(
        <>
            <div
                className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[60]"
                onClick={onClose}
            />
            <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
                <div className="bg-white rounded-xl shadow-2xl w-full max-w-6xl h-[90vh] flex flex-col">
                    <div className="px-6 py-4 border-b border-gray-200 flex justify-between items-center bg-gray-50 rounded-t-xl">
                        <h3 className="text-lg font-semibold text-gray-800 truncate flex items-center gap-2">
                            {isPdf ? <FileText size={20} className="text-red-600" /> : <FileIcon size={20} className="text-blue-600" />}
                            {file.name}
                        </h3>
                        <button
                            onClick={onClose}
                            className="p-2 rounded-full hover:bg-gray-200 text-gray-500 hover:text-gray-700 transition-colors"
                        >
                            <X size={20} />
                        </button>
                    </div>
                    <div className="flex-1 overflow-hidden bg-gray-100 rounded-b-xl">
                        {isPdf ? (
                            <iframe
                                src={file.url}
                                className="w-full h-full border-0"
                                title={file.name}
                            />
                        ) : (
                            <div className="w-full h-full flex items-center justify-center p-4">
                                <img
                                    src={file.url}
                                    alt={file.name}
                                    className="max-w-full max-h-full object-contain"
                                />
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </>,
        document.body
    );
};

export default PrivateOssFilePreview;
