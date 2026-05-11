import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, Save, Loader2, X, Plus, Upload, FileText
} from 'lucide-react';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { reportUsage } from '../../utils/reportUsage';
import { useDialog } from '../../hooks/useDialog';
import type { KnowledgeCategory, KnowledgeTag, KnowledgeEntry, KnowledgeEntryStatus, KnowledgeEntryPriority, KnowledgeAttachment } from '../../types';
import CustomerMultiSelect from '../uicontrols/CustomerMultiSelect';
import RichTextEditor from '../uicontrols/RichTextEditor';

interface CustomerqaEditorProps {
  mode?: 'create' | 'edit';
  inDrawer?: boolean;
  entryId?: number;
  formId?: string;
  hideActions?: boolean;
  onSavingChange?: (saving: boolean) => void;
  drawerTab?: 'details' | 'attachments';
  onClose?: () => void;
  onSaved?: (entryId: number) => void;
  onSaveRef?: React.MutableRefObject<(() => void) | undefined>;
}

type CustomerOption = {
  id: string;
  name?: string;
  companyName?: string;
  logo?: string;
};

const CustomerqaEditor: React.FC<CustomerqaEditorProps> = ({
  mode = 'create',
  inDrawer = false,
  entryId,
  formId,
  hideActions = false,
  onSavingChange,
  drawerTab = 'details',
  onClose,
  onSaved,
  onSaveRef
}) => {
  const { id } = useParams<{ id: string }>();
  const { t } = useLanguage();
  const { dialogConfig, showDialog, showError, showSuccess, closeDialog } = useDialog();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(mode === 'edit');
  const [saving, setSaving] = useState(false);
  const [categories, setCategories] = useState<KnowledgeCategory[]>([]);
  const [tags, setTags] = useState<KnowledgeTag[]>([]);
  const [customerOptions, setCustomerOptions] = useState<CustomerOption[]>([]);
  const [isLoadingCustomerOptions, setIsLoadingCustomerOptions] = useState(false);
  
  // Form state
  const [title, setTitle] = useState('');
  const [problemDescription, setProblemDescription] = useState('');
  const [solution, setSolution] = useState('');
  const [status, setStatus] = useState<KnowledgeEntryStatus>('draft');
  const [priority, setPriority] = useState<KnowledgeEntryPriority>('medium');
  const [categoryId, setCategoryId] = useState<number | ''>('');
  const [customerIds, setCustomerIds] = useState<string[]>([]);
  const [selectedTags, setSelectedTags] = useState<number[]>([]);
  const [changeSummary, setChangeSummary] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [existingAttachments, setExistingAttachments] = useState<KnowledgeAttachment[]>([]);

  const targetId = entryId ?? (id ? Number(id) : undefined);
  const isNew = mode === 'create' || id === 'new';

  useEffect(() => {
    loadReferenceData();
    if (!isNew && targetId) {
      loadEntry();
    }
  }, [id, mode, targetId]);

  const loadReferenceData = async () => {
    try {
      setIsLoadingCustomerOptions(true);
      const [categoriesData, tagsData, customersRes] = await Promise.all([
        api.getKnowledgeCategories(),
        api.getKnowledgeTags(),
        api.getCustomers({ limit: 1000 })
      ]);
      const rawCustomers = customersRes?.data || (Array.isArray(customersRes) ? customersRes : []);
      const normalizedCustomers = Array.isArray(rawCustomers)
        ? rawCustomers.map((customer: any) => ({
            id: String(customer.id),
            name: customer.name,
            companyName:
              customer.shortName ||
              customer.short_name ||
              customer.companyName ||
              customer.company_name ||
              customer.name,
            logo: customer.logo
          }))
        : [];
      setCategories(categoriesData || []);
      setTags(tagsData || []);
      setCustomerOptions(normalizedCustomers);
    } catch (error) {
      console.error('Error loading reference data:', error);
    } finally {
      setIsLoadingCustomerOptions(false);
    }
  };

  const loadEntry = async () => {
    try {
      setLoading(true);
      if (!targetId) return;
      const entry = await api.getKnowledgeEntry(targetId);
      if (entry) {
        setTitle(entry.title);
        setProblemDescription(entry.problemDescription || '');
        setSolution(entry.solution || '');
        setStatus(entry.status);
        setPriority(entry.priority);
        setCategoryId(entry.categoryId || '');
        setCustomerIds(entry.customers?.map(c => String(c.id)) || []);
        setSelectedTags(entry.tagIds || []);
        setExistingAttachments(entry.attachments ?? []);
      }
    } catch (error) {
      console.error('Error loading knowledge entry:', error);
      showError(t('common.error') || 'Failed to load entry');
    } finally {
      setLoading(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const newFiles = Array.from(e.target.files);
      const validFiles: File[] = [];
      const invalidFiles: string[] = [];

      newFiles.forEach(file => {
        if (file.size > 5 * 1024 * 1024) {
          invalidFiles.push(`${file.name} (exceeds 5MB)`);
        } else {
          validFiles.push(file);
        }
      });

      if (invalidFiles.length > 0) {
        showError(`${t('knowledge.fileError') || 'Some files were rejected'}: ${invalidFiles.join(', ')}`);
      }

      setFiles(prev => [...prev, ...validFiles]);
      
      // Reset input value to allow selecting same file again if needed
      e.target.value = ''; 
    }
  };

  const removeFile = (index: number) => {
    setFiles(prev => prev.filter((_, i) => i !== index));
  };

  const removeExistingAttachment = async (att: KnowledgeAttachment) => {
    try {
      await api.deleteKnowledgeAttachment(att.id);
      setExistingAttachments(prev => prev.filter(a => a.id !== att.id));
      showSuccess(t('knowledge.attachmentRemoved') || 'Attachment removed');
    } catch (error) {
      console.error('Error removing attachment:', error);
      showError(t('knowledge.removeAttachmentFailed') || 'Failed to remove attachment');
    }
  };

  const handleCancel = () => {
    if (inDrawer) {
      onClose?.();
      return;
    }
    navigate(-1);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!title.trim()) {
      showError(t('knowledge.titleRequired') || 'Title is required');
      return;
    }

    try {
      setSaving(true);
      onSavingChange?.(true);
      
      const formData = new FormData();
      formData.append('title', title);
      formData.append('problemDescription', problemDescription);
      formData.append('solution', solution);
      formData.append('status', status);
      formData.append('priority', priority);
      if (categoryId) formData.append('categoryId', String(categoryId));
      if (customerIds.length > 0) {
        formData.append('customerIds', JSON.stringify(customerIds));
      }
      if (selectedTags.length > 0) {
        formData.append('tagIds', JSON.stringify(selectedTags));
      }
      if (!isNew && changeSummary) {
        formData.append('changeSummary', changeSummary);
      }
      
      // Add files
      files.forEach(file => {
        formData.append('attachments', file);
      });

      if (isNew) {
        const created = await api.createKnowledgeEntry(formData);
        if (created?.attachments) setExistingAttachments(created.attachments);
        setFiles([]);
        reportUsage('KNOWLEDGE', 'create');
        showSuccess(t('knowledge.created') || 'Knowledge entry created');
        if (inDrawer) {
          onSaved?.(created.id);
          if (!onSaved) onClose?.();
        } else {
          navigate(`/knowledge/${created.id}`);
        }
      } else {
        if (!targetId) {
          showError(t('common.error') || 'Failed to save entry');
          return;
        }
        const updated = await api.updateKnowledgeEntry(targetId, formData);
        if (updated?.attachments) setExistingAttachments(updated.attachments);
        setFiles([]);
        reportUsage('KNOWLEDGE', 'edit');
        showSuccess(t('knowledge.updated') || 'Knowledge entry updated');
        if (inDrawer) {
          onSaved?.(targetId);
          if (!onSaved) onClose?.();
        } else {
          navigate(`/knowledge/${targetId}`);
        }
      }
    } catch (error) {
      console.error('Error saving knowledge entry:', error);
      showError(t('common.error') || 'Failed to save entry');
    } finally {
      setSaving(false);
      onSavingChange?.(false);
    }
  };

  // Expose save handler for drawer footer
  useEffect(() => {
    if (onSaveRef) {
      onSaveRef.current = handleSubmit;
    }
  }, [onSaveRef, handleSubmit]);

  const toggleTag = (tagId: number) => {
    setSelectedTags(prev => 
      prev.includes(tagId) 
        ? prev.filter(id => id !== tagId)
        : [...prev, tagId]
    );
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="animate-spin text-blue-600" size={48} />
      </div>
    );
  }

  return (
    <div className={`${inDrawer ? 'max-w-none' : 'max-w-4xl mx-auto'} space-y-6`}>
      {/* Header */}
      {!inDrawer && (
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={handleCancel}
          className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
        >
          <ArrowLeft size={20} className="text-gray-500" />
        </button>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            {isNew 
              ? (t('knowledge.create') || 'New Knowledge Entry')
              : (t('knowledge.edit') || 'Edit Knowledge Entry')
            }
          </h1>
          <p className="text-gray-500 mt-1">
            {isNew 
              ? (t('knowledge.createSubtitle') || 'Record a new customer issue and solution')
              : (t('knowledge.editSubtitle') || 'Update the knowledge entry')
            }
          </p>
        </div>
      </div>
      )}

      {/* Form */}
      <form id={formId} onSubmit={handleSubmit} className="space-y-6">
        {/* Basic Info */}
        {(!inDrawer || drawerTab === 'details') && (
        <>
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 space-y-4">
          <h2 className="text-lg font-semibold text-gray-900">{t('knowledge.basicInfo') || 'Basic Information'}</h2>
          
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              {t('knowledge.title') || 'Title'} <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder={t('knowledge.titlePlaceholder') || 'Enter a descriptive title...'}
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {t('knowledge.status') || 'Status'}
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as KnowledgeEntryStatus)}
                className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="draft">{t('knowledge.status.draft') || 'Draft'}</option>
                <option value="published">{t('knowledge.status.published') || 'Published'}</option>
                <option value="archived">{t('knowledge.status.archived') || 'Archived'}</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {t('knowledge.priority') || 'Priority'}
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as KnowledgeEntryPriority)}
                className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="low">{t('knowledge.priority.low') || 'Low'}</option>
                <option value="medium">{t('knowledge.priority.medium') || 'Medium'}</option>
                <option value="high">{t('knowledge.priority.high') || 'High'}</option>
                <option value="urgent">{t('knowledge.priority.urgent') || 'Urgent'}</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {t('knowledge.category') || 'Category'}
              </label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value ? Number(e.target.value) : '')}
                className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">{t('common.select') || 'Select...'}</option>
                {categories.map(cat => (
                  <option key={cat.id} value={cat.id}>{cat.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {t('knowledge.customer') || 'Related Customer'}
              </label>
              <CustomerMultiSelect
                customers={customerOptions}
                selectedIds={customerIds}
                onChange={(ids) => setCustomerIds(ids)}
                placeholder={t('knowledge.customerPlaceholder') || 'Select customers...'}
                disabled={isLoadingCustomerOptions}
              />
            </div>
          </div>

          {/* Tags */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              {t('knowledge.tags') || 'Tags'}
            </label>
            <div className="flex flex-wrap gap-2">
              {tags.map(tag => (
                <button
                  key={tag.id}
                  type="button"
                  onClick={() => toggleTag(tag.id)}
                  className={`px-3 py-1 rounded-full text-sm transition-colors ${
                    selectedTags.includes(tag.id)
                      ? 'bg-blue-600 text-white'
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                  style={tag.color && !selectedTags.includes(tag.id) ? { backgroundColor: tag.color + '20', color: tag.color } : undefined}
                >
                  {tag.name}
                </button>
              ))}
            </div>
          </div>
        </div>
        </>
        )}

        {/* Content */}
        {(!inDrawer || drawerTab === 'details') && (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 space-y-4">
          <h2 className="text-lg font-semibold text-gray-900">{t('knowledge.content') || 'Content'}</h2>
          
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              {t('knowledge.problemDescription') || 'Problem Description'}
            </label>
            <RichTextEditor
              value={problemDescription}
              onChange={setProblemDescription}
              className="min-h-[200px]"
              placeholder={t('knowledge.problemPlaceholder') || 'Describe the problem or issue...'}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              {t('knowledge.solution') || 'Solution'}
            </label>
            <RichTextEditor
              value={solution}
              onChange={setSolution}
              className="min-h-[300px]"
              placeholder={t('knowledge.solutionPlaceholder') || 'Describe the solution...'}
            />
          </div>
        </div>
        )}

        {/* Attachments */}
        {(!inDrawer || drawerTab === 'attachments') && (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 space-y-4">
          <h2 className="text-lg font-semibold text-gray-900">{t('knowledge.attachments') || 'Attachments'}</h2>
          
          <div className="border-2 border-dashed border-gray-200 rounded-lg p-6 text-center">
            <input
              type="file"
              id={`file-upload-${targetId ?? 'new'}`}
              multiple
              onChange={handleFileChange}
              className="hidden"
              accept=".md,.pdf,.docx,.jpg,.jpeg,.png,.gif,.webp,.mp4,.webm,.ogg,.mov"
            />
            <label
              htmlFor={`file-upload-${targetId ?? 'new'}`}
              className="cursor-pointer flex flex-col items-center"
            >
              <Upload size={32} className="text-gray-400 mb-2" />
              <span className="text-sm text-gray-600">
                {t('knowledge.uploadHint') || 'Click to upload files or drag and drop'}
              </span>
            </label>
          </div>

          {existingAttachments.length > 0 && (
            <div className="space-y-2">
              <p className="text-sm font-medium text-gray-700">{t('knowledge.existingAttachments') || 'Existing attachments'}</p>
              {existingAttachments.map((att) => (
                <div key={att.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                  <div className="flex items-center gap-2">
                    <FileText size={16} className="text-gray-400" />
                    <span className="text-sm text-gray-700">{att.fileName}</span>
                    <span className="text-xs text-gray-400">
                      {att.fileSize != null ? `(${(att.fileSize / 1024).toFixed(1)} KB)` : ''}
                    </span>
                  </div>
                  {!isNew && (
                    <button
                      type="button"
                      onClick={() => removeExistingAttachment(att)}
                      className="p-1 text-gray-400 hover:text-red-500"
                      title={t('knowledge.removeAttachment') || 'Remove attachment'}
                    >
                      <X size={16} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {files.length > 0 && (
            <div className="space-y-2">
              <p className="text-sm font-medium text-gray-700">{t('knowledge.newAttachments') || 'New files to upload'}</p>
              {files.map((file, index) => (
                <div key={index} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                  <div className="flex items-center gap-2">
                    <FileText size={16} className="text-gray-400" />
                    <span className="text-sm text-gray-700">{file.name}</span>
                    <span className="text-xs text-gray-400">({(file.size / 1024).toFixed(1)} KB)</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeFile(index)}
                    className="p-1 text-gray-400 hover:text-red-500"
                  >
                    <X size={16} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
        )}

        {/* Change Summary (edit mode only) */}
        {!isNew && (!inDrawer || drawerTab === 'details') && (
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
            <label className="block text-sm font-medium text-gray-700 mb-1">
              {t('knowledge.changeSummary') || 'Change Summary'}
            </label>
            <input
              type="text"
              value={changeSummary}
              onChange={(e) => setChangeSummary(e.target.value)}
              className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder={t('knowledge.changeSummaryPlaceholder') || 'Briefly describe what changed...'}
            />
          </div>
        )}

        {/* Actions */}
        {!hideActions && (
          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={handleCancel}
              className="px-6 py-2 border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
            >
              {t('common.cancel') || 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex items-center gap-2 px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50"
            >
              {saving ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  {t('common.saving') || 'Saving...'}
                </>
              ) : (
                <>
                  <Save size={16} />
                  {t('common.save') || 'Save'}
                </>
              )}
            </button>
          </div>
        )}
      </form>
    </div>
  );
};

export default CustomerqaEditor;
