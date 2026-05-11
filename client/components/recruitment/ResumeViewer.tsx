import React from 'react';
import { X, Download, ZoomIn, ZoomOut } from 'lucide-react';

interface ResumeViewerProps {
    isOpen: boolean;
    onClose: () => void;
    resumeUrl: string;
    candidateName?: string;
}

const ResumeViewer: React.FC<ResumeViewerProps> = ({ isOpen, onClose, resumeUrl, candidateName }) => {
    if (!isOpen) return null;

    const handleDownload = () => {
        const link = document.createElement('a');
        link.href = resumeUrl;
        link.download = `${candidateName || 'resume'}_resume.pdf`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    return (
        <>
            {/* Backdrop */}
            <div
                className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 animate-fade-in"
                onClick={onClose}
            />

            {/* Modal */}
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none">
                <div
                    className="bg-white rounded-2xl shadow-2xl w-full max-w-6xl h-[90vh] flex flex-col pointer-events-auto animate-scale-in"
                    onClick={(e) => e.stopPropagation()}
                >
                    {/* Header */}
                    <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-gray-50 rounded-t-2xl">
                        <div>
                            <h2 className="text-xl font-bold text-gray-800">Resume Preview</h2>
                            {candidateName && (
                                <p className="text-sm text-gray-500 mt-0.5">{candidateName}</p>
                            )}
                        </div>
                        <div className="flex items-center gap-2">
                            <button
                                onClick={handleDownload}
                                className="p-2 hover:bg-gray-200 rounded-lg transition-colors text-gray-600 hover:text-gray-800"
                                title="Download Resume"
                            >
                                <Download size={20} />
                            </button>
                            <button
                                onClick={onClose}
                                className="p-2 hover:bg-gray-200 rounded-lg transition-colors text-gray-600 hover:text-gray-800"
                                title="Close"
                            >
                                <X size={20} />
                            </button>
                        </div>
                    </div>

                    {/* PDF Viewer */}
                    <div className="flex-1 overflow-hidden bg-gray-100 rounded-b-2xl">
                        <iframe
                            src={`${resumeUrl}#toolbar=1&navpanes=0&scrollbar=1`}
                            className="w-full h-full border-0"
                            title="Resume Preview"
                        />
                    </div>
                </div>
            </div>
        </>
    );
};

export default ResumeViewer;
