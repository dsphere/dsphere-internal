import React, { useState, useEffect } from 'react';
import { Project } from '../../types';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useAuth } from '../../contexts/useAuth';
import { hasApiPermission } from '../../utils/accessControl';
import { FolderKanban, Calendar, Users, Loader2, ExternalLink } from 'lucide-react';
import StatusBadge from '../uicontrols/StatusBadge';

interface CustomerDrawerProjectsProps {
    customerId: string;
    onProjectClick?: (project: Project) => void;
}

const CustomerDrawerProjects: React.FC<CustomerDrawerProjectsProps> = ({ customerId, onProjectClick }) => {
    const { t } = useLanguage();
    const { user } = useAuth();
    const [projects, setProjects] = useState<Project[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        loadProjects();
    }, [customerId]);

    const loadProjects = async () => {
        try {
            setLoading(true);
            const allProjects = await api.getProjects();
            // Filter by customer AND user access
            const customerProjects = allProjects.filter(p => {
                if (p.customerId !== customerId) return false;
                if (hasApiPermission(user, 'PROJECTS', 'READ')) return true;
                return Boolean(p.members && user && p.members.includes(user.id));
            });
            setProjects(customerProjects);
        } catch (error) {
            console.error('Failed to load customer projects', error);
        } finally {
            setLoading(false);
        }
    };

    if (loading) {
        return (
            <div className="flex justify-center items-center py-12">
                <Loader2 className="animate-spin text-gray-400" size={32} />
            </div>
        );
    }

    if (projects.length === 0) {
        return (
            <div className="p-6">
                <div className="text-center py-12 px-4 bg-gray-50 rounded-xl border border-dashed border-gray-200">
                    <FolderKanban className="mx-auto text-gray-300 mb-3" size={48} />
                    <p className="text-gray-500 text-sm">No projects found for this customer</p>
                </div>
            </div>
        );
    }

    return (
        <div className="p-6 space-y-4">
            {projects.map(project => (
                <div
                    key={project.id}
                    onClick={() => onProjectClick?.(project)}
                    className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm hover:shadow-md transition-all cursor-pointer group"
                >
                    <div className="flex justify-between items-start mb-3">
                        <div className="flex-1">
                            <div className="flex items-center gap-2 mb-1">
                                <h3 className="font-semibold text-gray-800 group-hover:text-blue-600 transition-colors">
                                    {project.name}
                                </h3>
                                {project.unfinishedTaskCount && project.unfinishedTaskCount > 0 && (
                                    <span className="flex items-center justify-center min-w-[20px] h-5 px-1.5 text-[10px] font-bold text-white bg-red-500 rounded-full shadow-sm">
                                        {project.unfinishedTaskCount}
                                    </span>
                                )}
                                <ExternalLink size={14} className="text-gray-400 opacity-0 group-hover:opacity-100 transition-opacity" />
                            </div>
                            {project.description && (
                                <p className="text-sm text-gray-600 line-clamp-2">{project.description}</p>
                            )}
                        </div>
                        <div className="ml-4 flex items-center gap-1.5">
                            <StatusBadge status={project.salesPhase} size="xs" />
                            <StatusBadge status={project.deliveryStatus} size="xs" />
                        </div>
                    </div>

                    <div className="flex items-center gap-4 text-xs text-gray-500">
                        <div className="flex items-center gap-1.5">
                            <Calendar size={14} className="text-gray-400" />
                            <span>{project.startDate} - {project.endDate}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                            <Users size={14} className="text-gray-400" />
                            <span>{project.members?.length || 0} {t('project.list.membersCount')}</span>
                        </div>
                    </div>
                </div>
            ))}
        </div>
    );
};

export default CustomerDrawerProjects;
