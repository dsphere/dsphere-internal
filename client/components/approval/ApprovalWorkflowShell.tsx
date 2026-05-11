import React from 'react';
import { Check, XCircle } from 'lucide-react';
import { StandardDrawerFormCard, StandardDrawerFormCardTitle } from '../uicontrols/StandardDrawer';

export type ApprovalWorkflowStepState = 'done' | 'current' | 'upcoming' | 'rejected';

export interface ApprovalWorkflowStep {
  key: string;
  label: string;
  assigneeName?: string | null;
  state: ApprovalWorkflowStepState;
}

interface ApprovalWorkflowShellProps {
  steps: ApprovalWorkflowStep[];
  children: React.ReactNode;
  /** Optional heading shown above the stepper (e.g. "Approval progress") */
  stepsTitle?: string;
}

const ApprovalWorkflowShell: React.FC<ApprovalWorkflowShellProps> = ({ steps, children, stepsTitle }) => {
  const safeSteps = Array.isArray(steps) && steps.length > 0 ? steps : [];

  /** Line between step `leftIdx` and `leftIdx + 1` — filled when the left step is completed. */
  const connectorAfterLeft = (leftIdx: number) => {
    const left = safeSteps[leftIdx];
    return left?.state === 'done' ? 'bg-blue-600' : 'bg-gray-200';
  };

  return (
    <div className="flex flex-col min-h-0">
      <div className="shrink-0 px-4 pt-4">
        <StandardDrawerFormCard>
          {stepsTitle ? (
            <StandardDrawerFormCardTitle>{stepsTitle}</StandardDrawerFormCardTitle>
          ) : null}
          <div className="overflow-x-auto pb-1 -mx-1 px-1">
            <div className="flex items-center min-w-max gap-0">
              {safeSteps.map((step, index) => (
                <React.Fragment key={step.key}>
                  {index > 0 ? (
                    <div className={`h-0.5 w-6 sm:w-10 shrink-0 rounded-full ${connectorAfterLeft(index - 1)}`} aria-hidden />
                  ) : null}
                  <div className="flex flex-col items-center w-[min(28vw,7.5rem)] sm:w-32 shrink-0 px-2">
                    <div
                      className={[
                        'flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 text-xs font-semibold transition-colors',
                        step.state === 'done'
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : step.state === 'current'
                            ? 'border-blue-600 bg-white text-blue-600 ring-2 ring-blue-100'
                            : step.state === 'rejected'
                              ? 'border-red-500 bg-red-50 text-red-600'
                              : 'border-gray-300 bg-white text-gray-400'
                      ].join(' ')}
                    >
                      {step.state === 'done' ? (
                        <Check size={16} strokeWidth={2.5} />
                      ) : step.state === 'rejected' ? (
                        <XCircle size={16} strokeWidth={2.5} />
                      ) : (
                        <span>{index + 1}</span>
                      )}
                    </div>
                    <span
                      className={`mt-2 text-center text-xs font-medium leading-tight line-clamp-2 ${
                        step.state === 'upcoming' ? 'text-gray-400' : 'text-gray-800'
                      }`}
                    >
                      {step.label}
                    </span>
                    <span className="mt-0.5 text-center text-[11px] text-gray-500 leading-snug line-clamp-2">{step.assigneeName || '—'}</span>
                  </div>
                </React.Fragment>
              ))}
            </div>
          </div>
        </StandardDrawerFormCard>
      </div>

      <div className="flex-1 min-h-0 px-4 py-4 space-y-4 bg-white">{children}</div>
    </div>
  );
};

export default ApprovalWorkflowShell;
