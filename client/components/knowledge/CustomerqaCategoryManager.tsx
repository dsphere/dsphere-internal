import React, { useState, useEffect } from 'react';
import { Plus, Edit3, Trash2, X, Save, FolderOpen, ChevronRight } from 'lucide-react';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useDialog } from '../../hooks/useDialog';
import type { KnowledgeCategory } from '../../types';

interface CustomerqaCategoryManagerProps {
  onChange?: () => void;
  // Props for backward compatibility or future flexibility
  isOpen?: boolean; 
  onClose?: () => void;
}

const CustomerqaCategoryManager: React.FC<CustomerqaCategoryManagerProps> = ({ onChange }) => {
  const { t } = useLanguage();
  const { showDialog, showError, showSuccess } = useDialog();
  
  const [categories, setCategories] = useState<KnowledgeCategory[]>([]);
  const [loading, setLoading] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  
  // Form state
  const [formData, setFormData] = useState<{
    name: string;
    description: string;
    parentId: number | null;
  }>({
    name: '',
    description: '',
    parentId: null
  });

  useEffect(() => {
    loadCategories();
  }, []);

  const loadCategories = async () => {
    try {
      setLoading(true);
      const data = await api.getKnowledgeCategories();
      setCategories(data);
    } catch (error) {
      console.error('Error loading categories:', error);
      showError(t('common.error') || 'Failed to load categories');
    } finally {
      setLoading(false);
    }
  };

  const resetForm = () => {
    setFormData({ name: '', description: '', parentId: null });
    setEditingId(null);
    setIsCreating(false);
  };

  const handleCreate = () => {
    resetForm();
    setIsCreating(true);
  };

  const handleEdit = (category: KnowledgeCategory) => {
    setFormData({
      name: category.name,
      description: category.description || '',
      parentId: category.parentId || null
    });
    setEditingId(category.id);
    setIsCreating(false);
  };

  const handleDelete = (category: KnowledgeCategory) => {
    showDialog(
      t('knowledge.category.deleteConfirm') || 'Delete Category',
      t('knowledge.category.deleteConfirmMessage') || 'Are you sure you want to delete this category?',
      'danger',
      async () => {
        try {
          await api.deleteKnowledgeCategory(category.id);
          showSuccess(t('knowledge.category.deleted') || 'Category deleted successfully');
          loadCategories();
          if (onChange) onChange();
        } catch (error) {
          console.error('Error deleting category:', error);
          showError(t('common.error') || 'Failed to delete category');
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
      if (isCreating) {
        await api.createKnowledgeCategory({
          name: formData.name,
          description: formData.description,
          parentId: formData.parentId || undefined
        });
        showSuccess(t('knowledge.category.created') || 'Category created successfully');
      } else if (editingId) {
        await api.updateKnowledgeCategory(editingId, {
          name: formData.name,
          description: formData.description,
          parentId: formData.parentId || undefined
        });
        showSuccess(t('knowledge.category.updated') || 'Category updated successfully');
      }
      
      loadCategories();
      resetForm();
      if (onChange) onChange();
    } catch (error) {
      console.error('Error saving category:', error);
      showError(t('common.error') || 'Failed to save category');
    }
  };

  return (
    <div className="bg-white rounded-lg shadow-sm border border-gray-200 h-full flex flex-col">
      <div className="p-4 border-b border-gray-200 flex justify-between items-center bg-gray-50">
        <h3 className="font-medium text-gray-900 flex items-center gap-2">
          <FolderOpen size={18} className="text-gray-500" />
          {t('knowledge.category.manage') || 'Manage Categories'}
        </h3>
        {!isCreating && !editingId && (
          <button
            onClick={handleCreate}
            className="flex items-center gap-1 text-sm text-blue-600 hover:text-blue-700 font-medium bg-blue-50 px-3 py-1.5 rounded-lg hover:bg-blue-100 transition-colors"
          >
            <Plus size={16} />
            {t('knowledge.category.create') || 'New Category'}
          </button>
        )}
      </div>
      
      <div className="flex-1 overflow-hidden flex">
        {/* List Section */}
        <div className={`flex-1 overflow-y-auto p-4 ${(isCreating || editingId) ? 'w-1/2 border-r border-gray-200' : 'w-full'}`}>
          {loading && categories.length === 0 ? (
            <div className="flex justify-center items-center h-32">
              <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-600"></div>
            </div>
          ) : categories.length === 0 ? (
            <div className="text-center py-12 text-gray-500">
              <p>{t('common.noData') || 'No categories found'}</p>
            </div>
          ) : (
            <div className="space-y-2">
              {categories.map((category) => (
                <div
                  key={category.id}
                  className={`flex items-center justify-between p-3 rounded-lg border transition-all ${
                    editingId === category.id 
                      ? 'bg-blue-50 border-blue-200 ring-1 ring-blue-200' 
                      : 'bg-white border-gray-200 hover:border-blue-200 hover:shadow-sm'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <FolderOpen size={18} className="text-blue-500" />
                    <div>
                      <div className="font-medium text-gray-900">{category.name}</div>
                      {category.description && (
                        <div className="text-xs text-gray-500 truncate max-w-[200px]">{category.description}</div>
                      )}
                      {category.parentId && (
                        <div className="text-xs text-gray-400 flex items-center gap-1 mt-0.5">
                          <ChevronRight size={10} />
                          {categories.find(c => c.id === category.parentId)?.name || 'Unknown Parent'}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => handleEdit(category)}
                      className="p-1.5 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-md transition-colors"
                    >
                      <Edit3 size={14} />
                    </button>
                    <button
                      onClick={() => handleDelete(category)}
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
                  ? (t('knowledge.category.create') || 'New Category') 
                  : (t('knowledge.category.edit') || 'Edit Category')}
              </h4>
              <button onClick={resetForm} className="text-gray-400 hover:text-gray-600">
                <X size={18} />
              </button>
            </div>
            
            <form onSubmit={handleSubmit} className="flex-1 flex flex-col">
              <div className="space-y-4 flex-1">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    {t('knowledge.category.name') || 'Category Name'} <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder={t('knowledge.category.name') || 'Category Name'}
                    autoFocus
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    {t('knowledge.category.parent') || 'Parent Category'}
                  </label>
                  <select
                    value={formData.parentId || ''}
                    onChange={(e) => setFormData({ ...formData, parentId: e.target.value ? Number(e.target.value) : null })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">{t('knowledge.category.none') || 'None (Top Level)'}</option>
                    {categories
                      .filter(c => c.id !== editingId) // Prevent selecting self as parent
                      .map(category => (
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
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    rows={4}
                    placeholder={t('knowledge.category.description') || 'Description'}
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

export default CustomerqaCategoryManager;
