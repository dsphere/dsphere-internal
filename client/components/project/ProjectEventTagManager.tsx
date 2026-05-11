import React, { useState, useEffect } from 'react';
import { Plus, Edit3, Trash2, X, Save, Tag } from 'lucide-react';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { useDialog } from '../../hooks/useDialog';
import type { ProjectEventTag } from '../../types';

interface ProjectEventTagManagerProps {
  isOpen: boolean;
  onClose: () => void;
  onChange?: () => void;
}

const ProjectEventTagManager: React.FC<ProjectEventTagManagerProps> = ({ isOpen, onClose, onChange }) => {
  const { t } = useLanguage();
  const { showNotification } = useNotification();
  const { dialogConfig, showDialog, showError, closeDialog } = useDialog();
  const [tags, setTags] = useState<ProjectEventTag[]>([]);
  const [loading, setLoading] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [formName, setFormName] = useState('');

  useEffect(() => {
    if (isOpen) loadTags();
  }, [isOpen]);

  const loadTags = async () => {
    try {
      setLoading(true);
      const data = await api.getProjectEventTags();
      setTags(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Error loading tags:', error);
      setTags([]);
    } finally {
      setLoading(false);
    }
  };

  const resetForm = () => {
    setFormName('');
    setEditingId(null);
    setIsCreating(false);
  };

  const handleEdit = (tag: ProjectEventTag) => {
    setFormName(tag.name);
    setEditingId(tag.id);
    setIsCreating(false);
  };

  const handleDelete = (tag: ProjectEventTag) => {
    showDialog(
      t('project.eventTag.deleteConfirm'),
      t('project.eventTag.deleteConfirmMessage'),
      'danger',
      async () => {
        try {
          await api.deleteProjectEventTag(tag.id);
          loadTags();
          if (onChange) onChange();
        } catch (error) {
          console.error('Error deleting tag:', error);
          showError(t('common.error'));
        }
        closeDialog();
      },
      t('common.delete')
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = String(formName ?? '').trim();
    if (!name) {
      showError(t('common.required') || 'Required');
      return;
    }
    try {
      if (editingId) {
        await api.updateProjectEventTag(editingId, { name });
      } else {
        await api.createProjectEventTag({ name });
      }
      resetForm();
      await loadTags();
      if (onChange) onChange();
      if (!editingId) showNotification(t('common.created') || 'Created', 'success');
    } catch (error: any) {
      console.error('Error saving tag:', error);
      const msg = error?.response?.data?.error || error?.data?.error || error?.message;
      showError(msg || t('common.error') || 'Error');
    }
  };

  if (!isOpen) return null;

  return (
    <>
      <div className="fixed inset-0 bg-black/30 backdrop-blur-sm z-40" onClick={onClose} />
      <div className="fixed inset-y-0 right-0 w-full max-w-md bg-white shadow-2xl z-50 flex flex-col animate-slide-in">
        <div className="px-6 py-4 border-b border-gray-100 bg-gradient-to-r from-indigo-600 to-indigo-700 flex justify-between items-center">
          <div className="flex items-center gap-2 text-white">
            <Tag size={20} />
            <h2 className="text-lg font-bold">{t('project.eventTag.manage')}</h2>
          </div>
          <button onClick={onClose} className="p-2 text-white hover:bg-white/20 rounded-full transition-colors">
            <X size={20} />
          </button>
        </div>

        <div className="p-4 border-b border-gray-100 bg-gray-50">
          <form onSubmit={handleSubmit} className="flex gap-2">
            <input
              type="text"
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              placeholder={t('project.eventTag.namePlaceholder')}
              autoFocus={isCreating}
              aria-label={t('project.eventTag.namePlaceholder')}
            />
            <button
              type="submit"
              className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors text-sm font-medium flex items-center gap-1 disabled:opacity-50"
              disabled={!String(formName ?? '').trim()}
            >
              {editingId ? <Save size={14} /> : <Plus size={14} />}
              {editingId ? t('common.save') : t('common.create')}
            </button>
            {editingId && (
              <button type="button" onClick={resetForm} className="px-3 py-2 text-gray-500 hover:bg-gray-200 rounded-lg text-sm">
                {t('common.cancel')}
              </button>
            )}
          </form>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {loading && tags.length === 0 ? (
            <div className="flex justify-center items-center h-32">
              <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-indigo-600" />
            </div>
          ) : tags.length === 0 ? (
            <div className="text-center py-12 text-gray-500">
              <Tag size={32} className="mx-auto mb-3 text-gray-300" />
              <p>{t('common.noData')}</p>
            </div>
          ) : (
            <div className="space-y-2">
              {tags.map((tag) => (
                <div
                  key={tag.id}
                  className={`flex items-center justify-between p-3 rounded-lg border transition-all ${
                    editingId === tag.id
                      ? 'bg-indigo-50 border-indigo-200 ring-1 ring-indigo-200'
                      : 'bg-white border-gray-200 hover:border-indigo-200 hover:shadow-sm'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-indigo-50 flex items-center justify-center text-indigo-500">
                      <Tag size={14} />
                    </div>
                    <div>
                      <h4 className="font-medium text-gray-900 text-sm">{tag.name}</h4>
                      <p className="text-xs text-gray-400">{tag.usageCount || 0} {t('common.usages')}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button onClick={() => handleEdit(tag)} className="p-1.5 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-md transition-colors">
                      <Edit3 size={14} />
                    </button>
                    <button onClick={() => handleDelete(tag)} className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors">
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      {/* ConfirmDialog rendered via useDialog hook */}
      {dialogConfig.isOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/30">
          <div className="bg-white rounded-xl shadow-xl p-6 max-w-sm mx-4">
            <h3 className="text-lg font-semibold mb-2">{dialogConfig.title}</h3>
            <p className="text-sm text-gray-600 mb-4">{dialogConfig.message}</p>
            <div className="flex justify-end gap-3">
              <button onClick={closeDialog} className="px-4 py-2 text-sm text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50">
                {t('common.cancel')}
              </button>
              <button onClick={dialogConfig.onConfirm} className="px-4 py-2 text-sm text-white bg-red-600 rounded-lg hover:bg-red-700">
                {dialogConfig.confirmText}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default ProjectEventTagManager;
