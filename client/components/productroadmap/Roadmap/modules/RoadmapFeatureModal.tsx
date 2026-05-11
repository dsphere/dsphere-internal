import React from 'react';
import { useLanguage } from '../../../../contexts/useLanguage';
import { RoadmapFeature } from '../../../../types';
import DatePicker from '../../../uicontrols/DatePicker';

interface RoadmapFeatureModalProps {
    isOpen: boolean;
    onClose: () => void;
    feature: Partial<RoadmapFeature> | null;
    setFeature: React.Dispatch<React.SetStateAction<Partial<RoadmapFeature> | null>>;
    onSave: () => void;
}

const RoadmapFeatureModal: React.FC<RoadmapFeatureModalProps> = ({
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
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
            <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg p-6 animate-scale-in">
                <h3 className="text-lg font-bold text-gray-800 mb-4">
                    {feature?.id ? t('roadmap.features.editTitle') : t('roadmap.features.addFeature')}
                </h3>
                <div className="space-y-4">
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('roadmap.features.name')}</label>
                        <input
                            type="text"
                            value={feature?.name || ''}
                            onChange={(e) => setFeature(prev => prev ? ({ ...prev, name: e.target.value }) : null)}
                            placeholder={t('roadmap.features.namePlaceholder')}
                            className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none"
                        />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('roadmap.features.description')}</label>
                        <textarea
                            value={feature?.description || ''}
                            onChange={(e) => setFeature(prev => prev ? ({ ...prev, description: e.target.value }) : null)}
                            placeholder={t('roadmap.features.descriptionPlaceholder')}
                            rows={3}
                            className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none resize-none"
                        />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('roadmap.features.status')}</label>
                            <select
                                value={feature?.status || 'Planned'}
                                onChange={(e) => setFeature(prev => prev ? ({ ...prev, status: e.target.value as any }) : null)}
                                className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none bg-white"
                            >
                                <option value="Planned">{t('roadmap.features.status.planned')}</option>
                                <option value="In Progress">{t('roadmap.features.status.inProgress')}</option>
                                <option value="Completed">{t('roadmap.features.status.completed')}</option>
                                <option value="Delayed">{t('roadmap.features.status.delayed')}</option>
                                <option value="Cancelled">{t('roadmap.features.status.cancelled')}</option>
                            </select>
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('roadmap.features.priority')}</label>
                            <select
                                value={feature?.priority || 'Medium'}
                                onChange={(e) => setFeature(prev => prev ? ({ ...prev, priority: e.target.value as any }) : null)}
                                className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none bg-white"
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
                        onChange={(value) => setFeature(prev => prev ? ({ ...prev, targetDate: value }) : null)}
                        placeholder={t('roadmap.drawer.selectDate')}
                    />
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
                        {t('common.save')}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default RoadmapFeatureModal;
