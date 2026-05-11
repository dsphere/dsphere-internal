import { useCallback, useMemo, useState } from 'react';
import type { EChartsOption } from 'echarts';
import type { RDProject, RDTask } from '../../../types';
import { api } from '../../../services/api';

export function useRDTaskPageWeeklyReport(args: {
    filteredTasks: RDTask[];
    project?: RDProject | null;
    t: (key: string) => string;
}) {
    const { filteredTasks, project, t } = args;
    const [isGeneratingWeeklyReport, setIsGeneratingWeeklyReport] = useState(false);
    const [isWeeklyReportModalOpen, setIsWeeklyReportModalOpen] = useState(false);
    const [weeklyReportContent, setWeeklyReportContent] = useState('');
    const [weeklyReportStats, setWeeklyReportStats] = useState<{
        byAssignee: Record<string, number>;
        byPriority: Record<string, number>;
        byCustomer: Record<string, number>;
    }>({ byAssignee: {}, byPriority: {}, byCustomer: {} });

    const handleGenerateWeeklyReport = useCallback(async () => {
        try {
            setIsGeneratingWeeklyReport(true);
            setIsWeeklyReportModalOpen(true);
            setWeeklyReportContent('');

            const weekAgo = new Date();
            weekAgo.setDate(weekAgo.getDate() - 7);

            const inWeekTasks = filteredTasks.filter((task) => {
                const updatedAt = task.updatedAt ? new Date(task.updatedAt) : null;
                const createdAt = task.createdAt ? new Date(task.createdAt) : null;
                const updatedInWeek = updatedAt && !Number.isNaN(updatedAt.getTime()) && updatedAt >= weekAgo;
                const createdInWeek = createdAt && !Number.isNaN(createdAt.getTime()) && createdAt >= weekAgo;
                return Boolean(updatedInWeek || createdInWeek);
            });

            const baseTasks = inWeekTasks.length > 0 ? inWeekTasks : filteredTasks;
            const sampleTasks = baseTasks.slice(0, 200);

            const byAssignee: Record<string, number> = {};
            const byPriority: Record<string, number> = {};
            const byCustomer: Record<string, number> = {};

            sampleTasks.forEach((task) => {
                const assignee = task.assignedToName || t('rdtask.assignedTo.unassigned') || 'Unassigned';
                byAssignee[assignee] = (byAssignee[assignee] || 0) + 1;
                byPriority[task.priority] = (byPriority[task.priority] || 0) + 1;
                (task.customerShortNames || task.customerNames || []).forEach((name) => {
                    if (!name) return;
                    byCustomer[name] = (byCustomer[name] || 0) + 1;
                });
            });

            const taskPayload = sampleTasks.map((task) => ({
                id: task.id,
                title: task.title,
                status: task.status,
                priority: task.priority,
                assignee: task.assignedToName || '',
                customers: task.customerShortNames || task.customerNames || [],
                category: task.category,
                createdAt: task.createdAt,
                updatedAt: task.updatedAt,
                dueDate: task.dueDate,
                followUpCount: task.followUpCount || 0
            }));

            const messages = [
                {
                    role: 'system',
                    content: `你是资深产品交付分析师。请严格使用中文输出，且不要使用 Markdown 段落。
请仅返回 JSON（不要输出解释性文字），格式如下：
{
  "rows": [
    {
      "section": "执行摘要",
      "insight": "本周关键观察，尽量量化",
      "action": "可执行动作，简洁明确"
    }
  ]
}
输出要求：
- 覆盖：执行摘要、用户视角、客户视角、优先级视角、风险与建议、下周行动项；
- 每个 section 至少 1 行；
- 仅基于给定数据，避免臆测；
- action 不能为空。`
                },
                {
                    role: 'user',
                    content: JSON.stringify({
                        project: { id: project?.id || '__all__', name: project?.name || t('rdtask.page.allProjectsTitle') || 'R&D Workspace' },
                        period: 'last_7_days',
                        dataScope: {
                            totalVisibleTasks: filteredTasks.length,
                            tasksUsedForWeeklyReport: sampleTasks.length,
                            usedWeeklySubset: inWeekTasks.length > 0
                        },
                        aggregates: {
                            byAssignee,
                            byPriority,
                            byCustomer
                        },
                        tasks: taskPayload
                    })
                }
            ];

            const aiResponse = await api.chatWithAI(messages);
            const aiContent = String(aiResponse?.content || '');
            setWeeklyReportContent(aiContent);
            setWeeklyReportStats({ byAssignee, byPriority, byCustomer });

            const normalizeRows = (rows: any[]) =>
                rows
                    .map((row) => ({
                        section: String(row?.section || '').trim(),
                        insight: String(row?.insight || row?.summary || '').trim(),
                        action: String(row?.action || row?.recommendation || '').trim()
                    }))
                    .filter((row) => row.section || row.insight || row.action)
                    .map((row) => ({
                        section: row.section || t('rdtask.page.weeklyReport.table.defaultSection'),
                        insight: row.insight || '-',
                        action: row.action || '-'
                    }));

            let parsedRows: Array<{ section: string; insight: string; action: string }> = [];
            try {
                const jsonMatch = aiContent.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
                const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : aiContent);
                const rows = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.rows) ? parsed.rows : [];
                parsedRows = normalizeRows(rows);
            } catch {
                // Keep empty parsed rows when AI output is not strict JSON.
            }

            try {
                const periodEnd = new Date();
                const periodStart = new Date(periodEnd);
                periodStart.setDate(periodStart.getDate() - 7);
                if (project?.id) await api.createRDProjectWeeklyReport(project.id, {
                    periodStart: periodStart.toISOString().split('T')[0],
                    periodEnd: periodEnd.toISOString().split('T')[0],
                    content: aiContent,
                    rows: parsedRows,
                    stats: { byAssignee, byPriority, byCustomer }
                });
            } catch (saveError) {
                console.error('Failed to persist weekly report', saveError);
            }
        } catch (error: any) {
            console.error('Failed to generate weekly report', error);
            const message = error?.message || t('rdtask.page.weeklyReport.generateFailed') || 'Failed to generate weekly report';
            setWeeklyReportContent(message);
        } finally {
            setIsGeneratingWeeklyReport(false);
        }
    }, [filteredTasks, project, t]);

    const weeklyPriorityChartOption: EChartsOption = useMemo(() => ({
        tooltip: { trigger: 'item' },
        legend: { bottom: 0 },
        series: [{
            type: 'pie',
            radius: ['40%', '68%'],
            data: Object.entries(weeklyReportStats.byPriority).map(([name, value]) => ({ name, value })),
            label: { formatter: '{b}: {c}' }
        }]
    }), [weeklyReportStats.byPriority]);

    const weeklyAssigneeChartOption: EChartsOption = useMemo(() => {
        const top = Object.entries(weeklyReportStats.byAssignee).sort((a, b) => b[1] - a[1]).slice(0, 8);
        return {
            tooltip: { trigger: 'axis' },
            grid: { left: 120, right: 20, top: 20, bottom: 20 },
            xAxis: { type: 'value' },
            yAxis: { type: 'category', data: top.map(([name]) => name) },
            series: [{ type: 'bar', data: top.map(([, value]) => value), itemStyle: { color: '#3b82f6' } }]
        };
    }, [weeklyReportStats.byAssignee]);

    const weeklyCustomerChartOption: EChartsOption = useMemo(() => {
        const top = Object.entries(weeklyReportStats.byCustomer).sort((a, b) => b[1] - a[1]).slice(0, 8);
        return {
            tooltip: { trigger: 'axis' },
            grid: { left: 120, right: 20, top: 20, bottom: 20 },
            xAxis: { type: 'value' },
            yAxis: { type: 'category', data: top.map(([name]) => name) },
            series: [{ type: 'bar', data: top.map(([, value]) => value), itemStyle: { color: '#8b5cf6' } }]
        };
    }, [weeklyReportStats.byCustomer]);

    const weeklyReportRows = useMemo(() => {
        const raw = (weeklyReportContent || '').replace(/\r\n/g, '\n').trim();
        if (!raw) return [] as Array<{ section: string; insight: string; action: string }>;

        const normalizeRows = (rows: any[]) =>
            rows
                .map((row) => ({
                    section: String(row?.section || '').trim(),
                    insight: String(row?.insight || row?.summary || '').trim(),
                    action: String(row?.action || row?.recommendation || '').trim()
                }))
                .filter((row) => row.section || row.insight || row.action)
                .map((row) => ({
                    section: row.section || t('rdtask.page.weeklyReport.table.defaultSection'),
                    insight: row.insight || '-',
                    action: row.action || '-'
                }));

        try {
            const jsonMatch = raw.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
            const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : raw);
            const rows = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.rows) ? parsed.rows : [];
            const normalized = normalizeRows(rows);
            if (normalized.length > 0) return normalized;
        } catch {
            // Fallback below when AI response is not strict JSON.
        }

        let currentSection = t('rdtask.page.weeklyReport.table.defaultSection');
        const fallbackRows: Array<{ section: string; insight: string; action: string }> = [];
        raw.split('\n').map((line) => line.trim()).filter(Boolean).forEach((line) => {
            const cleanedHeading = line
                .replace(/^#{1,6}\s*/, '')
                .replace(/^\d+\)\s*/, '')
                .replace(/^[一二三四五六七八九十]+\s*[、.]\s*/, '');
            if (cleanedHeading !== line) {
                currentSection = cleanedHeading || currentSection;
                return;
            }
            const text = line.replace(/^[-*•]\s*/, '').trim();
            if (!text) return;
            fallbackRows.push({ section: currentSection, insight: text, action: '-' });
        });
        return fallbackRows;
    }, [weeklyReportContent, t]);

    return {
        isGeneratingWeeklyReport,
        isWeeklyReportModalOpen,
        setIsWeeklyReportModalOpen,
        weeklyReportContent,
        weeklyReportStats,
        handleGenerateWeeklyReport,
        weeklyPriorityChartOption,
        weeklyAssigneeChartOption,
        weeklyCustomerChartOption,
        weeklyReportRows
    };
}
