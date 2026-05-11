import React, { useEffect, useRef, useState } from 'react';
import { Globe, Plus, ExternalLink, Trash2, Link2 } from 'lucide-react';
import { useLanguage } from '../../../../contexts/useLanguage';
import { useNotification } from '../../../../contexts/useNotification';
import { api } from '../../../../services/api';
import StandardDrawer, { StandardDrawerFormCard, StandardDrawerFormCardTitle, STANDARD_DRAWER_FORM_CARD_CONTENT_CLASS } from '../../../uicontrols/StandardDrawer';

interface KnowledgeUrl {
    id: string;
    roadmapId: string;
    title: string;
    url: string;
    createdAt: string;
}

interface RoadmapKnowledgeProps {
    roadmapId: string | null;
    knowledge: KnowledgeUrl[];
    onKnowledgeChange: (knowledge: KnowledgeUrl[]) => void;
    showAddButton?: boolean;
    openDrawerSignal?: number;
}

const RoadmapKnowledge: React.FC<RoadmapKnowledgeProps> = ({
    roadmapId,
    knowledge,
    onKnowledgeChange,
    showAddButton = true,
    openDrawerSignal = 0
}) => {
    const { t: rawT } = useLanguage();
    const t = (key: string) => {
        const value = rawT(key);
        if (value && value !== key) return value;
        const tail = key.split('.').pop() || key;
        return tail.replace(/([A-Z])/g, ' $1').replace(/[_-]/g, ' ').trim();
    };
    const { showNotification } = useNotification();
    const [isDrawerOpen, setIsDrawerOpen] = useState(false);
    const [title, setTitle] = useState('');
    const [url, setUrl] = useState('');
    const [isSaving, setIsSaving] = useState(false);
    const lastOpenDrawerSignalRef = useRef(openDrawerSignal);

    const handleAdd = async () => {
        if (!roadmapId) {
            showNotification(t('roadmap.knowledge.saveFirst'), 'error');
            return;
        }

        if (!title.trim() || !url.trim()) {
            showNotification(t('roadmap.knowledge.enterTitleUrl'), 'error');
            return;
        }

        setIsSaving(true);
        try {
            const newKnowledge = await api.createRoadmapKnowledge(roadmapId, {
                title: title.trim(),
                url: url.trim()
            });
            onKnowledgeChange([...knowledge, newKnowledge]);
            setTitle('');
            setUrl('');
            setIsDrawerOpen(false);
            showNotification(t('roadmap.knowledge.addSuccess'), 'success');
        } catch (error) {
            console.error('Failed to add knowledge:', error);
            showNotification(t('roadmap.knowledge.addError'), 'error');
        } finally {
            setIsSaving(false);
        }
    };

    const handleDelete = async (id: string) => {
        try {
            await api.deleteRoadmapKnowledge(id);
            onKnowledgeChange(knowledge.filter(k => k.id !== id));
            showNotification(t('roadmap.knowledge.deleteSuccess'), 'success');
        } catch (error) {
            console.error('Failed to delete knowledge:', error);
            showNotification(t('roadmap.knowledge.deleteError'), 'error');
        }
    };

    const handleCancel = () => {
        setIsDrawerOpen(false);
        setTitle('');
        setUrl('');
    };

    const handleOpenDrawer = () => {
        if (!roadmapId) {
            showNotification(t('roadmap.knowledge.saveFirst'), 'error');
            return;
        }
        setIsDrawerOpen(true);
    };

    useEffect(() => {
        if (!openDrawerSignal) {
            lastOpenDrawerSignalRef.current = openDrawerSignal;
            return;
        }
        if (openDrawerSignal === lastOpenDrawerSignalRef.current) return;
        lastOpenDrawerSignalRef.current = openDrawerSignal;
        handleOpenDrawer();
         
    }, [openDrawerSignal]);

    return (
        <>
            <div className="space-y-6 animate-fade-in">
                {showAddButton && (
                    <div className="flex justify-end items-center">
                        <button
                            onClick={handleOpenDrawer}
                            disabled={!roadmapId}
                            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg transition-colors text-sm ${roadmapId
                                ? 'bg-blue-600 text-white hover:bg-blue-700'
                                : 'bg-gray-300 text-gray-500 cursor-not-allowed'
                                }`}
                        >
                            <Plus size={16} /> {t('roadmap.knowledge.add')}
                        </button>
                    </div>
                )}

                {/* Knowledge List */}
                {knowledge.length === 0 ? (
                    <div className="text-center py-12 bg-white rounded-lg border border-dashed border-gray-300">
                        <Globe size={32} className="mx-auto text-gray-300 mb-2" />
                        <p className="text-gray-500">{t('roadmap.knowledge.noLinks')}</p>
                    </div>
                ) : (
                    <div className="space-y-2">
                        {knowledge.map((item) => (
                            <div
                                key={item.id}
                                className="group flex items-center gap-4 p-4 bg-white border border-gray-200 rounded-lg hover:shadow-md hover:border-blue-200 transition-all"
                            >
                                {/* Icon */}
                                <div className="flex-shrink-0">
                                    <div className="p-2 bg-blue-50 text-blue-600 rounded-lg">
                                        <Globe size={20} />
                                    </div>
                                </div>

                                {/* Info */}
                                <div className="flex-1 min-w-0">
                                    <h4 className="font-medium text-gray-900">{item.title}</h4>
                                    <a
                                        href={item.url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="text-sm text-blue-600 hover:underline truncate block"
                                    >
                                        {item.url}
                                    </a>
                                </div>

                                {/* Actions */}
                                <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                    <a
                                        href={item.url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="flex items-center gap-1.5 px-3 py-1.5 text-sm text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                                    >
                                        <ExternalLink size={16} />
                                        <span>{t('roadmap.knowledge.open')}</span>
                                    </a>
                                    <button
                                        onClick={() => handleDelete(item.id)}
                                        className="flex items-center gap-1.5 px-3 py-1.5 text-sm text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                    >
                                        <Trash2 size={16} />
                                        <span>{t('roadmap.common.delete')}</span>
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            <StandardDrawer
                isOpen={isDrawerOpen}
                onClose={handleCancel}
                title={t('roadmap.knowledge.modalTitle')}
                subtitle={t('roadmap.knowledge.add')}
                widthClass="w-full md:w-[750px]"
                zIndexClass="z-[61]"
                backdropZIndexClass="z-[60]"
                headerGradientClass="bg-gradient-to-r from-blue-600 to-blue-700"
                footerRightActions={[
                    {
                        id: 'cancel',
                        label: t('common.cancel'),
                        onClick: handleCancel,
                        disabled: isSaving,
                        variant: 'secondary',
                    },
                    {
                        id: 'add-link',
                        label: isSaving ? t('common.loading') : t('roadmap.knowledge.add'),
                        onClick: handleAdd,
                        disabled: isSaving || !title.trim() || !url.trim(),
                        variant: 'primary',
                    },
                ]}
            >
                <div className="space-y-6">
                    <StandardDrawerFormCard className={STANDARD_DRAWER_FORM_CARD_CONTENT_CLASS}>
                        <StandardDrawerFormCardTitle icon={<Link2 size={16} />}>
                            {t('roadmap.knowledge.add')}
                        </StandardDrawerFormCardTitle>
                        <div className={STANDARD_DRAWER_FORM_CARD_CONTENT_CLASS}>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-2">
                                    Title <span className="text-red-500">*</span>
                                </label>
                                <input
                                    type="text"
                                    value={title}
                                    onChange={(e) => setTitle(e.target.value)}
                                    placeholder="e.g., API Documentation"
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                                    autoFocus
                                />
                            </div>

                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-2">
                                    URL <span className="text-red-500">*</span>
                                </label>
                                <input
                                    type="url"
                                    value={url}
                                    onChange={(e) => setUrl(e.target.value)}
                                    placeholder="https://example.com/docs"
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                                />
                                <p className="mt-1 text-xs text-gray-500">{t('roadmap.knowledge.urlHint')}</p>
                            </div>
                        </div>
                    </StandardDrawerFormCard>
                </div>
            </StandardDrawer>
        </>
    );
};

export default RoadmapKnowledge;
