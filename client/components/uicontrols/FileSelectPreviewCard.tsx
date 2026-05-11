import React, { useEffect, useRef, useState } from 'react';
import { Eye, Paperclip, Plus } from 'lucide-react';
import PDFPreviewModal from './PDFPreviewModal';
import OfficeFilePreviewModal from './OfficeFilePreviewModal';

export interface FileSelectPreviewItem {
  id: string;
  name: string;
  onPreview?: () => void;
  previewUrl?: string;
  hint?: string;
}

interface FileSelectPreviewCardProps {
  title: string;
  description?: string;
  selectedFiles: File[];
  persistedFiles?: FileSelectPreviewItem[];
  accept?: string;
  multiple?: boolean;
  disabled?: boolean;
  selectButtonLabel?: string;
  previewButtonLabel?: string;
  selectedHintLabel?: string;
  emptyStateLabel?: string;
  onSelectFiles: (files: File[]) => void;
  onSelectButtonClick?: () => void;
}

const FileSelectPreviewCard: React.FC<FileSelectPreviewCardProps> = ({
  title,
  description,
  selectedFiles,
  persistedFiles = [],
  accept = '.pdf,.doc,.docx,.txt',
  multiple = false,
  disabled = false,
  selectButtonLabel = 'Select File',
  previewButtonLabel = 'Preview',
  selectedHintLabel = 'Selected',
  emptyStateLabel = 'No file selected',
  onSelectFiles,
  onSelectButtonClick
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const objectPreviewUrlRef = useRef<string | null>(null);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState('');
  const [pdfPreviewOpen, setPdfPreviewOpen] = useState(false);
  const [officePreviewUrl, setOfficePreviewUrl] = useState('');
  const [officePreviewOpen, setOfficePreviewOpen] = useState(false);
  const [previewTitle, setPreviewTitle] = useState('File Preview');
  const [previewFileName, setPreviewFileName] = useState('');

  const OFFICE_EXTENSIONS = ['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx'];
  const getExtension = (value: string): string => {
    const raw = String(value || '').split('?')[0].split('#')[0];
    const parts = raw.split('.');
    return (parts.length > 1 ? parts[parts.length - 1] : '').toLowerCase();
  };

  const clearObjectPreviewUrl = () => {
    if (!objectPreviewUrlRef.current) return;
    URL.revokeObjectURL(objectPreviewUrlRef.current);
    objectPreviewUrlRef.current = null;
  };

  useEffect(() => {
    return () => clearObjectPreviewUrl();
  }, []);

  const openPreviewByType = (url: string, fileName: string) => {
    const extension = getExtension(fileName || url);
    setPreviewFileName(fileName || '');
    if (extension === 'pdf') {
      setPreviewTitle(fileName || 'PDF Preview');
      setPdfPreviewUrl(url);
      setPdfPreviewOpen(true);
      return;
    }
    if (OFFICE_EXTENSIONS.includes(extension)) {
      setPreviewTitle(fileName || 'Office Preview');
      setOfficePreviewUrl(url);
      setOfficePreviewOpen(true);
      return;
    }
    window.open(url, '_blank');
  };

  const handleSelectedFilePreview = (file: File) => {
    clearObjectPreviewUrl();
    const url = URL.createObjectURL(file);
    objectPreviewUrlRef.current = url;
    openPreviewByType(url, file.name);
  };

  const handlePersistedFilePreview = (item: FileSelectPreviewItem) => {
    if (item.onPreview) {
      item.onPreview();
      return;
    }
    if (item.previewUrl) {
      openPreviewByType(item.previewUrl, item.name);
    }
  };

  const handleOpenExplorer = () => {
    if (disabled) return;
    if (onSelectButtonClick) {
      onSelectButtonClick();
      return;
    }
    inputRef.current?.click();
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files || []);
    onSelectFiles(fileList);
    e.target.value = '';
  };

  const selectedItems: FileSelectPreviewItem[] = selectedFiles.map((file, index) => ({
    id: `selected-${file.name}-${index}`,
    name: file.name,
    onPreview: () => handleSelectedFilePreview(file),
    hint: selectedHintLabel
  }));

  const items = [...selectedItems, ...persistedFiles];

  return (
    <>
      <div className="rounded-xl border border-gray-200 bg-white p-3 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-sm font-semibold text-gray-800">{title}</div>
          {description ? <div className="text-xs text-gray-500 mt-0.5">{description}</div> : null}
        </div>
        <button
          type="button"
          onClick={handleOpenExplorer}
          disabled={disabled}
          className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${disabled ? 'bg-gray-100 text-gray-400 border-gray-200 cursor-not-allowed' : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'}`}
        >
          <Plus size={14} />
          {selectButtonLabel}
        </button>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        onChange={handleInputChange}
        className="hidden"
      />

      {items.length === 0 ? (
        <div className="rounded-lg border border-dashed border-gray-300 bg-gray-50 px-3 py-4 text-xs text-gray-500 flex items-center gap-2">
          <Paperclip size={14} />
          {emptyStateLabel}
        </div>
      ) : (
        <div className="space-y-2">
          {items.map((item) => (
            <div key={item.id} className="flex items-center justify-between gap-2 rounded-lg border border-gray-200 px-2.5 py-2 bg-gray-50">
              <div className="min-w-0">
                <div className="text-xs text-gray-700 truncate">{item.name}</div>
                {item.hint ? <div className="text-[11px] text-gray-500">{item.hint}</div> : null}
              </div>
              {item.onPreview || item.previewUrl ? (
                <button
                  type="button"
                  onClick={() => handlePersistedFilePreview(item)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100"
                >
                  <Eye size={12} />
                  {previewButtonLabel}
                </button>
              ) : null}
            </div>
          ))}
        </div>
      )}
      </div>
      <PDFPreviewModal
        isOpen={pdfPreviewOpen}
        url={pdfPreviewUrl}
        onClose={() => {
          setPdfPreviewOpen(false);
          setPdfPreviewUrl('');
          clearObjectPreviewUrl();
        }}
        title={previewTitle}
      />
      <OfficeFilePreviewModal
        isOpen={officePreviewOpen}
        url={officePreviewUrl}
        fileName={previewFileName}
        onClose={() => {
          setOfficePreviewOpen(false);
          setOfficePreviewUrl('');
          clearObjectPreviewUrl();
        }}
        title={previewTitle}
      />
    </>
  );
};

export default FileSelectPreviewCard;
