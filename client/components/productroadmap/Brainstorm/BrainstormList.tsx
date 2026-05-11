import React, { useState, useEffect } from 'react';
import { Lightbulb, Plus, ThumbsUp, MessageSquare, MoreHorizontal, Sparkles, Trash2, Loader2, Pencil } from 'lucide-react';
import { useLanguage } from '../../../contexts/useLanguage';
import { api } from '../../../services/api';
import BrainstormDrawer from './BrainstormDrawer';
import { useNotification } from '../../../contexts/useNotification';
import ConfirmDialog from '../../uicontrols/ConfirmDialog';
import { useDialog } from '../../../hooks/useDialog';

interface Idea {
    id: string;
    title: string;
    description: string;
    votes: number;
    author_name: string;
    created_at: string;
    tags: string[];
}

const BrainstormList: React.FC = () => {
    const { t: rawT } = useLanguage();
    const t = (key: string) => {
        const value = rawT(key);
        if (value && value !== key) return value;
        const tail = key.split('.').pop() || key;
        return tail.replace(/([A-Z])/g, ' $1').replace(/[_-]/g, ' ').trim();
    };
    const { showNotification } = useNotification();
    const { dialogConfig, showDialog, closeDialog } = useDialog();
    const [ideas, setIdeas] = useState<Idea[]>([]);
    const [loading, setLoading] = useState(true);
    const [isDrawerOpen, setIsDrawerOpen] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [refreshTrigger, setRefreshTrigger] = useState(0);
    const [editingIdea, setEditingIdea] = useState<Idea | null>(null);

    useEffect(() => {
        loadIdeas();
    }, [refreshTrigger]);

    const loadIdeas = async () => {
        setLoading(true);
        try {
            const data = await api.getBrainstormIdeas();
            const mapped = data.map((item: any) => ({
                ...item,
                votes: item.votes || 0,
                tags: Array.isArray(item.tags) ? item.tags : (typeof item.tags === 'string' ? JSON.parse(item.tags) : []),
                created_at: new Date(item.created_at).toLocaleDateString()
            }));
            setIdeas(mapped);
        } catch (error) {
            console.error('Failed to load ideas', error);
            showNotification(t('roadmap.brainstorm.loadError'), 'error');
        } finally {
            setLoading(false);
        }
    };

    const handleSaveIdea = async (data: { title: string; description: string; tags: string[] }) => {
        setIsSaving(true);
        try {
            if (editingIdea) {
                await api.updateBrainstormIdea(editingIdea.id, data);
                showNotification(t('roadmap.brainstorm.updateSuccess'), 'success');
            } else {
                await api.createBrainstormIdea(data);
                showNotification(t('roadmap.brainstorm.createSuccess'), 'success');
            }
            setIsDrawerOpen(false);
            setEditingIdea(null);
            setRefreshTrigger(prev => prev + 1);
        } catch (error) {
            console.error('Failed to save idea', error);
            showNotification(t('roadmap.brainstorm.createError'), 'error');
        } finally {
            setIsSaving(false);
        }
    };

    const handleEdit = (e: React.MouseEvent, idea: Idea) => {
        e.stopPropagation();
        setEditingIdea(idea);
        setIsDrawerOpen(true);
    };

    const handleVote = async (e: React.MouseEvent, id: string) => {
        e.stopPropagation();
        try {
            const result = await api.voteBrainstormIdea(id);
            setIdeas(prev => prev.map(idea => {
                if (idea.id === id) {
                    return { ...idea, votes: result.voted ? idea.votes + 1 : Math.max(0, idea.votes - 1) };
                }
                return idea;
            }));
        } catch (error) {
            showNotification(t('roadmap.brainstorm.voteError'), 'error');
        }
    };

    const handleDelete = async (e: React.MouseEvent, id: string) => {
        e.stopPropagation();
        showDialog(
            t('roadmap.brainstorm.deleteTitle') || t('common.delete'),
            t('roadmap.brainstorm.deleteConfirm'),
            'danger',
            async () => {
                try {
                    await api.deleteBrainstormIdea(id);
                    showNotification(t('roadmap.brainstorm.deleteSuccess'), 'success');
                    setRefreshTrigger(prev => prev + 1);
                } catch (error) {
                    showNotification(t('roadmap.brainstorm.deleteError'), 'error');
                }
            },
            t('common.delete')
        );
    };

    const handleCloseDrawer = () => {
        setIsDrawerOpen(false);
        setEditingIdea(null);
    };

    return (
        <div className="bg-white rounded-xl shadow-md overflow-hidden flex flex-col relative animate-fade-in">
            {/* Header */}
            <div className="p-5 border-b border-gray-100 flex flex-col md:flex-row gap-4 justify-between items-center bg-white">
                <h3 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                    <Sparkles className="text-amber-500" size={24} />
                    {t('roadmap.brainstorm.title')}
                </h3>
                <div className="flex gap-3">
                    <button
                        onClick={() => {
                            setEditingIdea(null);
                            setIsDrawerOpen(true);
                        }}
                        className="flex items-center gap-2 bg-amber-500 text-white px-4 py-2 rounded-lg hover:bg-amber-600 transition-colors shadow-sm font-medium"
                    >
                        <Plus size={18} /> <span>{t('roadmap.brainstorm.newIdea')}</span>
                    </button>
                </div>
            </div>

            <div className="flex-1 bg-gray-50/50 p-6">
                {loading ? (
                    <div className="flex items-center justify-center h-full text-gray-400">
                        <Loader2 className="animate-spin mr-2" /> {t('roadmap.common.loading')}
                    </div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                        {ideas.map(idea => (
                            <div key={idea.id} onClick={(e) => handleEdit(e, idea)} className="border border-gray-200 rounded-xl p-5 hover:shadow-md transition-all bg-white flex flex-col h-full group relative cursor-pointer hover:border-amber-300">
                                {/* Tags */}
                                <div className="flex justify-between items-start mb-3">
                                    <div className="flex gap-2 flex-wrap">
                                        {idea.tags && idea.tags.map((tag, i) => (
                                            <span key={i} className="px-2 py-0.5 bg-gray-100 text-gray-600 text-[10px] uppercase font-bold tracking-wider rounded">{tag}</span>
                                        ))}
                                    </div>
                                    <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                        <button
                                            onClick={(e) => handleEdit(e, idea)}
                                            className="text-gray-300 hover:text-blue-500 p-1 rounded-full hover:bg-blue-50"
                                        >
                                            <Pencil size={16} />
                                        </button>
                                        <button
                                            onClick={(e) => handleDelete(e, idea.id)}
                                            className="text-gray-300 hover:text-red-500 p-1 rounded-full hover:bg-red-50"
                                        >
                                            <Trash2 size={16} />
                                        </button>
                                    </div>
                                </div>

                                {/* Body */}
                                <div className="flex-1 mb-4">
                                    <h4 className="font-bold text-gray-800 text-lg mb-2 group-hover:text-amber-600 transition-colors">{idea.title}</h4>
                                    <p className="text-gray-600 text-sm line-clamp-4 leading-relaxed">{idea.description}</p>
                                </div>

                                {/* Footer */}
                                <div className="pt-4 border-t border-gray-50 flex justify-between items-center mt-auto">
                                    <div className="flex items-center gap-2 text-xs text-gray-400">
                                        <span className="font-medium text-gray-500">{idea.author_name || t('roadmap.common.anonymous')}</span>
                                        <span>•</span>
                                        <span>{idea.created_at}</span>
                                    </div>
                                    <div className="flex items-center gap-3">
                                        <button
                                            onClick={(e) => handleVote(e, idea.id)}
                                            className="flex items-center gap-1.5 text-gray-400 hover:text-amber-600 transition-colors group/vote"
                                        >
                                            <ThumbsUp size={16} className={`group-hover/vote:scale-110 transition-transform ${idea.votes > 0 ? 'text-amber-500' : ''}`} />
                                            <span className="text-sm font-semibold">{idea.votes}</span>
                                        </button>
                                    </div>
                                </div>
                            </div>
                        ))}

                        {/* Add New Placeholder */}
                        <button
                            onClick={() => {
                                setEditingIdea(null);
                                setIsDrawerOpen(true);
                            }}
                            className="border-2 border-dashed border-gray-200 rounded-xl p-5 hover:border-amber-400 hover:bg-amber-50/10 transition-all flex flex-col items-center justify-center text-gray-400 hover:text-amber-500 min-h-[200px] group"
                        >
                            <div className="w-12 h-12 rounded-full bg-gray-50 group-hover:bg-amber-100 flex items-center justify-center mb-3 transition-colors">
                                <Plus size={24} className="group-hover:text-amber-600" />
                            </div>
                            <span className="font-medium">{t('roadmap.brainstorm.addAnother')}</span>
                        </button>
                    </div>
                )}
            </div>

            <BrainstormDrawer
                isOpen={isDrawerOpen}
                onClose={handleCloseDrawer}
                onSave={handleSaveIdea}
                isSaving={isSaving}
                initialData={editingIdea}
            />
            <ConfirmDialog {...dialogConfig} onCancel={closeDialog} />
        </div>
    );
};

export default BrainstormList;
