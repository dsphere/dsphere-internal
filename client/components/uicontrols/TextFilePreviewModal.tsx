import React, { useState, useEffect } from 'react';
import { X, FileText, Download, Loader2, AlertTriangle, Maximize2, Minimize2 } from 'lucide-react';
import { createPortal } from 'react-dom';

interface TextFilePreviewModalProps {
  isOpen: boolean;
  url: string;
  onClose: () => void;
  title?: string;
}

const TextFilePreviewModal: React.FC<TextFilePreviewModalProps> = ({
  isOpen,
  url,
  onClose,
  title = 'Text File Preview',
}) => {
  const [content, setContent] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isFullScreen, setIsFullScreen] = useState(false);

  useEffect(() => {
    if (!isOpen || !url) {
      setContent(null);
      setError(null);
      return;
    }

    let cancelled = false;
    const fetchContent = async () => {
      setLoading(true);
      setError(null);
      setContent(null);
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const text = await res.text();
        if (!cancelled) setContent(text);
      } catch (err: any) {
        if (!cancelled) setError(err?.message || 'Failed to load file');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void fetchContent();
    return () => { cancelled = true; };
  }, [isOpen, url]);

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
              onClick={() => window.open(url, '_blank')}
              className="p-2 hover:bg-gray-100 rounded-full text-gray-500"
              title="Download"
            >
              <Download size={18} />
            </button>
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

        <div className={`flex-1 bg-gray-100 overflow-hidden ${isFullScreen ? 'p-2' : 'p-4'}`}>
          {loading && (
            <div className="h-full rounded-lg border border-gray-200 bg-white flex items-center justify-center">
              <Loader2 size={28} className="animate-spin text-gray-400" />
            </div>
          )}
          {error && (
            <div className="h-full rounded-lg border border-red-200 bg-red-50 p-6 text-sm text-red-800 space-y-3">
              <div className="flex items-center gap-2 font-medium">
                <AlertTriangle size={16} />
                Failed to load file content
              </div>
              <p className="text-red-600">{error}</p>
            </div>
          )}
          {content !== null && !loading && (
            <pre className="h-full overflow-auto rounded-lg border border-gray-200 bg-white p-5 text-sm leading-relaxed text-gray-800 font-mono whitespace-pre-wrap break-words">
              {content}
            </pre>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};

export default TextFilePreviewModal;
