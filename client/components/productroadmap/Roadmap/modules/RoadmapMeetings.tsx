import React from 'react';
import { Calendar, CheckCircle2, Edit2, MessageSquare, Plus, Trash2, User } from 'lucide-react';
import { useLanguage } from '../../../../contexts/useLanguage';
import { RoadmapMeeting, SalesMember } from '../../../../types';
import UserNameAvatar from '../../../uicontrols/UserNameAvatar';

interface RoadmapMeetingsProps {
    meetings: RoadmapMeeting[];
    setIsMeetingModalOpen: (value: boolean) => void;
    setEditingMeeting: (meeting: RoadmapMeeting | null) => void;
    handleDeleteMeeting: (id: string) => void;
    members: SalesMember[];
    showAddButton?: boolean;
}

const RoadmapMeetings: React.FC<RoadmapMeetingsProps> = ({
    meetings,
    setIsMeetingModalOpen,
    setEditingMeeting,
    handleDeleteMeeting,
    members,
    showAddButton = true
}) => {
    const { t: rawT } = useLanguage();
    const t = (key: string) => {
        const value = rawT(key);
        if (value && value !== key) return value;
        const tail = key.split('.').pop() || key;
        return tail.replace(/([A-Z])/g, ' $1').replace(/[_-]/g, ' ').trim();
    };

    const getAttendeeMembers = (attendees?: string[]) => {
        if (!attendees || attendees.length === 0) return [];
        return attendees.map((id) => {
            const member = members.find((m) => m.id === id);
            return {
                id,
                name: member?.name || id,
                avatarUrl: member?.avatarUrl
            };
        });
    };

    return (
        <div className="space-y-6 animate-fade-in">
            {showAddButton && (
                <div className="flex justify-end items-center">
                    <button
                        onClick={() => {
                            setEditingMeeting(null);
                            setIsMeetingModalOpen(true);
                        }}
                        className="flex items-center gap-2 px-3 py-1.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm"
                    >
                        <Plus size={16} /> {t('roadmap.meetings.add')}
                    </button>
                </div>
            )}

            {meetings.length === 0 ? (
                <div className="text-center py-12 bg-white rounded-lg border border-dashed border-gray-300">
                    <MessageSquare size={32} className="mx-auto text-gray-300 mb-2" />
                    <p className="text-gray-500">{t('roadmap.meetings.noMeetings')}</p>
                </div>
            ) : (
                <div className="space-y-4">
                    {meetings.map((meeting) => (
                        <div key={meeting.id} className="bg-white p-4 rounded-lg border border-gray-200 shadow-sm hover:shadow-md transition-shadow group relative">
                            <div className="absolute right-4 top-4 flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                <button
                                    onClick={() => {
                                        setEditingMeeting(meeting);
                                        setIsMeetingModalOpen(true);
                                    }}
                                    className="flex items-center gap-1 px-2 py-1 text-xs text-blue-600 hover:bg-blue-50 rounded transition-colors"
                                >
                                    <Edit2 size={14} />
                                    <span>{t('roadmap.common.edit')}</span>
                                </button>
                                <button
                                    onClick={() => handleDeleteMeeting(meeting.id)}
                                    className="flex items-center gap-1 px-2 py-1 text-xs text-red-600 hover:bg-red-50 rounded transition-colors"
                                >
                                    <Trash2 size={14} />
                                    <span>{t('roadmap.common.delete')}</span>
                                </button>
                            </div>
                            <h4 className="font-semibold text-gray-800 text-lg flex items-center gap-2">
                                <MessageSquare size={18} className="text-blue-500" />
                                {meeting.title}
                            </h4>
                            <div className="flex flex-wrap gap-4 mt-2 text-sm text-gray-500">
                                <span className="flex items-center gap-1">
                                    <Calendar size={14} /> {new Date(meeting.date).toLocaleDateString()}
                                </span>
                                <span className="flex items-center gap-1">
                                    <User size={14} />
                                    <span className="inline-flex items-center gap-2 flex-wrap">
                                        {getAttendeeMembers(meeting.attendees).map((member) => (
                                            <UserNameAvatar
                                                key={member.id}
                                                name={member.name}
                                                avatarUrl={member.avatarUrl}
                                                avatarSize={16}
                                                textClassName="text-xs text-gray-600"
                                            />
                                        ))}
                                    </span>
                                </span>
                            </div>
                            {meeting.summary && (
                                <div className="mt-3 p-3 bg-gray-50 rounded text-sm text-gray-700">
                                    <p className="font-medium text-xs uppercase text-gray-400 mb-1">{t('roadmap.meetings.summary')}</p>
                                    {meeting.summary}
                                </div>
                            )}
                            {meeting.decisions && (
                                <div className="mt-2 p-3 bg-green-50 rounded text-sm text-gray-700 border border-green-100">
                                    <p className="font-medium text-xs uppercase text-green-600 mb-1 flex items-center gap-1">
                                        <CheckCircle2 size={12} /> {t('roadmap.meetings.decisions')}
                                    </p>
                                    {meeting.decisions}
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};

export default RoadmapMeetings;
