import React, { useMemo } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import ComboBox from '../uicontrols/ComboBox';
import MemberSingleSelect, { type Member } from '../uicontrols/MemberSingleSelect';
import UiButton from '../uicontrols/UiButton';
import type { SalesMember, SystemRole } from '../../types';
import { formatRoleDisplayLabel } from '../../utils/formatRoleDisplayLabel';

export type ApprovalFlowStepDraft = {
  kind: 'supervisor_chain' | 'role' | 'fixed_user';
  maxDepth?: number;
  roleKey?: string;
  userId?: number;
};

function defaultStep(kind: ApprovalFlowStepDraft['kind']): ApprovalFlowStepDraft {
  if (kind === 'supervisor_chain') return { kind: 'supervisor_chain', maxDepth: 10 };
  if (kind === 'role') return { kind: 'role', roleKey: '' };
  return { kind: 'fixed_user', userId: 0 };
}

export interface LeaveApprovalFlowStepEditorProps {
  draftSteps: ApprovalFlowStepDraft[];
  onChange: (next: ApprovalFlowStepDraft[]) => void;
  onSave?: () => void;
  onCancel?: () => void;
  saving: boolean;
  tt: (key: string, fallback: string) => string;
  roles: SystemRole[];
  members: SalesMember[];
  showTopActions?: boolean;
}

/** Match ComboBox trigger: `px-4 py-2.5` + border ≈ 42px */
const CONTROL_H = 'h-[42px]';

