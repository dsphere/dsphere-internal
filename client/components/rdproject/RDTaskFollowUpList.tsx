import React from 'react';
import { Edit, MessageSquare, Plus, Trash2 } from 'lucide-react';
import { RDTaskFollowUp } from '../../types';
import RDTaskActivityRenderer, { parseActivityContent } from './RDTaskActivityRenderer';
import UserNameAvatar from '../uicontrols/UserNameAvatar';

interface RDTaskFollowUpListProps {
    followUps: RDTaskFollowUp[];
    loading: boolean;
    currentUserId?: string | number;
    currentUserRole?: string;
    onEdit: (followUp: RDTaskFollowUp) => void;
    onDelete: (followUpId: string) => void;
    onAdd?: () => void;
    onContentClick?: (e: React.MouseEvent<HTMLDivElement>) => void;
    t: (key: string) => string;
    showAddButton?: boolean;
    contentClassName?: string;
    readOnlyActions?: boolean;
}

const RDTaskFollowUpList: React.FC<RDTaskFollowUpListProps> = ({
    followUps,
    loading,
    currentUserId,
    currentUserRole,
    onEdit,
    onDelete,
    onAdd,
    onContentClick,
    t,
    showAddButton = false,
    contentClassName = 'text-gray-700 text-sm pl-10 prose prose-sm max-w-none',
    readOnlyActions = false
}) => {
    return (
        <div className="space-y-4">
            {showAddButton && (
                <div className="flex justify-end">
                    <button
                        type="button"
                        onClick={onAdd}
                        className="px-3 py-1.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium flex items-center gap-1.5"
                    >
                        <Plus size={14} /> {t('rdtask.drawer.followup.addFollowup')}
                    </button>
                </div>
            )}

            {loading ? (
                <div className="text-center py-8 text-gray-500 text-sm">{t('rdtask.drawer.followup.loading')}</div>
            ) : followUps.length === 0 ? (
                <div className="text-center py-12 text-gray-400">
                    <MessageSquare size={32} className="mx-auto mb-2 opacity-20" />
                    <p className="text-sm">{t('rdtask.drawer.followup.noFollowups')}</p>
                </div>
            ) : (
                followUps.map((fu) => {
                    const canEdit = !readOnlyActions && (String(fu.userId) === String(currentUserId) || currentUserRole === 'Admin');
                    const fuName = fu.userName || t('rdtask.drawer.followup.unknownUser');
                    return (
                        <div key={fu.id} className="bg-white p-4 rounded-lg shadow-sm border border-gray-100 group">
                            <div className="flex justify-between items-start mb-2">
                                <div className="flex items-center gap-2">
                                    <UserNameAvatar
                                        name={fuName}
                                        avatarUrl={fu.userAvatar}
                                        avatarSize={32}
                                        className="shrink-0"
                                        textClassName="hidden"
                                    />
                                    <div>
                                        <p className="text-sm font-medium text-gray-900">{fuName}</p>
                                        <p className="text-xs text-gray-500">{new Date(fu.createdAt).toLocaleString()}</p>
                                    </div>
                                </div>
                                {canEdit && (
                                    <div className="flex gap-1">
                                        <button
                                            onClick={() => onEdit(fu)}
                                            className="text-gray-400 hover:text-blue-600 opacity-0 group-hover:opacity-100 transition-all p-1"
                                            title={t('common.edit')}
                                        >
                                            <Edit size={14} />
                                        </button>
                                        <button
                                            onClick={() => onDelete(fu.id)}
                                            className="text-gray-400 hover:text-red-600 opacity-0 group-hover:opacity-100 transition-all p-1"
                                            title={t('common.delete')}
                                        >
                                            <Trash2 size={14} />
                                        </button>
                                    </div>
                                )}
                            </div>
                            {(() => {
                                const activity = parseActivityContent(fu.content);
                                if (activity) return <div className="pl-10"><RDTaskActivityRenderer activity={activity} /></div>;
                                return (
                                    <div
                                        className={contentClassName}
                                        onClick={onContentClick}
                                        dangerouslySetInnerHTML={{ __html: fu.content }}
                                    />
                                );
                            })()}
                        </div>
                    );
                })
            )}
        </div>
    );
};

export default RDTaskFollowUpList;
