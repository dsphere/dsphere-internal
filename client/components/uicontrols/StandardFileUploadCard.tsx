import React, { useEffect, useId, useRef, useState } from 'react';
import { Eye, FileText, Upload, X } from 'lucide-react';
import PDFPreviewModal from './PDFPreviewModal';
import OfficeFilePreviewModal from './OfficeFilePreviewModal';
import ImagePreviewOverlay from './ImagePreviewOverlay';
import { EncryptedFileUploadResult, uploadEncryptedFile, uploadEncryptedFiles } from '../../utils/uploadEncryptedFile';
import { fetchAndDecryptFile, getFileName, isImageFile, isPdfFile } from '../../utils/previewEncryptedFile';

interface StandardFileUploadPersistedItem {
  id: string;
  name: string;
  size?: number;
  hint?: string;
  previewUrl?: string;
  onPreview?: () => void;
}

interface StandardFileUploadCardProps {
  label: string;
  required?: boolean;
  selectedFile?: File | null;
  selectedFiles?: File[];
  onFileChange?: (file: File | null) => void;
  onFilesChange?: (files: File[]) => void;
  multiple?: boolean;
  promptText: string;
  helperText?: string;
  accept?: string;
  disabled?: boolean;
  encryptMode?: boolean;
  encryptFolder?: string;
  uploadedEncryptedFiles?: EncryptedFileUploadResult[];
  onEncryptedFilesUploaded?: (files: EncryptedFileUploadResult[]) => void;
  onEncryptUploadError?: (error: Error) => void;
  persistedFiles?: StandardFileUploadPersistedItem[];
  previewButtonLabel?: string;
  selectedHintLabel?: string;
  emptyStateLabel?: string;
  listTitle?: string;
  removeButtonLabel?: string;
  statusBadgeText?: string;
  dragDropText?: string;
  encryptingUploadingText?: string;
}

const formatFileSize = (sizeInBytes: number) => {
  if (sizeInBytes < 1024) return `${sizeInBytes} B`;
  return `${(sizeInBytes / 1024).toFixed(2)} KB`;
};

const OFFICE_EXTENSIONS = ['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx'];
const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg'];
const OFFICE_EXTENSIONS_SET = new Set(OFFICE_EXTENSIONS);

const getFileExtension = (fileName: string) => {
  const segments = String(fileName || '').split('.');
  if (segments.length < 2) return '';
  return segments[segments.length - 1].toLowerCase();
};

const decodeFileNameForDisplay = (rawName: string): string => {
  const value = String(rawName || '').trim();
  if (!value) return '';
  const cleaned = value.split('?')[0].split('#')[0];
  try {
    return decodeURIComponent(cleaned);
  } catch {
    return cleaned;
  }
};

const inferMimeTypeFromName = (fileName: string): string => {
  const extension = getFileExtension(fileName);
  if (extension === 'pdf') return 'application/pdf';
  if (extension === 'doc') return 'application/msword';
  if (extension === 'docx') return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if (extension === 'xls') return 'application/vnd.ms-excel';
  if (extension === 'xlsx') return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (extension === 'ppt') return 'application/vnd.ms-powerpoint';
  if (extension === 'pptx') return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  if (extension === 'jpg' || extension === 'jpeg') return 'image/jpeg';
  if (extension === 'png') return 'image/png';
  if (extension === 'gif') return 'image/gif';
  if (extension === 'webp') return 'image/webp';
  if (extension === 'bmp') return 'image/bmp';
  if (extension === 'svg') return 'image/svg+xml';
  return 'application/octet-stream';
};

