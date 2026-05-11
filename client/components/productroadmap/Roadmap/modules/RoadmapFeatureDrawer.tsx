import React from 'react';
import { useLanguage } from '../../../../contexts/useLanguage';
import { RoadmapFeature } from '../../../../types';
import DatePicker from '../../../uicontrols/DatePicker';
import StandardDrawer from '../../../uicontrols/StandardDrawer';

interface RoadmapFeatureDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    feature: Partial<RoadmapFeature> | null;
    setFeature: React.Dispatch<React.SetStateAction<Partial<RoadmapFeature> | null>>;
    onSave: () => void;
}

const RoadmapFeatureDrawer: React.FC<RoadmapFeatureDrawerProps> = ({
    isOpen,
    onClose,
    feature,
    setFeature,
    onSave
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
            title={feature?.id ? t('roadmap.features.editTitle') : t('roadmap.features.addFeature')}
            widthClass="w-full md:w-[750px]"
            zIndexClass="z-[61]"
            headerGradientClass="bg-gradient-to-r from-blue-600 to-blue-700"
            footer={
                <>
                    <button
                        onClick={onClose}
                        className="px-5 py-2.5 text-gray-700 bg-white border border-gray-300 hover:bg-gray-50 rounded-lg transition-colors font-medium"
                    >
                        {t('roadmap.common.cancel')}
                    </button>
                    <button
                        onClick={onSave}
                        className="px-6 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium shadow-sm"
                    >
                        {t('common.save')}
                    </button>
                </>
            }
        >
                    <div className="space-y-5">
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">
                                {t('roadmap.features.name')}
                            </label>
                            <input
                                type="text"
                                value={feature?.name || ''}
                                onChange={(e) => setFeature(prev => ({ ...prev, name: e.target.value }))}
                                placeholder={t('roadmap.features.namePlaceholder')}
                                className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none transition-all"
                            />
                        </div>

                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">
                                {t('roadmap.features.description')}
                            </label>
                            <textarea
                                value={feature?.description || ''}
                                onChange={(e) => setFeature(prev => ({ ...prev, description: e.target.value }))}
                                placeholder={t('roadmap.features.descriptionPlaceholder')}
                                rows={4}
                                className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none resize-none transition-all"
                            />
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-2">
                                    {t('roadmap.features.status')}
                                </label>
                                <select
                                    value={feature?.status || 'Planned'}
                                    onChange={(e) => setFeature(prev => ({ ...prev, status: e.target.value as any }))}
                                    className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none bg-white transition-all"
                                >
                                    <option value="Planned">{t('roadmap.features.status.planned')}</option>
                                    <option value="In Progress">{t('roadmap.features.status.inProgress')}</option>
                                    <option value="Completed">{t('roadmap.features.status.completed')}</option>
                                    <option value="Delayed">{t('roadmap.features.status.delayed')}</option>
                                    <option value="Cancelled">{t('roadmap.features.status.cancelled')}</option>
                                </select>
                            </div>

                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-2">
                                    {t('roadmap.features.priority')}
                                </label>
                                <select
                                    value={feature?.priority || 'Medium'}
                                    onChange={(e) => setFeature(prev => ({ ...prev, priority: e.target.value as any }))}
                                    className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none bg-white transition-all"
                                >
                                    <option value="Low">{t('roadmap.priority.low')}</option>
                                    <option value="Medium">{t('roadmap.priority.medium')}</option>
                                    <option value="High">{t('roadmap.priority.high')}</option>
                                    <option value="Critical">{t('roadmap.priority.critical')}</option>
                                </select>
                            </div>
                        </div>

                        <DatePicker
                            label={t('roadmap.features.targetDate')}
                            value={feature?.targetDate ? new Date(feature.targetDate).toISOString().split('T')[0] : ''}
                            onChange={(value) => setFeature(prev => ({ ...prev, targetDate: value }))}
                            placeholder={t('roadmap.drawer.selectDate')}
                        />
                    </div>
        </StandardDrawer>
    );
};

export default RoadmapFeatureDrawer;
