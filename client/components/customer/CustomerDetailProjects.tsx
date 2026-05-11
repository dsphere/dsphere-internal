import React, { useState, useEffect, useMemo } from 'react';
import { Project } from '../../types';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useAuth } from '../../contexts/useAuth';
import { hasApiPermission } from '../../utils/accessControl';
import { FolderKanban, Calendar, Users, Loader2 } from 'lucide-react';
import StatusBadge from '../uicontrols/StatusBadge';

interface CustomerDetailProjectsProps {
    customerId: string;
    onNavigateToProjects?: () => void;
    onProjectClick?: (project: Project) => void;
    quickFilter?: 'all' | 'open' | 'overdue' | 'high' | 'mine';
    currentUserId?: string;
}

const CustomerDetailProjects: React.FC<CustomerDetailProjectsProps> = ({ customerId, onNavigateToProjects, onProjectClick, quickFilter = 'all', currentUserId }) => {
    const { t } = useLanguage();
    const { user } = useAuth();
    const [projects, setProjects] = useState<Project[]>([]);
    const [loading, setLoading] = useState(true);
    const safeT = (key: string, fallback: string) => {
        const value = t(key);
        return value === key ? fallback : value;
    };

    useEffect(() => {
        loadProjects();
    }, [customerId]);

    const loadProjects = async () => {
        try {
            setLoading(true);
            const allProjects = await api.getProjects();
                // Filter by customer AND user access
            const customerProjects = allProjects.filter(p => {
                // Must be for this customer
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

    const visibleProjects = useMemo(() => {
        switch (quickFilter) {
            case 'open':
                return projects.filter(project => project.deliveryStatus !== 'Completed');
            case 'overdue':
                return projects.filter(project => project.endDate && new Date(project.endDate).getTime() < Date.now() && project.deliveryStatus !== 'Completed');
            case 'mine':
                return projects.filter(project => currentUserId && (project.members || []).includes(currentUserId));
            default:
                return projects;
        }
    }, [projects, quickFilter, currentUserId]);

    if (loading) {
        return (
            <div className="flex justify-center items-center py-12">
                <Loader2 className="animate-spin text-gray-400" size={32} />
            </div>
        );
    }

    if (visibleProjects.length === 0) {
        return (
            <div className="text-center py-12 px-4 bg-white rounded-xl border border-dashed border-gray-200">
                <FolderKanban className="mx-auto text-gray-300 mb-3" size={48} />
                <p className="text-gray-500 text-sm">No projects found for this customer</p>
            </div>
        );
    }

    return (
        <div className="bg-white border border-gray-200 overflow-hidden">
            <table className="w-full text-left border-collapse">
                <thead>
                    <tr className="bg-gray-50 text-gray-500 text-xs uppercase tracking-wider border-b border-gray-200">
                        <th className="px-6 py-4 font-medium">{safeT('table.project', 'Project')}</th>
                        <th className="px-6 py-4 font-medium">{safeT('table.status', 'Status')}</th>
                        <th className="px-6 py-4 font-medium">{safeT('table.dates', 'Dates')}</th>
                        <th className="px-6 py-4 font-medium">{safeT('project.list.membersCount', 'Members Count')}</th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                    {visibleProjects.map(project => (
                        <tr
                            key={project.id}
                            onClick={() => onProjectClick?.(project)}
                            className="hover:bg-blue-50/20 transition-colors cursor-pointer"
                        >
                            <td className="px-6 py-4">
                                <div className="flex items-center gap-2">
                                    <span className="font-semibold text-gray-800 text-sm">{project.name}</span>
                                    {project.unfinishedTaskCount && project.unfinishedTaskCount > 0 && (
                                        <span className="flex items-center justify-center min-w-[18px] h-4.5 px-1 text-[10px] font-bold text-white bg-red-500 rounded-full">
                                            {project.unfinishedTaskCount}
                                        </span>
                                    )}
                                </div>
                            </td>
                            <td className="px-6 py-4">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                    <StatusBadge status={project.salesPhase} size="xs" />
                                    <StatusBadge status={project.deliveryStatus} size="xs" />
                                </div>
                            </td>
                            <td className="px-6 py-4 text-sm text-gray-600">
                                <div className="flex items-center gap-1.5">
                                    <Calendar size={14} className="text-gray-400" />
                                    <span>{project.startDate} - {project.endDate}</span>
                                </div>
                            </td>
                            <td className="px-6 py-4 text-sm text-gray-600">
                                <div className="flex items-center gap-1.5">
                                    <Users size={14} className="text-gray-400" />
                                    <span>{project.members?.length || 0}</span>
                                </div>
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
};

export default CustomerDetailProjects;
