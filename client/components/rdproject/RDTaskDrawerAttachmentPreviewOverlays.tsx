import React from 'react';
import { FileText, X } from 'lucide-react';

export interface RDTaskDrawerPreviewFile {
    url: string;
    name: string;
    type: string;
}

interface RDTaskDrawerAttachmentPreviewOverlaysProps {
    previewFile: RDTaskDrawerPreviewFile | null;
    onClose: () => void;
    videoNotSupportedLabel: string;
}

const RDTaskDrawerAttachmentPreviewOverlays: React.FC<RDTaskDrawerAttachmentPreviewOverlaysProps> = ({
    previewFile,
    onClose,
    videoNotSupportedLabel
}) => (
    <>
        {previewFile?.type?.includes('pdf') && (
            <>
                <div
                    className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[60]"
                    onClick={onClose}
                />
                <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
                    <div className="bg-white rounded-xl shadow-2xl w-full max-w-6xl h-[90vh] flex flex-col">
                        <div className="px-6 py-4 border-b border-gray-200 flex justify-between items-center bg-gray-50 rounded-t-xl">
                            <h3 className="text-lg font-semibold text-gray-800 truncate flex items-center gap-2">
                                <FileText size={20} className="text-red-600" />
                                {previewFile.name}
                            </h3>
                            <button
                                type="button"
                                onClick={onClose}
                                className="p-2 rounded-full hover:bg-gray-200 text-gray-500 hover:text-gray-700 transition-colors"
                            >
                                <X size={20} />
                            </button>
                        </div>
                        <div className="flex-1 overflow-hidden bg-gray-100 rounded-b-xl">
                            <iframe
                                src={previewFile.url}
                                className="w-full h-full border-0"
                                title={previewFile.name}
                            />
                        </div>
                    </div>
                </div>
            </>
        )}
        {previewFile?.type?.includes('video') && (
            <>
                <div
                    className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[60]"
                    onClick={onClose}
                />
                <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
                    <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl flex flex-col">
                        <div className="px-6 py-4 border-b border-gray-200 flex justify-between items-center bg-gray-50 rounded-t-xl">
                            <h3 className="text-lg font-semibold text-gray-800 truncate flex items-center gap-2">
                                {previewFile.name}
                            </h3>
                            <button
                                type="button"
                                onClick={onClose}
                                className="p-2 rounded-full hover:bg-gray-200 text-gray-500 hover:text-gray-700 transition-colors"
                            >
                                <X size={20} />
                            </button>
                        </div>
                        <div className="p-4 bg-gray-900 rounded-b-xl">
                            <video
                                src={previewFile.url}
                                controls
                                className="w-full max-h-[70vh] rounded-lg"
                                title={previewFile.name}
                            >
                                {videoNotSupportedLabel}
                            </video>
                        </div>
                    </div>
                </div>
            </>
        )}
    </>
);

export default RDTaskDrawerAttachmentPreviewOverlays;
