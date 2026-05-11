import React, { useState, useEffect, useMemo } from 'react';
import { RDTask } from '../../types';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { Target, CheckCircle2, Clock, Loader2, AlertCircle } from 'lucide-react';

interface CustomerDetailRDTasksProps {
    customerId: string;
    onTaskClick?: (task: RDTask) => void;
    quickFilter?: 'all' | 'open' | 'overdue' | 'high' | 'mine';
    currentUserId?: string;
}

const CustomerDetailRDTasks: React.FC<CustomerDetailRDTasksProps> = ({ customerId, onTaskClick, quickFilter = 'all', currentUserId }) => {
    const { t } = useLanguage();
    const [tasks, setTasks] = useState<RDTask[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        loadTasks();
    }, [customerId]);

    const loadTasks = async () => {
        try {
            setLoading(true);
            const response = await api.getCustomerRDTasks(customerId);
            setTasks(response?.data || []);
        } catch (error) {
            console.error('Failed to load RD tasks:', error);
            setTasks([]);
        } finally {
            setLoading(false);
        }
    };

    const getStatusIcon = (status: string) => {
        const terminalStatuses = ['Closed', 'Deployed', 'Online', 'Rejected'];
        if (terminalStatuses.includes(status)) {
            return <CheckCircle2 size={16} className="text-green-500" />;
        }
        return <Clock size={16} className="text-blue-500" />;
    };

    const getStatusColor = (status: string) => {
        const terminalStatuses = ['Closed', 'Deployed', 'Online', 'Rejected'];
        if (terminalStatuses.includes(status)) {
            return 'bg-green-100 text-green-700';
        }
        return 'bg-blue-100 text-blue-700';
    };

    const getPriorityColor = (priority: string) => {
        switch (priority) {
            case 'Critical':
                return 'bg-red-100 text-red-700';
            case 'High':
                return 'bg-orange-100 text-orange-700';
            case 'Medium':
                return 'bg-yellow-100 text-yellow-700';
            default:
                return 'bg-gray-100 text-gray-700';
        }
    };

    const visibleTasks = useMemo(() => {
        switch (quickFilter) {
            case 'open':
                return tasks.filter(task => !['Closed', 'Deployed', 'Online', 'Rejected'].includes(task.status));
            case 'overdue':
                return tasks.filter(task => task.dueDate && new Date(task.dueDate).getTime() < Date.now());
            case 'high':
                return tasks.filter(task => task.priority === 'High' || task.priority === 'Critical');
            case 'mine':
                return tasks.filter(task => currentUserId && String(task.assignedTo || '') === String(currentUserId));
            default:
                return tasks;
        }
    }, [tasks, quickFilter, currentUserId]);

    if (loading) {
        return (
            <div className="flex items-center justify-center py-12">
                <Loader2 className="animate-spin text-blue-500" size={32} />
            </div>
        );
    }

    if (visibleTasks.length === 0) {
        return (
            <div className="text-center py-12 bg-white rounded-xl border border-gray-200">
                <Target size={48} className="mx-auto text-gray-300 mb-3" />
                <p className="text-gray-500">{t('detail.tab.rdTasks')} - No R&D tasks found</p>
            </div>
        );
    }

    return (
        <div className="bg-white border border-gray-200 overflow-hidden">
            <table className="w-full text-left border-collapse">
                <thead>
                    <tr className="bg-gray-50 text-gray-500 text-xs uppercase tracking-wider border-b border-gray-200">
                        <th className="px-6 py-4 font-medium">{t('rdtask.page.table.title')}</th>
                        <th className="px-6 py-4 font-medium">{t('table.project')}</th>
                        <th className="px-6 py-4 font-medium">{t('table.status')}</th>
                        <th className="px-6 py-4 font-medium">{t('rdtask.page.table.priority')}</th>
                        <th className="px-6 py-4 font-medium">{t('table.dueDate')}</th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                    {visibleTasks.map((task) => (
                        <tr
                            key={task.id}
                            onClick={() => onTaskClick?.(task)}
                            className="hover:bg-blue-50/20 transition-colors cursor-pointer"
                        >
                            <td className="px-6 py-4">
                                <div className="flex items-center gap-2">
                                    {getStatusIcon(task.status)}
                                    <span className="font-semibold text-gray-900 text-sm">{task.title}</span>
                                </div>
                            </td>
                            <td className="px-6 py-4 text-sm text-gray-700">
                                {task.projectName ? (
                                    <span className="flex items-center gap-1">
                                        <Target size={12} />
                                        {task.projectName}
                                    </span>
                                ) : '-'}
                            </td>
                            <td className="px-6 py-4">
                                <span className={`px-3 py-1 rounded-full text-xs font-medium ${getStatusColor(task.status)}`}>
                                    {task.status}
                                </span>
                            </td>
                            <td className="px-6 py-4">
                                <span className={`px-3 py-1 rounded-full text-xs font-medium ${getPriorityColor(task.priority)}`}>
                                    {task.priority}
                                </span>
                            </td>
                            <td className="px-6 py-4 text-sm text-gray-600">
                                {task.dueDate ? new Date(task.dueDate).toLocaleDateString() : '-'}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
};

export default CustomerDetailRDTasks;
