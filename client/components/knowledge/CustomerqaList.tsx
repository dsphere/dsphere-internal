import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Search, Plus, BookOpen, Eye, Sparkles, AlignLeft, Paperclip,
  FileText, CheckCircle2, Loader2, FolderOpen, Archive, Tag, Save
} from 'lucide-react';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useAuth } from '../../contexts/useAuth';
import { useDialog } from '../../hooks/useDialog';
import { getPrivateAvatarProxyUrl } from '../../utils/avatar';
import StandardDrawer from '../uicontrols/StandardDrawer';
import TabSelector from '../uicontrols/TabSelector';
import StandardCardList, { STANDARD_CARD_LIST_STYLES } from '../uicontrols/StandardCardList';
import CardListFooterPager from '../uicontrols/CardListFooterPager';
import CustomerqaEditor from './CustomerqaEditor';
import CustomerqaAiModal from './CustomerqaAiModal';
import type { KnowledgeEntry, KnowledgeEntryStatus, KnowledgeEntryPriority, KnowledgeCategory, KnowledgeTag } from '../../types';
import { canViewPageTab } from '../../utils/accessControl';
import { KNOWLEDGE_TAB_KEY, type KnowledgeTabId } from '../../constants/permissions';

const CustomerqaList: React.FC = () => {
  const { t } = useLanguage();
  const { user } = useAuth();
  const allowedKnowledgeTabs = useMemo(() => {
    const all: KnowledgeTabId[] = ['KNOWLEDGE_BASE', 'CATEGORIES', 'TAGS'];
    return all.filter((id) => canViewPageTab(user, KNOWLEDGE_TAB_KEY, id));
  }, [user]);
  const { showError, showSuccess, showDialog } = useDialog();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const pageTabRaw = (searchParams.get('pageTab') as KnowledgeTabId) || 'KNOWLEDGE_BASE';

  const pageTab = useMemo((): KnowledgeTabId => {
    if (allowedKnowledgeTabs.length === 0) return pageTabRaw;
    if (allowedKnowledgeTabs.includes(pageTabRaw)) return pageTabRaw;
    return allowedKnowledgeTabs[0];
  }, [allowedKnowledgeTabs, pageTabRaw]);

  useEffect(() => {
    if (pageTab === pageTabRaw) return;
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      next.set('pageTab', pageTab);
      return next;
    }, { replace: true });
  }, [pageTab, pageTabRaw, setSearchParams]);

  const [entries, setEntries] = useState<KnowledgeEntry[]>([]);
  const [categories, setCategories] = useState<KnowledgeCategory[]>([]);
  const [tags, setTags] = useState<KnowledgeTag[]>([]);
  const [loading, setLoading] = useState(true);
  const [metaLoading, setMetaLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [isCreateDrawerOpen, setIsCreateDrawerOpen] = useState(false);
  const [createDrawerTab, setCreateDrawerTab] = useState<'details' | 'attachments'>('details');
  const [isAiCreateModalOpen, setIsAiCreateModalOpen] = useState(false);
  const [isCategoryDrawerOpen, setIsCategoryDrawerOpen] = useState(false);
  const [isTagDrawerOpen, setIsTagDrawerOpen] = useState(false);
  const [isSavingCategory, setIsSavingCategory] = useState(false);
  const [isSavingTag, setIsSavingTag] = useState(false);
  const [editingCategoryId, setEditingCategoryId] = useState<number | null>(null);
  const [editingTagId, setEditingTagId] = useState<number | null>(null);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryDescription, setNewCategoryDescription] = useState('');
  const [newCategoryParentId, setNewCategoryParentId] = useState<number | ''>('');
  const [newTagName, setNewTagName] = useState('');
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 0 });
  const [isSavingEntry, setIsSavingEntry] = useState(false);
  const entrySaveRef = useRef<(() => void) | undefined>(undefined);

  useEffect(() => {
    loadData();
  }, [pagination.page, pagination.limit]);

  useEffect(() => {
    if (pageTab === 'CATEGORIES') {
      loadCategories();
      return;
    }
    if (pageTab === 'TAGS') {
      loadTags();
    }
  }, [pageTab]);

  const loadData = async () => {
    try {
      setLoading(true);
      const entriesRes = await api.getKnowledgeEntries({
        query: searchTerm || undefined,
        page: pagination.page,
        limit: pagination.limit
      });

      setEntries(entriesRes.data || []);
      setPagination(prev => ({
        ...prev,
        total: entriesRes.pagination?.total || 0,
        totalPages: entriesRes.pagination?.totalPages || 0
      }));
    } catch (error) {
      console.error('Error loading knowledge entries:', error);
      showError(t('common.error') || 'Failed to load knowledge entries');
    } finally {
      setLoading(false);
    }
  };

  const loadCategories = async () => {
    try {
      setMetaLoading(true);
      const data = await api.getKnowledgeCategories();
      setCategories(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Error loading categories:', error);
      showError(t('common.error') || 'Failed to load categories');
    } finally {
      setMetaLoading(false);
    }
  };

  const loadTags = async () => {
    try {
      setMetaLoading(true);
      const data = await api.getKnowledgeTags();
      setTags(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Error loading tags:', error);
      showError(t('common.error') || 'Failed to load tags');
    } finally {
      setMetaLoading(false);
    }
  };

  const handleSearch = () => {
    setPagination(prev => ({ ...prev, page: 1 }));
    loadData();
  };

  const handleCreateNew = () => {
    setCreateDrawerTab('details');
    setIsCreateDrawerOpen(true);
  };

  const handleCreatedFromDrawer = (entryId: number) => {
    setIsCreateDrawerOpen(false);
    loadData();
    navigate(`/knowledge/${entryId}`);
  };

  const handleViewEntry = (id: number) => {
    navigate(`/knowledge/${id}`);
  };

  const handleCreateCategory = async () => {
    if (!newCategoryName.trim()) {
      showError(t('common.required') || 'Name is required');
      return;
    }

    try {
      setIsSavingCategory(true);
      if (editingCategoryId) {
        await api.updateKnowledgeCategory(editingCategoryId, {
          name: newCategoryName.trim(),
          description: newCategoryDescription || undefined,
          parentId: newCategoryParentId || undefined
        });
        showSuccess(t('knowledge.category.updated') || 'Category updated successfully');
      } else {
        await api.createKnowledgeCategory({
          name: newCategoryName.trim(),
          description: newCategoryDescription || undefined,
          parentId: newCategoryParentId || undefined
        });
        showSuccess(t('knowledge.category.created') || 'Category created successfully');
      }
      setIsCategoryDrawerOpen(false);
      setEditingCategoryId(null);
      setNewCategoryName('');
      setNewCategoryDescription('');
      setNewCategoryParentId('');
      loadCategories();
    } catch (error) {
      console.error('Error creating category:', error);
      showError(t('common.error') || 'Failed to create category');
    } finally {
      setIsSavingCategory(false);
    }
  };

  const handleCreateTag = async () => {
    if (!newTagName.trim()) {
      showError(t('common.required') || 'Name is required');
      return;
    }

    try {
      setIsSavingTag(true);
      if (editingTagId) {
        await api.updateKnowledgeTag(editingTagId, { name: newTagName.trim() });
        showSuccess(t('knowledge.tag.updated') || 'Tag updated successfully');
      } else {
        await api.createKnowledgeTag({ name: newTagName.trim() });
        showSuccess(t('knowledge.tag.created') || 'Tag created successfully');
      }
      setIsTagDrawerOpen(false);
      setEditingTagId(null);
      setNewTagName('');
      loadTags();
    } catch (error) {
      console.error('Error creating tag:', error);
      showError(t('common.error') || 'Failed to create tag');
    } finally {
      setIsSavingTag(false);
    }
  };

  const openCategoryCreateDrawer = () => {
    setEditingCategoryId(null);
    setNewCategoryName('');
    setNewCategoryDescription('');
    setNewCategoryParentId('');
    setIsCategoryDrawerOpen(true);
  };

  const openCategoryEditDrawer = (category: KnowledgeCategory) => {
    setEditingCategoryId(category.id);
    setNewCategoryName(category.name || '');
    setNewCategoryDescription(category.description || '');
    setNewCategoryParentId(category.parentId || '');
    setIsCategoryDrawerOpen(true);
  };

  const openTagCreateDrawer = () => {
    setEditingTagId(null);
    setNewTagName('');
    setIsTagDrawerOpen(true);
  };

  const openTagEditDrawer = (tag: KnowledgeTag) => {
    setEditingTagId(tag.id);
    setNewTagName(tag.name || '');
    setIsTagDrawerOpen(true);
  };

  const handleDeleteCategory = () => {
    if (!editingCategoryId) return;
    const target = categories.find(c => c.id === editingCategoryId);
    showDialog(
      t('knowledge.category.deleteConfirm') || 'Delete Category',
      t('knowledge.category.deleteConfirmMessage') || 'Are you sure you want to delete this category?',
      'danger',
      async () => {
        try {
          await api.deleteKnowledgeCategory(editingCategoryId);
          showSuccess(t('knowledge.category.deleted') || 'Category deleted successfully');
          setIsCategoryDrawerOpen(false);
          setEditingCategoryId(null);
          loadCategories();
        } catch (error) {
          console.error('Error deleting category:', error);
          showError(t('common.error') || 'Failed to delete category');
        }
      },
      t('common.delete') || 'Delete'
    );
  };

  const handleDeleteTag = () => {
    if (!editingTagId) return;
    showDialog(
      t('knowledge.tag.deleteConfirm') || 'Delete Tag',
      t('knowledge.tag.deleteConfirmMessage') || 'Are you sure you want to delete this tag?',
      'danger',
      async () => {
        try {
          await api.deleteKnowledgeTag(editingTagId);
          showSuccess(t('knowledge.tag.deleted') || 'Tag deleted successfully');
          setIsTagDrawerOpen(false);
          setEditingTagId(null);
          loadTags();
        } catch (error) {
          console.error('Error deleting tag:', error);
          showError(t('common.error') || 'Failed to delete tag');
        }
      },
      t('common.delete') || 'Delete'
    );
  };

  const handleTopTabChange = (tabId: string) => {
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      next.set('pageTab', tabId);
      return next;
    }, { replace: true });
  };

  const getStatusBadge = (status: KnowledgeEntryStatus) => {
    const config: Record<KnowledgeEntryStatus, { color: string; icon: React.ReactNode; label: string }> = {
      draft: { color: 'bg-gray-100 text-gray-700', icon: <FileText size={14} />, label: t('knowledge.status.draft') || 'Draft' },
      published: { color: 'bg-green-100 text-green-700', icon: <CheckCircle2 size={14} />, label: t('knowledge.status.published') || 'Published' },
      archived: { color: 'bg-amber-100 text-amber-700', icon: <Archive size={14} />, label: t('knowledge.status.archived') || 'Archived' }
    };
    const c = config[status] || config.draft;
    return (
      <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium ${c.color}`}>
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
      <span className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-semibold ${c.color}`}>
        {c.label}
      </span>
    );
  };

  const renderAuthor = (entry: KnowledgeEntry) => {
    const unknownText = t('common.unknown');
    const name = entry.authorName || (unknownText !== 'common.unknown' ? unknownText : 'Unknown');
    const authorUrl = getPrivateAvatarProxyUrl(entry.authorAvatarUrl);
    const authorInitials = name.slice(0, 2).toUpperCase();

    return (
      <div className="flex items-center gap-2 min-w-0" title={name}>
        {authorUrl && authorUrl.length > 10 ? (
          <img src={authorUrl} alt={name} className="w-6 h-6 rounded-full object-cover shadow-sm border border-gray-100 shrink-0" />
        ) : (
          <div className="w-6 h-6 rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 text-white flex items-center justify-center text-[9px] font-bold uppercase tracking-wide shadow-sm shrink-0">
            {authorInitials}
          </div>
        )}
        <span className="truncate max-w-[100px] text-sm text-gray-900">{name}</span>
      </div>
    );
  };

  const renderMetaAuthor = (name?: string, avatar?: string) => {
    const unknownText = t('common.unknown');
    const displayName = name || (unknownText !== 'common.unknown' ? unknownText : 'Unknown');
    const metaUrl = getPrivateAvatarProxyUrl(avatar);
    const metaInitials = displayName.slice(0, 2).toUpperCase();

    return (
      <div className="flex items-center gap-2 min-w-0" title={displayName}>
        {metaUrl && metaUrl.length > 10 ? (
          <img src={metaUrl} alt={displayName} className="w-6 h-6 rounded-full object-cover shadow-sm border border-gray-100 shrink-0" />
        ) : (
          <div className="w-6 h-6 rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 text-white flex items-center justify-center text-[9px] font-bold uppercase tracking-wide shadow-sm shrink-0">
            {metaInitials}
          </div>
        )}
        <span className="truncate max-w-[120px] text-sm text-gray-900">{displayName}</span>
      </div>
    );
  };

  const filteredEntries = useMemo(() => {
    if (!searchTerm) return entries;
    const searchLower = searchTerm.toLowerCase();
    return entries.filter(entry =>
      entry.title.toLowerCase().includes(searchLower) ||
      entry.problemDescription?.toLowerCase().includes(searchLower) ||
      entry.solution?.toLowerCase().includes(searchLower) ||
      entry.tags?.some(tag => tag.toLowerCase().includes(searchLower))
    );
  }, [entries, searchTerm]);

  if (loading && pageTab === 'KNOWLEDGE_BASE') {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="animate-spin text-blue-600" size={48} />
      </div>
    );
  }

  return (
    <>
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
            <BookOpen className="text-blue-600" size={28} />
            {t('knowledge.title') || 'Knowledge Base'}
          </h1>
          <p className="text-gray-500 text-sm mt-1">{t('knowledge.subtitle') || 'Record and reuse customer solutions'}</p>
        </div>
        {allowedKnowledgeTabs.length > 1 && (
          <div className="flex md:justify-end md:items-center">
            <TabSelector
              tabs={allowedKnowledgeTabs.map((id) => {
                if (id === 'KNOWLEDGE_BASE') {
                  return { id, label: t('knowledge.topTab.main') || 'Customer q&a', icon: <BookOpen size={18} /> };
                }
                if (id === 'CATEGORIES') {
                  return { id, label: t('knowledge.category.tab') || 'Categories', icon: <FolderOpen size={18} /> };
                }
                return { id, label: t('knowledge.tag.tab') || 'Tags', icon: <Tag size={18} /> };
              })}
              activeTab={pageTab}
              onTabChange={handleTopTabChange}
            />
          </div>
        )}
      </div>

      {pageTab === 'KNOWLEDGE_BASE' && (
      <StandardCardList
        title={t('knowledge.title') || 'Knowledge Base'}
        subtitle={t('knowledge.subtitle') || 'Record and reuse customer solutions'}
        titleIcon={<BookOpen className="text-blue-600" size={20} />}
        headerActions={
          <div className="flex items-center gap-3 w-full md:w-auto">
            <div className="relative flex-1 md:w-[440px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
              <button
                onClick={() => navigate('/knowledge/search', {
                  state: { returnTo: `${location.pathname}${location.search}` },
                })}
                className="absolute right-0 top-0 h-full px-4 bg-blue-600 text-white text-sm font-medium rounded-r-lg hover:bg-blue-700 transition-colors border-l border-blue-700"
              >
                {t('knowledge.advanced') || 'Advanced'}
              </button>
              <input
                type="text"
                placeholder={t('knowledge.searchPlaceholder') || 'Search knowledge...'}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                className="w-full pl-10 pr-28 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all"
              />
            </div>
            <button
              onClick={() => setIsAiCreateModalOpen(true)}
              className={STANDARD_CARD_LIST_STYLES.headerActionButtonSecondary}
            >
              <Sparkles size={18} />
              {t('knowledge.ai.button') || 'AI Create'}
            </button>
            <button
              onClick={handleCreateNew}
              className={STANDARD_CARD_LIST_STYLES.headerActionButtonPrimary}
            >
              <Plus size={18} />
              {t('knowledge.create') || 'New Entry'}
            </button>
          </div>
        }
      >

        {/* Table */}
        <div className="overflow-x-auto flex-1">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10">
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider w-[300px]">
                  {t('knowledge.table.title') || 'Title'}
                </th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">
                  {t('knowledge.table.category') || 'Category'}
                </th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">
                  {t('knowledge.table.status') || 'Status'}
                </th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">
                  {t('knowledge.table.priority') || 'Priority'}
                </th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">
                  {t('knowledge.table.author') || 'Author'}
                </th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">
                  {t('knowledge.table.views') || 'Views'}
                </th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">
                  {t('knowledge.table.updated') || 'Updated'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filteredEntries.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center">
                    <div className="flex flex-col items-center gap-3">
                      <BookOpen size={48} className="text-gray-300" />
                      <p className="text-gray-500">{t('knowledge.empty') || 'No knowledge entries found'}</p>
                      <button
                        onClick={handleCreateNew}
                        className="text-blue-600 hover:text-blue-700 font-medium"
                      >
                        {t('knowledge.createFirst') || 'Create your first entry'}
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredEntries.map((entry) => (
                  <tr
                    key={entry.id}
                    className="h-[76px] hover:bg-blue-50/20 transition-colors cursor-pointer group"
                    onClick={() => handleViewEntry(entry.id)}
                  >
                    <td className="px-6 py-4">
                      <div className="flex items-start gap-3">
                        <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center text-white shrink-0">
                          <BookOpen size={20} />
                        </div>
                        <div className="min-w-0">
                          <p className="font-medium text-gray-900 truncate">{entry.title}</p>
                          {entry.tags && entry.tags.length > 0 && (
                            <div className="flex items-center gap-1 mt-1 flex-wrap">
                              {entry.tags.slice(0, 3).map((tag, idx) => (
                                <span key={idx} className="inline-flex items-center px-2 py-0.5 rounded text-xs bg-gray-100 text-gray-600">
                                  {tag}
                                </span>
                              ))}
                              {entry.tags.length > 3 && (
                                <span className="text-xs text-gray-400">+{entry.tags.length - 3}</span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <span className="inline-flex items-center gap-1 text-sm text-gray-600">
                        <FolderOpen size={14} />
                        {entry.categoryName || '-'}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      {getStatusBadge(entry.status)}
                    </td>
                    <td className="px-6 py-4">
                      {getPriorityBadge(entry.priority)}
                    </td>
                    <td className="px-6 py-4">
                      {renderAuthor(entry)}
                    </td>
                    <td className="px-6 py-4">
                      <span className="inline-flex items-center gap-1 text-sm text-gray-500">
                        <Eye size={14} />
                        {entry.viewCount}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <span className="text-sm text-gray-500">
                        {entry.updatedAt ? new Date(entry.updatedAt).toLocaleDateString() : '-'}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <CardListFooterPager
          className="px-6 py-4 border-t border-gray-100 flex items-center justify-between bg-white"
          totalItems={pagination.total}
          currentPage={pagination.page}
          pageSize={pagination.limit}
          onPageChange={(p) => setPagination((prev) => ({ ...prev, page: p }))}
          onPageSizeChange={(size) => setPagination((prev) => ({ ...prev, limit: size, page: 1 }))}
          labels={{
            showing: t('common.showing') || 'Showing',
            to: t('common.to') || 'to',
            of: t('common.of') || 'of',
            results: t('knowledge.entries') || 'entries',
            page: t('common.page') || 'Page',
            go: t('customerList.pagination.go') || 'Go',
          }}
        />
      </StandardCardList>
      )}

      {pageTab === 'CATEGORIES' && (
        <StandardCardList
          title={t('knowledge.category.tab') || 'Categories'}
          subtitle={t('knowledge.category.manage') || 'Manage Categories'}
          titleIcon={<FolderOpen className="text-blue-600" size={20} />}
          headerActions={
            <button
              onClick={openCategoryCreateDrawer}
              className={STANDARD_CARD_LIST_STYLES.headerActionButtonPrimary}
            >
              <Plus size={18} />
              {t('knowledge.category.create') || 'New Category'}
            </button>
          }
        >
          {metaLoading ? (
            <div className="flex items-center justify-center h-64">
              <Loader2 className="animate-spin text-blue-600" size={40} />
            </div>
          ) : (
            <div className="overflow-x-auto flex-1">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider">
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">
                      {t('knowledge.category.name') || 'Category Name'}
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">
                      {t('knowledge.category.parent') || 'Parent Category'}
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">
                      {t('knowledge.category.description') || 'Description'}
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">
                      {t('knowledge.table.author') || 'Author'}
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">
                      {t('knowledge.table.updated') || 'Updated'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {categories.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-6 py-12 text-center text-gray-500">
                        {t('common.noData') || 'No categories found'}
                      </td>
                    </tr>
                  ) : (
                    categories.map((category) => (
                      <tr
                        key={category.id}
                        className="h-[64px] hover:bg-blue-50/20 transition-colors cursor-pointer"
                        onClick={() => openCategoryEditDrawer(category)}
                      >
                        <td className="px-6 py-4 text-sm font-medium text-gray-900">{category.name}</td>
                        <td className="px-6 py-4 text-sm text-gray-600">
                          {category.parentId
                            ? (categories.find(c => c.id === category.parentId)?.name || '-')
                            : (t('knowledge.category.none') || 'None (Top Level)')}
                        </td>
                        <td className="px-6 py-4 text-sm text-gray-600">{category.description || '-'}</td>
                        <td className="px-6 py-4">
                          {renderMetaAuthor(category.createdByName, category.createdByAvatarUrl)}
                        </td>
                        <td className="px-6 py-4 text-sm text-gray-600">
                          {category.updatedAt ? new Date(category.updatedAt).toLocaleDateString() : '-'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </StandardCardList>
      )}

      {pageTab === 'TAGS' && (
        <StandardCardList
          title={t('knowledge.tag.tab') || 'Tags'}
          subtitle={t('knowledge.tag.manage') || 'Manage Tags'}
          titleIcon={<Tag className="text-blue-600" size={20} />}
          headerActions={
            <button
              onClick={openTagCreateDrawer}
              className={STANDARD_CARD_LIST_STYLES.headerActionButtonPrimary}
            >
              <Plus size={18} />
              {t('knowledge.tag.create') || 'New Tag'}
            </button>
          }
        >
          {metaLoading ? (
            <div className="flex items-center justify-center h-64">
              <Loader2 className="animate-spin text-blue-600" size={40} />
            </div>
          ) : (
            <div className="overflow-x-auto flex-1">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider">
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">
                      {t('knowledge.tag.name') || 'Tag Name'}
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">
                      {t('knowledge.table.author') || 'Author'}
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">
                      {t('knowledge.table.updated') || 'Updated'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {tags.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="px-6 py-12 text-center text-gray-500">
                        {t('common.noData') || 'No tags found'}
                      </td>
                    </tr>
                  ) : (
                    tags.map((tag) => (
                      <tr
                        key={tag.id}
                        className="h-[64px] hover:bg-blue-50/20 transition-colors cursor-pointer"
                        onClick={() => openTagEditDrawer(tag)}
                      >
                        <td className="px-6 py-4 text-sm font-medium text-gray-900">{tag.name}</td>
                        <td className="px-6 py-4">
                          {renderMetaAuthor(tag.createdByName, tag.createdByAvatarUrl)}
                        </td>
                        <td className="px-6 py-4 text-sm text-gray-600">
                          {tag.updatedAt ? new Date(tag.updatedAt).toLocaleDateString() : '-'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </StandardCardList>
      )}
    </div>
    <StandardDrawer
      isOpen={isCreateDrawerOpen}
      onClose={() => {
        setIsCreateDrawerOpen(false);
        setCreateDrawerTab('details');
      }}
      title={t('knowledge.create') || 'New Entry'}
      subtitle={t('knowledge.createSubtitle') || 'Record a new customer issue and solution'}
      headerIcon={<BookOpen size={18} />}
      headerTabs={
        <>
          <button
            type="button"
            onClick={() => setCreateDrawerTab('details')}
            className={`py-3 border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap ${
              createDrawerTab === 'details'
                ? 'border-white text-white'
                : 'border-transparent text-blue-100 hover:text-white'
            }`}
          >
            <AlignLeft size={16} />
            {t('knowledge.tab.details') || 'Details'}
          </button>
          <button
            type="button"
            onClick={() => setCreateDrawerTab('attachments')}
            className={`py-3 border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap ${
              createDrawerTab === 'attachments'
                ? 'border-white text-white'
                : 'border-transparent text-blue-100 hover:text-white'
            }`}
          >
            <Paperclip size={16} />
            {t('knowledge.tab.attachments') || 'Attachments'}
          </button>
        </>
      }
      footerRightActions={[
        {
          id: 'cancel',
          label: t('common.cancel') || 'Cancel',
          onClick: () => {
            setIsCreateDrawerOpen(false);
            setCreateDrawerTab('details');
          },
          variant: 'secondary' as const,
        },
        {
          id: 'save',
          label: isSavingEntry ? (t('common.saving') || 'Saving...') : (t('common.save') || 'Save'),
          icon: isSavingEntry ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />,
          onClick: () => { entrySaveRef.current?.(); },
          disabled: isSavingEntry,
          variant: 'primary' as const,
        },
      ]}
    >
      <CustomerqaEditor
        mode="create"
        inDrawer
        hideActions
        drawerTab={createDrawerTab}
        onClose={() => setIsCreateDrawerOpen(false)}
        onSaved={handleCreatedFromDrawer}
        onSaveRef={entrySaveRef}
        onSavingChange={setIsSavingEntry}
      />
    </StandardDrawer>
    <CustomerqaAiModal
      isOpen={isAiCreateModalOpen}
      onClose={() => setIsAiCreateModalOpen(false)}
      onEntryCreated={async (entryId) => {
        setIsAiCreateModalOpen(false);
        await loadData();
        navigate(`/knowledge/${entryId}`);
      }}
    />
    <StandardDrawer
      isOpen={isCategoryDrawerOpen}
      onClose={() => setIsCategoryDrawerOpen(false)}
      title={editingCategoryId ? (t('knowledge.category.edit') || 'Edit Category') : (t('knowledge.category.create') || 'New Category')}
      subtitle={t('knowledge.category.manage') || 'Manage Categories'}
      headerIcon={<FolderOpen size={18} />}
      footer={
        <div className="w-full flex items-center justify-between">
          <button
            type="button"
            onClick={handleDeleteCategory}
            className={`px-4 py-2 border border-red-200 text-red-600 rounded-lg hover:bg-red-50 ${editingCategoryId ? '' : 'invisible'}`}
          >
            {t('common.delete') || 'Delete'}
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsCategoryDrawerOpen(false)}
              className="px-4 py-2 border border-gray-200 rounded-lg hover:bg-gray-50"
            >
              {t('common.cancel') || 'Cancel'}
            </button>
            <button
              type="button"
              onClick={handleCreateCategory}
              disabled={isSavingCategory}
              className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
            >
              {isSavingCategory
                ? (t('common.saving') || 'Saving...')
                : (editingCategoryId ? (t('common.save') || 'Save') : (t('common.create') || 'Create'))}
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            {t('knowledge.category.name') || 'Category Name'} <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            value={newCategoryName}
            onChange={(e) => setNewCategoryName(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            placeholder={t('knowledge.category.name') || 'Category Name'}
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            {t('knowledge.category.parent') || 'Parent Category'}
          </label>
          <select
            value={newCategoryParentId}
            onChange={(e) => setNewCategoryParentId(e.target.value ? Number(e.target.value) : '')}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">{t('knowledge.category.none') || 'None (Top Level)'}</option>
            {categories
              .filter((category) => category.id !== editingCategoryId)
              .map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            {t('knowledge.category.description') || 'Description'}
          </label>
          <textarea
            value={newCategoryDescription}
            onChange={(e) => setNewCategoryDescription(e.target.value)}
            rows={4}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            placeholder={t('knowledge.category.description') || 'Description'}
          />
        </div>
      </div>
    </StandardDrawer>
    <StandardDrawer
      isOpen={isTagDrawerOpen}
      onClose={() => setIsTagDrawerOpen(false)}
      title={editingTagId ? (t('knowledge.tag.edit') || 'Edit Tag') : (t('knowledge.tag.create') || 'New Tag')}
      subtitle={t('knowledge.tag.manage') || 'Manage Tags'}
      headerIcon={<Tag size={18} />}
      footer={
        <div className="w-full flex items-center justify-between">
          <button
            type="button"
            onClick={handleDeleteTag}
            className={`px-4 py-2 border border-red-200 text-red-600 rounded-lg hover:bg-red-50 ${editingTagId ? '' : 'invisible'}`}
          >
            {t('common.delete') || 'Delete'}
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsTagDrawerOpen(false)}
              className="px-4 py-2 border border-gray-200 rounded-lg hover:bg-gray-50"
            >
              {t('common.cancel') || 'Cancel'}
            </button>
            <button
              type="button"
              onClick={handleCreateTag}
              disabled={isSavingTag}
              className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
            >
              {isSavingTag
                ? (t('common.saving') || 'Saving...')
                : (editingTagId ? (t('common.save') || 'Save') : (t('common.create') || 'Create'))}
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            {t('knowledge.tag.name') || 'Tag Name'} <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            value={newTagName}
            onChange={(e) => setNewTagName(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            placeholder={t('knowledge.tag.name') || 'Tag Name'}
          />
        </div>
      </div>
    </StandardDrawer>
    </>
  );
};

export default CustomerqaList;
