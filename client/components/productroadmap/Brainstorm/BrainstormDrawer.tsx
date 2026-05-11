import React, { useState, useEffect } from 'react';
import { useLanguage } from '../../../contexts/useLanguage';
import { useNotification } from '../../../contexts/useNotification';
import { X, Save } from 'lucide-react';
import StandardDrawer from '../../uicontrols/StandardDrawer';

interface BrainstormDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    onSave: (data: { title: string; description: string; tags: string[] }) => Promise<void>;
    isSaving: boolean;
    initialData?: { title: string; description: string; tags: string[] } | null;
}

const BrainstormDrawer: React.FC<BrainstormDrawerProps> = ({
    isOpen,
    onClose,
    onSave,
    isSaving,
    initialData
}) => {
    const { t: rawT } = useLanguage();
    const t = (key: string) => {
        const value = rawT(key);
        if (value && value !== key) return value;
        const tail = key.split('.').pop() || key;
        return tail.replace(/([A-Z])/g, ' $1').replace(/[_-]/g, ' ').trim();
    };
    const { showNotification } = useNotification();
    const [title, setTitle] = useState('');
    const [description, setDescription] = useState('');
    const [tags, setTags] = useState<string[]>([]);
    const [tagInput, setTagInput] = useState('');

    useEffect(() => {
        if (isOpen) {
            if (initialData) {
                setTitle(initialData.title);
                setDescription(initialData.description || '');
                setTags(initialData.tags || []);
            } else {
                setTitle('');
                setDescription('');
                setTags([]);
            }
        }
    }, [isOpen, initialData]);

    if (!isOpen) return null;

    const handleSave = () => {
        if (!title.trim()) {
            showNotification(t('roadmap.brainstorm.titleRequired'), 'error');
            return;
        }
        onSave({ title, description, tags });
    };

    const handleTagKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'Enter' && tagInput.trim()) {
            e.preventDefault();
            if (!tags.includes(tagInput.trim())) {
                setTags([...tags, tagInput.trim()]);
            }
            setTagInput('');
        }
    };

    const removeTag = (tagToRemove: string) => {
        setTags(tags.filter(tag => tag !== tagToRemove));
    };

    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={onClose}
            title={initialData ? (t('roadmap.common.edit') + ' Idea') : t('roadmap.brainstorm.newIdea')}
            widthClass="w-full md:w-[600px]"
            headerGradientClass="bg-gradient-to-r from-purple-600 to-purple-700"
            footer={
                <>
                    <button
                        onClick={onClose}
                        className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors font-medium"
                    >
                        {t('roadmap.drawer.cancel')}
                    </button>
                    <button
                        onClick={handleSave}
                        disabled={isSaving}
                        className="px-6 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors shadow-lg shadow-purple-900/20 font-medium flex items-center gap-2 disabled:opacity-70"
                    >
                        {isSaving ? (
                            <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        ) : (
                            <Save size={18} />
                        )}
                        {isSaving ? t('roadmap.drawer.saving') : t('roadmap.drawer.save')}
                    </button>
                </>
            }
        >
            <div className="space-y-6">
                <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                        {t('roadmap.brainstorm.ideaTitle')} <span className="text-red-500">*</span>
                    </label>
                    <input
                        type="text"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 transition-shadow"
                        placeholder={t('roadmap.brainstorm.titlePlaceholder')}
                    />
                </div>

                <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                        {t('roadmap.brainstorm.description')}
                    </label>
                    <textarea
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        rows={6}
                        className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 transition-shadow resize-none"
                        placeholder={t('roadmap.brainstorm.descPlaceholder')}
                    />
                </div>

                <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                        {t('roadmap.brainstorm.tags')}
                    </label>
                    <div className="flex flex-wrap gap-2 mb-2">
                        {tags.map(tag => (
                            <span key={tag} className="bg-purple-50 text-purple-700 px-2 py-1 rounded-md text-sm border border-purple-100 flex items-center gap-1">
                                {tag}
                                <button onClick={() => removeTag(tag)} className="hover:text-purple-900"><X size={14} /></button>
                            </span>
                        ))}
                    </div>
                    <input
                        type="text"
                        value={tagInput}
                        onChange={(e) => setTagInput(e.target.value)}
                        onKeyDown={handleTagKeyDown}
                        className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 transition-shadow"
                        placeholder={t('roadmap.brainstorm.tagsPlaceholder')}
                    />
                </div>
            </div>
        </StandardDrawer>
    );
};

export default BrainstormDrawer;
