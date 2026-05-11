import React, { useEffect, useMemo, useState } from 'react';
import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';
import { RDProject, RDTask, SalesMember } from '../../types';
import { api } from '../../services/api';
import { AlertTriangle, Link2 } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { normalizeRdTaskStatus, isRdTaskTerminal, RD_TASK_BLOCKED_STATUSES } from '../../utils/rdTaskStatus';
import { getStatusLabel } from './RDTaskPage/rdTaskPageListDisplay';

interface RDProjectsDashboardTabProps {
    projects: RDProject[];
    members: SalesMember[];
}

const RDProjectsDashboardTab: React.FC<RDProjectsDashboardTabProps> = ({ projects, members }) => {
    const { t } = useLanguage();
    const [selectedProjectId, setSelectedProjectId] = useState('');
    const [tasks, setTasks] = useState<RDTask[]>([]);
    const [loading, setLoading] = useState(false);
    const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null);

    useEffect(() => {
        if (!selectedProjectId && projects.length > 0) {
            setSelectedProjectId(projects[0].id);
        }
    }, [projects, selectedProjectId]);

    const selectedProject = useMemo(
        () => projects.find(project => project.id === selectedProjectId) || null,
        [projects, selectedProjectId]
    );

    const loadTasks = async (projectId: string) => {
        try {
            setLoading(true);
            const response = await api.getRDProjectTasks(projectId, '', 1, 500);
            setTasks(response.data || []);
        } catch (e) {
            console.error('Failed to load dashboard tasks', e);
            setTasks([]);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (!selectedProjectId) return;
        void loadTasks(selectedProjectId);
    }, [selectedProjectId]);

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

    const getStatusLabelLocal = (status: RDTask['status']) => getStatusLabel(status, false, t);

    const getPriorityLabel = (priority: RDTask['priority']) => {
        return t(`rdtask.page.filter.priority.${priority.toLowerCase()}`) || priority;
    };

    const statusCounts = useMemo(() => {
        return boardStatuses.map(status => ({
            status,
            count: tasks.filter(task => normalizeRdTaskStatus(task.status) === status).length
        }));
    }, [tasks]);

    const priorityCounts = useMemo(() => {
        const priorities: RDTask['priority'][] = ['Critical', 'High', 'Medium', 'Low'];
        return priorities.map(priority => ({
            priority,
            count: tasks.filter(task => task.priority === priority).length
        }));
    }, [tasks]);

    const capacityData = useMemo(() => {
        if (!selectedProject) return [];
        const projectMemberIds = new Set((selectedProject.members || []).map(memberId => String(memberId)));
        return members
            .filter(member => projectMemberIds.has(String(member.id)))
            .map(member => {
                const assigned = tasks.filter(task => String(task.assignedTo || '') === String(member.id));
                const active = assigned.filter(task => !isRdTaskTerminal(task.status));
                return {
                    name: member.name,
                    total: assigned.length,
                    active: active.length
                };
            })
            .sort((a, b) => b.active - a.active);
    }, [members, selectedProject, tasks]);

    const slaBuckets = useMemo(() => {
        let overdue = 0;
        let atRisk = 0;
        let onTrack = 0;
        let noDueDate = 0;
        tasks.forEach(task => {
            if (isRdTaskTerminal(task.status)) return;
            if (typeof task.slaCountdownDays !== 'number') {
                noDueDate += 1;
            } else if (task.slaCountdownDays < 0) {
                overdue += 1;
            } else if (task.slaCountdownDays <= 3) {
                atRisk += 1;
            } else {
                onTrack += 1;
            }
        });
        return { overdue, atRisk, onTrack, noDueDate };
    }, [tasks]);

    const blockedTasks = useMemo(() => {
        return tasks.filter(task =>
            !!task.blockedByTaskId || !!task.blockerReason || RD_TASK_BLOCKED_STATUSES.includes(normalizeRdTaskStatus(task.status))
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

    const statusChartOption: EChartsOption = {
        tooltip: { trigger: 'axis' },
        xAxis: {
            type: 'category',
            data: statusCounts.map(item => getStatusLabelLocal(item.status)),
            axisLabel: { interval: 0, rotate: 25 }
        },
        yAxis: { type: 'value', minInterval: 1 },
        series: [
            {
                name: t('rdproject.dashboard.tasksSeries'),
                type: 'bar',
                data: statusCounts.map(item => item.count),
                itemStyle: { color: '#3b82f6', borderRadius: [6, 6, 0, 0] }
            }
        ],
        grid: { left: 24, right: 16, top: 24, bottom: 64 }
    };

    const priorityChartOption: EChartsOption = {
        tooltip: { trigger: 'item' },
        legend: { bottom: 0 },
        series: [
            {
                type: 'pie',
                radius: ['45%', '70%'],
                data: priorityCounts.map(item => ({ name: getPriorityLabel(item.priority), value: item.count })),
                label: { formatter: '{b}: {c}' }
            }
        ]
    };

    const capacityChartOption: EChartsOption = {
        tooltip: { trigger: 'axis' },
        legend: { data: [t('rdproject.dashboard.activeLoad'), t('rdproject.dashboard.totalLoad')] },
        xAxis: { type: 'category', data: capacityData.map(item => item.name), axisLabel: { rotate: 20 } },
        yAxis: { type: 'value', minInterval: 1 },
        series: [
            {
                name: t('rdproject.dashboard.activeLoad'),
                type: 'bar',
                data: capacityData.map(item => item.active),
                itemStyle: { color: '#2563eb' }
            },
            {
                name: t('rdproject.dashboard.totalLoad'),
                type: 'bar',
                data: capacityData.map(item => item.total),
                itemStyle: { color: '#93c5fd' }
            }
        ],
        grid: { left: 24, right: 16, top: 40, bottom: 48 }
    };

    const slaChartOption: EChartsOption = {
        tooltip: { trigger: 'item' },
        series: [
            {
                type: 'pie',
                radius: '68%',
                data: [
                    { name: t('rdproject.dashboard.sla.overdue'), value: slaBuckets.overdue, itemStyle: { color: '#ef4444' } },
                    { name: t('rdproject.dashboard.sla.atRisk'), value: slaBuckets.atRisk, itemStyle: { color: '#f59e0b' } },
                    { name: t('rdproject.dashboard.sla.onTrack'), value: slaBuckets.onTrack, itemStyle: { color: '#22c55e' } },
                    { name: t('rdproject.dashboard.sla.noDueDate'), value: slaBuckets.noDueDate, itemStyle: { color: '#9ca3af' } }
                ],
                label: { formatter: '{b}\n{c}' }
            }
        ]
    };

    const handleDropToStatus = async (status: RDTask['status']) => {
        if (!draggingTaskId) return;
        const draggingTask = tasks.find(task => task.id === draggingTaskId);
        if (!draggingTask || draggingTask.status === status) return;
        await api.updateRDTaskStatus(draggingTaskId, status);
        await loadTasks(selectedProjectId);
        setDraggingTaskId(null);
    };

    return (
        <div className="space-y-4">
            <div className="bg-white border border-gray-200 rounded-xl p-4 flex flex-wrap items-center gap-3">
                <label className="text-sm text-gray-600">{t('rdproject.dashboard.projectFilter')}</label>
                <select
                    value={selectedProjectId}
                    onChange={(e) => setSelectedProjectId(e.target.value)}
                    className="px-3 py-2 border border-gray-300 rounded-lg text-sm min-w-[280px]"
                >
                    {projects.map(project => (
                        <option key={project.id} value={project.id}>{project.name}</option>
                    ))}
                </select>
            </div>

            <div className="bg-white border border-gray-200 rounded-xl p-4">
                <h3 className="font-semibold text-gray-800 mb-3">{t('rdproject.dashboard.statusBoard')}</h3>
                {loading ? (
                    <div className="text-sm text-gray-500 py-8 text-center">{t('common.loading')}</div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
                        {boardStatuses.map(status => {
                            const laneTasks = tasks.filter(task => normalizeRdTaskStatus(task.status) === status);
                            return (
                                <div
                                    key={status}
                                    className="bg-gray-50 border border-gray-200 rounded-lg p-3 min-h-[180px]"
                                    onDragOver={(e) => e.preventDefault()}
                                    onDrop={() => void handleDropToStatus(status)}
                                >
                                    <div className="flex items-center justify-between mb-2">
                                        <span className="text-xs font-semibold text-gray-700">{getStatusLabelLocal(status)}</span>
                                        <span className="text-[10px] px-2 py-0.5 rounded-full border bg-white">{laneTasks.length}</span>
                                    </div>
                                    <div className="space-y-2">
                                        {laneTasks.map(task => (
                                            <div
                                                key={task.id}
                                                draggable
                                                onDragStart={() => setDraggingTaskId(task.id)}
                                                onDragEnd={() => setDraggingTaskId(null)}
                                                className="bg-white border border-gray-200 rounded-md p-2 cursor-grab active:cursor-grabbing"
                                            >
                                                <div className="text-xs font-medium text-gray-900 line-clamp-2">{task.title}</div>
                                                {task.blockedByTaskId && <Link2 size={12} className="text-orange-500 mt-1" />}
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                <div className="bg-white border border-gray-200 rounded-xl p-4">
                    <h3 className="font-semibold text-gray-800 mb-2">{t('rdproject.dashboard.statusDistribution')}</h3>
                    <ReactECharts option={statusChartOption} style={{ height: 320 }} />
                </div>
                <div className="bg-white border border-gray-200 rounded-xl p-4">
                    <h3 className="font-semibold text-gray-800 mb-2">{t('rdproject.dashboard.priorityDistribution')}</h3>
                    <ReactECharts option={priorityChartOption} style={{ height: 320 }} />
                </div>
                <div className="bg-white border border-gray-200 rounded-xl p-4">
                    <h3 className="font-semibold text-gray-800 mb-2">{t('rdproject.dashboard.capacity')}</h3>
                    <ReactECharts option={capacityChartOption} style={{ height: 320 }} />
                </div>
                <div className="bg-white border border-gray-200 rounded-xl p-4">
                    <h3 className="font-semibold text-gray-800 mb-2">{t('rdproject.dashboard.slaOverview')}</h3>
                    <ReactECharts option={slaChartOption} style={{ height: 320 }} />
                </div>
            </div>

            <div className="bg-white border border-gray-200 rounded-xl p-4">
                <h3 className="font-semibold text-gray-800 mb-3 flex items-center gap-2">
                    <AlertTriangle size={16} className="text-orange-500" />
                    {t('rdproject.dashboard.blockedTasks')}
                </h3>
                <div className="mb-3 grid grid-cols-2 md:grid-cols-4 gap-2">
                    <div className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1.5">
                        <div className="text-[10px] text-emerald-700 font-medium">Low (&lt;3d)</div>
                        <div className="text-sm font-semibold text-emerald-800">{blockerAgingBuckets.low}</div>
                    </div>
                    <div className="rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5">
                        <div className="text-[10px] text-amber-700 font-medium">Medium (3-6d)</div>
                        <div className="text-sm font-semibold text-amber-800">{blockerAgingBuckets.medium}</div>
                    </div>
                    <div className="rounded-md border border-orange-200 bg-orange-50 px-2 py-1.5">
                        <div className="text-[10px] text-orange-700 font-medium">High (7-13d)</div>
                        <div className="text-sm font-semibold text-orange-800">{blockerAgingBuckets.high}</div>
                    </div>
                    <div className="rounded-md border border-rose-200 bg-rose-50 px-2 py-1.5">
                        <div className="text-[10px] text-rose-700 font-medium">Critical (&gt;=14d)</div>
                        <div className="text-sm font-semibold text-rose-800">{blockerAgingBuckets.critical}</div>
                    </div>
                </div>
                {blockedTasks.length === 0 ? (
                    <div className="text-sm text-gray-500">{t('rdproject.dashboard.noBlockedTasks')}</div>
                ) : (
                    <div className="space-y-2">
                        {blockedTasks.map(task => (
                            <div key={task.id} className="p-3 border border-orange-200 rounded-lg bg-orange-50/40">
                                <div className="text-sm font-medium text-gray-900">{task.title}</div>
                                <div className="text-xs text-gray-600 mt-1">
                                    {task.blockedByTaskTitle
                                        ? `${t('rdproject.dashboard.blockedBy')}: ${task.blockedByTaskTitle}`
                                        : t('rdproject.dashboard.blockedWithoutLink')}
                                </div>
                                <div className="text-[11px] text-gray-500 mt-1">
                                    Blocked for: {task.blockedDays ?? 0} day(s)
                                </div>
                                {task.blockerReason && <div className="text-xs text-gray-500 mt-1 line-clamp-2">{task.blockerReason}</div>}
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
};

export default RDProjectsDashboardTab;
