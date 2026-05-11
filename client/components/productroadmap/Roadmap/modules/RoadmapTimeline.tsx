import React from 'react';
import { Calendar, CalendarDays } from 'lucide-react';
import { useLanguage } from '../../../../contexts/useLanguage';
import { RoadmapFeature } from '../../../../types';
import UserNameAvatar from '../../../uicontrols/UserNameAvatar';

interface RoadmapTimelineProps {
    timelineGroups: [string, RoadmapFeature[]][];
}

const RoadmapTimeline: React.FC<RoadmapTimelineProps> = ({
    timelineGroups
}) => {
    const { t: rawT } = useLanguage();
    const t = (key: string) => {
        const value = rawT(key);
        if (value && value !== key) return value;
        const tail = key.split('.').pop() || key;
        return tail.replace(/([A-Z])/g, ' $1').replace(/[_-]/g, ' ').trim();
    };

    const getFeatureStatusColor = (status: string) => {
        switch (status) {
            case 'Planned': return 'bg-gray-100 text-gray-700';
            case 'In Progress': return 'bg-blue-100 text-blue-700';
            case 'Completed': return 'bg-green-100 text-green-700';
            case 'Delayed': return 'bg-orange-100 text-orange-700';
            case 'Cancelled': return 'bg-red-100 text-red-700';
            default: return 'bg-gray-100 text-gray-700';
        }
    };

    return (
        <div className="space-y-6 animate-fade-in pb-8 relative min-h-[300px]">
            {/* Vertical Line */}
            {timelineGroups.length > 0 && (
                <div className="absolute left-[19px] top-6 bottom-0 w-0.5 bg-gray-200" />
            )}

            {timelineGroups.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-64 text-gray-400">
                    <CalendarDays size={48} className="mb-4 opacity-20" />
                    <p>{t('roadmap.timeline.noEvents')}</p>
                    <p className="text-sm mt-2">{t('roadmap.timeline.linkRequirementsHint')}</p>
                </div>
            ) : (
                timelineGroups.map(([key, groupFeatures]) => (
                    <div key={key} className="relative pl-12">
                        {/* Dot */}
                        <div className="absolute left-[13px] top-3.5 w-3.5 h-3.5 rounded-full bg-blue-600 border-2 border-white shadow-sm z-10" />

                        <h3 className="text-sm font-bold text-gray-500 uppercase tracking-wider mb-3 pt-2">
                            {key === 'Unscheduled' ? 'Unscheduled' : (() => {
                                const [y, m] = key.split('-');
                                return new Date(parseInt(y), parseInt(m) - 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
                            })()}
                        </h3>

                        <div className="space-y-3 mb-8">
                            {groupFeatures.map(feature => (
                                <div
                                    key={feature.id}
                                    className="bg-white p-4 rounded-lg border border-gray-200 shadow-sm hover:shadow-md hover:border-blue-300 transition-all group relative"
                                >
                                    <div className="flex justify-between items-start">
                                        <div>
                                            <h4 className="font-semibold text-gray-800 group-hover:text-blue-600 transition-colors">{feature.name}</h4>
                                            {feature.description && (
                                                <p className="text-sm text-gray-500 mt-1 line-clamp-1">{feature.description}</p>
                                            )}
                                            <div className="flex items-center gap-3 mt-3 text-xs text-gray-500">
                                                <span className={`px-2 py-0.5 rounded ${getFeatureStatusColor(feature.status)}`}>
                                                    {feature.status}
                                                </span>
                                                {feature.assigneeName && (
                                                    <UserNameAvatar name={feature.assigneeName} avatarSize={18} textClassName="text-xs text-gray-500" />
                                                )}
                                                <span className="flex items-center gap-1 ml-auto">
                                                    {/* Date is implied by group, but show actual day if needed */}
                                                    <Calendar size={12} /> {new Date(feature.targetDate || '').getDate()}
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                ))
            )}
        </div>
    );
};

export default RoadmapTimeline;
