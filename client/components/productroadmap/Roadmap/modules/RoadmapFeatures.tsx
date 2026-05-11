import React from 'react';
import { AlertCircle, Calendar, List, Trash2 } from 'lucide-react';
import { useLanguage } from '../../../../contexts/useLanguage';
import { ProductRoadmap, RoadmapFeature } from '../../../../types';
import UserNameAvatar from '../../../uicontrols/UserNameAvatar';

interface RoadmapFeaturesProps {
    features: RoadmapFeature[];
    loadingFeatures: boolean;
    initialRoadmap: ProductRoadmap | null;
    onUnlinkRequirement: (id: string) => Promise<void>;
    onOpenLinkDrawer: () => void;
    linkingRequirement: boolean;
    showLinkButton?: boolean;
}

const RoadmapFeatures: React.FC<RoadmapFeaturesProps> = ({
    features,
    loadingFeatures,
    initialRoadmap,
    onUnlinkRequirement,
    onOpenLinkDrawer,
    linkingRequirement,
    showLinkButton = true
}) => {
    const { t } = useLanguage();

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

    const getFeatureStatusLabel = (status: string) => {
        switch (status) {
            case 'Planned': return t('roadmap.features.status.planned');
            case 'In Progress': return t('roadmap.features.status.inProgress');
            case 'Completed': return t('roadmap.features.status.completed');
            case 'Delayed': return t('roadmap.features.status.delayed');
            case 'Cancelled': return t('roadmap.features.status.cancelled');
            default: return status;
        }
    };

    return (
        <div className="space-y-4 animate-fade-in">
            {showLinkButton && (
                <div className="flex justify-end items-center">
                    <button
                        type="button"
                        onClick={onOpenLinkDrawer}
                        disabled={linkingRequirement}
                        className="px-3 py-2 text-sm bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-50"
                    >
                        {linkingRequirement ? t('common.loading') : t('roadmap.drawer.linkRequirement')}
                    </button>
                </div>
            )}

            {!initialRoadmap && features.length === 0 && (
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 text-sm text-blue-700 flex items-start gap-3">
                    <AlertCircle size={18} className="shrink-0 mt-0.5" />
                    <div>
                        <p className="font-medium">{t('roadmap.common.note')}</p>
                        <p>{t('roadmap.drawer.addFeaturesNote')}</p>
                    </div>
                </div>
            )}

            {loadingFeatures ? (
                <div className="flex justify-center py-8 text-gray-400">{t('roadmap.common.loading')}</div>
            ) : features.length === 0 ? (
                <div className="text-center py-12 bg-white rounded-lg border border-dashed border-gray-300">
                    <List size={32} className="mx-auto text-gray-300 mb-2" />
                    <p className="text-gray-500">{t('roadmap.features.noFeatures') || t('common.noData')}</p>
                </div>
            ) : (
                <div className="space-y-3">
                    {features.map(feature => (
                        <div key={feature.id} className="bg-white p-4 rounded-lg border border-gray-200 shadow-sm hover:shadow-md transition-shadow group relative">
                            <div className="absolute right-4 top-4 flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                <button
                                    onClick={() => onUnlinkRequirement(feature.id)}
                                    className="flex items-center gap-1 px-2 py-1 text-xs text-red-600 hover:bg-red-50 rounded transition-colors"
                                >
                                    <Trash2 size={14} />
                                    <span>{t('roadmap.common.unlink')}</span>
                                </button>
                            </div>
                            <div className="flex justify-between items-start pr-10">
                                <div>
                                    <h4 className="font-semibold text-gray-800">{feature.name}</h4>
                                    <p className="text-sm text-gray-500 line-clamp-2 mt-1">{feature.description}</p>
                                    <div className="flex items-center gap-3 mt-3 text-xs text-gray-500">
                                        <span className={`px-2 py-0.5 rounded ${getFeatureStatusColor(feature.status)}`}>
                                            {getFeatureStatusLabel(feature.status)}
                                        </span>
                                        <span className="flex items-center gap-1">
                                            <Calendar size={12} /> {feature.targetDate ? new Date(feature.targetDate).toISOString().split('T')[0] : t('roadmap.common.tbd')}
                                        </span>
                                        {feature.assigneeName && (
                                            <UserNameAvatar name={feature.assigneeName} avatarSize={18} textClassName="text-xs text-gray-500" />
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};

export default RoadmapFeatures;
