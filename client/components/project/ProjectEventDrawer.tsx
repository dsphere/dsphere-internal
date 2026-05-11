import React, { useState, useEffect, useRef } from 'react';
import { X, Save, Tag, Plus, Loader2, Edit2, Trash2, Check } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import RichTextEditor from '../uicontrols/RichTextEditor';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import StandardDrawer from '../uicontrols/StandardDrawer';
import { useDialog } from '../../hooks/useDialog';
import { api } from '../../services/api';
import type { ProjectEventTag } from '../../types';

interface ProjectEventDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    initialData: {
        id?: string;
        type: string;
        description: string;
        tags?: ProjectEventTag[];
    } | null;
    onSave: (data: any) => Promise<void>;
    allTags?: ProjectEventTag[];
    onTagsChange?: (tags: ProjectEventTag[]) => void;
    readOnly?: boolean;
}

const EVENT_TYPES = ['Update', 'Milestone', 'Issue'];

const ProjectEventDrawer: React.FC<ProjectEventDrawerProps> = ({
    isOpen,
    onClose,
    initialData,
    onSave,
    allTags = [],
    onTagsChange,
    readOnly = false
}) => {
    const { t } = useLanguage();
    const { dialogConfig, showDialog, showError, showWarning, closeDialog } = useDialog();
    const [isSaving, setIsSaving] = useState(false);
    const [isCreatingTag, setIsCreatingTag] = useState(false);
    const [newTagName, setNewTagName] = useState('');
    const [availableTags, setAvailableTags] = useState<ProjectEventTag[]>(allTags);
    const [editingTagId, setEditingTagId] = useState<number | null>(null);
    const [editingTagName, setEditingTagName] = useState('');
    const [updatingTagId, setUpdatingTagId] = useState<number | null>(null);
    const [deletingTagId, setDeletingTagId] = useState<number | null>(null);
    const lastSyncedEventIdRef = useRef<string | null>(null);
    const [formData, setFormData] = useState({
        type: 'Update',
        description: '',
        tagIds: [] as number[]
    });

    useEffect(() => {
        setAvailableTags(allTags);
    }, [allTags]);

    useEffect(() => {
        if (!isOpen) {
            lastSyncedEventIdRef.current = null;
            return;
        }
        const incomingId = initialData?.id ?? null;
        if (lastSyncedEventIdRef.current === incomingId) return;

        if (initialData) {
            setFormData({
                type: initialData.type || 'Update',
                description: initialData.description || '',
                tagIds: (initialData.tags || []).map(t => t.id)
            });
            setNewTagName('');
            setEditingTagId(null);
            setEditingTagName('');
            lastSyncedEventIdRef.current = initialData.id ?? null;
        } else {
            setFormData({
                type: 'Update',
                description: '',
                tagIds: []
            });
            setNewTagName('');
            setEditingTagId(null);
            setEditingTagName('');
            lastSyncedEventIdRef.current = null;
        }
    }, [isOpen, initialData]);

    const toggleTag = (tagId: number) => {
        if (readOnly) return;
        setFormData(prev => ({
            ...prev,
            tagIds: prev.tagIds.includes(tagId)
                ? prev.tagIds.filter(id => id !== tagId)
                : [...prev.tagIds, tagId]
        }));
    };

    const handleCreateTag = async () => {
        if (readOnly) return;
        const name = newTagName.trim();
        if (!name) return;

        const existingTag = availableTags.find((tag) => tag.name.trim().toLowerCase() === name.toLowerCase());
        if (existingTag) {
            setFormData((prev) => ({
                ...prev,
                tagIds: prev.tagIds.includes(existingTag.id) ? prev.tagIds : [...prev.tagIds, existingTag.id]
            }));
            setNewTagName('');
            return;
        }

        setIsCreatingTag(true);
        try {
            const createdTag = await api.createProjectEventTag({ name });
            const nextTags = [...availableTags, createdTag];
            setAvailableTags(nextTags);
            onTagsChange?.(nextTags);
            setFormData((prev) => ({
                ...prev,
                tagIds: prev.tagIds.includes(createdTag.id) ? prev.tagIds : [...prev.tagIds, createdTag.id]
            }));
            setNewTagName('');
        } catch (error: any) {
            if (error?.status === 409 || error?.response?.status === 409) {
                // Conflict means same tag exists already in backend; refresh list and auto-select it.
                try {
                    const refreshedTags = await api.getProjectEventTags();
                    setAvailableTags(refreshedTags || []);
                    onTagsChange?.(refreshedTags || []);
                    const duplicate = (refreshedTags || []).find((tag: ProjectEventTag) => tag.name.trim().toLowerCase() === name.toLowerCase());
                    if (duplicate) {
                        setFormData((prev) => ({
                            ...prev,
                            tagIds: prev.tagIds.includes(duplicate.id) ? prev.tagIds : [...prev.tagIds, duplicate.id]
                        }));
                        setNewTagName('');
                        return;
                    }
                } catch (refreshError) {
                    console.error('Failed to refresh tags after duplicate conflict:', refreshError);
                }
                showWarning(t('project.eventTag.namePlaceholder'));
                return;
            }
            console.error('Failed to create tag:', error);
            showError(t('project.history.alert.saveFailed'));
        } finally {
            setIsCreatingTag(false);
        }
    };

    const startEditingTag = (tag: ProjectEventTag) => {
        if (readOnly) return;
        setEditingTagId(tag.id);
        setEditingTagName(tag.name);
    };

    const cancelEditingTag = () => {
        setEditingTagId(null);
        setEditingTagName('');
    };

    const saveEditedTag = async (tagId: number) => {
        if (readOnly) return;
        const name = editingTagName.trim();
        if (!name) {
            showWarning(t('project.eventTag.namePlaceholder'));
            return;
        }
        const duplicateTag = availableTags.find((tag) => tag.id !== tagId && tag.name.trim().toLowerCase() === name.toLowerCase());
        if (duplicateTag) {
            showWarning('Tag name already exists.');
            return;
        }

        setUpdatingTagId(tagId);
        try {
            const updatedTag = await api.updateProjectEventTag(tagId, { name });
            const nextTags = availableTags.map((tag) => (tag.id === tagId ? { ...tag, name: updatedTag.name } : tag));
            setAvailableTags(nextTags);
            onTagsChange?.(nextTags);
            cancelEditingTag();
        } catch (error: any) {
            if (error?.status === 409 || error?.response?.status === 409) {
                showWarning('Tag name already exists.');
                return;
            }
            console.error('Failed to update tag:', error);
            showError(t('project.history.alert.saveFailed'));
        } finally {
            setUpdatingTagId(null);
        }
    };

    const handleDeleteTag = (tag: ProjectEventTag) => {
        if (readOnly) return;
        showDialog(
            t('project.eventTag.deleteConfirm'),
            t('project.eventTag.deleteConfirmMessage'),
            'danger',
            async () => {
                setDeletingTagId(tag.id);
                try {
                    await api.deleteProjectEventTag(tag.id);
                    const nextTags = availableTags.filter((item) => item.id !== tag.id);
                    setAvailableTags(nextTags);
                    onTagsChange?.(nextTags);
                    setFormData((prev) => ({
                        ...prev,
                        tagIds: prev.tagIds.filter((id) => id !== tag.id)
                    }));
                    if (editingTagId === tag.id) cancelEditingTag();
                } catch (error) {
                    console.error('Failed to delete tag:', error);
                    showError(t('project.history.alert.saveFailed'));
                } finally {
                    setDeletingTagId(null);
                    closeDialog();
                }
            },
            t('common.delete')
        );
    };

    const handleSubmit = async () => {
        if (readOnly) return;
        const textContent = formData.description.replace(/<[^>]*>?/gm, '').trim();
        const hasMedia = formData.description.includes('<img') || formData.description.includes('<iframe');

        if (!textContent && !hasMedia) {
            showWarning(t('project.history.alert.required'));
            return;
        }

        setIsSaving(true);
        try {
            await onSave(formData);
            onClose();
        } catch (error) {
            console.error('Failed to save event:', error);
            showError(t('project.history.alert.saveFailed'));
        } finally {
            setIsSaving(false);
        }
    };

    const title = initialData?.id ? t('project.history.edit') : t('project.history.new');

    const footerRightActions = readOnly
        ? [
              {
                  id: 'close',
                  label: t('common.cancel'),
                  onClick: onClose,
                  variant: 'secondary' as const,
                  disabled: isSaving
              }
          ]
        : [
              {
                  id: 'cancel',
                  label: t('common.cancel'),
                  onClick: onClose,
                  variant: 'secondary' as const,
                  disabled: isSaving
              },
              {
                  id: 'save',
                  label: isSaving ? t('common.saving') : t('project.history.save'),
                  onClick: handleSubmit,
                  variant: 'primary' as const,
                  disabled: isSaving,
                  icon: <Save size={16} />,
                  className: '!bg-indigo-600 hover:!bg-indigo-700'
              }
          ];

    return (
        <>
            <StandardDrawer
                isOpen={isOpen}
                onClose={onClose}
                title={title}
                subtitle={t('project.history.description')}
                headerIcon={<Tag size={22} />}
                headerGradientClass="bg-gradient-to-r from-indigo-600 to-indigo-700"
                footerRightActions={footerRightActions}
            >
                <div className="space-y-6">
                    {/* Event Type — form field (not header tabs) */}
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                            {t('project.history.form.type')} <span className="text-red-500">*</span>
                        </label>
                        <div className="flex gap-2">
                            {EVENT_TYPES.map(type => (
                                <button
                                    key={type}
                                    onClick={() => {
                                        if (readOnly) return;
                                        setFormData(prev => ({ ...prev, type }));
                                    }}
                                    disabled={readOnly}
                                    className={`flex-1 px-4 py-2.5 text-sm font-medium rounded-lg border-2 transition-all ${formData.type === type
                                        ? 'bg-indigo-50 border-indigo-500 text-indigo-700 shadow-sm'
                                        : 'bg-white border-gray-200 text-gray-600 hover:border-indigo-300 hover:bg-indigo-50/30'
                                        }`}
                                >
                                    {t(`project.history.eventType.${type}`)}
                                </button>
                            ))}
                        </div>
                        <p className="mt-2 text-xs text-gray-500">
                            <span className="font-semibold">{t('project.history.eventType.Update')}:</span> {t('project.history.typeDesc.update')} •
                            <span className="font-semibold ml-2">{t('project.history.eventType.Milestone')}:</span> {t('project.history.typeDesc.milestone')} •
                            <span className="font-semibold ml-2">{t('project.history.eventType.Issue')}:</span> {t('project.history.typeDesc.issue')}
                        </p>
                    </div>

                    {/* Tags */}
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                            {t('project.eventTag.label')}
                        </label>
                        {!readOnly && (
                        <div className="mb-3 flex items-center gap-2">
                            <input
                                type="text"
                                value={newTagName}
                                onChange={(e) => setNewTagName(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                        e.preventDefault();
                                        void handleCreateTag();
                                    }
                                }}
                                placeholder={t('project.eventTag.namePlaceholder')}
                                className="flex-1 px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                disabled={isCreatingTag}
                            />
                            <button
                                type="button"
                                onClick={() => void handleCreateTag()}
                                disabled={isCreatingTag || !newTagName.trim()}
                                className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                            >
                                {isCreatingTag ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                                {t('common.add')}
                            </button>
                        </div>
                        )}
                        {availableTags.length > 0 ? (
                            <div className="flex flex-wrap gap-2">
                                {availableTags.map(tag => (
                                    <div
                                        key={tag.id}
                                        className={`inline-flex items-center gap-1 rounded-full text-sm border pr-1 ${
                                            formData.tagIds.includes(tag.id)
                                                ? 'bg-indigo-100 text-indigo-700 border-indigo-300 shadow-sm'
                                                : 'bg-white text-gray-600 border-gray-200'
                                        }`}
                                    >
                                        {editingTagId === tag.id ? (
                                            <>
                                                <input
                                                    type="text"
                                                    value={editingTagName}
                                                    onChange={(e) => setEditingTagName(e.target.value)}
                                                    onKeyDown={(e) => {
                                                        if (e.key === 'Enter') {
                                                            e.preventDefault();
                                                            void saveEditedTag(tag.id);
                                                        }
                                                        if (e.key === 'Escape') {
                                                            e.preventDefault();
                                                            cancelEditingTag();
                                                        }
                                                    }}
                                                    className="ml-2 w-28 bg-transparent text-sm px-1 py-1 focus:outline-none"
                                                    disabled={updatingTagId === tag.id}
                                                />
                                                <button
                                                    type="button"
                                                    onClick={() => void saveEditedTag(tag.id)}
                                                    disabled={updatingTagId === tag.id}
                                                    className="p-1 rounded-full hover:bg-indigo-200 transition-colors disabled:opacity-50"
                                                    title={t('common.save')}
                                                >
                                                    {updatingTagId === tag.id ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={cancelEditingTag}
                                                    disabled={updatingTagId === tag.id}
                                                    className="p-1 rounded-full hover:bg-gray-200 transition-colors disabled:opacity-50"
                                                    title={t('common.cancel')}
                                                >
                                                    <X size={12} />
                                                </button>
                                            </>
                                        ) : (
                                            <>
                                                <button
                                                    type="button"
                                                    onClick={() => toggleTag(tag.id)}
                                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full transition-all"
                                                >
                                                    <Tag size={12} />
                                                    {tag.name}
                                                </button>
                                                {!readOnly && (
                                                    <>
                                                        <button
                                                            type="button"
                                                            onClick={() => startEditingTag(tag)}
                                                            className="p-1 rounded-full hover:bg-indigo-200 transition-colors"
                                                            title={t('common.edit')}
                                                        >
                                                            <Edit2 size={11} />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleDeleteTag(tag)}
                                                            disabled={deletingTagId === tag.id}
                                                            className="p-1 rounded-full hover:bg-red-100 text-red-600 transition-colors disabled:opacity-50"
                                                            title={t('common.delete')}
                                                        >
                                                            {deletingTagId === tag.id ? <Loader2 size={11} className="animate-spin" /> : <Trash2 size={11} />}
                                                        </button>
                                                    </>
                                                )}
                                            </>
                                        )}
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <p className="text-xs text-gray-400 italic">{t('project.eventTag.noTags')}</p>
                        )}
                    </div>

                    {/* Description */}
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                            {t('project.history.form.description')} <span className="text-red-500">*</span>
                        </label>
                        <RichTextEditor
                            value={formData.description}
                            onChange={(html) => {
                                if (readOnly) return;
                                setFormData(prev => ({ ...prev, description: html }));
                            }}
                            placeholder={t('project.history.placeholder.description')}
                            className="min-h-[300px]"
                        />
                        <p className="mt-2 text-xs text-gray-500">
                            {t('project.history.hint')}
                        </p>
                    </div>
                </div>
            </StandardDrawer>
            <ConfirmDialog {...dialogConfig} onCancel={closeDialog} />
        </>
    );
};

export default ProjectEventDrawer;
