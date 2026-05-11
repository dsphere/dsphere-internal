import type { EChartsOption } from 'echarts';
import type { OkrObjective } from '../../../types';

export type OkrTranslate = (key: string, fallback: string) => string;

export function buildObjectiveStatusChartOption(allObjectives: OkrObjective[], tt: OkrTranslate): EChartsOption {
  const grouped = allObjectives.reduce<Record<string, number>>((acc, objective) => {
    const raw = objective.status || 'Unknown';
    const key = raw === 'Unknown' ? tt('common.unknown', 'Unknown') : tt(`okr.status.${raw}`, raw);
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
  return {
    tooltip: { trigger: 'item' },
    legend: { bottom: 0 },
    series: [
      {
        type: 'pie',
        radius: ['38%', '68%'],
        center: ['50%', '45%'],
        label: { formatter: '{b}: {c}' },
        data: Object.entries(grouped).map(([name, value]) => ({ name, value }))
      }
    ]
  };
}

export function buildProgressDistributionChartOption(allObjectives: OkrObjective[], tt: OkrTranslate): EChartsOption {
  const buckets = [
    { name: tt('okr.bucket.0_25', '0-25%'), min: 0, max: 25, value: 0 },
    { name: tt('okr.bucket.26_50', '26-50%'), min: 26, max: 50, value: 0 },
    { name: tt('okr.bucket.51_75', '51-75%'), min: 51, max: 75, value: 0 },
    { name: tt('okr.bucket.76_100', '76-100%'), min: 76, max: 100, value: 0 }
  ];
  allObjectives.forEach((objective) => {
    const progress = Number(objective.progress || 0);
    const bucket = buckets.find((item) => progress >= item.min && progress <= item.max);
    if (bucket) bucket.value += 1;
  });
  return {
    tooltip: { trigger: 'axis' },
    grid: { left: 36, right: 16, top: 20, bottom: 34 },
    xAxis: { type: 'category', data: buckets.map((item) => item.name) },
    yAxis: { type: 'value', name: tt('okr.list.objectivesTab', 'Objectives') },
    series: [
      {
        type: 'bar',
        data: buckets.map((item) => item.value),
        itemStyle: { color: '#4F46E5' },
        barWidth: 36
      }
    ]
  };
}
