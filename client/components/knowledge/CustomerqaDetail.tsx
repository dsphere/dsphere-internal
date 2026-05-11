import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, Edit3, Trash2, Eye, Clock, User, Building2, Tag, AlignLeft,
  FileText, CheckCircle2, Archive, Loader2, Paperclip,
  MessageSquare, ChevronDown, ChevronUp, Search
} from 'lucide-react';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useDialog } from '../../hooks/useDialog';
import { useAuth } from '../../contexts/useAuth';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import StandardDrawer from '../uicontrols/StandardDrawer';
import EmailVerificationDialog from '../uicontrols/EmailVerificationDialog';
import CustomerqaEditor from './CustomerqaEditor';
import type { KnowledgeEntry, KnowledgeAttachment, KnowledgeEntryStatus, KnowledgeEntryPriority } from '../../types';

const CustomerqaDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { t } = useLanguage();
  const { dialogConfig, showDialog, showError, showSuccess, closeDialog } = useDialog();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [entry, setEntry] = useState<KnowledgeEntry | null>(null);
  const [activeTab, setActiveTab] = useState<'content' | 'attachments'>('content');
  const [isEditDrawerOpen, setIsEditDrawerOpen] = useState(false);
  const [editDrawerTab, setEditDrawerTab] = useState<'details' | 'attachments'>('details');
  const [isEditSaving, setIsEditSaving] = useState(false);
  const [isDeleteVerifyOpen, setIsDeleteVerifyOpen] = useState(false);
  const [hasSavedSearch, setHasSavedSearch] = useState(false);
  const editFormId = 'knowledge-detail-edit-form';

  // Check for saved search state on mount
  useEffect(() => {
    const saved = sessionStorage.getItem('knowledge_last_search');
    setHasSavedSearch(!!saved);
  }, []);

  useEffect(() => {
    if (id) {
      loadEntry();
    }
  }, [id]);

  const loadEntry = async () => {
    try {
      setLoading(true);
      const data = await api.getKnowledgeEntry(Number(id));
      setEntry(data);
    } catch (error) {
      console.error('Error loading knowledge entry:', error);
      showError(t('common.error') || 'Failed to load knowledge entry');
    } finally {
      setLoading(false);
    }
  };

  const handleEdit = () => {
    setEditDrawerTab('details');
    setIsEditDrawerOpen(true);
  };

  const handleDelete = () => {
    if (!entry) return;
    setIsDeleteVerifyOpen(true);
  };

  const handleReturnToSearch = () => {
    const saved = sessionStorage.getItem('knowledge_last_search');
    if (saved) {
      try {
        const searchState = JSON.parse(saved);
        // Build return URL with search params
        const params = new URLSearchParams();
        if (searchState.query) params.set('q', searchState.query);
        if (searchState.selectedCategory) params.set('category', String(searchState.selectedCategory));
        if (searchState.selectedTags && searchState.selectedTags.length > 0) {
          params.set('tags', searchState.selectedTags.join(','));
        }
        navigate(`/knowledge/search?${params.toString()}`);
      } catch {
        navigate('/knowledge/search');
      }
    } else {
      navigate('/knowledge/search');
    }
  };

  const handleConfirmDeleteWithCode = async (code: string) => {
    if (!entry) return;
    const userEmail = (user?.email || '').trim();
    if (!userEmail || !code.trim()) {
      showError(t('knowledge.deleteEmailMissing') || 'Current account does not have an email for verification.');
      return;
    }

    try {
      await api.verifyActionCode(userEmail, code.trim());
    } catch (error) {
      showError(t('verification.invalidCode') || 'Invalid verification code');
      return;
    }

    setIsDeleteVerifyOpen(false);
    showDialog(
      t('knowledge.deleteConfirm') || 'Delete Entry',
      `Are you sure you want to delete "${entry.title}"?`,
      'danger',
      async () => {
        try {
          await api.deleteKnowledgeEntry(entry.id);
          showSuccess(t('common.deleted') || 'Deleted successfully');
          navigate('/knowledge');
        } catch (error) {
          showError(t('common.error') || 'Failed to delete entry');
        }
      },
      t('common.delete') || 'Delete'
    );
  };

  const getStatusBadge = (status: KnowledgeEntryStatus) => {
    const config: Record<KnowledgeEntryStatus, { color: string; icon: React.ReactNode; label: string }> = {
      draft: { color: 'bg-gray-100 text-gray-700', icon: <FileText size={14} />, label: t('knowledge.status.draft') || 'Draft' },
      published: { color: 'bg-green-100 text-green-700', icon: <CheckCircle2 size={14} />, label: t('knowledge.status.published') || 'Published' },
      archived: { color: 'bg-amber-100 text-amber-700', icon: <Archive size={14} />, label: t('knowledge.status.archived') || 'Archived' }
    };
    const c = config[status] || config.draft;
    return (
      <span className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-sm font-medium ${c.color}`}>
        {c.icon}
        {c.label}
      </span>
    );
  };

  const getPriorityBadge = (priority: KnowledgeEntryPriority) => {
    const config: Record<KnowledgeEntryPriority, { color: string; label: string }> = {
      low: { color: 'bg-gray-100 text-gray-700', label: t('knowledge.priority.low') || 'Low' },
      medium: { color: 'bg-blue-100 text-blue-700', label: t('knowledge.priority.medium') || 'Medium' },
      high: { color: 'bg-orange-100 text-orange-700', label: t('knowledge.priority.high') || 'High' },
      urgent: { color: 'bg-red-100 text-red-700', label: t('knowledge.priority.urgent') || 'Urgent' }
    };
    const c = config[priority] || config.medium;
    return (
      <span className={`inline-flex items-center px-3 py-1 rounded-full text-sm font-semibold ${c.color}`}>
        {c.label}
      </span>
    );
  };

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return '-';
    return new Date(dateStr).toLocaleString();
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="animate-spin text-blue-600" size={48} />
      </div>
    );
  }

  if (!entry) {
    return (
      <div className="flex flex-col items-center justify-center h-64">
        <FileText size={48} className="text-gray-300 mb-4" />
        <p className="text-gray-500">{t('knowledge.notFound') || 'Knowledge entry not found'}</p>
        <button
          onClick={hasSavedSearch ? handleReturnToSearch : () => navigate('/knowledge')}
          className="mt-4 text-blue-600 hover:text-blue-700"
        >
          {hasSavedSearch ? (t('knowledge.returnToSearch') || 'Return to search') : (t('common.back') || 'Back to list')}
        </button>
      </div>
    );
  }

  return (
    <>
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div className="flex items-start gap-4">
          {hasSavedSearch ? (
            <button
              onClick={handleReturnToSearch}
              className="flex items-center gap-2 px-3 py-2 hover:bg-gray-100 rounded-lg transition-colors mt-1 text-blue-600 hover:text-blue-700"
            >
              <Search size={18} />
              <span className="text-sm font-medium">{t('knowledge.returnToSearch') || 'Return to search'}</span>
            </button>
          ) : (
            <button
              onClick={() => navigate('/knowledge')}
              className="p-2 hover:bg-gray-100 rounded-lg transition-colors mt-1"
            >
              <ArrowLeft size={20} className="text-gray-500" />
            </button>
          )}
          <div>
            <h1 className="text-2xl font-bold text-gray-900">{entry.title}</h1>
            <div className="flex items-center gap-3 mt-2">
              {getStatusBadge(entry.status)}
              {getPriorityBadge(entry.priority)}
              <span className="inline-flex items-center gap-1 text-sm text-gray-500">
                <Eye size={14} />
                {entry.viewCount} {t('knowledge.views') || 'views'}
              </span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleEdit}
            className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
          >
            <Edit3 size={16} />
            {t('common.edit') || 'Edit'}
          </button>
          <button
            onClick={handleDelete}
            className="flex items-center gap-2 px-4 py-2 border border-red-200 text-red-600 rounded-lg hover:bg-red-50 transition-colors"
          >
            <Trash2 size={16} />
            {t('common.delete') || 'Delete'}
          </button>
        </div>
      </div>

      {/* Meta Info */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-blue-50 flex items-center justify-center">
              <User size={20} className="text-blue-600" />
            </div>
            <div>
              <p className="text-xs text-gray-500">{t('knowledge.author') || 'Author'}</p>
              <p className="font-medium text-gray-900">{entry.authorName || '-'}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-purple-50 flex items-center justify-center">
              <Building2 size={20} className="text-purple-600" />
            </div>
            <div>
              <p className="text-xs text-gray-500">{t('knowledge.customers') || 'Customers'}</p>
              <div className="font-medium text-gray-900 flex flex-wrap gap-1 mt-1">
                {entry.customers && entry.customers.length > 0 ? (
                  entry.customers.map(c => (
                    <span key={c.id} className="inline-flex items-center gap-1 px-2 py-0.5 bg-gray-100 rounded text-sm">
                      {c.logo && <img src={c.logo} alt="" className="w-4 h-4 rounded-sm object-cover" />}
                      <span>{c.shortName || c.companyName}</span>
                    </span>
                  ))
                ) : (
                  '-'
                )}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-green-50 flex items-center justify-center">
              <Clock size={20} className="text-green-600" />
            </div>
            <div>
              <p className="text-xs text-gray-500">{t('knowledge.createdAt') || 'Created'}</p>
              <p className="font-medium text-gray-900">{formatDate(entry.createdAt)}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-amber-50 flex items-center justify-center">
              <Clock size={20} className="text-amber-600" />
            </div>
            <div>
              <p className="text-xs text-gray-500">{t('knowledge.updatedAt') || 'Updated'}</p>
              <p className="font-medium text-gray-900">{formatDate(entry.updatedAt)}</p>
            </div>
          </div>
        </div>

        {/* Tags */}
        {entry.tags && entry.tags.length > 0 && (
          <div className="mt-4 pt-4 border-t border-gray-100">
            <div className="flex items-center gap-2 flex-wrap">
              <Tag size={16} className="text-gray-400" />
              {entry.tags.map((tag, idx) => (
                <span key={idx} className="px-3 py-1 bg-gray-100 text-gray-700 rounded-full text-sm">
                  {tag}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Content Tabs */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
        <div className="border-b border-gray-200">
          <nav className="flex">
            <button
              onClick={() => setActiveTab('content')}
              className={`px-6 py-3 text-sm font-medium border-b-2 transition-colors ${
                activeTab === 'content'
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              {t('knowledge.tab.details') || 'Details'}
            </button>
            <button
              onClick={() => setActiveTab('attachments')}
              className={`px-6 py-3 text-sm font-medium border-b-2 transition-colors ${
                activeTab === 'attachments'
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              <div className="flex items-center gap-2">
                <Paperclip size={16} />
                {t('knowledge.tab.attachments') || 'Attachments'}
                {entry.attachments && entry.attachments.length > 0 && (
                  <span className="px-2 py-0.5 bg-gray-100 rounded-full text-xs">
                    {entry.attachments.length}
                  </span>
                )}
              </div>
            </button>
          </nav>
        </div>

        <div className="p-6">
          {activeTab === 'content' && (
            <div className="space-y-6">
              {/* Problem Description */}
              <div>
                <h3 className="text-lg font-semibold text-gray-900 mb-3">
                  {t('knowledge.problemDescription') || 'Problem Description'}
                </h3>
                <div className="prose prose-sm max-w-none bg-gray-50 rounded-lg p-4">
                  {entry.problemDescription ? (
                    <div dangerouslySetInnerHTML={{ __html: entry.problemDescription }} />
                  ) : (
                    <p className="text-gray-400 italic">{t('common.noContent') || 'No content'}</p>
                  )}
                </div>
              </div>

              {/* Solution */}
              <div>
                <h3 className="text-lg font-semibold text-gray-900 mb-3">
                  {t('knowledge.solution') || 'Solution'}
                </h3>
                <div className="prose prose-sm max-w-none bg-green-50 rounded-lg p-4 border border-green-100">
                  {entry.solution ? (
                    <div dangerouslySetInnerHTML={{ __html: entry.solution }} />
                  ) : (
                    <p className="text-gray-400 italic">{t('common.noContent') || 'No content'}</p>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'attachments' && (
            <div className="space-y-4">
              {!entry.attachments || entry.attachments.length === 0 ? (
                <div className="text-center py-8">
                  <Paperclip size={48} className="mx-auto text-gray-300 mb-4" />
                  <p className="text-gray-500">{t('knowledge.noAttachments') || 'No attachments'}</p>
                </div>
              ) : (
                <div className="grid gap-3">
                  {entry.attachments.map((attachment) => (
                    <a
                      key={attachment.id}
                      href={`/api/files/${attachment.filePath}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-3 p-4 border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
                    >
                      <div className="w-10 h-10 rounded-lg bg-gray-100 flex items-center justify-center">
                        <Paperclip size={20} className="text-gray-500" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-gray-900 truncate">{attachment.fileName}</p>
                        <p className="text-sm text-gray-500">
                          {attachment.fileSize ? `${(attachment.fileSize / 1024).toFixed(1)} KB` : '-'}
                        </p>
                      </div>
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Confirm Dialog */}
      <ConfirmDialog {...dialogConfig} onCancel={closeDialog} />
      <EmailVerificationDialog
        isOpen={isDeleteVerifyOpen}
        title={t('knowledge.deleteCodeTitle') || 'Delete Verification'}
        message={t('knowledge.deleteCodeMessage') || 'A verification code will be sent to your email. Enter it to continue deletion.'}
        userEmail={user?.email || ''}
        onCancel={() => setIsDeleteVerifyOpen(false)}
        onSendCode={() => api.sendActionCode(user?.email || '', 'DELETE_KNOWLEDGE_ENTRY')}
        onConfirm={handleConfirmDeleteWithCode}
      />
    </div>
    <StandardDrawer
      isOpen={isEditDrawerOpen}
      onClose={() => {
        setIsEditDrawerOpen(false);
        setEditDrawerTab('details');
      }}
      title={t('knowledge.detail.edit') || 'Edit Knowledge Entry'}
      subtitle={t('knowledge.createSubtitle') || 'Update customer issue and solution'}
      headerIcon={<Edit3 size={18} />}
      headerTabs={
        <>
          <button
            type="button"
            onClick={() => setEditDrawerTab('details')}
            className={`py-3 border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap ${
              editDrawerTab === 'details'
                ? 'border-white text-white'
                : 'border-transparent text-blue-100 hover:text-white'
            }`}
          >
            <AlignLeft size={16} />
            {t('knowledge.tab.details') || 'Details'}
          </button>
          <button
            type="button"
            onClick={() => setEditDrawerTab('attachments')}
            className={`py-3 border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap ${
              editDrawerTab === 'attachments'
                ? 'border-white text-white'
                : 'border-transparent text-blue-100 hover:text-white'
            }`}
          >
            <Paperclip size={16} />
            {t('knowledge.tab.attachments') || 'Attachments'}
          </button>
        </>
      }
      footer={
        <>
          <button
            type="button"
            onClick={() => setIsEditDrawerOpen(false)}
            className="px-4 py-2 border border-gray-200 rounded-lg hover:bg-gray-50"
            disabled={isEditSaving}
          >
            {t('common.cancel') || 'Cancel'}
          </button>
          <button
            type="submit"
            form={editFormId}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 flex items-center gap-2"
            disabled={isEditSaving}
          >
            {isEditSaving ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                {t('common.saving') || 'Saving...'}
              </>
            ) : (
              t('common.save') || 'Save'
            )}
          </button>
        </>
      }
    >
      {entry && (
        <CustomerqaEditor
          mode="edit"
          inDrawer
          entryId={entry.id}
          formId={editFormId}
          hideActions
          drawerTab={editDrawerTab}
          onSavingChange={setIsEditSaving}
          onClose={() => setIsEditDrawerOpen(false)}
          onSaved={async () => {
            setIsEditDrawerOpen(false);
            await loadEntry();
          }}
        />
      )}
    </StandardDrawer>
    </>
  );
};

export default CustomerqaDetail;
