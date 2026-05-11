import React from 'react';
import { Briefcase, Calendar, Building2, MapPin } from 'lucide-react';
import { Candidate } from '../../types';
import { useLanguage } from '../../contexts/useLanguage';

interface WorkExperienceTabProps {
    formData: Partial<Candidate>;
    setFormData: (data: Partial<Candidate>) => void;
    isEditMode?: boolean;
}

const WorkExperienceTab: React.FC<WorkExperienceTabProps> = ({ formData }) => {
    const { t } = useLanguage();

    const formatDate = (dateString: string | undefined) => {
        if (!dateString) return 'Present';
        const date = new Date(dateString);
        return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short' });
    };

    const calculateDuration = (startDate: string | undefined, endDate: string | undefined) => {
        if (!startDate) return '';

        const start = new Date(startDate);
        const end = endDate ? new Date(endDate) : new Date();

        const months = (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth());
        const years = Math.floor(months / 12);
        const remainingMonths = months % 12;

        if (years === 0) {
            return `${remainingMonths} ${remainingMonths === 1 ? 'month' : 'months'}`;
        } else if (remainingMonths === 0) {
            return `${years} ${years === 1 ? 'year' : 'years'}`;
        } else {
            return `${years} ${years === 1 ? 'year' : 'years'} ${remainingMonths} ${remainingMonths === 1 ? 'month' : 'months'}`;
        }
    };

    if (!formData.workExperience || formData.workExperience.length === 0) {
        return (
            <div className="flex flex-col items-center justify-center py-16 text-gray-400">
                <Briefcase size={48} className="mb-3 opacity-50" />
                <p className="text-sm">No work experience recorded</p>
            </div>
        );
    }

    return (
        <div className="space-y-6">
            {/* Timeline */}
            <div className="relative">
                {/* Vertical line */}
                <div className="absolute left-6 top-0 bottom-0 w-0.5 bg-gradient-to-b from-blue-200 via-purple-200 to-transparent"></div>

                {formData.workExperience.map((experience, index) => (
                    <div key={index} className="relative pl-16 pb-8 last:pb-0">
                        {/* Timeline dot */}
                        <div className="absolute left-3.5 top-2 w-5 h-5 rounded-full bg-white border-2 border-blue-500 shadow-sm"></div>

                        {/* Experience card */}
                        <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm hover:shadow-md transition-shadow">
                            {/* Header: Position & Company */}
                            <div className="mb-3">
                                <h3 className="text-lg font-bold text-gray-900 mb-1">
                                    {experience.position || 'Position not specified'}
                                </h3>
                                <div className="flex items-center gap-2 text-gray-600">
                                    <Building2 size={16} className="text-blue-500" />
                                    <span className="font-medium">{experience.company || 'Company not specified'}</span>
                                </div>
                            </div>

                            {/* Date range & Duration */}
                            <div className="flex items-center gap-4 mb-3 text-sm text-gray-500">
                                <div className="flex items-center gap-1.5">
                                    <Calendar size={14} className="text-gray-400" />
                                    <span>
                                        {formatDate(experience.startDate)} - {formatDate(experience.endDate)}
                                    </span>
                                </div>
                                {experience.startDate && (
                                    <span className="px-2 py-0.5 bg-blue-50 text-blue-700 rounded-full text-xs font-medium">
                                        {calculateDuration(experience.startDate, experience.endDate)}
                                    </span>
                                )}
                            </div>

                            {/* Description */}
                            {experience.description && (
                                <div className="mb-3">
                                    <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap">
                                        {experience.description}
                                    </p>
                                </div>
                            )}

                            {/* Keywords/Skills */}
                            {experience.keywords && experience.keywords.length > 0 && (
                                <div className="flex flex-wrap gap-1.5">
                                    {experience.keywords.map((keyword, idx) => (
                                        <span
                                            key={idx}
                                            className={`inline-flex items-center px-2.5 py-1 rounded-md text-xs font-medium ${idx % 4 === 0 ? 'bg-blue-100 text-blue-700' :
                                                idx % 4 === 1 ? 'bg-green-100 text-green-700' :
                                                    idx % 4 === 2 ? 'bg-purple-100 text-purple-700' :
                                                        'bg-orange-100 text-orange-700'
                                                }`}
                                        >
                                            {keyword}
                                        </span>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
};

export default WorkExperienceTab;
