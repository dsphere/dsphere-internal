import React, { useState, useEffect } from 'react';
import { Plus, Edit3, Trash2, X, Save, Tag } from 'lucide-react';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useDialog } from '../../hooks/useDialog';
import type { KnowledgeTag } from '../../types';

interface CustomerqaTagManagerProps {
  onChange?: () => void;
}

const CustomerqaTagManager: React.FC<CustomerqaTagManagerProps> = ({ onChange }) => {
  const { t } = useLanguage();
  const { showDialog, showError, showSuccess } = useDialog();
  
  const [tags, setTags] = useState<KnowledgeTag[]>([]);
  const [loading, setLoading] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  
  // Form state
  const [formData, setFormData] = useState<{
    name: string;
  }>({
    name: '',
  });

  useEffect(() => {
    loadTags();
  }, []);

  const loadTags = async () => {
    try {
      setLoading(true);
      const data = await api.getKnowledgeTags();
      setTags(data);
    } catch (error) {
      console.error('Error loading tags:', error);
      showError(t('common.error') || 'Failed to load tags');
    } finally {
      setLoading(false);
    }
  };

  const resetForm = () => {
    setFormData({ name: '' });
    setEditingId(null);
    setIsCreating(false);
  };

  const handleCreate = () => {
    resetForm();
    setIsCreating(true);
  };

  const handleEdit = (tag: KnowledgeTag) => {
    setFormData({
      name: tag.name,
    });
    setEditingId(tag.id);
    setIsCreating(false);
  };

  const handleDelete = (tag: KnowledgeTag) => {
    showDialog(
      t('knowledge.tag.deleteConfirm') || 'Delete Tag',
      t('knowledge.tag.deleteConfirmMessage') || 'Are you sure you want to delete this tag?',
      'danger',
      async () => {
        try {
          await api.deleteKnowledgeTag(tag.id);
          showSuccess(t('knowledge.tag.deleted') || 'Tag deleted successfully');
          loadTags();
          if (onChange) onChange();
        } catch (error) {
          console.error('Error deleting tag:', error);
          showError(t('common.error') || 'Failed to delete tag');
        }
      },
      t('common.delete') || 'Delete'
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!formData.name.trim()) {
      showError(t('common.required') || 'Name is required');
      return;
    }

    try {
      if (editingId) {
        await api.updateKnowledgeTag(editingId, {
          name: formData.name,
        });
        showSuccess(t('knowledge.tag.updated') || 'Tag updated successfully');
      } else {
        await api.createKnowledgeTag({
          name: formData.name,
        });
        showSuccess(t('knowledge.tag.created') || 'Tag created successfully');
      }
      resetForm();
      loadTags();
      if (onChange) onChange();
    } catch (error) {
      console.error('Error saving tag:', error);
      showError(t('common.error') || 'Failed to save tag');
    }
  };

  return (
    <div className="bg-white rounded-lg shadow-sm border border-gray-200 h-full flex flex-col">
      <div className="p-4 border-b border-gray-200 flex justify-between items-center bg-gray-50">
        <h3 className="font-medium text-gray-900 flex items-center gap-2">
          <Tag size={18} className="text-gray-500" />
          {t('knowledge.tag.manage') || 'Manage Tags'}
        </h3>
        {!isCreating && !editingId && (
          <button
            onClick={handleCreate}
            className="flex items-center gap-1 text-sm text-blue-600 hover:text-blue-700 font-medium bg-blue-50 px-3 py-1.5 rounded-lg hover:bg-blue-100 transition-colors"
          >
            <Plus size={16} />
            {t('knowledge.tag.create') || 'New Tag'}
          </button>
        )}
      </div>
      
      <div className="flex-1 overflow-hidden flex">
        {/* List Section */}
        <div className={`flex-1 overflow-y-auto p-4 ${(isCreating || editingId) ? 'w-1/2 border-r border-gray-200' : 'w-full'}`}>
          {loading && tags.length === 0 ? (
            <div className="flex justify-center items-center h-32">
              <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-600"></div>
            </div>
          ) : tags.length === 0 ? (
            <div className="text-center py-12 text-gray-500">
              <p>{t('common.noData') || 'No tags found'}</p>
            </div>
          ) : (
            <div className="space-y-2">
              {tags.map((tag) => (
                <div
                  key={tag.id}
                  className={`flex items-center justify-between p-3 rounded-lg border transition-all ${
                    editingId === tag.id 
                      ? 'bg-blue-50 border-blue-200 ring-1 ring-blue-200' 
                      : 'bg-white border-gray-200 hover:border-blue-200 hover:shadow-sm'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-500">
                      <Tag size={16} />
                    </div>
                    <div>
                      <h4 className="font-medium text-gray-900">{tag.name}</h4>
                      <p className="text-xs text-gray-500">
                        {tag.usageCount || 0} {t('common.usages') || 'usages'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => handleEdit(tag)}
                      className="p-1.5 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-md transition-colors"
                    >
                      <Edit3 size={14} />
                    </button>
                    <button
                      onClick={() => handleDelete(tag)}
                      className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Form Section */}
        {(isCreating || editingId) && (
          <div className="w-1/2 p-4 bg-gray-50 flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <h4 className="font-medium text-gray-900">
                {isCreating 
                  ? (t('knowledge.tag.create') || 'New Tag') 
                  : (t('knowledge.tag.edit') || 'Edit Tag')}
              </h4>
              <button onClick={resetForm} className="text-gray-400 hover:text-gray-600">
                <X size={18} />
              </button>
            </div>
            
            <form onSubmit={handleSubmit} className="flex-1 flex flex-col">
              <div className="space-y-4 flex-1">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    {t('knowledge.tag.name') || 'Tag Name'} <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder={t('knowledge.tag.name') || 'Tag Name'}
                    autoFocus
                  />
                </div>
              </div>
              
              <div className="pt-4 mt-4 border-t border-gray-200 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={resetForm}
                  className="px-4 py-2 text-sm text-gray-700 hover:bg-gray-200 rounded-lg transition-colors"
                >
                  {t('common.cancel') || 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium"
                >
                  <Save size={16} />
                  {isCreating ? (t('common.create') || 'Create') : (t('common.save') || 'Save')}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};

export default CustomerqaTagManager;
