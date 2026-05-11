import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, FileText, Loader2, Maximize2, Minimize2, X } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

interface MarkdownPreviewModalProps {
  isOpen: boolean;
  url: string;
  onClose: () => void;
  title?: string;
}

const MarkdownPreviewModal: React.FC<MarkdownPreviewModalProps> = ({
  isOpen,
  url,
  onClose,
  title = 'Markdown Preview'
}) => {
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [content, setContent] = useState('');
  const [error, setError] = useState('');
  const [downloading, setDownloading] = useState(false);

  const resolveDownloadName = (response: Response) => {
    const cd = String(response.headers.get('content-disposition') || '');
    const filenameMatch = cd.match(/filename\*?=(?:UTF-8''|")?([^\";]+)/i);
    if (filenameMatch?.[1]) {
      return decodeURIComponent(filenameMatch[1].replace(/"/g, '').trim());
    }
    try {
      const parsed = new URL(url, window.location.origin);
      const key = decodeURIComponent(parsed.searchParams.get('key') || '');
      const fromKey = key.split('/').filter(Boolean).pop();
      if (fromKey) return fromKey;
      const fromPath = decodeURIComponent(parsed.pathname).split('/').filter(Boolean).pop();
      if (fromPath) return fromPath;
    } catch {
      // Fallback below.
    }
    return `${String(title || 'markdown-preview').trim().replace(/\s+/g, '-').toLowerCase() || 'markdown-preview'}.md`;
  };

  const handleDownload = async () => {
    if (!url || downloading) return;
    setDownloading(true);
    try {
      const response = await fetch(url, { credentials: 'include' });
      if (!response.ok) {
        throw new Error(`Failed to download markdown (${response.status})`);
      }
      const blob = await response.blob();
      const downloadUrl = URL.createObjectURL(blob);
      const fileName = resolveDownloadName(response);
      const anchor = document.createElement('a');
      anchor.href = downloadUrl;
      anchor.download = fileName.toLowerCase().endsWith('.md') ? fileName : `${fileName}.md`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(downloadUrl);
    } catch (err) {
      setError(String(err?.message || 'Failed to download markdown file'));
    } finally {
      setDownloading(false);
    }
  };

  useEffect(() => {
    if (!isOpen || !url) return;
    let disposed = false;
    setLoading(true);
    setError('');
    setContent('');
    void fetch(url, { credentials: 'include' })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`Failed to load markdown (${response.status})`);
        }
        return await response.text();
      })
      .then((text) => {
        if (disposed) return;
        setContent(String(text || ''));
      })
      .catch((err) => {
        if (disposed) return;
        setError(String(err?.message || 'Failed to load markdown file'));
      })
      .finally(() => {
        if (disposed) return;
        setLoading(false);
      });
    return () => {
      disposed = true;
    };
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
          <h3 className="font-bold text-gray-800 flex items-center gap-2 min-w-0">
            <FileText size={20} className="text-blue-600 shrink-0" />
            <span className="truncate">{title}</span>
          </h3>
          <div className="flex items-center gap-1">
            <button
              onClick={() => void handleDownload()}
              className="p-2 hover:bg-gray-100 rounded-full text-gray-500 disabled:opacity-50 disabled:cursor-not-allowed"
              title="Download Markdown"
              disabled={loading || !!error || !content || downloading}
            >
              {downloading ? <Loader2 size={18} className="animate-spin" /> : <Download size={18} />}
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
        <div className={`flex-1 min-h-0 bg-gray-100 relative ${isFullScreen ? 'p-2' : 'p-4'}`}>
          <div className="w-full h-full min-h-0 rounded-lg border border-gray-200 bg-white overflow-hidden">
            {loading ? (
              <div className="w-full h-full flex items-center justify-center text-gray-500 text-sm">
                <Loader2 size={16} className="animate-spin mr-2" />
                Loading markdown...
              </div>
            ) : error ? (
              <div className="w-full h-full p-4 text-sm text-red-600">
                {error}
              </div>
            ) : (
              <div className="h-full overflow-y-auto p-5">
                <article className="text-sm text-gray-800 leading-7 [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:text-gray-900 [&_h1]:mb-3 [&_h1]:mt-6 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-gray-900 [&_h2]:mb-2 [&_h2]:mt-5 [&_h3]:text-lg [&_h3]:font-semibold [&_h3]:text-gray-900 [&_h3]:mb-2 [&_h3]:mt-4 [&_p]:my-2 [&_ul]:list-disc [&_ul]:my-2 [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:my-2 [&_ol]:pl-6 [&_li]:my-1 [&_a]:text-blue-600 [&_a]:underline [&_a:hover]:text-blue-700 [&_blockquote]:border-l-4 [&_blockquote]:border-gray-300 [&_blockquote]:pl-3 [&_blockquote]:text-gray-600 [&_hr]:my-5 [&_hr]:border-gray-200 [&_table]:w-full [&_table]:border-collapse [&_table]:text-left [&_th]:border [&_th]:border-gray-200 [&_th]:bg-gray-50 [&_th]:px-3 [&_th]:py-2 [&_th]:font-semibold [&_td]:border [&_td]:border-gray-200 [&_td]:px-3 [&_td]:py-2 [&_code]:rounded [&_code]:bg-gray-100 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[13px] [&_pre]:my-3 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:border [&_pre]:border-gray-200 [&_pre]:bg-gray-950 [&_pre]:p-3 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_pre_code]:text-gray-100">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>
                    {content}
                  </ReactMarkdown>
                </article>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default MarkdownPreviewModal;
