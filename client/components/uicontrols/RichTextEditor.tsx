import React, { useRef, useState, useEffect } from 'react';
import {
  Bold, Italic, Underline, List, ListOrdered, Image as ImageIcon,
  Link as LinkIcon, Upload, Loader2, Type, Quote, AlignLeft, AlignCenter, AlignRight,
  Heading1, Heading2, Trash2, RemoveFormatting
} from 'lucide-react';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import ImagePreviewOverlay from './ImagePreviewOverlay';

interface RichTextEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  readOnly?: boolean;
}

const RichTextEditor: React.FC<RichTextEditorProps> = ({ value, onChange, placeholder, className = '', readOnly = false }) => {
  const { t } = useLanguage();
  const { showNotification } = useNotification();
  const editorRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [selectedImg, setSelectedImg] = useState<HTMLImageElement | null>(null);
  const [showUrlDialog, setShowUrlDialog] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);

  // Sync with parent value (handle reset or initial load). Do not clear editor while uploading:
  // parent may reset value (e.g. edit form re-sync) and wipe the image placeholder.
  useEffect(() => {
    if (!editorRef.current) return;
    const currentHTML = editorRef.current.innerHTML;
    const valueEmpty = value === '' || value === '<br>';
    if (value !== currentHTML) {
      if (valueEmpty) {
        if (!isUploading) editorRef.current.innerHTML = '';
      } else if (currentHTML === '' && value) {
        editorRef.current.innerHTML = value;
      }
    }
  }, [value, isUploading]);

  const emitChange = () => {
    if (editorRef.current) {
      const html = editorRef.current.innerHTML;
      onChange(html);
    }
  };

  const handleEditorClick = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    if (target.tagName === 'IMG') {
      const image = target as HTMLImageElement;
      // Keep image tool actions available only in edit mode.
      setSelectedImg(readOnly ? null : image);
      setPreviewImageUrl(image.src);
    } else {
      // Only deselect if clicking elsewhere in the editor
      // We don't deselect if clicking the toolbar (handled by bubbling/layout)
      setSelectedImg(null);
    }
  };

  const closePreview = () => {
    setPreviewImageUrl(null);
  };

  const updateImageWidth = (width: string) => {
    if (selectedImg) {
      selectedImg.style.width = width;
      // Also remove max-width limitation if needed to allow specific resizing, 
      // though our CSS has max-width: 100% which is good.
      emitChange();
      // Keep selected to allow readjustment
    }
  };

  const removeSelectedImage = () => {
    if (selectedImg) {
      selectedImg.remove();
      setSelectedImg(null);
      emitChange();
    }
  };

  const execCommand = (command: string, value: string | undefined = undefined) => {
    document.execCommand(command, false, value);
    editorRef.current?.focus();
    emitChange();
  };

  const ensureSelectionInEditor = () => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    const sel = window.getSelection();
    if (!sel) return;
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false); // to end
    sel.removeAllRanges();
    sel.addRange(range);
  };

  const insertHtmlWithFallback = (html: string, options?: { atCursor?: boolean }) => {
    if (!options?.atCursor) ensureSelectionInEditor();
    document.execCommand('insertHTML', false, html);
    const placeholderIdMatch = html.match(/id="([^"]+)"/);
    const placeholderId = placeholderIdMatch?.[1];
    if (placeholderId && document.getElementById(placeholderId)) {
      emitChange();
      return;
    }
    // Fallback for cases where execCommand fails due to missing active selection (e.g. in drawer after file picker).
    if (editorRef.current) {
      editorRef.current.insertAdjacentHTML('beforeend', html);
    }
    emitChange();
  };

  const buildUploadingPlaceholderDataUrl = () => {
    const label = t('editor.placeholder.uploading') || 'Uploading...';
    const safeLabel = String(label)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="150" height="96" viewBox="0 0 150 96"><rect width="150" height="96" rx="8" fill="#f3f4f6"/><rect x="1" y="1" width="148" height="94" rx="7" fill="none" stroke="#d1d5db"/><circle cx="75" cy="36" r="10" fill="#cbd5e1"/><text x="75" y="72" text-anchor="middle" font-size="12" fill="#6b7280" font-family="Arial, sans-serif">${safeLabel}</text></svg>`;
    return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
  };

  const removePlaceholder = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.remove();
  };

  const handleImageUpload = async (file: File, options?: { fromPaste?: boolean }) => {
    const fromPaste = options?.fromPaste ?? false;
    const placeholderId = `img-loading-${Date.now()}`;
    setIsUploading(true);

    const placeholderHtml = `<img id="${placeholderId}" src="${buildUploadingPlaceholderDataUrl()}" class="opacity-50 inline-block m-2 rounded border" />&nbsp;`;

    if (fromPaste) {
      insertHtmlWithFallback(placeholderHtml, { atCursor: true });
    } else {
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          insertHtmlWithFallback(placeholderHtml);
          resolve();
        });
      });
    }

    const UPLOAD_TIMEOUT_MS = 60000;

    try {
      const response = await Promise.race([
        api.uploadFile(file, 'activity-images'),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error(t('editor.error.uploadTimeout') || 'Upload timeout')), UPLOAD_TIMEOUT_MS)
        )
      ]);

      const url = response?.filePath
        ? `/api/oss/proxy?key=${encodeURIComponent(response.filePath)}`
        : response?.url;

      if (!url || typeof url !== 'string') {
        removePlaceholder(placeholderId);
        showNotification(t('editor.error.uploadFailed') || 'Upload failed', 'error');
        return;
      }

      const img = document.getElementById(placeholderId);
      let finalHtml: string;
      if (img) {
        const currentHtml = editorRef.current?.innerHTML ?? '';
        const newImgTag = `<img src="${url.replace(/"/g, '&quot;')}" class="inline-block m-2 rounded border" />`;
        finalHtml = currentHtml.replace(
          new RegExp(`<img[^>]*id="${placeholderId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*>`, 'g'),
          newImgTag
        );
        img.setAttribute('src', url);
        img.removeAttribute('id');
        img.classList.remove('opacity-50');
      } else {
        if (editorRef.current) {
          editorRef.current.insertAdjacentHTML('beforeend', `<img src="${url}" class="inline-block m-2 rounded border" />&nbsp;`);
        } else {
          document.execCommand('insertImage', false, url);
        }
        finalHtml = editorRef.current?.innerHTML ?? '';
      }
      onChange(finalHtml);
      if (editorRef.current) {
        editorRef.current.innerHTML = finalHtml;
      }
    } catch (e) {
      console.error('[RichTextEditor] Image upload failed', e);
      removePlaceholder(placeholderId);
      const detail = e instanceof Error ? e.message : '';
      const base = t('editor.error.uploadFailed');
      const message = detail && detail !== 'Upload failed' ? `${base} (${detail})` : base;
      showNotification(message, 'error');
    } finally {
      setIsUploading(false);
    }
  };

  const onFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleImageUpload(file);
    }
    // Reset input
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    // Intercept image paste
    const items = e.clipboardData?.items;
    if (items) {
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf('image') !== -1) {
          e.preventDefault();
          const file = items[i].getAsFile();
          if (file) {
            handleImageUpload(file, { fromPaste: true });
          }
          return;
        }
      }
    }
    // For text, let default behavior happen but trigger change after
    // We run it on next tick to ensure innerHTML is updated
    setTimeout(emitChange, 0);
  };

  return (
    <>
      <div className={`bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden flex flex-col ${className}`}>
        {/* Toolbar */}
        {!readOnly && (
          <div className="flex flex-wrap items-center gap-1 p-2 bg-gray-50 border-b border-gray-200 select-none">

            <div className="flex gap-0.5 border-r border-gray-300 pr-2 mr-1">
              <button type="button" onClick={() => execCommand('formatBlock', 'H3')} className="p-1.5 text-gray-600 hover:bg-gray-200 rounded" title={t('editor.toolbar.heading1')}><Heading1 size={16} /></button>
              <button type="button" onClick={() => execCommand('formatBlock', 'H4')} className="p-1.5 text-gray-600 hover:bg-gray-200 rounded" title={t('editor.toolbar.heading2')}><Heading2 size={16} /></button>
            </div>

            <div className="flex gap-0.5 border-r border-gray-300 pr-2 mr-1">
              <select
                onChange={(e) => execCommand('fontSize', e.target.value)}
                className="px-2 py-1 text-xs text-gray-600 bg-white border border-gray-300 rounded hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500"
                defaultValue=""
              >
                <option value="" disabled>Font Size</option>
                <option value="1">10px</option>
                <option value="2">12px</option>
                <option value="3">14px</option>
                <option value="4">16px</option>
                <option value="5">18px</option>
                <option value="6">20px</option>
                <option value="7">24px</option>
              </select>
            </div>

            <div className="flex gap-0.5 border-r border-gray-300 pr-2 mr-1">
              <button type="button" onClick={() => execCommand('bold')} className="p-1.5 text-gray-600 hover:bg-gray-200 rounded" title={t('editor.toolbar.bold')}><Bold size={16} /></button>
              <button type="button" onClick={() => execCommand('italic')} className="p-1.5 text-gray-600 hover:bg-gray-200 rounded" title={t('editor.toolbar.italic')}><Italic size={16} /></button>
              <button type="button" onClick={() => execCommand('underline')} className="p-1.5 text-gray-600 hover:bg-gray-200 rounded" title={t('editor.toolbar.underline')}><Underline size={16} /></button>
              <button type="button" onClick={() => execCommand('removeFormat')} className="p-1.5 text-gray-600 hover:bg-gray-200 rounded" title="Clear Format"><RemoveFormatting size={16} /></button>
            </div>

            <div className="flex gap-0.5 border-r border-gray-300 pr-2 mr-1">
              <button type="button" onClick={() => execCommand('justifyLeft')} className="p-1.5 text-gray-600 hover:bg-gray-200 rounded" title={t('editor.toolbar.alignLeft')}><AlignLeft size={16} /></button>
              <button type="button" onClick={() => execCommand('justifyCenter')} className="p-1.5 text-gray-600 hover:bg-gray-200 rounded" title={t('editor.toolbar.alignCenter')}><AlignCenter size={16} /></button>
            </div>

            <div className="flex gap-0.5 border-r border-gray-300 pr-2 mr-1">
              <button type="button" onClick={() => execCommand('insertUnorderedList')} className="p-1.5 text-gray-600 hover:bg-gray-200 rounded" title={t('editor.toolbar.bulletList')}><List size={16} /></button>
              <button type="button" onClick={() => execCommand('insertOrderedList')} className="p-1.5 text-gray-600 hover:bg-gray-200 rounded" title={t('editor.toolbar.numberList')}><ListOrdered size={16} /></button>
              <button type="button" onClick={() => execCommand('formatBlock', 'BLOCKQUOTE')} className="p-1.5 text-gray-600 hover:bg-gray-200 rounded" title={t('editor.toolbar.quote')}><Quote size={16} /></button>
            </div>

            <div className="flex gap-0.5">
              <button
                type="button"
                onClick={() => {
                  setUrlInput('');
                  setShowUrlDialog(true);
                }}
                className="p-1.5 text-gray-600 hover:bg-gray-200 rounded"
                title={t('editor.toolbar.link')}
              >
                <LinkIcon size={16} />
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className={`p-1.5 rounded transition-colors ${isUploading ? 'bg-blue-100 text-blue-600' : 'text-gray-600 hover:bg-blue-50 hover:text-blue-600'}`}
                title={t('editor.toolbar.uploadImage')}
                disabled={isUploading}
              >
                {isUploading ? <Loader2 size={16} className="animate-spin" /> : <ImageIcon size={16} />}
              </button>
            </div>

            <input
              type="file"
              ref={fileInputRef}
              className="hidden"
              accept="image/*"
              onChange={onFileSelect}
            />
          </div>
        )}

        {/* Image Toolbar (Contextual) */}
        {selectedImg && !readOnly && (
          <div className="flex items-center gap-2 p-2 bg-blue-50 border-b border-blue-100 text-sm animate-in fade-in slide-in-from-top-1">
            <span className="text-blue-700 font-medium text-xs uppercase tracking-wider mr-2">{t('editor.image.options')}</span>
            <div className="flex bg-white rounded-md border border-blue-200 overflow-hidden shadow-sm">
              <button type="button" onClick={() => updateImageWidth('25%')} className="px-3 py-1 text-xs hover:bg-blue-50 text-gray-700 border-r border-blue-100 transition-colors">{t('editor.image.small')}</button>
              <button type="button" onClick={() => updateImageWidth('50%')} className="px-3 py-1 text-xs hover:bg-blue-50 text-gray-700 border-r border-blue-100 transition-colors">{t('editor.image.medium')}</button>
              <button type="button" onClick={() => updateImageWidth('75%')} className="px-3 py-1 text-xs hover:bg-blue-50 text-gray-700 border-r border-blue-100 transition-colors">{t('editor.image.large')}</button>
              <button type="button" onClick={() => updateImageWidth('100%')} className="px-3 py-1 text-xs hover:bg-blue-50 text-gray-700 transition-colors">{t('editor.image.full')}</button>
            </div>
            <div className="h-4 w-px bg-blue-200 mx-1"></div>
            <button
              type="button"
              onClick={removeSelectedImage}
              className="flex items-center gap-1 px-2 py-1 bg-white border border-red-200 text-red-600 rounded hover:bg-red-50 text-xs transition-colors shadow-sm"
            >
              <Trash2 size={12} /> {t('editor.image.remove')}
            </button>
            <button type="button" onClick={() => setSelectedImg(null)} className="ml-auto text-blue-400 hover:text-blue-600 font-bold px-2">×</button>
          </div>
        )}

        {/* Editor Area */}
        <div
          ref={editorRef}
          onClick={handleEditorClick}
          contentEditable={!readOnly}
          className="flex-1 p-4 overflow-y-auto outline-none text-sm text-gray-800 min-h-[120px] max-h-[400px] empty:before:content-[attr(data-placeholder)] empty:before:text-gray-400"
          onInput={emitChange}
          onBlur={emitChange}
          onKeyUp={emitChange}
          onPaste={handlePaste}
          data-placeholder={placeholder}
        />

        <style>{`
        [contenteditable] h3 { font-size: 1.25em; font-weight: bold; margin: 0.5em 0; }
        [contenteditable] h4 { font-size: 1.1em; font-weight: bold; margin: 0.5em 0; }
        [contenteditable] ul { list-style-type: disc; padding-left: 1.5em; margin: 0.5em 0; }
        [contenteditable] ol { list-style-type: decimal; padding-left: 1.5em; margin: 0.5em 0; }
        [contenteditable] blockquote { border-left: 3px solid #e5e7eb; padding-left: 1em; margin: 0.5em 0; color: #6b7280; font-style: italic; }
        [contenteditable] img { max-width: 100%; border-radius: 4px; margin: 0.5em 0; box-shadow: 0 1px 2px 0 rgba(0, 0, 0, 0.05); cursor: zoom-in; }
        [contenteditable] a { color: #2563eb; text-decoration: underline; }
      `}</style>
      </div>

      {/* URL Input Dialog */}
      {
        showUrlDialog && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center">
            <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={() => setShowUrlDialog(false)} />
            <div className="relative bg-white rounded-xl shadow-2xl p-6 w-full max-w-md mx-4 animate-in fade-in zoom-in-95">
              <h3 className="text-lg font-semibold text-gray-900 mb-4">Insert Link</h3>
              <input
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && urlInput.trim()) {
                    execCommand('createLink', urlInput);
                    setShowUrlDialog(false);
                  } else if (e.key === 'Escape') {
                    setShowUrlDialog(false);
                  }
                }}
                placeholder="https://example.com"
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 mb-4"
                autoFocus
              />
              <div className="flex justify-end gap-3">
                <button
                  onClick={() => setShowUrlDialog(false)}
                  className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    if (urlInput.trim()) {
                      execCommand('createLink', urlInput);
                      setShowUrlDialog(false);
                    }
                  }}
                  disabled={!urlInput.trim()}
                  className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Insert
                </button>
              </div>
            </div>
          </div>
        )
      }

      <ImagePreviewOverlay
        isOpen={Boolean(previewImageUrl)}
        imageUrl={previewImageUrl || ''}
        imageAlt="Preview"
        onClose={closePreview}
      />
    </>
  );
};

export default RichTextEditor;