const StandardFileUploadCard: React.FC<StandardFileUploadCardProps> = ({
  label,
  required = false,
  selectedFile = null,
  selectedFiles = [],
  onFileChange,
  onFilesChange,
  multiple = false,
  promptText,
  helperText,
  accept,
  disabled = false,
  encryptMode = false,
  encryptFolder,
  uploadedEncryptedFiles,
  onEncryptedFilesUploaded,
  onEncryptUploadError,
  persistedFiles = [],
  previewButtonLabel = 'Preview',
  selectedHintLabel = '',
  emptyStateLabel = 'No uploaded files yet',
  listTitle,
  removeButtonLabel = 'Remove',
  statusBadgeText,
  dragDropText,
  encryptingUploadingText = 'Encrypting and uploading file...'
}) => {
  const inputId = useId();
  const objectPreviewUrlRef = useRef<string | null>(null);
  const [pdfPreviewOpen, setPdfPreviewOpen] = useState(false);
  const [officePreviewOpen, setOfficePreviewOpen] = useState(false);
  const [imagePreviewOpen, setImagePreviewOpen] = useState(false);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState('');
  const [officePreviewUrl, setOfficePreviewUrl] = useState('');
  const [imagePreviewUrl, setImagePreviewUrl] = useState('');
  const [previewTitle, setPreviewTitle] = useState('File Preview');
  const [previewFileName, setPreviewFileName] = useState('');
  const [internalEncryptedFiles, setInternalEncryptedFiles] = useState<EncryptedFileUploadResult[]>([]);
  const [isEncryptUploading, setIsEncryptUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const clearObjectPreviewUrl = () => {
    if (!objectPreviewUrlRef.current) return;
    URL.revokeObjectURL(objectPreviewUrlRef.current);
    objectPreviewUrlRef.current = null;
  };

  useEffect(() => {
    return () => {
      clearObjectPreviewUrl();
    };
  }, []);

  const openFilePreview = async (file: File | EncryptedFileUploadResult) => {
    clearObjectPreviewUrl();
    const isEncrypted = !(file instanceof File);
    const rawFileName = isEncrypted ? getFileName(file) : file.name;
    const fileName = decodeFileNameForDisplay(rawFileName);
    const extension = getFileExtension(fileName);
    const fileType = isEncrypted ? inferMimeTypeFromName(fileName) : String(file.type || '').toLowerCase();
    setPreviewFileName(fileName || '');

    const previewUrl = isEncrypted
      ? await fetchAndDecryptFile(file, inferMimeTypeFromName(fileName))
      : URL.createObjectURL(file);
    objectPreviewUrlRef.current = previewUrl;

    if (isPdfFile(isEncrypted ? file : fileName) || extension === 'pdf' || fileType.includes('pdf')) {
      setPreviewTitle(fileName || 'PDF Preview');
      setPdfPreviewUrl(previewUrl);
      setPdfPreviewOpen(true);
      return;
    }

    if (OFFICE_EXTENSIONS_SET.has(extension)) {
      setPreviewTitle(fileName || 'Office Preview');
      setOfficePreviewUrl(previewUrl);
      setOfficePreviewOpen(true);
      return;
    }

    if (isImageFile(isEncrypted ? file : fileName) || IMAGE_EXTENSIONS.includes(extension) || fileType.startsWith('image/')) {
      setPreviewTitle(fileName || 'Image Preview');
      setImagePreviewUrl(previewUrl);
      setImagePreviewOpen(true);
      return;
    }

    window.open(previewUrl, '_blank');
  };

  const displayedLocalFiles = multiple ? selectedFiles : (selectedFile ? [selectedFile] : []);
  const displayedEncryptedFiles = uploadedEncryptedFiles || internalEncryptedFiles;
  const isEncryptedModeActive = encryptMode;
  const listHeading = listTitle || (multiple ? 'Uploaded Files' : 'Uploaded File');

  const openPersistedPreview = async (item: StandardFileUploadPersistedItem) => {
    if (item.onPreview) {
      item.onPreview();
      return;
    }
    if (!item.previewUrl) return;

    const itemName = decodeFileNameForDisplay(item.name || '');
    const extension = getFileExtension(itemName || item.previewUrl);
    const fileType = inferMimeTypeFromName(itemName || '');
    setPreviewFileName(itemName || '');

    if (extension === 'pdf' || fileType.includes('pdf')) {
      setPreviewTitle(itemName || 'PDF Preview');
      setPdfPreviewUrl(item.previewUrl);
      setPdfPreviewOpen(true);
      return;
    }

    if (OFFICE_EXTENSIONS_SET.has(extension)) {
      setPreviewTitle(itemName || 'Office Preview');
      setOfficePreviewUrl(item.previewUrl);
      setOfficePreviewOpen(true);
      return;
    }

    if (IMAGE_EXTENSIONS.includes(extension) || fileType.startsWith('image/')) {
      setPreviewTitle(itemName || 'Image Preview');
      setImagePreviewUrl(item.previewUrl);
      setImagePreviewOpen(true);
      return;
    }

    window.open(item.previewUrl, '_blank');
  };

  const removeSelectedFile = (indexToRemove: number) => {
    if (isEncryptedModeActive) {
      const sourceFiles = uploadedEncryptedFiles || internalEncryptedFiles;
      const nextFiles = sourceFiles.filter((_, index) => index !== indexToRemove);
      if (uploadedEncryptedFiles) {
        onEncryptedFilesUploaded?.(nextFiles);
      } else {
        setInternalEncryptedFiles(nextFiles);
      }
      return;
    }

    if (multiple) {
      const nextFiles = selectedFiles.filter((_, index) => index !== indexToRemove);
      onFilesChange?.(nextFiles);
      return;
    }

    onFileChange?.(null);
  };

  const handleSelectedFiles = async (files: File[]) => {
    if (isEncryptedModeActive) {
      if (!encryptFolder) {
        onEncryptUploadError?.(new Error('encryptFolder is required when encryptMode is enabled'));
        return;
      }

      try {
        setIsEncryptUploading(true);
        const encryptedResults = multiple
          ? await uploadEncryptedFiles(files, encryptFolder)
          : files[0]
            ? [await uploadEncryptedFile(files[0], encryptFolder)]
            : [];
        setInternalEncryptedFiles(encryptedResults);
        onEncryptedFilesUploaded?.(encryptedResults);
      } catch (error) {
        const uploadError = error instanceof Error ? error : new Error('Encrypted upload failed');
        onEncryptUploadError?.(uploadError);
      } finally {
        setIsEncryptUploading(false);
      }
      return;
    }

    if (multiple) {
      onFilesChange?.(files);
    } else {
      onFileChange?.(files[0] || null);
    }
  };

  return (
    <>
    <div className="space-y-3">
      <label className="block text-sm font-medium text-gray-700 mb-2">
        {label}
        {required ? <span className="text-red-500"> *</span> : null}
      </label>
      <div
        className={`relative border-2 border-dashed rounded-lg p-6 text-center transition-colors ${disabled ? 'bg-gray-50 border-gray-200' : isDragging ? 'bg-teal-50 border-teal-500' : 'border-gray-300 hover:border-teal-400'}`}
        onDragEnter={(e) => {
          e.preventDefault();
          if (disabled) return;
          setIsDragging(true);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (disabled) return;
          setIsDragging(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          if (disabled) return;
          const currentTarget = e.currentTarget;
          const relatedTarget = e.relatedTarget as Node | null;
          if (!relatedTarget || !currentTarget.contains(relatedTarget)) {
            setIsDragging(false);
          }
        }}
        onDrop={(e) => {
          e.preventDefault();
          if (disabled) return;
          setIsDragging(false);
          const files = Array.from(e.dataTransfer.files || []);
          if (files.length === 0) return;
          void handleSelectedFiles(files);
        }}
      >
        {statusBadgeText ? (
          <span className="absolute top-2 right-2 inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 animate-pulse">
            {statusBadgeText}
          </span>
        ) : null}
        <input
          type="file"
          onChange={async (e) => {
            const files = Array.from(e.target.files || []);
            await handleSelectedFiles(files);
            e.target.value = '';
          }}
          className="hidden"
          id={inputId}
          accept={accept}
          disabled={disabled}
          multiple={multiple}
        />
        <label
          htmlFor={inputId}
          className={disabled ? 'flex flex-col items-center gap-2 cursor-not-allowed opacity-60' : 'cursor-pointer flex flex-col items-center gap-2'}
        >
          <Upload size={32} className="text-gray-400" />
          <p className="text-sm text-gray-600">{promptText}</p>
          <p className="text-xs text-gray-400">{dragDropText || 'Drag and drop files here, or click to select'}</p>
          {helperText ? <p className="text-xs text-gray-400">{helperText}</p> : null}
        </label>
      </div>
      <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
        <p className="text-xs font-medium text-gray-600 mb-2">{listHeading}</p>
        {isEncryptUploading && (
          <div className="mb-2 text-xs text-teal-700 bg-teal-50 border border-teal-200 rounded-md px-3 py-2">
            {encryptingUploadingText}
          </div>
        )}
        {(isEncryptedModeActive ? displayedEncryptedFiles.length > 0 : (displayedLocalFiles.length > 0 || persistedFiles.length > 0)) ? (
          <div className="space-y-2">
            {(isEncryptedModeActive ? displayedEncryptedFiles : displayedLocalFiles).map((file, index) => (
              <div key={`${isEncryptedModeActive ? (file as EncryptedFileUploadResult).filePath : (file as File).name}-${index}`} className="flex items-center justify-between gap-2 rounded-md border border-gray-200 bg-white px-3 py-2">
                <div className="min-w-0">
                  <p className="text-sm text-gray-800 truncate">
                    {isEncryptedModeActive
                      ? decodeFileNameForDisplay((file as EncryptedFileUploadResult).originalFileName || (file as EncryptedFileUploadResult).fileName)
                      : decodeFileNameForDisplay((file as File).name)}
                  </p>
                  <p className="text-xs text-gray-500">
                    {isEncryptedModeActive
                      ? formatFileSize(Number((file as EncryptedFileUploadResult).fileSize || 0))
                      : (selectedHintLabel || formatFileSize((file as File).size))}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      void openFilePreview(file as File | EncryptedFileUploadResult);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100"
                  >
                    <Eye size={12} />
                    {previewButtonLabel}
                  </button>
                  {!disabled && (
                    <button
                      type="button"
                      onClick={() => removeSelectedFile(index)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium text-red-700 bg-red-50 border border-red-200 hover:bg-red-100"
                    >
                      <X size={12} />
                      {removeButtonLabel}
                    </button>
                  )}
                </div>
              </div>
            ))}
            {!isEncryptedModeActive && persistedFiles.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-2 rounded-md border border-gray-200 bg-white px-3 py-2">
                <div className="min-w-0">
                  <p className="text-sm text-gray-800 truncate">{decodeFileNameForDisplay(item.name)}</p>
                  <p className="text-xs text-gray-500">{item.hint || ''}</p>
                </div>
                {(item.onPreview || item.previewUrl) ? (
                  <button
                    type="button"
                    onClick={() => {
                      void openPersistedPreview(item);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100"
                  >
                    <Eye size={12} />
                    {previewButtonLabel}
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        ) : (
          <div className="flex items-center gap-2 text-xs text-gray-500 rounded-md border border-dashed border-gray-300 bg-white px-3 py-2">
            <FileText size={14} />
            {emptyStateLabel}
          </div>
        )}
      </div>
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
    <ImagePreviewOverlay
      isOpen={imagePreviewOpen}
      imageUrl={imagePreviewUrl}
      imageAlt={previewTitle}
      onClose={() => {
        setImagePreviewOpen(false);
        setImagePreviewUrl('');
        clearObjectPreviewUrl();
      }}
    />
    </>
  );
};

export default StandardFileUploadCard;
