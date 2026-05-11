import React from 'react';
import { useLanguage } from '../../../../contexts/useLanguage';
import { RoadmapMeeting, SalesMember } from '../../../../types';
import MemberMultiSelect from '../../../uicontrols/MemberMultiSelect';
import DatePicker from '../../../uicontrols/DatePicker';

interface RoadmapMeetingModalProps {
    isOpen: boolean;
    onClose: () => void;
    meeting: Partial<RoadmapMeeting> | null;
    setMeeting: React.Dispatch<React.SetStateAction<Partial<RoadmapMeeting> | null>>;
    onSave: () => void;
    members: SalesMember[];
}

const RoadmapMeetingModal: React.FC<RoadmapMeetingModalProps> = ({
    isOpen,
    onClose,
    meeting,
    setMeeting,
    onSave,
    members
}) => {
    const { t: rawT } = useLanguage();
    const t = (key: string) => {
        const value = rawT(key);
        if (value && value !== key) return value;
        const tail = key.split('.').pop() || key;
        return tail.replace(/([A-Z])/g, ' $1').replace(/[_-]/g, ' ').trim();
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
            <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg p-6 animate-scale-in">
                <h3 className="text-lg font-bold text-gray-800 mb-4">
                    {meeting?.id ? t('roadmap.meetings.editTitle') : t('roadmap.meetings.add')}
                </h3>
                <div className="space-y-4">
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('roadmap.meetings.title')}</label>
                        <input
                            type="text"
                            value={meeting?.title || ''}
                            onChange={(e) => setMeeting(prev => prev ? ({ ...prev, title: e.target.value }) : null)}
                            placeholder={t('roadmap.meetings.titlePlaceholder')}
                            className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none"
                        />
                    </div>
                    <DatePicker
                        label={t('roadmap.meetings.date')}
                        value={meeting?.date || ''}
                        onChange={(value) => setMeeting(prev => prev ? ({ ...prev, date: value }) : null)}
                        placeholder={t('roadmap.drawer.selectDate')}
                    />
                    <div>
                        <MemberMultiSelect
                            members={members}
                            selectedIds={meeting?.attendees || []}
                            onChange={(selectedIds) => {
                                setMeeting(prev => prev ? ({
                                    ...prev,
                                    attendees: selectedIds.map(id => String(id))
                                }) : null);
                            }}
                            label={t('roadmap.meetings.attendees')}
                            placeholder={t('roadmap.meetings.attendeesPlaceholder')}
                        />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('roadmap.meetings.summary')}</label>
                        <textarea
                            value={meeting?.summary || ''}
                            onChange={(e) => setMeeting(prev => prev ? ({ ...prev, summary: e.target.value }) : null)}
                            placeholder={t('roadmap.meetings.summaryPlaceholder')}
                            rows={3}
                            className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none resize-none"
                        />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('roadmap.meetings.decisions')}</label>
                        <textarea
                            value={meeting?.decisions || ''}
                            onChange={(e) => setMeeting(prev => prev ? ({ ...prev, decisions: e.target.value }) : null)}
                            placeholder={t('roadmap.meetings.decisionsPlaceholder')}
                            rows={3}
                            className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none resize-none bg-green-50 border-green-200"
                        />
                    </div>
                </div>
                <div className="mt-6 flex justify-end gap-3">
                    <button
                        onClick={onClose}
                        className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors font-medium"
                    >
                        {t('roadmap.common.cancel')}
                    </button>
                    <button
                        onClick={onSave}
                        className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium"
                    >
                        {t('roadmap.meetings.save')}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default RoadmapMeetingModal;
