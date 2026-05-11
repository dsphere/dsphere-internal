
import React, { useState } from 'react';
import { Ticket, TicketComment } from '../../types';
import { useLanguage } from '../../contexts/useLanguage';
import { useAuth } from '../../contexts/useAuth';
import { MessageSquare, Calendar } from 'lucide-react';
import RichTextEditor from '../uicontrols/RichTextEditor';
import { api } from '../../services/api';
import StandardDrawer from '../uicontrols/StandardDrawer';

interface TicketProgressDrawerProps {
    isOpen: boolean;
    ticket: Ticket | null;
    commentToEdit?: TicketComment | null;
    onClose: () => void;
    onCommentAdded?: () => void;
}

const TicketProgressDrawer: React.FC<TicketProgressDrawerProps> = ({
    isOpen,
    ticket,
    commentToEdit,
    onClose,
    onCommentAdded
}) => {
    const { t } = useLanguage();
    const { user } = useAuth();
    const [newComment, setNewComment] = useState('');
    const [selectedDate, setSelectedDate] = useState<string>(() => {
        const now = new Date();
        now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
        return now.toISOString().slice(0, 16);
    });

    React.useEffect(() => {
        if (isOpen) {
            if (commentToEdit) {
                setNewComment(commentToEdit.content);
                const date = new Date(commentToEdit.createdAt);
                date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
                setSelectedDate(date.toISOString().slice(0, 16));
            } else {
                setNewComment('');
                const now = new Date();
                now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
                setSelectedDate(now.toISOString().slice(0, 16));
            }
        }
    }, [isOpen, commentToEdit]);

    const handleSave = async () => {
        if (!ticket?.id || !newComment.trim() || !user?.id) return;
        try {
            if (commentToEdit) {
                await api.updateTicketComment(
                    commentToEdit.id,
                    newComment,
                    new Date(selectedDate).toISOString()
                );
            } else {
                await api.createTicketComment({
                    ticketId: ticket.id,
                    userId: user.id,
                    content: newComment,
                    createdAt: new Date(selectedDate).toISOString()
                });
            }

            setNewComment('');
            // Reset to current local time
            const now = new Date();
            now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
            setSelectedDate(now.toISOString().slice(0, 16));

            if (onCommentAdded) {
                onCommentAdded(); // Notify parent to refresh
            }
            onClose(); // Close drawer after successful comment
        } catch (error) {
            console.error('Failed to save comment:', error);
        }
    };



    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={onClose}
            title={commentToEdit ? t('ticket.progress.editComment') : t('ticket.progress.title')}
            subtitle={ticket?.title}
            headerIcon={<MessageSquare size={24} />}
            widthClass="w-full md:w-[600px]"
            headerGradientClass="bg-gradient-to-r from-purple-600 to-purple-700"
            footerRightActions={[
                {
                    id: 'close',
                    label: t('common.close'),
                    onClick: onClose,
                    variant: 'secondary',
                },
            ]}
        >
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                <div>
                    <label className="text-sm font-semibold text-gray-700 mb-4 block">
                        {commentToEdit ? t('ticket.progress.editComment') : t('ticket.progress.addComment')}
                    </label>
                    <div className="mb-4">
                        <label className="text-xs font-medium text-gray-500 mb-1 block">
                            {t('ticket.progress.date')}
                        </label>
                        <div className="relative">
                            <input
                                type="datetime-local"
                                value={selectedDate}
                                onChange={(e) => setSelectedDate(e.target.value)}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 outline-none transition-all pl-10 appearance-none bg-white"
                            />
                            <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={16} />
                        </div>
                    </div>
                    <RichTextEditor
                        value={newComment}
                        onChange={setNewComment}
                        placeholder={t('ticket.progress.placeholder')}
                        className="mb-3"
                    />
                    <button
                        type="button"
                        onClick={handleSave}
                        disabled={!newComment.trim()}
                        className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed font-medium"
                    >
                        {commentToEdit ? t('ticket.progress.saveUpdate') : t('ticket.progress.addComment')}
                    </button>
                </div>
            </div>
        </StandardDrawer>
    );
};

export default TicketProgressDrawer;
