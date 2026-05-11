import React, { useEffect, useState } from 'react';
import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';
import { useLanguage } from '../../../contexts/useLanguage';
import { useNotification } from '../../../contexts/useNotification';
import { api } from '../../../services/api';
import { BarChart3, TrendingUp, CheckCircle } from 'lucide-react';

interface DashboardStats {
    totalProjectRequirements: number;
    totalProductRequirements: number;
    totalIterations: number;
    totalRDTasks: number;
    completedRequirements: number;
    completedIterations: number;
}

const ProductDashboard: React.FC = () => {
    const { t: rawT } = useLanguage();
    const t = (key: string) => {
        const value = rawT(key);
        if (value && value !== key) return value;
        const tail = key.split('.').pop() || key;
        return tail.replace(/([A-Z])/g, ' $1').replace(/[_-]/g, ' ').trim();
    };
    const { showNotification } = useNotification();
    const [loading, setLoading] = useState(true);
    const [stats, setStats] = useState<DashboardStats>({
        totalProjectRequirements: 0,
        totalProductRequirements: 0,
        totalIterations: 0,
        totalRDTasks: 0,
        completedRequirements: 0,
        completedIterations: 0
    });

    const [allRequirements, setAllRequirements] = useState<any[]>([]);
    const [allIterations, setAllIterations] = useState<any[]>([]);
    const [allRDTasks, setAllRDTasks] = useState<any[]>([]);

    useEffect(() => {
        void loadDashboardData();
    }, []);

    const loadDashboardData = async () => {
        try {
            setLoading(true);

            const [requirements, allIterationsRaw] = await Promise.all([
                api.getProductRequirements(),
                api.getAllIterations().catch(() => [] as any[])
            ]);

            const completedReqs = requirements.filter((r: any) => r.status === 'Completed').length;
            const iterRows = Array.isArray(allIterationsRaw) ? allIterationsRaw : [];

            const allTasksRaw: any[] = [];
            const TASK_PAGE_LIMIT = 200;
            let page = 1;
            let totalPages = 1;
            while (page <= totalPages) {
                const res = await api.getRDTasksList('', page, TASK_PAGE_LIMIT, {});
                const rows = res?.data || [];
                totalPages = Number(res?.pagination?.totalPages || 1) || 1;
                allTasksRaw.push(...rows);
                if (rows.length < TASK_PAGE_LIMIT) break;
                page += 1;
            }

            const allIterations = iterRows.map((iter: any) => ({ ...iter }));
            const allRDTasks = allTasksRaw.map((task: any) => ({ ...task }));
            const completedIterations = allIterations.filter((i: any) => i.status === 'Completed').length;
            const projectRequirements = requirements.filter((r: any) => r.projectRequirementId);

            setStats({
                totalProjectRequirements: projectRequirements.length,
                totalProductRequirements: requirements.length,
                totalIterations: allIterations.length,
                totalRDTasks: allRDTasks.length,
                completedRequirements: completedReqs,
                completedIterations
            });

            setAllRequirements(requirements);
            setAllIterations(allIterations);
            setAllRDTasks(allRDTasks);
        } catch (error) {
            console.error('Failed to load dashboard data:', error);
            showNotification(t('roadmap.dashboard.error.loadData'), 'error');
        } finally {
            setLoading(false);
        }
    };

    const renderTimelineChart = () => {
        const yAxisCategories: string[] = [];
        const requirementSeries: any[] = [];
        const iterationSeries: any[] = [];
        let categoryIndex = 0;

        allRequirements.forEach((req: any) => {
            const reqName = req.title || req.name || `Requirement ${req.id}`;

            let createdDate = req.createdAt ? new Date(req.createdAt) :
                req.created_at ? new Date(req.created_at) :
                    req.createTime ? new Date(req.createTime) : null;

            let deliveryDate = req.expectedDeliveryDate ? new Date(req.expectedDeliveryDate) :
                req.expected_delivery_date ? new Date(req.expected_delivery_date) :
                    req.deliveryDate ? new Date(req.deliveryDate) :
                        req.dueDate ? new Date(req.dueDate) : null;

            if (!createdDate) {
                createdDate = new Date();
            }
            if (!deliveryDate) {
                deliveryDate = new Date(createdDate.getTime() + (90 * 24 * 60 * 60 * 1000));
            }
            if (deliveryDate <= createdDate) {
                deliveryDate = new Date(createdDate.getTime() + (30 * 24 * 60 * 60 * 1000));
            }

            const isCompleted = req.status === 'Closed' || req.status === 'Completed';

            yAxisCategories.push(reqName);
            requirementSeries.push({
                name: reqName,
                value: [categoryIndex, createdDate.getTime(), deliveryDate.getTime()],
                itemStyle: {
                    color: isCompleted ? '#10b981' : '#8b5cf6',
                    borderColor: isCompleted ? '#059669' : '#7c3aed',
                    borderWidth: 2,
                    opacity: 0.6
                },
                status: req.status || 'Unknown',
                type: 'requirement',
                hasActualDeliveryDate: !!req.expectedDeliveryDate
            });
            categoryIndex++;

            const reqIterations = allIterations.filter((iter: any) => {
                let requirementIds = iter.requirementIds;
                if (typeof requirementIds === 'string') {
                    try {
                        requirementIds = JSON.parse(requirementIds);
                    } catch {
                        requirementIds = [];
                    }
                }
                if (!Array.isArray(requirementIds)) requirementIds = [];
                return requirementIds.includes(req.id);
            });

            reqIterations.forEach((iter: any) => {
                const startDate = iter.startDate ? new Date(iter.startDate) : null;
                const endDate = iter.endDate ? new Date(iter.endDate) : null;
                if (!startDate || !endDate) return;

                const iterName = `  ↳ ${iter.name || iter.goal || `Iteration ${iter.id}`}`;
                yAxisCategories.push(iterName);

                const iterCompleted = iter.status === 'Closed' || iter.status === 'Completed';
                iterationSeries.push({
                    name: iter.name || iter.goal || `Iteration ${iter.id}`,
                    value: [categoryIndex, startDate.getTime(), endDate.getTime()],
                    itemStyle: {
                        color: iterCompleted ? '#10b981' : '#f59e0b',
                        borderColor: iterCompleted ? '#059669' : '#d97706',
                        borderWidth: 1
                    },
                    status: iter.status || 'Unknown',
                    type: 'iteration'
                });

                categoryIndex++;
            });
        });

        if (yAxisCategories.length === 0) {
            return (
                <div className="h-[300px] flex items-center justify-center text-gray-500">
                    <div className="text-center">
                        <p className="text-lg font-medium">{t('roadmap.dashboard.timeline.empty.title')}</p>
                        <p className="text-sm mt-2">{t('roadmap.dashboard.timeline.empty.subtitle')}</p>
                    </div>
                </div>
            );
        }

        const option: EChartsOption = {
            tooltip: {
                trigger: 'item',
                formatter: function (params: any) {
                    if (!params.value || !params.data) return '';

                    const start = new Date(params.value[1]).toLocaleDateString();
                    const end = new Date(params.value[2]).toLocaleDateString();
                    const duration = Math.ceil((params.value[2] - params.value[1]) / (1000 * 60 * 60 * 24));
                    const status = params.data.status || 'Unknown';

                    if (params.data.type === 'requirement') {
                        const deliveryLabel = params.data.hasActualDeliveryDate
                            ? t('roadmap.dashboard.timeline.tooltip.expectedDelivery')
                            : t('roadmap.dashboard.timeline.tooltip.estimatedDelivery');
                        return `${params.marker} <strong>${params.name}</strong><br/>${t('roadmap.dashboard.timeline.tooltip.type')}: ${t('roadmap.dashboard.timeline.tooltip.requirement')}<br/>${t('roadmap.dashboard.timeline.tooltip.status')}: ${status}<br/>${t('roadmap.dashboard.timeline.tooltip.created')}: ${start}<br/>${deliveryLabel}: ${end}<br/>${t('roadmap.dashboard.timeline.tooltip.duration')}: ${duration} ${t('roadmap.dashboard.timeline.tooltip.days')}`;
                    }

                    return `${params.marker} <strong>${params.name}</strong><br/>${t('roadmap.dashboard.timeline.tooltip.type')}: ${t('roadmap.dashboard.timeline.tooltip.iteration')}<br/>${t('roadmap.dashboard.timeline.tooltip.status')}: ${status}<br/>${t('roadmap.dashboard.timeline.tooltip.start')}: ${start}<br/>${t('roadmap.dashboard.timeline.tooltip.end')}: ${end}<br/>${t('roadmap.dashboard.timeline.tooltip.duration')}: ${duration} ${t('roadmap.dashboard.timeline.tooltip.days')}`;
                }
            },
            grid: {
                left: '22%',
                right: '5%',
                top: '5%',
                bottom: '15%',
                containLabel: true
            },
            xAxis: {
                type: 'time',
                axisLabel: {
                    formatter: function (value: number) {
                        return new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
                    },
                    rotate: 45
                },
                splitLine: {
                    show: true,
                    lineStyle: { color: '#f0f0f0' }
                }
            },
            yAxis: {
                type: 'category',
                data: yAxisCategories,
                inverse: true,
                axisLabel: {
                    fontSize: 11,
                    width: 200,
                    overflow: 'truncate',
                    interval: 0
                },
                axisTick: { alignWithLabel: true }
            },
            series: (() => {
                const reqSeries = {
                    name: 'Requirements',
                    type: 'custom' as const,
                    dimensions: ['categoryIndex', 'startTime', 'endTime'],
                    renderItem: function (params: any, api: any) {
                        const category = api.value(0);
                        const start = api.coord([api.value(1), category]);
                        const end = api.coord([api.value(2), category]);
                        const height = api.size([0, 1])[1] * 0.6;
                        return {
                            type: 'rect',
                            shape: {
                                x: start[0],
                                y: start[1] - height / 2,
                                width: Math.max(end[0] - start[0], 3),
                                height
                            },
                            style: api.style({
                                stroke: api.visual('borderColor'),
                                fill: api.visual('color')
                            })
                        };
                    },
                    encode: { x: [1, 2], y: 0 },
                    data: requirementSeries,
                    z: 1
                };

                const iterSeries = {
                    name: 'Iterations',
                    type: 'custom' as const,
                    dimensions: ['categoryIndex', 'startTime', 'endTime'],
                    renderItem: function (params: any, api: any) {
                        const category = api.value(0);
                        const start = api.coord([api.value(1), category]);
                        const end = api.coord([api.value(2), category]);
                        const height = api.size([0, 1])[1] * 0.5;
                        return {
                            type: 'rect',
                            shape: {
                                x: start[0],
                                y: start[1] - height / 2,
                                width: Math.max(end[0] - start[0], 3),
                                height
                            },
                            style: api.style({
                                stroke: api.visual('borderColor'),
                                fill: api.visual('color')
                            })
                        };
                    },
                    encode: { x: [1, 2], y: 0 },
                    data: iterationSeries,
                    z: 2
                };

                const list: any[] = [];
                if (requirementSeries.length > 0) list.push(reqSeries);
                if (iterationSeries.length > 0) list.push(iterSeries);
                return list;
            })()
        };

        if ((option.series as any[]).length === 0) {
            return (
                <div className="h-[300px] flex items-center justify-center text-gray-500">
                    <div className="text-center">
                        <p className="text-lg font-medium">{t('roadmap.dashboard.timeline.empty.title')}</p>
                        <p className="text-sm mt-2">{t('roadmap.dashboard.timeline.empty.subtitle')}</p>
                    </div>
                </div>
            );
        }

        return (
            <div className="h-[600px]">
                <ReactECharts
                    option={option}
                    style={{ height: '100%', width: '100%' }}
                    opts={{ renderer: 'svg' }}
                    notMerge={true}
                    lazyUpdate={false}
                />
            </div>
        );
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center h-96">
                <div className="text-center">
                    <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto"></div>
                    <p className="mt-4 text-gray-600">{t('roadmap.dashboard.loading')}</p>
                </div>
            </div>
        );
    }

    return (
        <div className="space-y-6 min-w-0 max-w-full animate-fade-in">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-gradient-to-br from-blue-500 to-blue-600 rounded-xl p-6 text-white shadow-lg">
                    <div className="flex items-center justify-between">
                        <div>
                            <p className="text-blue-100 text-sm font-medium">{t('roadmap.dashboard.stats.projectRequirements')}</p>
                            <p className="text-3xl font-bold mt-2">{stats.totalProjectRequirements}</p>
                        </div>
                        <BarChart3 size={40} className="opacity-80" />
                    </div>
                </div>

                <div className="bg-gradient-to-br from-indigo-500 to-indigo-600 rounded-xl p-6 text-white shadow-lg">
                    <div className="flex items-center justify-between">
                        <div>
                            <p className="text-indigo-100 text-sm font-medium">{t('roadmap.dashboard.stats.productRequirements')}</p>
                            <p className="text-3xl font-bold mt-2">{stats.totalProductRequirements}</p>
                            <p className="text-xs text-indigo-100 mt-1">{stats.completedRequirements} {t('roadmap.dashboard.stats.completed')}</p>
                        </div>
                        <CheckCircle size={40} className="opacity-80" />
                    </div>
                </div>

                <div className="bg-gradient-to-br from-purple-500 to-purple-600 rounded-xl p-6 text-white shadow-lg">
                    <div className="flex items-center justify-between">
                        <div>
                            <p className="text-purple-100 text-sm font-medium">{t('roadmap.dashboard.stats.iterations')}</p>
                            <p className="text-3xl font-bold mt-2">{stats.totalIterations}</p>
                            <p className="text-xs text-purple-100 mt-1">{stats.completedIterations} {t('roadmap.dashboard.stats.completed')}</p>
                        </div>
                        <TrendingUp size={40} className="opacity-80" />
                    </div>
                </div>

                <div className="bg-gradient-to-br from-green-500 to-green-600 rounded-xl p-6 text-white shadow-lg">
                    <div className="flex items-center justify-between">
                        <div>
                            <p className="text-green-100 text-sm font-medium">{t('roadmap.dashboard.stats.rdTasks')}</p>
                            <p className="text-3xl font-bold mt-2">{stats.totalRDTasks}</p>
                        </div>
                        <CheckCircle size={40} className="opacity-80" />
                    </div>
                </div>
            </div>

            <div className="bg-white rounded-xl shadow-sm border border-gray-200">
                <div className="border-b border-gray-200 px-6 py-4">
                    <h2 className="text-lg font-semibold text-gray-800">{t('roadmap.dashboard.timeline.title')}</h2>
                    <p className="text-sm text-gray-500 mt-1">{t('roadmap.dashboard.timeline.subtitle')}</p>
                </div>
                <div className="p-6">
                    {renderTimelineChart()}
                </div>
            </div>
        </div>
    );
};

export default ProductDashboard;
