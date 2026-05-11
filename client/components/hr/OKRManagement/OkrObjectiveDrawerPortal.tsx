import React from 'react';
import { Target, Save, Trash2, Pencil } from 'lucide-react';
import StandardDrawer from '../../uicontrols/StandardDrawer';
import type { OkrDirectoryMember, OkrLevel, OkrObjective, OkrObjectiveStatus, Team } from '../../../types';
import RichTextEditor from '../../uicontrols/RichTextEditor';
import StandardCombox from '../../uicontrols/StandardCombox';
import LinkedKeyResultSingleSelect, { LinkedKeyResultOption } from '../../uicontrols/LinkedKeyResultSingleSelect';
import DatePicker from '../../uicontrols/DatePicker';
import { levelOptions, inputStyle, formatDisplayDate } from '../okr/okrUtils';

export interface ObjectiveFormState {
  title: string;
  description: string;
  level: OkrLevel;
  parentObjectiveId: string;
  linkedKeyResultId: string;
  linkedKeyResultIds: string[];
  ownerUserId: number;
  teamId: string;
  periodStart: string;
  periodEnd: string;
  status: OkrObjectiveStatus;
  progress: number;
}

interface OkrObjectiveDrawerPortalProps {
  open: boolean;
  tt: (key: string, fallback: string) => string;
  user: { id?: string | number } | null | undefined;
  editingObjective: OkrObjective | null;
  objectiveDrawerReadOnly: boolean;
  setObjectiveDrawerReadOnly: (v: boolean) => void;
  objectiveForm: ObjectiveFormState;
  setObjectiveForm: React.Dispatch<React.SetStateAction<ObjectiveFormState>>;
  levelLabelMap: Record<OkrLevel, string>;
  members: OkrDirectoryMember[];
  teams: Team[];
  linkableKeyResults: LinkedKeyResultOption[];
  currentYear: number;
  selectedQuarterRange: null | { startQ: number; endQ: number };
  isCurrentYearSelected: boolean;
  handleQuickQuarterSelect: (quarter: 1 | 2 | 3 | 4) => void;
  onClose: () => void;
  canEditObjective: (objective: OkrObjective) => boolean;
  requestObjectiveDeleteVerification: (objective: OkrObjective) => void;
  saveObjective: () => void | Promise<void>;
  saving: boolean;
}

