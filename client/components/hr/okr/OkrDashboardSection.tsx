import React from 'react';
import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';
import { useLanguage } from '../../../contexts/useLanguage';
import { resolveLocaleText } from './okrUtils';

interface OkrDashboardSectionProps {
  allObjectivesLength: number;
  dashboardKeyResultsLength: number;
  averageObjectiveProgress: string;
  atRiskObjectives: number;
  needsAttentionObjectives: number;
  staleKeyResults: number;
  checkInCompliancePct: number;
  checkInUpdatedCount: number;
  checkInTotalCount: number;
  checkInByLevel: Array<{ label: string; percentage: number; updated: number; total: number }>;
  checkInByTeam: Array<{ label: string; percentage: number; updated: number; total: number }>;
  dashboardLoading: boolean;
  objectiveStatusChartOption: EChartsOption;
  progressDistributionChartOption: EChartsOption;
}

const OkrDashboardSection: React.FC<OkrDashboardSectionProps> = ({
  allObjectivesLength,
  dashboardKeyResultsLength,
  averageObjectiveProgress,
  atRiskObjectives,
  needsAttentionObjectives,
  staleKeyResults,
  checkInCompliancePct,
  checkInUpdatedCount,
  checkInTotalCount,
  checkInByLevel,
  checkInByTeam,
  dashboardLoading,
  objectiveStatusChartOption,
  progressDistributionChartOption
}) => {
  const { t } = useLanguage();
  const tt = (key: string, fallback: string) => resolveLocaleText(t, key, fallback);

  if (dashboardLoading) {
    return <div className="bg-white border border-gray-100 p-8 rounded-lg text-sm text-gray-500 text-center">{tt('okr.dashboard.loading', 'Loading dashboard...')}</div>;
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-4">
        <div className="bg-white border border-gray-100 p-4 rounded-lg">
          <div className="text-xs text-gray-500">{tt('okr.dashboard.totalObjectives', 'Total Objectives')}</div>
          <div className="text-2xl font-semibold text-gray-900 mt-1">{allObjectivesLength}</div>
        </div>
        <div className="bg-white border border-gray-100 p-4 rounded-lg">
          <div className="text-xs text-gray-500">{tt('okr.dashboard.totalKeyResults', 'Total Key Results')}</div>
          <div className="text-2xl font-semibold text-gray-900 mt-1">{dashboardKeyResultsLength}</div>
        </div>
        <div className="bg-white border border-gray-100 p-4 rounded-lg">
          <div className="text-xs text-gray-500">{tt('okr.dashboard.avgObjectiveProgress', 'Average Objective Progress')}</div>
          <div className="text-2xl font-semibold text-gray-900 mt-1">{averageObjectiveProgress}%</div>
        </div>
        <div className="bg-white border border-rose-100 p-4 rounded-lg">
          <div className="text-xs text-rose-600">{tt('okr.dashboard.atRiskObjectives', 'At Risk Objectives')}</div>
          <div className="text-2xl font-semibold text-rose-700 mt-1">{atRiskObjectives}</div>
        </div>
        <div className="bg-white border border-amber-100 p-4 rounded-lg">
          <div className="text-xs text-amber-600">{tt('okr.dashboard.needsAttentionObjectives', 'Needs Attention')}</div>
          <div className="text-2xl font-semibold text-amber-700 mt-1">{needsAttentionObjectives}</div>
        </div>
        <div className="bg-white border border-orange-100 p-4 rounded-lg">
          <div className="text-xs text-orange-600">{tt('okr.dashboard.staleKeyResults', 'Stale Key Results')}</div>
          <div className="text-2xl font-semibold text-orange-700 mt-1">{staleKeyResults}</div>
        </div>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-gray-100 p-4 rounded-lg">
          <h3 className="text-sm font-semibold text-gray-800 mb-3">{tt('okr.dashboard.statusDistribution', 'Objective Status Distribution')}</h3>
          <ReactECharts option={objectiveStatusChartOption} style={{ height: 320 }} />
        </div>
        <div className="bg-white border border-gray-100 p-4 rounded-lg">
          <h3 className="text-sm font-semibold text-gray-800 mb-3">{tt('okr.dashboard.progressDistribution', 'Objective Progress Distribution')}</h3>
          <ReactECharts option={progressDistributionChartOption} style={{ height: 320 }} />
        </div>
      </div>
      <div className="bg-white border border-gray-100 p-4 rounded-lg space-y-4">
        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-gray-800">{tt('okr.dashboard.checkInComplianceTitle', 'Check-in Compliance (7 days)')}</h3>
            <p className="text-xs text-gray-500 mt-1">
              {tt('okr.dashboard.checkInComplianceSubtitle', '{updated}/{total} key results updated in last 7 days')
                .replace('{updated}', String(checkInUpdatedCount))
                .replace('{total}', String(checkInTotalCount))}
            </p>
          </div>
          <div className="text-2xl font-semibold text-indigo-700">{checkInCompliancePct.toFixed(1)}%</div>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div>
            <div className="text-xs font-medium text-gray-600 mb-2">{tt('okr.dashboard.complianceByLevel', 'By Level')}</div>
            <div className="space-y-2">
              {checkInByLevel.length === 0 ? (
                <div className="text-xs text-gray-500">{tt('okr.dashboard.noComplianceData', 'No compliance data')}</div>
              ) : checkInByLevel.map((row) => (
                <div key={`level-${row.label}`} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-gray-700">{row.label}</span>
                    <span className="text-gray-500">{row.updated}/{row.total} ({row.percentage.toFixed(1)}%)</span>
                  </div>
                  <div className="h-2 bg-gray-100 rounded">
                    <div className="h-2 bg-indigo-500 rounded" style={{ width: `${Math.max(0, Math.min(100, row.percentage))}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div>
            <div className="text-xs font-medium text-gray-600 mb-2">{tt('okr.dashboard.complianceByTeam', 'By Team')}</div>
            <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
              {checkInByTeam.length === 0 ? (
                <div className="text-xs text-gray-500">{tt('okr.dashboard.noComplianceData', 'No compliance data')}</div>
              ) : checkInByTeam.map((row) => (
                <div key={`team-${row.label}`} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-gray-700 truncate pr-2" title={row.label}>{row.label}</span>
                    <span className="text-gray-500 whitespace-nowrap">{row.updated}/{row.total} ({row.percentage.toFixed(1)}%)</span>
                  </div>
                  <div className="h-2 bg-gray-100 rounded">
                    <div className="h-2 bg-teal-500 rounded" style={{ width: `${Math.max(0, Math.min(100, row.percentage))}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default OkrDashboardSection;
