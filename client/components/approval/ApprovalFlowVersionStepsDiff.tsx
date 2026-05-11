import React, { useMemo } from 'react';

export function normalizeStepsJson(raw: unknown): unknown {
  if (raw == null) return [];
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw);
    } catch {
      return raw;
    }
  }
  return raw;
}

function toPrettyLines(raw: unknown): string[] {
  const n = normalizeStepsJson(raw);
  const s = typeof n === 'object' && n !== null ? JSON.stringify(n, null, 2) : String(n);
  return s.split('\n');
}

export type LinePair = { left: string; right: string; equal: boolean };

export function buildLinePairs(leftLines: string[], rightLines: string[]): LinePair[] {
  const max = Math.max(leftLines.length, rightLines.length);
  return Array.from({ length: max }, (_, i) => ({
    left: leftLines[i] ?? '',
    right: rightLines[i] ?? '',
    equal: leftLines[i] === rightLines[i]
  }));
}

export interface ApprovalFlowVersionStepsDiffProps {
  leftLabel: string;
  rightLabel: string;
  leftStepsJson: unknown;
  rightStepsJson: unknown;
  title: string;
}

const ApprovalFlowVersionStepsDiff: React.FC<ApprovalFlowVersionStepsDiffProps> = ({
  leftLabel,
  rightLabel,
  leftStepsJson,
  rightStepsJson,
  title
}) => {
  const pairs = useMemo(() => {
    const L = toPrettyLines(leftStepsJson);
    const R = toPrettyLines(rightStepsJson);
    return buildLinePairs(L, R);
  }, [leftStepsJson, rightStepsJson]);

  return (
    <div className="mt-0">
      <div className="text-xs font-semibold text-gray-700 mb-2">{title}</div>
      <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
        <table className="w-full text-left border-collapse text-[11px] leading-snug font-mono">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-200 text-gray-600">
              <th className="px-2 py-2 w-[44px] text-center font-medium text-[10px] uppercase">#</th>
              <th className="px-2 py-2 font-medium text-gray-800">{leftLabel}</th>
              <th className="px-2 py-2 w-[44px] text-center font-medium text-[10px] uppercase">#</th>
              <th className="px-2 py-2 font-medium text-gray-800">{rightLabel}</th>
            </tr>
          </thead>
          <tbody>
            {pairs.map((p, i) => (
              <tr
                key={i}
                className={
                  p.equal
                    ? 'border-b border-gray-50'
                    : 'border-b border-amber-100 bg-amber-50/80'
                }
              >
                <td className="px-2 py-0.5 text-gray-400 align-top select-none">{i + 1}</td>
                <td className="px-2 py-0.5 text-gray-800 whitespace-pre-wrap break-all align-top">{p.left}</td>
                <td className="px-2 py-0.5 text-gray-400 align-top select-none">{i + 1}</td>
                <td className="px-2 py-0.5 text-gray-800 whitespace-pre-wrap break-all align-top">{p.right}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default ApprovalFlowVersionStepsDiff;
