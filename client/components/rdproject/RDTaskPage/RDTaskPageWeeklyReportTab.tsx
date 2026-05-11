import React from 'react';
import { Loader2 } from 'lucide-react';
import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';

export interface WeeklyReportRow {
    section: string;
    insight: string;
    action: string;
}

export interface RDTaskPageWeeklyReportTabProps {
    /** Root wrapper classes (default matches full tab layout). Use e.g. `space-y-5` when embedding inside a padded modal. */
    rootClassName?: string;
    isGeneratingWeeklyReport: boolean;
    generatingLabel: string;
    summaryTitle: string;
    emptyLabel: string;
    chartPriorityTitle: string;
    chartUserTitle: string;
    chartCustomerTitle: string;
    tableSectionLabel: string;
    tableInsightLabel: string;
    tableActionLabel: string;
    weeklyPriorityChartOption: EChartsOption;
    weeklyAssigneeChartOption: EChartsOption;
    weeklyCustomerChartOption: EChartsOption;
    weeklyReportRows: WeeklyReportRow[];
}

export const RDTaskPageWeeklyReportTab: React.FC<RDTaskPageWeeklyReportTabProps> = ({
    rootClassName = 'p-6 space-y-5',
    isGeneratingWeeklyReport,
    generatingLabel,
    summaryTitle,
    emptyLabel,
    chartPriorityTitle,
    chartUserTitle,
    chartCustomerTitle,
    tableSectionLabel,
    tableInsightLabel,
    tableActionLabel,
    weeklyPriorityChartOption,
    weeklyAssigneeChartOption,
    weeklyCustomerChartOption,
    weeklyReportRows
}) => (
    <div className={rootClassName}>
        {isGeneratingWeeklyReport ? (
            <div className="flex items-center gap-2 text-sm text-gray-600">
                <Loader2 size={16} className="animate-spin" />
                {generatingLabel}
            </div>
        ) : (
            <div className="space-y-5">
                <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
                    <div className="bg-white border border-gray-200 rounded-lg p-3">
                        <div className="text-sm font-medium text-gray-700 mb-2">{chartPriorityTitle}</div>
                        <ReactECharts option={weeklyPriorityChartOption} style={{ height: 260 }} />
                    </div>
                    <div className="bg-white border border-gray-200 rounded-lg p-3">
                        <div className="text-sm font-medium text-gray-700 mb-2">{chartUserTitle}</div>
                        <ReactECharts option={weeklyAssigneeChartOption} style={{ height: 260 }} />
                    </div>
                    <div className="bg-white border border-gray-200 rounded-lg p-3">
                        <div className="text-sm font-medium text-gray-700 mb-2">{chartCustomerTitle}</div>
                        <ReactECharts option={weeklyCustomerChartOption} style={{ height: 260 }} />
                    </div>
                </div>
                <div className="bg-white border border-gray-200 rounded-xl p-5">
                    <div className="text-xs font-semibold tracking-wide text-indigo-600 uppercase mb-3">
                        {summaryTitle}
                    </div>
                    {weeklyReportRows.length === 0 ? (
                        <div className="text-sm text-gray-500">{emptyLabel}</div>
                    ) : (
                        <div className="overflow-x-auto rounded-lg border border-gray-100">
                            <table className="min-w-full text-sm">
                                <thead className="bg-gray-50 text-gray-700">
                                    <tr>
                                        <th className="px-3 py-2 text-left font-semibold w-44">{tableSectionLabel}</th>
                                        <th className="px-3 py-2 text-left font-semibold">{tableInsightLabel}</th>
                                        <th className="px-3 py-2 text-left font-semibold">{tableActionLabel}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {weeklyReportRows.map((row, idx) => (
                                        <tr key={`weekly-tab-${idx}`} className="border-t border-gray-100 align-top">
                                            <td className="px-3 py-2 font-medium text-gray-800 whitespace-nowrap">{row.section}</td>
                                            <td className="px-3 py-2 text-gray-700 leading-6">{row.insight}</td>
                                            <td className="px-3 py-2 text-gray-700 leading-6">{row.action}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            </div>
        )}
    </div>
);
