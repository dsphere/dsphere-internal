import React, { useState } from 'react';
import { X, FileText, Maximize2, Minimize2 } from 'lucide-react';
import { createPortal } from 'react-dom';

interface PDFPreviewModalProps {
  isOpen: boolean;
  url: string;
  onClose: () => void;
  title?: string;
}

const PDFPreviewModal: React.FC<PDFPreviewModalProps> = ({ isOpen, url, onClose, title = 'Document Preview' }) => {
  const [isFullScreen, setIsFullScreen] = useState(false);

  if (!isOpen) return null;
  if (typeof document === 'undefined') return null;

  const handleClose = () => {
    setIsFullScreen(false);
    onClose();
  };

  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 backdrop-blur-sm animate-fade-in">
      <div
        className={`bg-white shadow-2xl flex flex-col transition-all duration-300 ease-in-out ${
          isFullScreen
            ? 'w-full h-full rounded-none'
            : 'w-full max-w-5xl h-[85vh] rounded-xl'
        }`}
      >
        <div className="flex items-center justify-between p-4 border-b border-gray-100 shrink-0">
          <h3 className="font-bold text-gray-800 flex items-center gap-2">
            <FileText size={20} className="text-blue-600" /> {title}
          </h3>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setIsFullScreen((f) => !f)}
              className="p-2 hover:bg-gray-100 rounded-full text-gray-500"
              title={isFullScreen ? 'Exit Full Screen' : 'Full Screen'}
            >
              {isFullScreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
            </button>
            <button onClick={handleClose} className="p-2 hover:bg-gray-100 rounded-full text-gray-500">
              <X size={20} />
            </button>
          </div>
        </div>
        <div className={`flex-1 bg-gray-100 relative ${isFullScreen ? 'p-2' : 'p-4'}`}>
          <iframe src={url} className="w-full h-full rounded-lg border border-gray-200" title="PDF Preview" />
        </div>
      </div>
    </div>,
    document.body
  );
};

export default PDFPreviewModal;