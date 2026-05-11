import React, { useState, useEffect, useMemo } from 'react';
import { X, FileText, ExternalLink, AlertTriangle, Loader2, Maximize2, Minimize2, Download } from 'lucide-react';
import { createPortal } from 'react-dom';

interface OfficeFilePreviewModalProps {
  isOpen: boolean;
  url: string;
  fileName?: string;
  onClose: () => void;
  title?: string;
}

const SUPPORTED_EXTENSIONS = ['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx'];

const getExtension = (value: string): string => {
  const raw = String(value || '').split('?')[0].split('#')[0];
  const parts = raw.split('.');
  return (parts.length > 1 ? parts[parts.length - 1] : '').toLowerCase();
};

const isHttpUrl = (value: string): boolean => /^https?:\/\//i.test(String(value || '').trim());

const buildOfficeViewerUrl = (publicUrl: string): string => {
  if (!publicUrl) return '';
  return `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(publicUrl)}`;
};

/**
 * Resolve a proxy URL (e.g. /api/oss/proxy?key=...) into a public signed URL
 * that external services like Office Online Viewer can reach.
 * Strips `stream` param (the server only returns signed URLs when not streaming).
 */
const resolvePublicUrl = async (rawUrl: string): Promise<string> => {
  if (isHttpUrl(rawUrl)) return rawUrl;

  const proxyBase = rawUrl.split('?')[0];
  if (!proxyBase.startsWith('/api/oss/proxy')) return rawUrl;

  const u = new URL(rawUrl, window.location.origin);
  u.searchParams.delete('stream');
  u.searchParams.set('json', '1');
  const jsonUrl = `${u.pathname}${u.search}`;

  const res = await fetch(jsonUrl);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  if (data?.url) return data.url;
  throw new Error('No signed URL returned');
};

const OfficeFilePreviewModal: React.FC<OfficeFilePreviewModalProps> = ({
  isOpen,
  url,
  fileName,
  onClose,
  title = 'Office Document Preview'
}) => {
  const extension = useMemo(() => getExtension(fileName || url), [fileName, url]);
  const canPreviewByType = SUPPORTED_EXTENSIONS.includes(extension);
  const hasUrl = String(url || '').trim().length > 0;

  const [resolvedUrl, setResolvedUrl] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);
  const [resolveError, setResolveError] = useState<string | null>(null);
  const [isFullScreen, setIsFullScreen] = useState(false);

  useEffect(() => {
    if (!isOpen || !hasUrl || !canPreviewByType) {
      setResolvedUrl(null);
      setResolveError(null);
      return;
    }

    let cancelled = false;
    const resolve = async () => {
      setResolving(true);
      setResolveError(null);
      setResolvedUrl(null);
      try {
        const pub = await resolvePublicUrl(url);
        if (!cancelled) setResolvedUrl(pub);
      } catch (err: any) {
        if (!cancelled) setResolveError(err?.message || 'Failed to resolve file URL');
      } finally {
        if (!cancelled) setResolving(false);
      }
    };
    void resolve();
    return () => { cancelled = true; };
  }, [isOpen, url, hasUrl, canPreviewByType]);

  if (!isOpen) return null;
  if (typeof document === 'undefined') return null;

  const handleClose = () => {
    setIsFullScreen(false);
    onClose();
  };

  const officeViewerUrl = resolvedUrl ? buildOfficeViewerUrl(resolvedUrl) : '';

  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 backdrop-blur-sm animate-fade-in">
      <div
        className={`bg-white shadow-2xl flex flex-col transition-all duration-300 ease-in-out ${
          isFullScreen
            ? 'w-full h-full rounded-none'
            : 'w-full max-w-6xl h-[88vh] rounded-xl'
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

        <div className={`flex-1 bg-gray-100 ${isFullScreen ? 'p-2' : 'p-4'}`}>
          {!hasUrl ? (
            <div className="h-full rounded-lg border border-dashed border-gray-300 bg-white flex items-center justify-center text-sm text-gray-500">
              No file selected.
            </div>
          ) : !canPreviewByType ? (
            <div className="h-full rounded-lg border border-yellow-200 bg-yellow-50 p-6 text-sm text-yellow-900 space-y-3">
              <div className="flex items-center gap-2 font-medium">
                <AlertTriangle size={16} />
                Unsupported file type for office preview.
              </div>
              <div>Supported types: .doc, .docx, .xls, .xlsx, .ppt, .pptx</div>
              <button
                type="button"
                onClick={() => window.open(url, '_blank')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100"
              >
                <ExternalLink size={14} />
                Open File
              </button>
            </div>
          ) : resolving ? (
            <div className="h-full rounded-lg border border-gray-200 bg-white flex items-center justify-center">
              <Loader2 size={28} className="animate-spin text-gray-400" />
            </div>
          ) : resolveError ? (
            <div className="h-full rounded-lg border border-red-200 bg-red-50 p-6 text-sm text-red-800 space-y-3">
              <div className="flex items-center gap-2 font-medium">
                <AlertTriangle size={16} />
                Failed to prepare file for preview
              </div>
              <p className="text-red-600">{resolveError}</p>
              <button
                type="button"
                onClick={() => window.open(url, '_blank')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100"
              >
                <ExternalLink size={14} />
                Download File Instead
              </button>
            </div>
          ) : officeViewerUrl ? (
            <div className="h-full rounded-lg overflow-hidden border border-gray-200 bg-white">
              <iframe
                src={officeViewerUrl}
                className="w-full h-full"
                title="Office File Preview"
              />
            </div>
          ) : null}
        </div>
      </div>
    </div>,
    document.body
  );
};

export default OfficeFilePreviewModal;