const OkrObjectiveDrawerPortal: React.FC<OkrObjectiveDrawerPortalProps> = ({
  open,
  tt,
  user,
  editingObjective,
  objectiveDrawerReadOnly,
  setObjectiveDrawerReadOnly,
  objectiveForm,
  setObjectiveForm,
  levelLabelMap,
  members,
  teams,
  linkableKeyResults,
  currentYear,
  selectedQuarterRange,
  isCurrentYearSelected,
  handleQuickQuarterSelect,
  onClose,
  canEditObjective,
  requestObjectiveDeleteVerification,
  saveObjective,
  saving
}) => {
  const ownerOptions = members
    .filter((member) => Number(member.id) === Number(user?.id))
    .map((member) => ({
      value: String(member.id),
      label: member.name || String(member.id)
    }));

  const footerRightActions = objectiveDrawerReadOnly
    ? [
        { id: 'close', label: tt('common.close', 'Close'), onClick: onClose, variant: 'secondary' as const },
        ...(editingObjective && canEditObjective(editingObjective)
          ? [{ id: 'edit', label: tt('common.edit', 'Edit'), onClick: () => setObjectiveDrawerReadOnly(false), variant: 'primary' as const, icon: <Pencil size={16} /> }]
          : []),
      ]
    : [
        { id: 'cancel', label: tt('common.cancel', 'Cancel'), onClick: onClose, variant: 'secondary' as const },
        { id: 'save', label: saving ? tt('common.saving', 'Saving...') : tt('common.save', 'Save'), onClick: saveObjective, variant: 'primary' as const, disabled: saving, icon: <Save size={16} /> },
      ];

  return (
    <StandardDrawer
      isOpen={open}
      onClose={onClose}
      title={editingObjective ? tt('okr.objectiveDrawer.editTitle', 'Edit Objective') : tt('okr.objectiveDrawer.createTitle', 'Create Objective')}
      subtitle={editingObjective ? `${tt('common.id', 'ID')}: ${editingObjective.id}` : tt('okr.objectiveDrawer.subtitle', 'Define objective hierarchy and ownership')}
      headerIcon={<Target size={22} />}
      widthClass="w-full md:w-[760px]"
      footerDeleteAction={
        !objectiveDrawerReadOnly && editingObjective
          ? { label: tt('common.delete', 'Delete'), onClick: () => requestObjectiveDeleteVerification(editingObjective), icon: <Trash2 size={16} /> }
          : undefined
      }
      footerRightActions={footerRightActions}
    >
          <div className="space-y-6 max-w-4xl mx-auto">
            {objectiveDrawerReadOnly ? (
              <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 space-y-5">
                <div>
                  <div className="text-xs uppercase tracking-wide text-gray-400">{tt('okr.field.title', 'Title')}</div>
                  <div className="mt-1 text-sm font-medium text-gray-900">{objectiveForm.title || '-'}</div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <div className="text-xs uppercase tracking-wide text-gray-400">{tt('okr.field.level', 'Level')}</div>
                    <div className="mt-1 text-sm text-gray-800">{levelLabelMap[objectiveForm.level] || objectiveForm.level}</div>
                  </div>
                  <div>
                    <div className="text-xs uppercase tracking-wide text-gray-400">{tt('okr.field.status', 'Status')}</div>
                    <div className="mt-1 text-sm text-gray-800">{tt(`okr.status.${objectiveForm.status}`, objectiveForm.status || '-')}</div>
                  </div>
                  <div>
                    <div className="text-xs uppercase tracking-wide text-gray-400">{tt('okr.field.progress', 'Progress')}</div>
                    <div className="mt-1 text-sm text-gray-800">
                      {typeof objectiveForm.progress === 'number' ? objectiveForm.progress : Number(objectiveForm.progress) || 0}%
                    </div>
                  </div>
                  <div>
                    <div className="text-xs uppercase tracking-wide text-gray-400">{tt('okr.field.owner', 'Owner')}</div>
                    <div className="mt-1 text-sm text-gray-800">
                      {members.find((member) => Number(member.id) === Number(objectiveForm.ownerUserId))?.name || '-'}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs uppercase tracking-wide text-gray-400">{tt('okr.field.teamOptional', 'Team (optional)')}</div>
                    <div className="mt-1 text-sm text-gray-800">
                      {objectiveForm.teamId
                        ? teams.find((team) => String(team.id) === String(objectiveForm.teamId))?.name || String(objectiveForm.teamId)
                        : tt('common.none', 'None')}
                    </div>
                  </div>
                  {objectiveForm.level !== 'COMPANY' && (
                    <div className="md:col-span-2">
                      <div className="text-xs uppercase tracking-wide text-gray-400">{tt('okr.field.linkedKeyResultRequired', 'Linked Key Result')}</div>
                      <div className="mt-1 text-sm text-gray-800">
                        {Array.isArray(editingObjective?.linkedKeyResultTitles) && editingObjective.linkedKeyResultTitles.length > 0
                          ? editingObjective.linkedKeyResultTitles.join(', ')
                          : objectiveForm.linkedKeyResultIds.length > 0
                            ? objectiveForm.linkedKeyResultIds.join(', ')
                            : editingObjective?.linkedKeyResultTitle || objectiveForm.linkedKeyResultId || '-'}
                      </div>
                    </div>
                  )}
                  <div>
                    <div className="text-xs uppercase tracking-wide text-gray-400">{tt('okr.field.periodStart', 'Period Start')}</div>
                    <div className="mt-1 text-sm text-gray-800">{objectiveForm.periodStart ? formatDisplayDate(objectiveForm.periodStart) : '-'}</div>
                  </div>
                  <div>
                    <div className="text-xs uppercase tracking-wide text-gray-400">{tt('okr.field.periodEnd', 'Period End')}</div>
                    <div className="mt-1 text-sm text-gray-800">{objectiveForm.periodEnd ? formatDisplayDate(objectiveForm.periodEnd) : '-'}</div>
                  </div>
                </div>
                <div>
                  <div className="text-xs uppercase tracking-wide text-gray-400 mb-2">{tt('table.description', 'Description')}</div>
                  <div
                    className="rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-700 prose prose-sm max-w-none prose-p:my-1 prose-ul:my-1"
                    dangerouslySetInnerHTML={{ __html: objectiveForm.description || '<p>-</p>' }}
                  />
                </div>
              </div>
            ) : (
              <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 space-y-5">
                <div>
                  <label htmlFor="okr-objective-title" className="block text-sm font-medium text-gray-700 mb-1">
                    {tt('okr.field.title', 'Title')}
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 text-sm font-medium pointer-events-none">
                      {tt('okr.prefix.objective', 'OBJ')} -
                    </span>
                    <input
                      id="okr-objective-title"
                      className={`${inputStyle} pl-[56px]`}
                      value={objectiveForm.title}
                      onChange={(e) => setObjectiveForm((v) => ({ ...v, title: e.target.value }))}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="okr-objective-level" className="block text-sm font-medium text-gray-700 mb-1">
                      {tt('okr.field.level', 'Level')}
                    </label>
                    <select
                      id="okr-objective-level"
                      className={inputStyle}
                      value={objectiveForm.level}
                      onChange={(e) => {
                        const nextLevel = e.target.value as OkrLevel;
                        setObjectiveForm((v) => ({
                          ...v,
                          level: nextLevel,
                          linkedKeyResultId: nextLevel === 'COMPANY' ? '' : v.linkedKeyResultId,
                          linkedKeyResultIds: nextLevel === 'COMPANY' ? [] : v.linkedKeyResultIds
                        }));
                      }}
                    >
                      {levelOptions.map((option) => (
                        <option key={option} value={option}>
                          {levelLabelMap[option]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="okr-objective-status" className="block text-sm font-medium text-gray-700 mb-1">
                      {tt('okr.field.status', 'Status')}
                    </label>
                    <select
                      id="okr-objective-status"
                      className={inputStyle}
                      value={objectiveForm.status}
                      onChange={(e) => setObjectiveForm((v) => ({ ...v, status: e.target.value as OkrObjectiveStatus }))}
                    >
                      {(['Draft', 'Active', 'At Risk', 'Completed'] as const).map((status) => (
                        <option key={status} value={status}>
                          {tt(`okr.status.${status}`, status)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="okr-objective-progress" className="block text-sm font-medium text-gray-700 mb-1">
                      {tt('okr.field.progress', 'Progress')} (%)
                    </label>
                    <input
                      id="okr-objective-progress"
                      type="number"
                      min={0}
                      max={100}
                      step={1}
                      className={inputStyle}
                      value={objectiveForm.progress}
                      onChange={(e) =>
                        setObjectiveForm((v) => ({
                          ...v,
                          progress: Math.max(0, Math.min(100, Number(e.target.value) || 0))
                        }))
                      }
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      {tt('okr.field.owner', 'Owner')}
                    </label>
                    <StandardCombox
                      options={ownerOptions}
                      value={String(objectiveForm.ownerUserId || user?.id || '')}
                      onChange={(id) => setObjectiveForm((v) => ({ ...v, ownerUserId: Number(id || user?.id || 0) }))}
                      placeholder={tt('okr.placeholder.selectOwner', 'Select owner')}
                    />
                  </div>
                  <div>
                    <label htmlFor="okr-objective-team" className="block text-sm font-medium text-gray-700 mb-1">
                      {tt('okr.field.teamOptional', 'Team (optional)')}
                    </label>
                    <select
                      id="okr-objective-team"
                      className={inputStyle}
                      value={objectiveForm.teamId}
                      onChange={(e) => setObjectiveForm((v) => ({ ...v, teamId: e.target.value }))}
                    >
                      <option value="">{tt('common.none', 'None')}</option>
                      {teams.map((team) => (
                        <option key={team.id} value={team.id}>
                          {team.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {objectiveForm.level !== 'COMPANY' && (
                  <div>
                    <LinkedKeyResultSingleSelect
                      label={tt('okr.field.linkedKeyResultRequired', 'Linked Key Result')}
                      options={linkableKeyResults}
                      selectedId={objectiveForm.linkedKeyResultId || null}
                      selectedIds={objectiveForm.linkedKeyResultIds}
                      multiple
                      onChange={(id) =>
                        setObjectiveForm((v) => ({
                          ...v,
                          linkedKeyResultId: String(id || ''),
                          linkedKeyResultIds: id ? [String(id)] : []
                        }))
                      }
                      onMultiChange={(ids) =>
                        setObjectiveForm((v) => ({
                          ...v,
                          linkedKeyResultIds: ids,
                          linkedKeyResultId: ids[0] || ''
                        }))
                      }
                      placeholder={tt('okr.placeholder.selectLinkedKeyResult', 'Select linked key result')}
                      emptyHint={
                        objectiveForm.level === 'MEMBER'
                          ? tt('okr.hint.noEligibleKrForMember', 'No eligible KRs found for team leader/supervisor')
                          : tt('common.noData', 'No data')
                      }
                    />
                    <p className="mt-1 text-xs text-gray-500">
                      {objectiveForm.level === 'TEAM'
                        ? tt('okr.hint.teamLinkRule', 'Team objectives can only link to company key results.')
                        : tt('okr.hint.memberLinkRule', 'Member objectives can only link to their team leader or direct supervisor key results.')}
                    </p>
                  </div>
                )}

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    {tt('okr.field.quickPeriodCurrentYear', 'Quick period (current year)')}
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setObjectiveForm((v) => ({
                          ...v,
                          periodStart: `${currentYear}-01-01`,
                          periodEnd: `${currentYear}-12-31`
                        }))
                      }
                      className={`px-3 py-1.5 text-xs rounded-md border transition-colors ${
                        isCurrentYearSelected
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-gray-700 border-gray-300 hover:border-indigo-400 hover:text-indigo-700'
                      }`}
                    >
                      {currentYear}
                    </button>
                    {[1, 2, 3, 4].map((quarter) => {
                      const isSelected =
                        !!selectedQuarterRange &&
                        quarter >= selectedQuarterRange.startQ &&
                        quarter <= selectedQuarterRange.endQ;
                      return (
                        <button
                          key={quarter}
                          type="button"
                          onClick={() => handleQuickQuarterSelect(quarter as 1 | 2 | 3 | 4)}
                          className={`px-3 py-1.5 text-xs rounded-md border transition-colors ${
                            isSelected
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-white text-gray-700 border-gray-300 hover:border-indigo-400 hover:text-indigo-700'
                          }`}
                        >
                          {`Q${quarter}`}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <DatePicker
                    label={tt('okr.field.periodStart', 'Period Start')}
                    value={objectiveForm.periodStart}
                    formatDisplay={formatDisplayDate}
                    onChange={(date) => setObjectiveForm((v) => ({ ...v, periodStart: date }))}
                    placeholder={tt('okr.placeholder.selectPeriodStart', 'Select period start')}
                  />
                  <DatePicker
                    label={tt('okr.field.periodEnd', 'Period End')}
                    value={objectiveForm.periodEnd}
                    min={objectiveForm.periodStart || undefined}
                    formatDisplay={formatDisplayDate}
                    onChange={(date) => setObjectiveForm((v) => ({ ...v, periodEnd: date }))}
                    placeholder={tt('okr.placeholder.selectPeriodEnd', 'Select period end')}
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{tt('table.description', 'Description')}</label>
                  <RichTextEditor
                    value={objectiveForm.description || ''}
                    onChange={(html) => setObjectiveForm((v) => ({ ...v, description: html }))}
                    placeholder={tt('okr.placeholder.objectiveDescription', 'Describe objective context, expected outcomes, and constraints')}
                    className="min-h-[220px]"
                  />
                </div>
              </div>
            )}
          </div>
    </StandardDrawer>
  );
};

export default OkrObjectiveDrawerPortal;
