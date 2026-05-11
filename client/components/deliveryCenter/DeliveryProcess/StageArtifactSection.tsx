'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { Lock, FileText, Paperclip, Plus, X, Loader2, Eye, Download } from 'lucide-react';
import { deliveryProcessApi, RichTextTemplate, DocumentTemplate, Attachment } from '../api/deliveryProcessApi';
import { useLanguage } from '../../../contexts/useLanguage';
import { useNotification } from '../../../contexts/useNotification';
import PDFPreviewModal from '../../uicontrols/PDFPreviewModal';
import OfficeFilePreviewModal from '../../uicontrols/OfficeFilePreviewModal';
import ImagePreviewOverlay from '../../uicontrols/ImagePreviewOverlay';

export interface StageArtifactSectionProps {
  projectId: number;
  stage: string;
  currentStage: string;
  outputs: Record<string, string>;
  attachments: Attachment[];
  isLocked: boolean;
}

export default function StageArtifactSection({
  projectId,
  stage,
  currentStage,
  outputs,
  attachments,
  isLocked,
}: StageArtifactSectionProps) {
  const { t } = useLanguage();
  const { showNotification } = useNotification();
  const [templates, setTemplates] = useState<{
    richTexts: RichTextTemplate[];
    documents: DocumentTemplate[];
  }>({ richTexts: [], documents: [] });
  const [loading, setLoading] = useState(true);
  const [localAttachments, setLocalAttachments] = useState<Attachment[]>([]);
  const [localOutputs, setLocalOutputs] = useState<Record<string, string>>({});
  const [savedOutputs, setSavedOutputs] = useState<Record<string, string>>({});
  const [savingRichText, setSavingRichText] = useState<number | null>(null);
  const [uploadingTemplates, setUploadingTemplates] = useState<Set<number>>(new Set());
  const [uploadingUniversal, setUploadingUniversal] = useState(false);
  const fileInputRefs = useRef<Record<number, HTMLInputElement | null>>({});
  const universalFileInputRef = useRef<HTMLInputElement | null>(null);

  // Preview state
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState<string>('');
  const [previewType, setPreviewType] = useState<'pdf' | 'office' | 'image' | null>(null);

  // Load templates on mount
  useEffect(() => {
    const loadTemplates = async () => {
      try {
        const result = await deliveryProcessApi.getPhaseTemplates(stage);
        setTemplates({
          richTexts: result?.richTexts || [],
          documents: result?.documents || []
        });
      } catch (e) {
        console.error('Failed to load templates:', e);
      } finally {
        setLoading(false);
      }
    };
    loadTemplates();
  }, [stage]);

  // Initialize local state from props
  useEffect(() => {
    setLocalAttachments(attachments || []);
    setLocalOutputs(outputs || {});
    setSavedOutputs(outputs || {});
  }, [attachments, outputs]);

  const getOutputKey = (templateId: number) => `rich_text_${templateId}`;

  // Get attachments filtered by template_id
  const getAttachmentsForTemplate = (templateId: number) => {
    return localAttachments.filter(att => att.template_id === templateId);
  };

  // Get universal attachments (not tied to any template)
  const getUniversalAttachments = () => {
    return localAttachments.filter(att => !att.template_id);
  };

  // Allowed file extensions for universal attachments
  const UNIVERSAL_ALLOWED_EXTENSIONS = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'md', 'markdown'];
  const UNIVERSAL_ACCEPT = `.${UNIVERSAL_ALLOWED_EXTENSIONS.join(',.')}`;

  // Convert attachment to proxy URL
  const attachmentToProxyUrl = (att: Attachment) => {
    return `/api/oss/proxy?key=${encodeURIComponent(att.filePath)}&name=${encodeURIComponent(att.name)}`;
  };

  // Preview handlers
  const openPreview = useCallback((url: string, name: string) => {
    const lower = name.toLowerCase();
    if (lower.endsWith('.pdf')) {
      setPreviewType('pdf');
    } else if (/\.(doc|docx|xls|xlsx|ppt|pptx)$/.test(lower)) {
      setPreviewType('office');
    } else if (/\.(gif|jpe?g|png|webp|bmp|svg)$/.test(lower)) {
      setPreviewType('image');
    } else {
      // Fallback: open in new tab
      window.open(url, '_blank');
      return;
    }
    setPreviewUrl(url);
    setPreviewTitle(name);
  }, []);

  const closePreview = useCallback(() => {
    setPreviewUrl(null);
    setPreviewTitle('');
    setPreviewType(null);
  }, []);

  // Handle file upload for document templates
  const handleFileUpload = useCallback(async (templateId: number, files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadingTemplates(prev => new Set(prev).add(templateId));
    try {
      for (const file of Array.from(files)) {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('stage', stage);
        formData.append('template_id', String(templateId));
        const newAtt = await deliveryProcessApi.addAttachment(projectId, stage, formData);
        setLocalAttachments(prev => [...prev, newAtt]);
      }
      showNotification(t('common.uploadSuccess') || 'Upload successful', 'success');
    } catch (e: any) {
      showNotification(e?.message || t('common.uploadFailed') || 'Upload failed', 'error');
    } finally {
      setUploadingTemplates(prev => {
        const next = new Set(prev);
        next.delete(templateId);
        return next;
      });
    }
  }, [projectId, stage, t]);

  // Handle file upload for universal attachments (no template)
  const handleUniversalFileUpload = useCallback(async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadingUniversal(true);
    try {
      for (const file of Array.from(files)) {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('stage', stage);
        const newAtt = await deliveryProcessApi.addAttachment(projectId, stage, formData);
        setLocalAttachments(prev => [...prev, newAtt]);
      }
      showNotification(t('common.uploadSuccess') || 'Upload successful', 'success');
    } catch (e: any) {
      showNotification(e?.message || t('common.uploadFailed') || 'Upload failed', 'error');
    } finally {
      setUploadingUniversal(false);
    }
  }, [projectId, stage, t]);

  // Handle attachment deletion
  const handleAttachmentDelete = useCallback(async (attachmentId: number) => {
    try {
      await deliveryProcessApi.deleteAttachment(projectId, attachmentId);
      setLocalAttachments(prev => prev.filter(att => att.id !== attachmentId));
      showNotification(t('common.deleteSuccess') || 'Deleted successfully', 'success');
    } catch (e: any) {
      showNotification(e?.message || t('common.deleteFailed') || 'Delete failed', 'error');
    }
  }, [projectId, t]);

  // Handle rich text save
  const handleRichTextSave = useCallback(async (templateId: number, content: string) => {
    setSavingRichText(templateId);
    try {
      await deliveryProcessApi.updateStageOutput(projectId, stage, {
        template_id: templateId,
        content,
      });
      setLocalOutputs(prev => ({ ...prev, [getOutputKey(templateId)]: content }));
      setSavedOutputs(prev => ({ ...prev, [getOutputKey(templateId)]: content }));
      showNotification(t('common.saveSuccess') || 'Saved successfully', 'success');
    } catch (e: any) {
      showNotification(e?.message || t('common.saveFailed') || 'Save failed', 'error');
    } finally {
      setSavingRichText(null);
    }
  }, [projectId, stage, t]);

  // Handle download
  const handleDownload = useCallback((url: string, name: string) => {
    let downloadUrl = url;
    if (url.includes('/api/oss/proxy')) {
      const sep = url.includes('?') ? '&' : '?';
      downloadUrl = `${url}${sep}download=1`;
    }
    const a = document.createElement('a');
    a.href = downloadUrl;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.setAttribute('download', name);
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 className="animate-spin text-gray-400" />
      </div>
    );
  }

  const hasAnyAttachments = localAttachments.length > 0;
  const hasContent = templates.richTexts.length > 0 || templates.documents.length > 0 || hasAnyAttachments;

  // Show section if: has content, OR is unlocked (can always upload)
  if (!hasContent && !isLocked) {
    // Still show upload area for unlocked stages even with no templates/attachments
  }

  const showSection = hasContent || !isLocked;

  if (!showSection) {
    return null;
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Document Templates */}
      {templates.documents.length > 0 && (
        <div className="flex flex-col gap-4">
          <h3 className="text-lg font-semibold flex items-center gap-2">
            <Paperclip size={20} />
            {t('deliveryCenter.phaseTemplate.attachmentTitle') || '文档交付物'}
          </h3>

          {templates.documents
            .sort((a, b) => a.sort_order - b.sort_order)
            .map(docTemplate => {
              const templateAttachments = getAttachmentsForTemplate(docTemplate.id);
              const isUploading = uploadingTemplates.has(docTemplate.id);

              return (
                <div key={docTemplate.id} className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                  <div className="flex items-center gap-2 mb-4">
                    <h4 className="font-medium text-gray-900">
                      {docTemplate.title}
                      {docTemplate.is_required && (
                        <span className="ml-1 text-red-500">*</span>
                      )}
                    </h4>
                    {isLocked && (
                      <div className="flex items-center gap-1 text-gray-400" title={t('deliveryCenter.phaseTemplate.lockedTooltip') || '已锁定，无法变更'}>
                        <Lock size={14} />
                      </div>
                    )}
                  </div>

                  {/* Upload area */}
                  {!isLocked && (
                    <div className="mb-4">
                      <input
                        ref={el => { fileInputRefs.current[docTemplate.id] = el; }}
                        type="file"
                        multiple
                        accept={docTemplate.allowed_extensions?.split(',').map(e => `.${e.trim()}`).join(',')}
                        className="hidden"
                        onChange={e => handleFileUpload(docTemplate.id, e.target.files)}
                      />
                      <button
                        onClick={() => fileInputRefs.current[docTemplate.id]?.click()}
                        disabled={isUploading}
                        className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 text-sm"
                      >
                        {isUploading ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                        {isUploading ? (t('common.uploading') || 'Uploading...') : (t('common.addFile') || 'Add file')}
                      </button>
                      <span className="ml-3 text-xs text-gray-500">
                        {docTemplate.allowed_extensions?.split(',').map(e => e.trim().toUpperCase()).join(', ')} · {t('deliveryCenter.phaseTemplate.maxFiles') || `Max ${docTemplate.max_file_count} files`}
                      </span>
                    </div>
                  )}

                  {/* File list */}
                  {templateAttachments.length > 0 ? (
                    <div className="space-y-2">
                      {templateAttachments.map(att => {
                        const proxyUrl = attachmentToProxyUrl(att);
                        const isPdf = att.name?.toLowerCase().endsWith('.pdf');
                        const isImage = /\.(gif|jpe?g|png|webp|bmp|svg)$/.test(att.name?.toLowerCase() || '');
                        return (
                          <div key={att.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg border border-gray-200 hover:bg-gray-100 transition-colors">
                            <div className="flex items-center gap-3 min-w-0">
                              <FileText size={18} className={isPdf ? 'text-red-500' : 'text-gray-500'} />
                              <span className="text-sm text-gray-700 truncate">{att.name}</span>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                onClick={() => openPreview(proxyUrl, att.name || 'file')}
                                className="p-1.5 text-gray-500 hover:text-blue-600 hover:bg-blue-50 rounded"
                                title={t('common.preview') || 'Preview'}
                              >
                                <Eye size={14} />
                              </button>
                              <button
                                onClick={() => handleDownload(proxyUrl, att.name || 'file')}
                                className="p-1.5 text-gray-500 hover:text-green-600 hover:bg-green-50 rounded"
                                title={t('common.download') || 'Download'}
                              >
                                <Download size={14} />
                              </button>
                              {!isLocked && (
                                <button
                                  onClick={() => handleAttachmentDelete(att.id)}
                                  className="p-1.5 text-gray-500 hover:text-red-600 hover:bg-red-50 rounded"
                                  title={t('common.remove') || 'Remove'}
                                >
                                  <X size={14} />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="text-center py-6 text-gray-400 text-sm border border-dashed border-gray-200 rounded-lg">
                      {t('deliveryCenter.phaseTemplate.noAttachments') || 'No attachments'}
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      )}

      {/* Rich Text Templates */}
      {templates.richTexts.length > 0 && (
        <div className="flex flex-col gap-4">
          <h3 className="text-lg font-semibold flex items-center gap-2">
            <FileText size={20} />
            {t('deliveryCenter.phaseTemplate.richTextTitle') || '富文本交付物'}
          </h3>

          {templates.richTexts
            .sort((a, b) => a.sort_order - b.sort_order)
            .map(richTemplate => {
              const outputKey = getOutputKey(richTemplate.id);
              const content = localOutputs[outputKey] || '';
              const originalContent = savedOutputs[outputKey] || '';
              const isSaving = savingRichText === richTemplate.id;
              const hasChanges = content !== originalContent;

              return (
                <div key={richTemplate.id} className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                  <div className="flex items-center gap-2 mb-4">
                    <h4 className="font-medium text-gray-900">
                      {richTemplate.title}
                      {richTemplate.is_required && (
                        <span className="ml-1 text-red-500">*</span>
                      )}
                    </h4>
                    {isLocked && (
                      <div className="flex items-center gap-1 text-gray-400" title={t('deliveryCenter.phaseTemplate.lockedTooltip') || '已锁定，无法变更'}>
                        <Lock size={14} />
                      </div>
                    )}
                  </div>

                  {isLocked ? (
                    <div className="p-4 bg-gray-50 rounded-lg border border-gray-200 whitespace-pre-wrap text-sm">
                      {content || t('deliveryCenter.deliveryProcess.noContent') || 'No content'}
                    </div>
                  ) : (
                    <div className="flex flex-col gap-3">
                      <textarea
                        value={content}
                        onChange={(e) => setLocalOutputs(prev => ({ ...prev, [outputKey]: e.target.value }))}
                        className="w-full min-h-[150px] p-3 border border-gray-300 rounded-lg resize-y focus:outline-none focus:ring-2 focus:ring-blue-500"
                        placeholder={richTemplate.placeholder || t('deliveryCenter.deliveryProcess.outputPlaceholder') || 'Enter content...'}
                      />
                      <div className="flex justify-end">
                        <button
                          onClick={() => handleRichTextSave(richTemplate.id, localOutputs[outputKey] || '')}
                          disabled={isSaving || !hasChanges}
                          className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50 text-sm flex items-center gap-2"
                        >
                          {isSaving && <Loader2 size={14} className="animate-spin" />}
                          {isSaving ? (t('common.saving') || 'Saving...') : (t('common.save') || 'Save')}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      )}

      {/* Universal Attachments - available for all stages, upload only when unlocked */}
      <div className="flex flex-col gap-4">
        <h3 className="text-lg font-semibold flex items-center gap-2">
          <Paperclip size={20} />
          {t('deliveryCenter.phaseTemplate.universalAttachments') || '附件'}
        </h3>

        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
          {/* Upload area */}
          {!isLocked && (
            <div className="mb-4">
              <input
                ref={universalFileInputRef}
                type="file"
                multiple
                accept={UNIVERSAL_ACCEPT}
                className="hidden"
                onChange={e => handleUniversalFileUpload(e.target.files)}
              />
              <button
                onClick={() => universalFileInputRef.current?.click()}
                disabled={uploadingUniversal}
                className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 text-sm"
              >
                {uploadingUniversal ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                {uploadingUniversal ? (t('common.uploading') || 'Uploading...') : (t('common.addFile') || 'Add file')}
              </button>
              <span className="ml-3 text-xs text-gray-500">
                PDF, Word, Excel, PPT, Markdown
              </span>
            </div>
          )}

          {/* File list */}
          {getUniversalAttachments().length > 0 ? (
            <div className="space-y-2">
              {getUniversalAttachments().map(att => {
                const proxyUrl = attachmentToProxyUrl(att);
                const isPdf = att.name?.toLowerCase().endsWith('.pdf');
                const isMarkdown = /\.(md|markdown)$/.test(att.name?.toLowerCase() || '');
                return (
                  <div key={att.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg border border-gray-200 hover:bg-gray-100 transition-colors">
                    <div className="flex items-center gap-3 min-w-0">
                      <FileText size={18} className={isPdf ? 'text-red-500' : isMarkdown ? 'text-blue-500' : 'text-gray-500'} />
                      <span className="text-sm text-gray-700 truncate">{att.name}</span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => openPreview(proxyUrl, att.name || 'file')}
                        className="p-1.5 text-gray-500 hover:text-blue-600 hover:bg-blue-50 rounded"
                        title={t('common.preview') || 'Preview'}
                      >
                        <Eye size={14} />
                      </button>
                      <button
                        onClick={() => handleDownload(proxyUrl, att.name || 'file')}
                        className="p-1.5 text-gray-500 hover:text-green-600 hover:bg-green-50 rounded"
                        title={t('common.download') || 'Download'}
                      >
                        <Download size={14} />
                      </button>
                      {!isLocked && (
                        <button
                          onClick={() => handleAttachmentDelete(att.id)}
                          className="p-1.5 text-gray-500 hover:text-red-600 hover:bg-red-50 rounded"
                          title={t('common.remove') || 'Remove'}
                        >
                          <X size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-center py-6 text-gray-400 text-sm border border-dashed border-gray-200 rounded-lg">
              {t('deliveryCenter.phaseTemplate.noAttachments') || 'No attachments'}
            </div>
          )}
        </div>
      </div>

      {/* Preview modals */}
      {previewUrl && previewType === 'pdf' && (
        <PDFPreviewModal isOpen={true} url={previewUrl} onClose={closePreview} title={previewTitle} />
      )}
      {previewUrl && previewType === 'office' && (
        <OfficeFilePreviewModal isOpen={true} url={previewUrl} fileName={previewTitle} onClose={closePreview} title={previewTitle} />
      )}
      {previewUrl && previewType === 'image' && (
        <ImagePreviewOverlay isOpen={true} imageUrl={previewUrl} imageAlt={previewTitle} onClose={closePreview} />
      )}
    </div>
  );
}
