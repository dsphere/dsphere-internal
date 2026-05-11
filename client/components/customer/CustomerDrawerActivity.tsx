
import React, { useState, useEffect } from 'react';
import { Interaction, InteractionType } from '../../types';
import { Send, Bold, Italic, List, Smile, Paperclip } from 'lucide-react';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useAuth } from '../../contexts/useAuth';
import { useDialog } from '../../hooks/useDialog';
import ConfirmDialog from '../uicontrols/ConfirmDialog';

interface CustomerDrawerActivityProps {
    customerId?: string;
    initialInteractions?: Interaction[];
}

const CustomerDrawerActivity: React.FC<CustomerDrawerActivityProps> = ({ customerId, initialInteractions = [] }) => {
    const { t } = useLanguage();
    const { user } = useAuth();
    const { dialogConfig, showError, closeDialog } = useDialog();
    const [localInteractions, setLocalInteractions] = useState<Interaction[]>([]);
    const [newNote, setNewNote] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);

    useEffect(() => {
        setLocalInteractions(initialInteractions);
    }, [initialInteractions]);

    const handleAddInteraction = async () => {
        if (!newNote.trim() || !customerId) return;

        setIsSubmitting(true);

        // Simple summary generation (first 60 chars)
        const summary = newNote.length > 60 ? newNote.substring(0, 60) + '...' : newNote;

        const interactionData = {
            type: InteractionType.Note,
            date: new Date().toISOString().split('T')[0],
            details: newNote,
            summary: summary,
            sentiment: 'Neutral' as const,
            createdBy: user?.name || t('customer.activity.unknownCreator')
        };

        try {
            const savedInteraction = await api.addInteraction(customerId, interactionData);
            setLocalInteractions(prev => [savedInteraction, ...prev]);
            setNewNote('');
        } catch (error) {
            console.error(t('customer.log.saveInteractionFailed'), error);
            showError(t('drawer.activity.error.saveInteraction'));
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <>
            <div className="p-6 space-y-6">
                {/* Friendly Editor Box */}
                <div className="bg-white rounded-xl border border-gray-200 shadow-sm focus-within:ring-2 focus-within:ring-blue-100 focus-within:border-blue-400 transition-all overflow-hidden group">
                    <textarea
                        className="w-full p-4 border-none focus:ring-0 resize-none text-sm text-gray-700 placeholder-gray-400 min-h-[120px] bg-transparent"
                        rows={3}
                        placeholder={t('detail.placeholder.note')}
                        value={newNote}
                        onChange={(e) => setNewNote(e.target.value)}
                    />
                    <div className="flex justify-between items-center px-3 py-2 bg-gray-50 border-t border-gray-100">
                        <div className="flex gap-1 items-center">
                            <button className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-200 rounded transition-colors" title={t('customer.activity.bold') || 'Bold'}>
                                <Bold size={16} />
                            </button>
                            <button className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-200 rounded transition-colors" title={t('customer.activity.italic') || 'Italic'}>
                                <Italic size={16} />
                            </button>
                            <button className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-200 rounded transition-colors" title={t('customer.activity.list') || 'List'}>
                                <List size={16} />
                            </button>
                            <div className="w-px h-4 bg-gray-300 mx-1"></div>
                            <button className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-200 rounded transition-colors" title={t('customer.activity.attach') || 'Attach'}>
                                <Paperclip size={16} />
                            </button>
                            <button className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-200 rounded transition-colors" title={t('customer.activity.emoji') || 'Emoji'}>
                                <Smile size={16} />
                            </button>
                        </div>
                        <button
                            onClick={handleAddInteraction}
                            disabled={!newNote.trim() || isSubmitting}
                            className="flex items-center gap-2 bg-blue-600 text-white px-4 py-1.5 rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors shadow-sm"
                        >
                            {isSubmitting ? <div className="animate-spin w-4 h-4 border-2 border-white border-t-transparent rounded-full"></div> : <Send size={14} />}
                            {isSubmitting ? t('drawer.activity.processing') : t('drawer.activity.log')}
                        </button>
                    </div>
                </div>

                {/* Timeline */}
                <div className="space-y-4">
                    {localInteractions.length === 0 && (
                        <p className="text-center text-gray-400 text-sm py-4">{t('drawer.activity.empty')}</p>
                    )}
                    {localInteractions.map((interaction) => (
                        <div key={interaction.id} className="flex gap-4 group">
                            <div className="flex flex-col items-center">
                                <div className={`w-8 h-8 rounded-full flex items-center justify-center text-white text-xs shadow-sm ring-4 ring-white z-10
                            ${interaction.type === InteractionType.Call ? 'bg-green-500' :
                                        interaction.type === InteractionType.Meeting ? 'bg-purple-500' :
                                            interaction.type === InteractionType.Email ? 'bg-orange-500' : 'bg-gray-500'}`}
                                >
                                    {interaction.type.charAt(0)}
                                </div>
                                <div className="h-full w-0.5 bg-gray-100 my-1 group-last:bg-transparent"></div>
                            </div>
                            <div className="bg-white p-4 rounded-xl shadow-sm border border-gray-200 flex-1 hover:border-blue-200 transition-colors">
                                <div className="flex justify-between items-start mb-1">
                                    <h4 className="font-semibold text-gray-800 text-sm">{interaction.summary}</h4>
                                    <div className="flex flex-col items-end">
                                        <span className="text-xs text-gray-400 whitespace-nowrap ml-2">{interaction.date}</span>
                                        {interaction.createdBy && (
                                            <span className="text-[10px] text-gray-400 italic mt-0.5">{t('customer.activity.by') || 'by'} {interaction.createdBy}</span>
                                        )}
                                    </div>
                                </div>
                                <p className="text-sm text-gray-600 mb-2 whitespace-pre-wrap">{interaction.details}</p>
                                {interaction.sentiment && interaction.sentiment !== 'Neutral' && (
                                    <div className="flex gap-2">
                                        <span className={`text-[10px] px-2 py-0.5 rounded-full border font-medium
                                ${interaction.sentiment === 'Positive' ? 'bg-green-50 text-green-700 border-green-200' :
                                                interaction.sentiment === 'Negative' ? 'bg-red-50 text-red-700 border-red-200' :
                                                    'bg-gray-50 text-gray-600 border-gray-200'}`}>
                                            {interaction.sentiment}
                                        </span>
                                    </div>
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            </div>
            <ConfirmDialog {...dialogConfig} onCancel={closeDialog} />
        </>
    );
};

export default CustomerDrawerActivity;
