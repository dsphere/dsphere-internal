import React, { useState, useEffect } from 'react';
import { api } from '../../services/api';
import { Announcement } from '../../types';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { Plus, Edit2, Trash2, Megaphone, Loader2, X } from 'lucide-react';
import RichTextEditor from '../uicontrols/RichTextEditor';
import DatePicker from '../uicontrols/DatePicker';
import ConfirmDialog from '../uicontrols/ConfirmDialog';

interface AnnouncementSettingsProps {
  className?: string;
}

const AnnouncementSettings: React.FC<AnnouncementSettingsProps> = ({ className }) => {
    const { t } = useLanguage();
    const { showNotification } = useNotification();
    const [announcements, setAnnouncements] = useState<Announcement[]>([]);
    const [loading, setLoading] = useState(true);
    const [showForm, setShowForm] = useState(false);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [formData, setFormData] = useState<Partial<Announcement>>({
        title: '',
        content: '',
        type: 'info',
        isActive: true,
        startDate: '',
        endDate: ''
    });
    const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
    const [itemToDelete, setItemToDelete] = useState<string | null>(null);

    useEffect(() => {
        loadAnnouncements();
    }, []);

    const loadAnnouncements = async () => {
        try {
            setLoading(true);
            const data = await api.getAnnouncements();
            setAnnouncements(data);
        } catch (error) {
            console.error('Failed to load announcements', error);
            showNotification(t('settings.announcements.notifications.loadFailed') || 'Failed to load announcements', 'error');
        } finally {
            setLoading(false);
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        try {
            if (editingId) {
                await api.updateAnnouncement(editingId, formData);
                showNotification(t('settings.announcements.notifications.updated') || 'Announcement updated successfully', 'success');
            } else {
                await api.createAnnouncement(formData);
                showNotification(t('settings.announcements.notifications.created') || 'Announcement created successfully', 'success');
            }
            resetForm();
            loadAnnouncements();
        } catch (error) {
            console.error('Failed to save announcement', error);
            showNotification(t('settings.announcements.notifications.saveFailed') || 'Failed to save announcement', 'error');
        }
    };

    const handleEdit = (announcement: Announcement) => {
        setEditingId(announcement.id);
        setFormData({
            title: announcement.title,
            content: announcement.content,
            type: announcement.type,
            isActive: announcement.isActive,
            startDate: announcement.startDate || '',
            endDate: announcement.endDate || ''
        });
        setShowForm(true);
    };

    const handleDelete = async (id: string) => {
        setItemToDelete(id);
        setDeleteConfirmOpen(true);
    };

    const confirmDelete = async () => {
        if (!itemToDelete) return;
        try {
            await api.deleteAnnouncement(itemToDelete);
            showNotification(t('settings.announcements.notifications.deleted') || 'Announcement deleted successfully', 'success');
            loadAnnouncements();
        } catch (error) {
            console.error('Failed to delete announcement', error);
            showNotification(t('settings.announcements.notifications.deleteFailed') || 'Failed to delete announcement', 'error');
        } finally {
            setDeleteConfirmOpen(false);
            setItemToDelete(null);
        }
    };

    const resetForm = () => {
        setFormData({
            title: '',
            content: '',
            type: 'info',
            isActive: true,
            startDate: '',
            endDate: ''
        });
        setEditingId(null);
        setShowForm(false);
    };

    const getTypeColor = (type: string) => {
        switch (type) {
            case 'info': return 'bg-blue-100 text-blue-800';
            case 'success': return 'bg-green-100 text-green-800';
            case 'warning': return 'bg-yellow-100 text-yellow-800';
            case 'error': return 'bg-red-100 text-red-800';
            default: return 'bg-gray-100 text-gray-800';
        }
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center py-12">
                <Loader2 className="animate-spin text-blue-600" size={48} />
            </div>
        );
    }

    return (
        <div className={`space-y-6 ${className || ''}`}>
            {/* Drawer Annotation */}
            <div className="mb-4 p-4 bg-blue-50 border border-blue-200 rounded-xl">
                <h3 className="text-sm font-semibold text-blue-800 mb-1">
                    {t('settings.announcements.annotation.title') || 'What are Announcements?'}
                </h3>
                <p className="text-sm text-blue-600">
                    {t('settings.announcements.annotation.desc') || 'Announcements are system-wide messages displayed to all users. They can be targeted by time period and shown as info, success, warning, or error types.'}
                </p>
            </div>
            <div className="flex items-center justify-between">
                <div>
                    <h3 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
                        <Megaphone size={20} className="text-blue-600" />
                        {t('settings.tab.announcements') || 'Announcements'}
                    </h3>
                    <p className="text-sm text-gray-500 mt-1">{t('settings.announcements.subtitle') || 'Manage system-wide announcements for all users'}</p>
                </div>
                {!showForm && (
                    <button
                        onClick={() => setShowForm(true)}
                        className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                    >
                        <Plus size={18} />
                        {t('settings.announcements.new') || 'New Announcement'}
                    </button>
                )}
            </div>

            {showForm && (
                <div className="bg-gray-50 rounded-lg p-6 border border-gray-200">
                    <div className="flex items-center justify-between mb-4">
                        <h4 className="font-semibold text-gray-800">
                            {editingId ? (t('settings.announcements.edit') || 'Edit Announcement') : (t('settings.announcements.new') || 'New Announcement')}
                        </h4>
                        <button onClick={resetForm} className="text-gray-400 hover:text-gray-600">
                            <X size={20} />
                        </button>
                    </div>
                    <form onSubmit={handleSubmit} className="space-y-4">
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('settings.announcements.titleRequired') || 'Title *'}</label>
                            <input
                                type="text"
                                required
                                value={formData.title}
                                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                                placeholder={t('settings.announcements.placeholders.title') || 'Enter announcement title'}
                            />
                        </div>

                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('settings.announcements.contentRequired') || 'Content *'}</label>
                            <RichTextEditor
                                value={formData.content || ''}
                                onChange={(value) => setFormData({ ...formData, content: value })}
                                placeholder={t('settings.announcements.placeholders.content') || 'Enter announcement content'}
                                className="min-h-[200px]"
                            />
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">{t('settings.announcements.type') || 'Type'}</label>
                                <select
                                    value={formData.type}
                                    onChange={(e) => setFormData({ ...formData, type: e.target.value as any })}
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                                >
                                    <option value="info">{t('settings.announcements.type.info') || 'Info'}</option>
                                    <option value="success">{t('settings.announcements.type.success') || 'Success'}</option>
                                    <option value="warning">{t('settings.announcements.type.warning') || 'Warning'}</option>
                                    <option value="error">{t('settings.announcements.type.error') || 'Error'}</option>
                                </select>
                            </div>

                            <div className="flex items-center">
                                <label className="flex items-center gap-2 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={formData.isActive}
                                        onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                                        className="w-4 h-4 text-blue-600 rounded focus:ring-2 focus:ring-blue-500"
                                    />
                                    <span className="text-sm font-medium text-gray-700">{t('settings.status.active') || 'Active'}</span>
                                </label>
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                            <div>
                                <DatePicker
                                    label={t('settings.announcements.startDateOptional') || 'Start Date (Optional)'}
                                    value={formData.startDate || ''}
                                    onChange={(value) => setFormData({ ...formData, startDate: value })}
                                    placeholder={t('settings.announcements.placeholders.startDate') || 'Select start date'}
                                />
                            </div>

                            <div>
                                <DatePicker
                                    label={t('settings.announcements.endDateOptional') || 'End Date (Optional)'}
                                    value={formData.endDate || ''}
                                    onChange={(value) => setFormData({ ...formData, endDate: value })}
                                    min={formData.startDate}
                                    placeholder={t('settings.announcements.placeholders.endDate') || 'Select end date'}
                                />
                            </div>
                        </div>

                        <div className="flex gap-3 pt-4">
                            <button
                                type="submit"
                                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                            >
                                {editingId ? (t('common.update') || 'Update') : (t('common.create') || 'Create')} {t('settings.tab.announcements') || 'Announcement'}
                            </button>
                            <button
                                type="button"
                                onClick={resetForm}
                                className="px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 transition-colors"
                            >
                                {t('common.cancel') || 'Cancel'}
                            </button>
                        </div>
                    </form>
                </div>
            )}

            <div className="space-y-3">
                {announcements.length === 0 ? (
                    <div className="text-center py-12 text-gray-400">
                        <Megaphone size={48} className="mx-auto mb-3 text-gray-300" />
                        <p>{t('settings.announcements.empty') || 'No announcements yet. Create one to get started.'}</p>
                    </div>
                ) : (
                    announcements.map((announcement) => (
                        <div key={announcement.id} className="bg-white border border-gray-200 rounded-lg p-4 hover:shadow-md transition-shadow">
                            <div className="flex items-start justify-between">
                                <div className="flex-1">
                                    <div className="flex items-center gap-2 mb-2">
                                        <h4 className="font-semibold text-gray-800">{announcement.title}</h4>
                                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${getTypeColor(announcement.type)}`}>
                                            {announcement.type}
                                        </span>
                                        {announcement.isActive ? (
                                            <span className="px-2 py-0.5 rounded text-xs font-medium bg-green-100 text-green-800">{t('settings.status.active') || 'Active'}</span>
                                        ) : (
                                            <span className="px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-800">{t('settings.status.inactive') || 'Inactive'}</span>
                                        )}
                                    </div>
                                    <div
                                        className="text-sm text-gray-600 mb-2 prose prose-sm max-w-none"
                                        dangerouslySetInnerHTML={{ __html: announcement.content }}
                                    />
                                    {(announcement.startDate || announcement.endDate) && (
                                        <p className="text-xs text-gray-500">
                                            {announcement.startDate && `${t('settings.announcements.from') || 'From'}: ${announcement.startDate}`}
                                            {announcement.startDate && announcement.endDate && ' | '}
                                            {announcement.endDate && `${t('settings.announcements.to') || 'To'}: ${announcement.endDate}`}
                                        </p>
                                    )}
                                </div>
                                <div className="flex gap-2 ml-4">
                                    <button
                                        onClick={() => handleEdit(announcement)}
                                        className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                                        title={t('common.edit') || 'Edit'}
                                    >
                                        <Edit2 size={16} />
                                    </button>
                                    <button
                                        onClick={() => handleDelete(announcement.id)}
                                        className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                        title={t('common.delete') || 'Delete'}
                                    >
                                        <Trash2 size={16} />
                                    </button>
                                </div>
                            </div>
                        </div>
                    ))
                )}
            </div>

            <ConfirmDialog
                isOpen={deleteConfirmOpen}
                title={t('dialog.confirmDelete.title')}
                message={t('settings.confirm.deleteAnnouncement')}
                onConfirm={confirmDelete}
                onCancel={() => {
                    setDeleteConfirmOpen(false);
                    setItemToDelete(null);
                }}
                variant="danger"
                confirmText={t('common.delete')}
                cancelText={t('common.cancel')}
            />
        </div>
    );
};

export default AnnouncementSettings;
