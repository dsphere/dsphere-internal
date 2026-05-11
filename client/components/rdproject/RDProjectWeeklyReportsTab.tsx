import React, { useMemo, useState } from 'react';
import { Calendar, FileText, ShieldAlert, User } from 'lucide-react';
import { RDProjectWeeklyReport } from '../../types';
import StandardDrawer, { StandardDrawerReadOnlyField } from '../uicontrols/StandardDrawer';

interface RDProjectWeeklyReportsTabProps {
  reports: RDProjectWeeklyReport[];
  loading: boolean;
}

const formatDate = (value?: string) => {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString();
};

const formatPeriodDate = (value?: string) => {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString();
};

const buildRiskAndAdvice = (report: RDProjectWeeklyReport) => {
  const rows = Array.isArray(report.rows) ? report.rows : [];
  const riskRows = rows.filter((row) => /risk|风险/i.test(String(row.section || '')));
  const adviceRows = rows.filter((row) => /advice|建议|action|行动/i.test(String(row.section || '')));

  const riskText = (riskRows[0]?.insight || riskRows[0]?.action || '').trim();
  const adviceText = (adviceRows[0]?.action || adviceRows[0]?.insight || '').trim();

  if (riskText || adviceText) {
    return `${riskText || '-'} | ${adviceText || '-'}`;
  }

  if (rows.length > 0) {
    const first = rows[0];
    return `${String(first.insight || '-').trim()} | ${String(first.action || '-').trim()}`;
  }

  const content = String(report.content || '').trim();
  if (!content) return '-';
  return content.length > 180 ? `${content.slice(0, 180)}...` : content;
};

const RDProjectWeeklyReportsTab: React.FC<RDProjectWeeklyReportsTabProps> = ({ reports, loading }) => {
  const [selectedReportId, setSelectedReportId] = useState('');
  const selectedReport = useMemo(
    () => reports.find((item) => item.id === selectedReportId) || null,
    [reports, selectedReportId]
  );

  if (loading) {
    return <div className="text-center py-8 text-gray-500">Loading weekly reports...</div>;
  }

  if (!Array.isArray(reports) || reports.length === 0) {
    return (
      <div className="text-center py-12 bg-white rounded-xl border border-dashed border-gray-300 text-gray-500">
        <FileText size={32} className="mx-auto mb-2 opacity-50" />
        <p>No weekly report records yet.</p>
      </div>
    );
  }

  return (
    <>
      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-3 py-2 text-left font-medium text-gray-700 border-b border-gray-200">Period</th>
                <th className="px-3 py-2 text-left font-medium text-gray-700 border-b border-gray-200">Creator</th>
                <th className="px-3 py-2 text-left font-medium text-gray-700 border-b border-gray-200">Created Time</th>
                <th className="px-3 py-2 text-left font-medium text-gray-700 border-b border-gray-200">Risk and Advice</th>
              </tr>
            </thead>
            <tbody>
              {reports.map((report) => (
                <tr
                  key={report.id}
                  className="hover:bg-blue-50/60 cursor-pointer transition-colors"
                  onClick={() => setSelectedReportId(report.id)}
                >
                  <td className="px-3 py-2 border-b border-gray-100 text-gray-900 whitespace-nowrap">
                    {formatPeriodDate(report.periodStart)} ~ {formatPeriodDate(report.periodEnd)}
                  </td>
                  <td className="px-3 py-2 border-b border-gray-100 text-gray-700 whitespace-nowrap">
                    {report.generatedByName || 'Unknown'}
                  </td>
                  <td className="px-3 py-2 border-b border-gray-100 text-gray-700 whitespace-nowrap">
                    {formatDate(report.createdAt)}
                  </td>
                  <td className="px-3 py-2 border-b border-gray-100 text-gray-900">
                    <div className="line-clamp-2">{buildRiskAndAdvice(report)}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <StandardDrawer
        isOpen={Boolean(selectedReport)}
        onClose={() => setSelectedReportId('')}
        title="Weekly Report"
        subtitle={selectedReport ? `${formatPeriodDate(selectedReport.periodStart)} ~ ${formatPeriodDate(selectedReport.periodEnd)}` : ''}
        headerIcon={<FileText size={20} />}
      >
        {selectedReport ? (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-white rounded-xl border border-gray-200 p-4">
              <StandardDrawerReadOnlyField
                label={(
                  <span className="inline-flex items-center gap-1">
                    <Calendar size={14} />
                    Period
                  </span>
                )}
                value={`${formatPeriodDate(selectedReport.periodStart)} ~ ${formatPeriodDate(selectedReport.periodEnd)}`}
              />
              <StandardDrawerReadOnlyField
                label={(
                  <span className="inline-flex items-center gap-1">
                    <User size={14} />
                    Creator
                  </span>
                )}
                value={selectedReport.generatedByName || 'Unknown'}
              />
              <StandardDrawerReadOnlyField label="Created Time" value={formatDate(selectedReport.createdAt)} />
              <StandardDrawerReadOnlyField
                label={(
                  <span className="inline-flex items-center gap-1">
                    <ShieldAlert size={14} />
                    Risk and Advice
                  </span>
                )}
                value={buildRiskAndAdvice(selectedReport)}
              />
            </div>

            {Array.isArray(selectedReport.rows) && selectedReport.rows.length > 0 ? (
              <div className="overflow-x-auto bg-white rounded-xl border border-gray-200">
                <table className="min-w-full text-sm">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-3 py-2 text-left font-medium text-gray-700 border-b border-gray-200">Section</th>
                      <th className="px-3 py-2 text-left font-medium text-gray-700 border-b border-gray-200">Insight</th>
                      <th className="px-3 py-2 text-left font-medium text-gray-700 border-b border-gray-200">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedReport.rows.map((row, idx) => (
                      <tr key={`${selectedReport.id}-${idx}`} className="align-top">
                        <td className="px-3 py-2 border-b border-gray-100 text-gray-700 w-44">{row.section || '-'}</td>
                        <td className="px-3 py-2 border-b border-gray-100 text-gray-900">{row.insight || '-'}</td>
                        <td className="px-3 py-2 border-b border-gray-100 text-gray-900">{row.action || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="bg-white rounded-xl border border-gray-200 p-4">
                <div className="text-sm font-medium text-gray-700 mb-2">Full Report Content</div>
                <pre className="text-xs text-gray-700 whitespace-pre-wrap">{selectedReport.content || '-'}</pre>
              </div>
            )}
          </div>
        ) : null}
      </StandardDrawer>
    </>
  );
};

export default RDProjectWeeklyReportsTab;
