import React from 'react';
import { useLanguage } from '../../../../contexts/useLanguage';
import { RoadmapMeeting, SalesMember } from '../../../../types';
import MemberMultiSelect from '../../../uicontrols/MemberMultiSelect';
import DatePicker from '../../../uicontrols/DatePicker';
import StandardDrawer, {
    StandardDrawerFormCard,
    StandardDrawerFormCardTitle,
    STANDARD_DRAWER_FORM_CARD_CONTENT_CLASS,
} from '../../../uicontrols/StandardDrawer';
import { CalendarDays, FileText, MessageSquare } from 'lucide-react';

interface RoadmapMeetingDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    meeting: Partial<RoadmapMeeting> | null;
    setMeeting: React.Dispatch<React.SetStateAction<Partial<RoadmapMeeting> | null>>;
    onSave: () => void;
    members: SalesMember[];
}

const RoadmapMeetingDrawer: React.FC<RoadmapMeetingDrawerProps> = ({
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
        <StandardDrawer
            isOpen={isOpen}
            onClose={onClose}
            title={meeting?.id ? t('roadmap.meetings.editTitle') : t('roadmap.meetings.add')}
            subtitle={t('roadmap.meetings.title')}
            widthClass="w-full md:w-[750px]"
            zIndexClass="z-[61]"
            backdropZIndexClass="z-[60]"
            headerGradientClass="bg-gradient-to-r from-blue-600 to-blue-700"
            footerRightActions={[
                {
                    id: 'cancel',
                    label: t('roadmap.common.cancel'),
                    onClick: onClose,
                    variant: 'secondary',
                },
                {
                    id: 'save',
                    label: t('roadmap.meetings.save'),
                    onClick: onSave,
                    variant: 'primary',
                },
            ]}
        >
            <div className="space-y-6">
                <StandardDrawerFormCard className={STANDARD_DRAWER_FORM_CARD_CONTENT_CLASS}>
                    <StandardDrawerFormCardTitle icon={<MessageSquare size={16} />}>
                        {t('roadmap.meetings.title')}
                    </StandardDrawerFormCardTitle>
                    <div className={STANDARD_DRAWER_FORM_CARD_CONTENT_CLASS}>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">
                                {t('roadmap.meetings.title')}
                            </label>
                            <input
                                type="text"
                                value={meeting?.title || ''}
                                onChange={(e) => setMeeting(prev => ({ ...prev, title: e.target.value }))}
                                placeholder={t('roadmap.meetings.titlePlaceholder')}
                                className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none transition-all"
                            />
                        </div>
                        <DatePicker
                            label={t('roadmap.meetings.date')}
                            value={meeting?.date || ''}
                            onChange={(value) => setMeeting(prev => ({ ...prev, date: value }))}
                            placeholder={t('roadmap.drawer.selectDate')}
                        />
                        <div>
                            <MemberMultiSelect
                                members={members}
                                selectedIds={meeting?.attendees || []}
                                onChange={(selectedIds) => {
                                    setMeeting(prev => ({
                                        ...prev,
                                        attendees: selectedIds.map(id => String(id))
                                    }));
                                }}
                                label={t('roadmap.meetings.attendees')}
                                placeholder={t('roadmap.meetings.attendeesPlaceholder')}
                            />
                        </div>
                    </div>
                </StandardDrawerFormCard>

                <StandardDrawerFormCard className={STANDARD_DRAWER_FORM_CARD_CONTENT_CLASS}>
                    <StandardDrawerFormCardTitle icon={<FileText size={16} />}>
                        {t('roadmap.meetings.summary')}
                    </StandardDrawerFormCardTitle>
                    <div className={STANDARD_DRAWER_FORM_CARD_CONTENT_CLASS}>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">
                                {t('roadmap.meetings.summary')}
                            </label>
                            <textarea
                                value={meeting?.summary || ''}
                                onChange={(e) => setMeeting(prev => ({ ...prev, summary: e.target.value }))}
                                placeholder={t('roadmap.meetings.summaryPlaceholder')}
                                rows={4}
                                className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none resize-none transition-all"
                            />
                        </div>

                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">
                                {t('roadmap.meetings.decisions')}
                            </label>
                            <textarea
                                value={meeting?.decisions || ''}
                                onChange={(e) => setMeeting(prev => ({ ...prev, decisions: e.target.value }))}
                                placeholder={t('roadmap.meetings.decisionsPlaceholder')}
                                rows={4}
                                className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-green-500 focus:outline-none resize-none bg-green-50 border-green-200 transition-all"
                            />
                        </div>
                    </div>
                </StandardDrawerFormCard>
            </div>
        </StandardDrawer>
    );
};

export default RoadmapMeetingDrawer;
