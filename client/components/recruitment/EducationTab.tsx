import React from 'react';
import { GraduationCap, Calendar, BookOpen } from 'lucide-react';
import { Candidate } from '../../types';
import { useLanguage } from '../../contexts/useLanguage';

interface EducationTabProps {
    formData: Partial<Candidate>;
    setFormData: (data: Partial<Candidate>) => void;
    isEditMode?: boolean;
}

const EducationTab: React.FC<EducationTabProps> = ({ formData }) => {
    const { t } = useLanguage();

    const formatDate = (dateString: string | undefined) => {
        if (!dateString) return 'Present';
        const date = new Date(dateString);
        return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short' });
    };

    if (!formData.educationHistory || formData.educationHistory.length === 0) {
        return (
            <div className="flex flex-col items-center justify-center py-16 text-gray-400">
                <GraduationCap size={48} className="mb-3 opacity-50" />
                <p className="text-sm">No education history recorded</p>
            </div>
        );
    }

    return (
        <div className="space-y-6">
            {/* Timeline */}
            <div className="relative">
                {/* Vertical line */}
                <div className="absolute left-6 top-0 bottom-0 w-0.5 bg-gradient-to-b from-green-200 via-blue-200 to-transparent"></div>

                {formData.educationHistory.map((education, index) => (
                    <div key={index} className="relative pl-16 pb-8 last:pb-0">
                        {/* Timeline dot */}
                        <div className="absolute left-3.5 top-2 w-5 h-5 rounded-full bg-white border-2 border-green-500 shadow-sm flex items-center justify-center">
                            <GraduationCap size={12} className="text-green-500" />
                        </div>

                        {/* Education card */}
                        <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm hover:shadow-md transition-shadow">
                            {/* Header: Degree & Institution */}
                            <div className="mb-3">
                                <h3 className="text-lg font-bold text-gray-900 mb-1">
                                    {education.degree || 'Degree not specified'}
                                </h3>
                                <div className="flex items-center gap-2 text-gray-600">
                                    <BookOpen size={16} className="text-green-500" />
                                    <span className="font-medium">{education.institution || 'Institution not specified'}</span>
                                </div>
                            </div>

                            {/* Field of Study */}
                            {education.field && (
                                <div className="mb-3">
                                    <span className="inline-flex items-center px-3 py-1 bg-green-50 text-green-700 rounded-full text-sm font-medium">
                                        {education.field}
                                    </span>
                                </div>
                            )}

                            {/* Date range */}
                            <div className="flex items-center gap-1.5 text-sm text-gray-500">
                                <Calendar size={14} className="text-gray-400" />
                                <span>
                                    {formatDate(education.startDate)} - {formatDate(education.endDate)}
                                </span>
                            </div>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
};

export default EducationTab;
