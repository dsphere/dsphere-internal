import React from 'react';
import { FolderGit2, Calendar, User } from 'lucide-react';
import { Candidate } from '../../types';
import { useLanguage } from '../../contexts/useLanguage';

interface ProjectsTabProps {
    formData: Partial<Candidate>;
    setFormData: (data: Partial<Candidate>) => void;
    isEditMode?: boolean;
}

const ProjectsTab: React.FC<ProjectsTabProps> = ({ formData }) => {
    const { t } = useLanguage();

    const formatDate = (dateString: string | undefined) => {
        if (!dateString) return 'Present';
        const date = new Date(dateString);
        return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short' });
    };

    if (!formData.projectExperience || formData.projectExperience.length === 0) {
        return (
            <div className="flex flex-col items-center justify-center py-16 text-gray-400">
                <FolderGit2 size={48} className="mb-3 opacity-50" />
                <p className="text-sm">No project experience recorded</p>
            </div>
        );
    }

    return (
        <div className="space-y-6">
            {/* Timeline */}
            <div className="relative">
                {/* Vertical line */}
                <div className="absolute left-6 top-0 bottom-0 w-0.5 bg-gradient-to-b from-purple-200 via-pink-200 to-transparent"></div>

                {formData.projectExperience.map((project, index) => (
                    <div key={index} className="relative pl-16 pb-8 last:pb-0">
                        {/* Timeline dot */}
                        <div className="absolute left-3.5 top-2 w-5 h-5 rounded-full bg-white border-2 border-purple-500 shadow-sm flex items-center justify-center">
                            <FolderGit2 size={12} className="text-purple-500" />
                        </div>

                        {/* Project card */}
                        <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm hover:shadow-md transition-shadow">
                            {/* Header: Project Name & Role */}
                            <div className="mb-3">
                                <h3 className="text-lg font-bold text-gray-900 mb-1">
                                    {project.name || 'Project name not specified'}
                                </h3>
                                {project.role && (
                                    <div className="flex items-center gap-2 text-gray-600">
                                        <User size={16} className="text-purple-500" />
                                        <span className="font-medium">{project.role}</span>
                                    </div>
                                )}
                            </div>

                            {/* Date range */}
                            <div className="flex items-center gap-1.5 mb-3 text-sm text-gray-500">
                                <Calendar size={14} className="text-gray-400" />
                                <span>
                                    {formatDate(project.startDate)} - {formatDate(project.endDate)}
                                </span>
                            </div>

                            {/* Description */}
                            {project.description && (
                                <div className="mb-3">
                                    <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap">
                                        {project.description}
                                    </p>
                                </div>
                            )}

                            {/* Technologies */}
                            {project.technologies && project.technologies.length > 0 && (
                                <div>
                                    <div className="text-xs font-medium text-gray-500 mb-2">Technologies Used:</div>
                                    <div className="flex flex-wrap gap-1.5">
                                        {project.technologies.map((tech, idx) => (
                                            <span
                                                key={idx}
                                                className={`inline-flex items-center px-2.5 py-1 rounded-md text-xs font-medium ${idx % 4 === 0 ? 'bg-purple-100 text-purple-700' :
                                                    idx % 4 === 1 ? 'bg-pink-100 text-pink-700' :
                                                        idx % 4 === 2 ? 'bg-indigo-100 text-indigo-700' :
                                                            'bg-violet-100 text-violet-700'
                                                    }`}
                                            >
                                                {tech}
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
};

export default ProjectsTab;