const LeaveApprovalFlowStepEditor: React.FC<LeaveApprovalFlowStepEditorProps> = ({
  draftSteps,
  onChange,
  onSave,
  onCancel,
  saving,
  tt,
  roles,
  members,
  showTopActions = true
}) => {
  const kindOptions = useMemo(
    () => [
      {
        value: 'supervisor_chain',
        label: tt('hr.leave.flow.kind.supervisorChain', 'Supervisor chain')
      },
      { value: 'role', label: tt('hr.leave.flow.kind.role', 'Role') },
      { value: 'fixed_user', label: tt('hr.leave.flow.kind.fixedUser', 'Fixed user') }
    ],
    [tt]
  );

  const roleOptions = useMemo(
    () =>
      roles.map((r) => ({
        value: r.name,
        label: formatRoleDisplayLabel(r),
      })),
    [roles]
  );

  const depthOptions = useMemo(
    () =>
      Array.from({ length: 20 }, (_, d) => ({
        value: String(d + 1),
        label: String(d + 1)
      })),
    []
  );

  const memberRows: Member[] = useMemo(
    () =>
      members.map((m) => ({
        id: m.id,
        name: m.name || `#${m.id}`,
        avatarUrl: m.avatarUrl,
        email: m.email,
        title: m.title
      })),
    [members]
  );

  const setStep = (index: number, patch: Partial<ApprovalFlowStepDraft>) => {
    const next = draftSteps.map((s, i) => (i === index ? { ...s, ...patch } : s));
    onChange(next as ApprovalFlowStepDraft[]);
  };

  const setKind = (index: number, kind: string) => {
    const k = kind as ApprovalFlowStepDraft['kind'];
    if (k === 'supervisor_chain' || k === 'role' || k === 'fixed_user') {
      const next = draftSteps.map((s, i) => (i === index ? defaultStep(k) : s));
      onChange(next);
    }
  };

  const remove = (i: number) => {
    onChange(draftSteps.filter((_, idx) => idx !== i));
  };

  const add = () => {
    onChange([...draftSteps, defaultStep('role')]);
  };

  return (
    <div className="flex flex-col h-full min-h-0 min-w-0 border border-gray-200 rounded-xl bg-white overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-gray-100 bg-white shrink-0">
        <h4 className="text-sm font-semibold text-gray-800">
          {tt('hr.leave.flow.editTitle', 'Edit steps')}
        </h4>
        <span className="text-xs text-gray-500">
          {tt('hr.leave.flow.stepsOnCanvas', '{count} step(s)').replace('{count}', String(draftSteps.length))}
        </span>
        {showTopActions ? (
          <div className="flex flex-wrap gap-2">
            {onCancel ? (
              <UiButton
                type="button"
                onClick={onCancel}
                disabled={saving}
                className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs text-gray-700 hover:bg-gray-50"
              >
                {tt('hr.leave.flow.cancel', 'Cancel')}
              </UiButton>
            ) : null}
            {onSave ? (
              <UiButton
                type="button"
                onClick={onSave}
                disabled={saving}
                className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {saving ? tt('hr.leave.flow.saving', 'Saving…') : tt('hr.leave.flow.save', 'Save')}
              </UiButton>
            ) : null}
          </div>
        ) : null}
      </div>

      <p className="text-[11px] leading-snug text-gray-500 px-4 py-2 border-b border-gray-100 bg-blue-50/40 shrink-0">
        {tt('hr.leave.flow.editHint', 'Saving creates a new active version and does not change in-flight requests.')}
      </p>

      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 space-y-3 bg-gray-50/40">
        {draftSteps.map((step, i) => (
          <div
            key={`step-${i}`}
            className="rounded-xl border border-gray-200 bg-white p-3 space-y-3 shadow-sm"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="inline-flex items-center rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
                {tt('hr.leave.flow.stepLabel', 'Step {n}').replace('{n}', String(i + 1))}
              </div>
            </div>

            <div className="space-y-3">
              <div className="grid grid-cols-1 lg:grid-cols-[minmax(180px,220px)_minmax(0,1fr)_48px] gap-2 items-end">
                <div>
                  <ComboBox
                    value={kindOptions.find((o) => o.value === step.kind)?.label || step.kind}
                    selectedOptionValue={step.kind}
                    onChange={(v) => {
                      const found =
                        kindOptions.find((o) => o.value === v) ||
                        kindOptions.find((o) => o.label === v);
                      if (found) setKind(i, found.value);
                    }}
                    options={kindOptions}
                    allowCustom={false}
                    placeholder={tt('hr.leave.flow.field.kind', 'Step type')}
                    className="w-full"
                    disabled={saving}
                    listMaxHeightClass="max-h-40"
                    portalList
                  />
                </div>

                {step.kind === 'supervisor_chain' ? (
                  <div>
                    <ComboBox
                      value={String(step.maxDepth ?? 10)}
                      selectedOptionValue={String(step.maxDepth ?? 10)}
                      onChange={(v) => {
                        const n = Math.min(20, Math.max(1, Number(String(v).trim()) || 10));
                        setStep(i, { maxDepth: n });
                      }}
                      options={depthOptions}
                      allowCustom={false}
                      placeholder={String(step.maxDepth ?? 10)}
                      className="w-full"
                      disabled={saving}
                      listMaxHeightClass="max-h-40"
                      portalList
                    />
                  </div>
                ) : null}

                {step.kind === 'role' ? (
                  <div>
                    <ComboBox
                      value={step.roleKey || ''}
                      selectedOptionValue={step.roleKey || ''}
                      onChange={(v) => setStep(i, { roleKey: v.trim() })}
                      options={roleOptions}
                      allowCustom
                      showCustomInputHint={false}
                      placeholder={tt('hr.leave.flow.field.rolePlaceholder', 'Select or type role name')}
                      className="w-full"
                      disabled={saving}
                      listMaxHeightClass="max-h-40"
                      portalList
                    />
                  </div>
                ) : null}

                {step.kind === 'fixed_user' ? (
                  <div>
                    <MemberSingleSelect
                      members={memberRows}
                      selectedId={
                        step.userId && step.userId > 0 ? step.userId : null
                      }
                      onChange={(id) =>
                        setStep(i, { userId: id != null ? Number(id) : 0 })
                      }
                      placeholder={tt(
                        'hr.leave.flow.field.userPlaceholder',
                        'Select member'
                      )}
                      disabled={saving}
                      allowClear
                      portalDropdown
                    />
                  </div>
                ) : null}

                <div className="lg:justify-self-end flex items-center">
                  <UiButton
                    type="button"
                    aria-label={tt('hr.leave.flow.removeStep', 'Remove step')}
                    onClick={() => remove(i)}
                    disabled={saving}
                    className={`${CONTROL_H} w-12 rounded-lg border border-red-200 bg-red-50 text-red-600 hover:bg-red-100 disabled:pointer-events-none disabled:opacity-40 flex items-center justify-center`}
                  >
                    <Trash2 size={16} strokeWidth={2} />
                  </UiButton>
                </div>
              </div>

            </div>
          </div>
        ))}
      </div>

      <div className="px-4 py-3 border-t border-gray-100 bg-white shrink-0">
        <UiButton
          type="button"
          onClick={add}
          disabled={saving}
          className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-gray-300 bg-white px-3 py-2 text-xs text-gray-700 hover:bg-gray-50 w-full justify-center"
        >
          <Plus size={12} />
          {tt('hr.leave.flow.addStep', 'Add step')}
        </UiButton>
      </div>
    </div>
  );
};

export default LeaveApprovalFlowStepEditor;
export { defaultStep };
