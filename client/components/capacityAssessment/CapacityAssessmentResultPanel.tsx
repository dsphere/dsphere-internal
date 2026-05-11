import React, { useCallback, useMemo } from 'react';
import { Copy, Download } from 'lucide-react';
import * as XLSX from 'xlsx';
import { UiButton } from '@/components/uicontrols';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import type { CapacityAssessmentEvaluateResult } from './capacityAssessmentTypes';

function formatRoleWithPaygLabel(row: Record<string, unknown>, paygLabel: string): string {
  const base = String(row.role ?? '');
  if (row.payg === true) return `${base} (${paygLabel})`;
  return base;
}

export type CapacityAssessmentResultPanelProps = {
  result: CapacityAssessmentEvaluateResult;
  templateDisplayName: string;
  resultSectionRef: React.RefObject<HTMLDivElement | null>;
  onClearResult: () => void;
  /** Hide the Clear Result action (e.g. embedded saved snapshot view). */
  hideClearButton?: boolean;
  /** Opens save-as-snapshot flow (parent provides modal). */
  onSaveSnapshot?: () => void;
};

const CapacityAssessmentResultPanel: React.FC<CapacityAssessmentResultPanelProps> = ({
  result,
  templateDisplayName,
  resultSectionRef,
  onClearResult,
  hideClearButton = false,
  onSaveSnapshot,
}) => {
  const { t } = useLanguage();
  const { showNotification } = useNotification();

  const handleExportResultExcel = useCallback(() => {
    const cellNum = (v: unknown): string | number => {
      if (v == null || v === '') return '';
      const n = Number(v);
      return Number.isFinite(n) ? n : '';
    };
    const headers = [
      t('capacityAssessment.colGroup'),
      t('capacityAssessment.colRole'),
      t('capacityAssessment.colCpu'),
      t('capacityAssessment.colMemory'),
      t('capacityAssessment.colStorage'),
      t('capacityAssessment.colServers'),
      t('capacityAssessment.colNote'),
    ];
    const aoa: (string | number)[][] = [headers];
    const paygLabel = t('capacityAssessment.paygBadge');
    for (const g of result.groups) {
      for (const row of g.rows) {
        aoa.push([
          g.title,
          formatRoleWithPaygLabel(row, paygLabel),
          cellNum(row.cpuCores),
          cellNum(row.memoryGb),
          cellNum(row.storageGb),
          cellNum(row.serverCount),
          row.note != null ? String(row.note) : '',
        ]);
      }
    }
    const wb = XLSX.utils.book_new();
    const wsA = XLSX.utils.aoa_to_sheet(aoa);
    XLSX.utils.book_append_sheet(wb, wsA, t('capacityAssessment.exportAssessmentSheetName'));
    const metaRows: (string | number)[][] = [
      [t('capacityAssessment.versionConfig'), result.configVersion],
      [t('capacityAssessment.resultVersion'), result.resultVersion],
    ];
    for (const [k, v] of Object.entries(result.meta || {})) {
      if (v !== null && typeof v === 'object') {
        metaRows.push([k, JSON.stringify(v)]);
      } else {
        metaRows.push([k, v as string | number]);
      }
    }
    const wsM = XLSX.utils.aoa_to_sheet([['Key', 'Value'], ...metaRows]);
    XLSX.utils.book_append_sheet(wb, wsM, 'Meta');
    const stamp = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, `capacity_assessment_${stamp}.xlsx`);
  }, [result, t]);

  const buildResultMarkdown = useCallback((): string => {
    const escCell = (v: string) => v.replace(/\|/g, '\\|');
    const lines: string[] = [];
    lines.push(`## ${t('capacityAssessment.resultTitle')}`);
    lines.push('');
    lines.push(`- **${t('capacityAssessment.versionConfig')}**: ${result.configVersion}`);
    lines.push(`- **${t('capacityAssessment.resultVersion')}**: ${result.resultVersion}`);
    lines.push('');
    const paygLabel = t('capacityAssessment.paygBadge');
    lines.push(
      `| ${t('capacityAssessment.colGroup')} | ${t('capacityAssessment.colRole')} | ${t('capacityAssessment.colCpu')} | ${t('capacityAssessment.colMemory')} | ${t('capacityAssessment.colStorage')} | ${t('capacityAssessment.colServers')} | ${t('capacityAssessment.colNote')} |`,
    );
    lines.push('| --- | --- | ---: | ---: | ---: | ---: | --- |');
    for (const g of result.groups) {
      for (const row of g.rows) {
        lines.push(
          `| ${escCell(g.title)} | ${escCell(formatRoleWithPaygLabel(row, paygLabel))} | ${row.cpuCores ?? ''} | ${row.memoryGb ?? ''} | ${row.storageGb ?? ''} | ${row.serverCount ?? ''} | ${escCell(String(row.note ?? ''))} |`,
        );
      }
    }
    lines.push('');
    lines.push(`### ${t('capacityAssessment.meta')}`);
    lines.push('');
    lines.push('```json');
    lines.push(JSON.stringify(result.meta, null, 2));
    lines.push('```');
    return lines.join('\n');
  }, [result, t]);

  const handleCopyMarkdown = useCallback(async () => {
    const md = buildResultMarkdown();
    if (!md) return;
    try {
      await navigator.clipboard.writeText(md);
      showNotification(t('capacityAssessment.copiedMarkdown'), 'success');
    } catch {
      showNotification(t('capacityAssessment.copyMarkdownFailed'), 'error');
    }
  }, [buildResultMarkdown, showNotification, t]);

  const metaJson = useMemo(() => JSON.stringify(result.meta, null, 2), [result.meta]);
  const emptyCell = t('capacityAssessment.emptyCellDisplay');

  const flattenedRows = useMemo(() => {
    const out: Array<{ groupId: string; groupTitle: string; row: (typeof result.groups)[0]['rows'][0]; rowIndex: number }> = [];
    for (const g of result.groups) {
      g.rows.forEach((row, rowIndex) => {
        out.push({ groupId: g.id, groupTitle: g.title, row, rowIndex });
      });
    }
    return out;
  }, [result.groups]);

  return (
    <div ref={resultSectionRef} className="space-y-5 scroll-mt-24 p-5 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-gradient-to-r from-gray-50 to-white p-4">
        <h2 className="text-lg font-semibold text-gray-800">{t('capacityAssessment.resultTitle')}</h2>
        <div className="flex flex-wrap items-center gap-2">
          {onSaveSnapshot ? (
            <UiButton
              type="button"
              onClick={() => onSaveSnapshot()}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium bg-blue-600 text-white border border-blue-600 hover:bg-blue-700 transition-colors"
            >
              {t('capacityAssessment.saveSnapshot')}
            </UiButton>
          ) : null}
          {!hideClearButton ? (
            <UiButton
              type="button"
              onClick={onClearResult}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium bg-white text-gray-600 border border-gray-200 hover:bg-gray-50 transition-colors"
            >
              {t('capacityAssessment.clearResult')}
            </UiButton>
          ) : null}
          <UiButton
            type="button"
            onClick={() => void handleCopyMarkdown()}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium bg-white text-gray-700 border border-gray-200 hover:bg-gray-50 transition-colors"
          >
            <Copy size={14} aria-hidden />
            {t('capacityAssessment.copyMarkdown')}
          </UiButton>
          <UiButton
            type="button"
            onClick={handleExportResultExcel}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition-colors"
          >
            <Download size={14} aria-hidden />
            {t('capacityAssessment.exportExcel')}
          </UiButton>
        </div>
      </div>
      <div className="bg-gray-50 rounded-xl p-4 border border-gray-200 text-sm text-gray-700 space-y-1">
        <div className="flex flex-wrap gap-x-3 gap-y-1 items-baseline">
          <span className="font-medium text-gray-800">{templateDisplayName}</span>
          <span className="text-gray-400">·</span>
          <span>
            {t('capacityAssessment.versionConfig')}: {result.configVersion}
          </span>
        </div>
        <div className="text-gray-600">
          {result.meta?.isPoc === true ? t('capacityAssessment.summaryModePoc') : t('capacityAssessment.summaryModeProd')}
          {result.meta?.isPoc !== true && typeof result.meta?.userCount === 'number' ? (
            <>
              {' '}
              · {t('capacityAssessment.summaryUsers')}: {result.meta.userCount}
            </>
          ) : null}
        </div>
      </div>
      {result.groups.length === 0 ? (
        <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3">{t('capacityAssessment.emptyGroups')}</p>
      ) : (
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto max-h-[min(70vh,560px)] overflow-y-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 bg-gray-50">
                  <th
                    scope="col"
                    className="sticky top-0 z-10 text-left py-2.5 px-3 font-medium text-gray-700 bg-gray-50 shadow-[0_1px_0_0_rgb(229_231_235)] min-w-[120px]"
                  >
                    {t('capacityAssessment.colGroup')}
                  </th>
                  <th
                    scope="col"
                    className="sticky top-0 z-10 text-left py-2.5 px-3 font-medium text-gray-700 bg-gray-50 shadow-[0_1px_0_0_rgb(229_231_235)] min-w-[140px]"
                  >
                    {t('capacityAssessment.colRole')}
                  </th>
                  <th
                    scope="col"
                    className="sticky top-0 z-10 text-right py-2.5 px-3 font-medium text-gray-700 bg-gray-50 shadow-[0_1px_0_0_rgb(229_231_235)] tabular-nums"
                  >
                    {t('capacityAssessment.colCpu')}
                  </th>
                  <th
                    scope="col"
                    className="sticky top-0 z-10 text-right py-2.5 px-3 font-medium text-gray-700 bg-gray-50 shadow-[0_1px_0_0_rgb(229_231_235)] tabular-nums"
                  >
                    {t('capacityAssessment.colMemory')}
                  </th>
                  <th
                    scope="col"
                    className="sticky top-0 z-10 text-right py-2.5 px-3 font-medium text-gray-700 bg-gray-50 shadow-[0_1px_0_0_rgb(229_231_235)] tabular-nums"
                  >
                    {t('capacityAssessment.colStorage')}
                  </th>
                  <th
                    scope="col"
                    className="sticky top-0 z-10 text-right py-2.5 px-3 font-medium text-gray-700 bg-gray-50 shadow-[0_1px_0_0_rgb(229_231_235)] tabular-nums"
                  >
                    {t('capacityAssessment.colServers')}
                  </th>
                  <th
                    scope="col"
                    className="sticky top-0 z-10 text-left py-2.5 px-3 font-medium text-gray-700 bg-gray-50 shadow-[0_1px_0_0_rgb(229_231_235)] min-w-[160px]"
                  >
                    {t('capacityAssessment.colNote')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {flattenedRows.map(({ groupId, groupTitle, row, rowIndex }) => (
                  <tr key={`${groupId}-${rowIndex}`} className="border-b border-gray-100 last:border-0 odd:bg-white even:bg-gray-50/40">
                    <td className="py-2 px-3 text-gray-700 align-top">{groupTitle}</td>
                    <td className="py-2 px-3 text-gray-800 align-top">
                      <div className="flex flex-wrap items-center gap-2">
                        <span>{String(row.role ?? '')}</span>
                        {row.payg === true ? (
                          <span className="inline-flex shrink-0 rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700">
                            {t('capacityAssessment.paygBadge')}
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="py-2 px-3 text-right text-gray-800 tabular-nums align-top">
                      {row.cpuCores != null ? String(row.cpuCores) : emptyCell}
                    </td>
                    <td className="py-2 px-3 text-right text-gray-800 tabular-nums align-top">
                      {row.memoryGb != null ? String(row.memoryGb) : emptyCell}
                    </td>
                    <td className="py-2 px-3 text-right text-gray-800 tabular-nums align-top">
                      {row.storageGb != null ? String(row.storageGb) : emptyCell}
                    </td>
                    <td className="py-2 px-3 text-right text-gray-800 font-medium tabular-nums align-top">
                      {row.serverCount != null ? String(row.serverCount) : emptyCell}
                    </td>
                    <td className="py-2 px-3 text-gray-600 text-xs align-top">{row.note != null ? String(row.note) : emptyCell}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <div className="text-xs text-gray-500 space-y-2 rounded-xl border border-gray-200 bg-white p-4">
        <div className="font-medium text-gray-700">{t('capacityAssessment.meta')}</div>
        <pre className="whitespace-pre-wrap break-words bg-gray-50 border border-gray-200 rounded-lg p-3 text-gray-700">{metaJson}</pre>
      </div>
    </div>
  );
};

export default CapacityAssessmentResultPanel;
