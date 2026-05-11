import React, { useMemo } from 'react';
import { RDTask } from '../../types';
import { AlertTriangle, BarChart3, Flag } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { normalizeRdTaskStatus, isRdTaskTerminal, RD_TASK_BLOCKED_STATUSES } from '../../utils/rdTaskStatus';
import { getStatusLabel } from './RDTaskPage/rdTaskPageListDisplay';

interface RDProjectDashboardProps {
    tasks: RDTask[];
    loadingTasks: boolean;
}

const RDProjectDashboard: React.FC<RDProjectDashboardProps> = ({
    tasks,
    loadingTasks
}) => {
    const { t } = useLanguage();

    const boardStatuses: RDTask['status'][] = [
        'New',
        'InProgress',
        'ReadyForTest',
        'Testing',
        'TestFailed',
        'Closed',
        'Rejected',
        'Suspended'
    ];

    /** Single pass over tasks for status / assignee / priority buckets (avoids repeated O(n) filters). */
    const taskAggregate = useMemo(() => {
        const byStatus = new Map<string, RDTask[]>();
        const byPriority = new Map<string, RDTask[]>();
        let activeCount = 0;
        let completedCount = 0;
        let highPriorityCount = 0;
        for (const task of tasks) {
            const st = normalizeRdTaskStatus(task.status);
            if (!isRdTaskTerminal(task.status)) activeCount += 1;
            if (st === 'Closed') completedCount += 1;
            if (task.priority === 'Critical' || task.priority === 'High') highPriorityCount += 1;

            let statusList = byStatus.get(st);
            if (!statusList) { statusList = []; byStatus.set(st, statusList); }
            statusList.push(task);

            const pr = String(task.priority);
            let prList = byPriority.get(pr);
            if (!prList) {
                prList = [];
                byPriority.set(pr, prList);
            }
            prList.push(task);
        }
        return {
            byStatus,
            byPriority,
            activeCount,
            completedCount,
            highPriorityCount,
            total: tasks.length
        };
    }, [tasks]);

    const blockedTasks = useMemo(() => {
        return tasks.filter(task =>
            !!task.blockedByTaskId ||
            !!task.blockerReason ||
            RD_TASK_BLOCKED_STATUSES.includes(normalizeRdTaskStatus(task.status))
        );
    }, [tasks]);

    const blockerAgingBuckets = useMemo(() => {
        return blockedTasks.reduce(
            (acc, task) => {
                const blockedDays = task.blockedDays ?? 0;
                if (blockedDays >= 14) acc.critical += 1;
                else if (blockedDays >= 7) acc.high += 1;
                else if (blockedDays >= 3) acc.medium += 1;
                else acc.low += 1;
                return acc;
            },
            { low: 0, medium: 0, high: 0, critical: 0 }
        );
    }, [blockedTasks]);

    const getSlaLabel = (task: RDTask) => {
        if (typeof task.slaCountdownDays !== 'number') return t('rdproject.dashboard.sla.noDueDate');
        if (task.slaCountdownDays < 0) return `${t('rdproject.dashboard.sla.overdue')} ${Math.abs(task.slaCountdownDays)}d`;
        if (task.slaCountdownDays === 0) return t('rdproject.dashboard.sla.dueToday');
        if (task.slaCountdownDays <= 3) return `${t('rdproject.dashboard.sla.atRiskIn')} ${task.slaCountdownDays}d`;
        return `${task.slaCountdownDays}d ${t('rdproject.dashboard.sla.daysLeft')}`;
    };

    const getSlaClass = (task: RDTask) => {
        if (typeof task.slaCountdownDays !== 'number') return 'bg-gray-100 text-gray-600';
        if (task.slaCountdownDays < 0) return 'bg-red-100 text-red-700';
        if (task.slaCountdownDays <= 3) return 'bg-orange-100 text-orange-700';
        return 'bg-green-100 text-green-700';
    };

    const getStatusLabelLocal = (status: RDTask['status']) => getStatusLabel(status, false, t);

    return (
        <div className="space-y-6 w-full max-w-none">
            <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
                <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider mb-4 flex items-center gap-2">
                    <BarChart3 size={16} className="text-blue-500" />
                    {t('rdproject.dashboard.taskStatistics')}
                </h3>
                {loadingTasks ? (
                    <div className="text-center py-8 text-gray-400">
                        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500 mx-auto mb-2"></div>
                        <p className="text-sm">{t('rdtask.page.loading')}</p>
                    </div>
                ) : (
                    <>
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                            {/* Total Tasks */}
                            <div className="bg-gradient-to-br from-blue-50 to-blue-100 p-4 rounded-lg border border-blue-200">
                                <div className="text-2xl font-bold text-blue-700">{taskAggregate.total}</div>
                                <div className="text-xs text-blue-600 font-medium mt-1">{t('rdproject.dashboard.totalTasks')}</div>
                            </div>
                            {/* Active Tasks */}
                            <div className="bg-gradient-to-br from-green-50 to-green-100 p-4 rounded-lg border border-green-200">
                                <div className="text-2xl font-bold text-green-700">
                                    {taskAggregate.activeCount}
                                </div>
                                <div className="text-xs text-green-600 font-medium mt-1">{t('rdproject.dashboard.activeTasks')}</div>
                            </div>
                            {/* Completed Tasks */}
                            <div className="bg-gradient-to-br from-purple-50 to-purple-100 p-4 rounded-lg border border-purple-200">
                                <div className="text-2xl font-bold text-purple-700">
                                    {taskAggregate.completedCount}
                                </div>
                                <div className="text-xs text-purple-600 font-medium mt-1">{t('rdproject.dashboard.completedTasks')}</div>
                            </div>
                            {/* High Priority */}
                            <div className="bg-gradient-to-br from-red-50 to-red-100 p-4 rounded-lg border border-red-200">
                                <div className="text-2xl font-bold text-red-700">
                                    {taskAggregate.highPriorityCount}
                                </div>
                                <div className="text-xs text-red-600 font-medium mt-1">{t('rdproject.dashboard.highPriority')}</div>
                            </div>
                        </div>

                        {/* Status Breakdown */}
                        <div className="mt-6">
                            <h4 className="text-sm font-semibold text-gray-700 mb-3">{t('rdproject.dashboard.statusDistribution')}</h4>
                            <div className="space-y-2">
                                {boardStatuses.map(status => {
                                    const count = (taskAggregate.byStatus.get(status) || []).length;
                                    const percentage = taskAggregate.total > 0 ? (count / taskAggregate.total) * 100 : 0;
                                    if (count === 0) return null;
                                    return (
                                        <div key={status} className="flex items-center gap-3">
                                            <div className="w-24 text-xs text-gray-600 font-medium">{getStatusLabelLocal(status as RDTask['status'])}</div>
                                            <div className="flex-1 bg-gray-200 rounded-full h-2 overflow-hidden">
                                                <div
                                                    className={`h-full rounded-full ${status === 'Closed' ? 'bg-green-500' :
                                                            ['InProgress', 'Testing'].includes(status) ? 'bg-blue-500' :
                                                                ['TestFailed', 'Rejected'].includes(status) ? 'bg-red-500' :
                                                                    status === 'New' ? 'bg-gray-400' : 'bg-purple-500'
                                                        }`}
                                                    style={{ width: `${percentage}%` }}
                                                />
                                            </div>
                                            <div className="w-16 text-xs text-gray-600 text-right">{count} ({percentage.toFixed(0)}%)</div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    </>
                )}
            </div>

            <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
                <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider mb-4 flex items-center gap-2">
                    <Flag size={16} className="text-blue-500" />
                    Priority Distribution
                </h3>
                {tasks.length > 0 ? (
                    <div className="space-y-4">
                        {['Critical', 'High', 'Medium', 'Low'].map(priority => {
                            const prioTasks = taskAggregate.byPriority.get(priority) || [];
                            const count = prioTasks.length;
                            const percentage = taskAggregate.total > 0 ? (count / taskAggregate.total) * 100 : 0;
                            const activeCount = prioTasks.filter(t => !isRdTaskTerminal(t.status)).length;

                            return (
                                <div key={priority} className="space-y-2">
                                    <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-2">
                                            <span className={`text-sm font-semibold ${priority === 'Critical' ? 'text-red-700' :
                                                    priority === 'High' ? 'text-orange-700' :
                                                        priority === 'Medium' ? 'text-yellow-700' :
                                                            'text-gray-700'
                                                }`}>
                                                {t(`rdtask.page.filter.priority.${priority.toLowerCase()}`) || priority}
                                            </span>
                                            <span className="text-xs text-gray-500">
                                                ({activeCount} {t('rdproject.dashboard.activeTasks').toLowerCase()})
                                            </span>
                                        </div>
                                        <div className="text-sm font-medium text-gray-700">
                                            {count} {t('rdproject.dashboard.tasksSeries').toLowerCase()} ({percentage.toFixed(0)}%)
                                        </div>
                                    </div>
                                    <div className="relative">
                                        <div className="bg-gray-100 rounded-full h-8 overflow-hidden">
                                            <div
                                                className={`h-full rounded-full transition-all flex items-center justify-end pr-3 ${priority === 'Critical' ? 'bg-gradient-to-r from-red-500 to-red-600' :
                                                        priority === 'High' ? 'bg-gradient-to-r from-orange-500 to-orange-600' :
                                                            priority === 'Medium' ? 'bg-gradient-to-r from-yellow-500 to-yellow-600' :
                                                                'bg-gradient-to-r from-gray-400 to-gray-500'
                                                    }`}
                                                style={{ width: `${Math.max(percentage, count > 0 ? 8 : 0)}%` }}
                                            >
                                                {count > 0 && (
                                                    <span className="text-xs font-bold text-white">
                                                        {count}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                ) : (
                    <div className="text-center py-8 text-gray-400">
                        <Flag size={48} className="mx-auto mb-2 opacity-50" />
                        <p className="text-sm">{t('rdproject.dashboard.noTasksToAnalyze')}</p>
                    </div>
                )}
            </div>

            <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
                <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider mb-4 flex items-center gap-2">
                    <AlertTriangle size={16} className="text-orange-500" />
                    Blocked Tasks
                </h3>
                <div className="mb-4 grid grid-cols-2 md:grid-cols-4 gap-2">
                    <div className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1.5">
                        <div className="text-[10px] text-emerald-700 font-medium">{t('rdproject.dashboard.blocker.low')}</div>
                        <div className="text-sm font-semibold text-emerald-800">{blockerAgingBuckets.low}</div>
                    </div>
                    <div className="rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5">
                        <div className="text-[10px] text-amber-700 font-medium">{t('rdproject.dashboard.blocker.medium')}</div>
                        <div className="text-sm font-semibold text-amber-800">{blockerAgingBuckets.medium}</div>
                    </div>
                    <div className="rounded-md border border-orange-200 bg-orange-50 px-2 py-1.5">
                        <div className="text-[10px] text-orange-700 font-medium">{t('rdproject.dashboard.blocker.high')}</div>
                        <div className="text-sm font-semibold text-orange-800">{blockerAgingBuckets.high}</div>
                    </div>
                    <div className="rounded-md border border-rose-200 bg-rose-50 px-2 py-1.5">
                        <div className="text-[10px] text-rose-700 font-medium">{t('rdproject.dashboard.blocker.critical')}</div>
                        <div className="text-sm font-semibold text-rose-800">{blockerAgingBuckets.critical}</div>
                    </div>
                </div>
                {blockedTasks.length === 0 ? (
                    <div className="text-sm text-gray-500">No blocked tasks.</div>
                ) : (
                    <div className="space-y-2">
                        {blockedTasks.map(task => (
                            <div key={task.id} className="p-3 border border-orange-200 rounded-lg bg-orange-50/40">
                                <div className="flex items-center justify-between">
                                    <div className="text-sm font-medium text-gray-900">{task.title}</div>
                                    <span className={`text-[10px] px-2 py-0.5 rounded-full ${getSlaClass(task)}`}>{getSlaLabel(task)}</span>
                                </div>
                                <div className="text-xs text-gray-600 mt-1">
                                    {task.blockedByTaskTitle ? `${t('rdproject.dashboard.blockedBy')}: ${task.blockedByTaskTitle}` : t('rdproject.dashboard.blockedWithoutLink')}
                                </div>
                                <div className="text-[11px] text-gray-500 mt-1">
                                    {t('rdproject.dashboard.blockedForDays')}: {task.blockedDays ?? 0}
                                </div>
                                {task.blockerReason && (
                                    <div className="text-xs text-gray-500 mt-1 line-clamp-2">{task.blockerReason}</div>
                                )}
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
};

export default RDProjectDashboard;
