import React from 'react';
import { Target, Save, Trash2, Plus, Clock, FileText, Pencil } from 'lucide-react';
import type { OkrDirectoryMember, OkrKeyResult, OkrKeyResultStatus, OkrKrProgressFollowUp, OkrObjective } from '../../../types';
import RichTextEditor from '../../uicontrols/RichTextEditor';
import ObjectiveSingleSelect from '../../uicontrols/ObjectiveSingleSelect';
import StandardDrawer from '../../uicontrols/StandardDrawer';
import { inputStyle, formatDisplayDate } from '../okr/okrUtils';

export interface KrFormState {
  objectiveId: string;
  title: string;
  description: string;
  unit: string;
  startValue: string;
  currentValue: string;
  targetValue: string;
  weight: string;
  status: OkrKeyResultStatus;
  confidence: string;
}

interface OkrKeyResultDrawerProps {
  open: boolean;
  onClose: () => void;
  tt: (key: string, fallback: string) => string;
  editingKr: OkrKeyResult | null;
  krDrawerReadOnly: boolean;
  setKrDrawerReadOnly: (v: boolean) => void;
  krDrawerTab: 'DETAILS' | 'FOLLOW_UPS';
  setKrDrawerTab: (v: 'DETAILS' | 'FOLLOW_UPS') => void;
  krForm: KrFormState;
  setKrForm: React.Dispatch<React.SetStateAction<KrFormState>>;
  allObjectives: OkrObjective[];
  ownObjectivesForKr: OkrObjective[];
  members: OkrDirectoryMember[];
  saving: boolean;
  saveKr: () => void | Promise<void>;
  canEditKeyResult: (kr: OkrKeyResult) => boolean;
  requestKrDeleteVerification: (kr: OkrKeyResult) => void;
  openKrFollowUpDrawer: (kr: OkrKeyResult) => void;
  krProgressLoading: boolean;
  krProgressEntries: OkrKrProgressFollowUp[];
  removeKrProgressFollowUp: (entryId: string) => void;
}

const OkrKeyResultDrawer: React.FC<OkrKeyResultDrawerProps> = ({
  open,
  onClose,
  tt,
  editingKr,
  krDrawerReadOnly,
  setKrDrawerReadOnly,
  krDrawerTab,
  setKrDrawerTab,
  krForm,
  setKrForm,
  allObjectives,
  ownObjectivesForKr,
  members,
  saving,
  saveKr,
  canEditKeyResult,
  requestKrDeleteVerification,
  openKrFollowUpDrawer,
  krProgressLoading,
  krProgressEntries,
  removeKrProgressFollowUp
}) => (
  <StandardDrawer
    isOpen={open}
    onClose={onClose}
    title={editingKr ? tt('okr.krDrawer.editTitle', 'Edit Key Result') : tt('okr.krDrawer.createTitle', 'Create Key Result')}
    subtitle={
      editingKr
        ? `${tt('common.id', 'ID')}: ${editingKr.id}${krDrawerReadOnly ? ` • ${tt('okr.readOnly', 'Read-only')}` : ''}`
        : tt('okr.krDrawer.subtitle', 'Define measurable outcomes for selected objective')
    }
    widthClass="w-full md:w-[760px]"
    headerIcon={<Target size={18} />}
    headerActions={
      krDrawerTab === 'FOLLOW_UPS' && editingKr && !krDrawerReadOnly ? (
        <button
          type="button"
          className="px-3 py-1.5 text-xs rounded-md bg-white/20 text-white hover:bg-white/30 transition-colors inline-flex items-center gap-1.5"
          onClick={() => openKrFollowUpDrawer(editingKr)}
        >
          <Plus size={12} />
          {tt('okr.action.addProgressFollowUp', 'Add Follow-up')}
        </button>
      ) : undefined
    }
    headerTabs={
      <>
        <button
          type="button"
          onClick={() => setKrDrawerTab('DETAILS')}
          className={`px-1 py-1 font-medium text-sm transition-colors border-b-2 whitespace-nowrap inline-flex items-center gap-2 ${
            krDrawerTab === 'DETAILS' ? 'border-white text-white' : 'border-transparent text-blue-100 hover:text-white'
          }`}
        >
          <FileText size={16} />
          {tt('common.detail', 'Detail')}
        </button>
        <button
          type="button"
          onClick={() => setKrDrawerTab('FOLLOW_UPS')}
          className={`px-1 py-1 font-medium text-sm transition-colors border-b-2 whitespace-nowrap inline-flex items-center gap-2 ${
            krDrawerTab === 'FOLLOW_UPS' ? 'border-white text-white' : 'border-transparent text-blue-100 hover:text-white'
          }`}
        >
          <Clock size={16} />
          {tt('okr.progress.tabTitle', 'Follow-ups')}
        </button>
      </>
    }
    footer={
      <>
        {!krDrawerReadOnly && editingKr && (
          <button
            type="button"
            className="mr-auto px-4 py-2 border border-red-200 text-red-600 rounded-lg hover:bg-red-50 transition-colors font-medium inline-flex items-center gap-2"
            onClick={() => requestKrDeleteVerification(editingKr)}
          >
            <Trash2 size={16} />
            {tt('common.delete', 'Delete')}
          </button>
        )}
        <button
          type="button"
          className="px-6 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-100 transition-colors font-medium"
          onClick={onClose}
        >
          {krDrawerReadOnly ? tt('common.close', 'Close') : tt('common.cancel', 'Cancel')}
        </button>
        {krDrawerReadOnly ? (
          editingKr && canEditKeyResult(editingKr) ? (
            <button
              type="button"
              className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium shadow-sm inline-flex items-center gap-2"
              onClick={() => setKrDrawerReadOnly(false)}
            >
              <Pencil size={16} />
              {tt('common.edit', 'Edit')}
            </button>
          ) : null
        ) : (
          <button
            type="button"
            className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium shadow-sm inline-flex items-center gap-2 disabled:opacity-60"
            disabled={saving}
            onClick={saveKr}
          >
            <Save size={16} />
            {saving ? tt('common.saving', 'Saving...') : tt('common.save', 'Save')}
          </button>
        )}
      </>
    }
  >
    <div className="space-y-6 max-w-4xl mx-auto">
      {krDrawerTab === 'DETAILS' ? (
        krDrawerReadOnly ? (
          <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 space-y-5">
            <div>
              <div className="text-xs uppercase tracking-wide text-gray-400">{tt('okr.field.title', 'Title')}</div>
              <div className="mt-1 text-sm font-medium text-gray-900">{krForm.title || '-'}</div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <div className="text-xs uppercase tracking-wide text-gray-400">{tt('okr.field.objective', 'Objective')}</div>
                <div className="mt-1 text-sm text-gray-800">
                  {allObjectives.find((objective) => String(objective.id) === String(krForm.objectiveId))?.title || krForm.objectiveId || '-'}
                </div>
              </div>
              <div>
                <div className="text-xs uppercase tracking-wide text-gray-400">{tt('okr.field.status', 'Status')}</div>
                <div className="mt-1 text-sm text-gray-800">{tt(`okr.status.${krForm.status}`, krForm.status || '-')}</div>
              </div>
              <div>
                <div className="text-xs uppercase tracking-wide text-gray-400">{tt('okr.field.unit', 'Unit')}</div>
                <div className="mt-1 text-sm text-gray-800">{krForm.unit || '-'}</div>
              </div>
              <div>
                <div className="text-xs uppercase tracking-wide text-gray-400">{tt('okr.field.startValue', 'Start Value')}</div>
                <div className="mt-1 text-sm text-gray-800">{krForm.startValue || '0'}</div>
              </div>
              <div>
                <div className="text-xs uppercase tracking-wide text-gray-400">{tt('okr.field.currentValue', 'Current Value')}</div>
                <div className="mt-1 text-sm text-gray-800">{krForm.currentValue || '0'}</div>
              </div>
              <div>
                <div className="text-xs uppercase tracking-wide text-gray-400">{tt('okr.field.targetValue', 'Target Value')}</div>
                <div className="mt-1 text-sm text-gray-800">{krForm.targetValue || '0'}</div>
              </div>
              <div>
                <div className="text-xs uppercase tracking-wide text-gray-400">{tt('okr.field.weight', 'Weight')}</div>
                <div className="mt-1 text-sm text-gray-800">{krForm.weight || '0'}</div>
              </div>
              <div>
                <div className="text-xs uppercase tracking-wide text-gray-400">{tt('okr.field.confidence', 'Confidence (0-100)')}</div>
                <div className="mt-1 text-sm text-gray-800">{krForm.confidence || '-'}</div>
              </div>
            </div>
            <div>
              <div className="text-xs uppercase tracking-wide text-gray-400 mb-2">{tt('table.description', 'Description')}</div>
              <div
                className="rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-700 prose prose-sm max-w-none prose-p:my-1 prose-ul:my-1"
                dangerouslySetInnerHTML={{ __html: krForm.description || '<p>-</p>' }}
              />
            </div>
          </div>
        ) : (
          <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <label htmlFor="okr-kr-title" className="block text-sm font-medium text-gray-700 mb-1">
                  {tt('okr.field.title', 'Title')}
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 text-sm font-medium pointer-events-none">
                    {tt('okr.prefix.keyResult', 'KEY')} -
                  </span>
                  <input
                    id="okr-kr-title"
                    className={`${inputStyle} pl-[56px]`}
                    value={krForm.title}
                    onChange={(e) => setKrForm((v) => ({ ...v, title: e.target.value }))}
                  />
                </div>
              </div>
              <div className="md:col-span-2">
                <ObjectiveSingleSelect
                  label={tt('okr.field.objective', 'Objective')}
                  objectives={ownObjectivesForKr.map((objective) => ({
                    id: String(objective.id),
                    title: String(objective.title || ''),
                    ownerUserId: Number(objective.ownerUserId || 0),
                    ownerName: objective.ownerName || '',
                    createdBy: Number(objective.createdBy || 0),
                    createdByName: String(objective.createdByName || '')
                  }))}
                  creators={members.map((member) => ({
                    id: member.id,
                    name: member.name,
                    avatarUrl: member.avatarUrl
                  }))}
                  selectedId={krForm.objectiveId || null}
                  onChange={(id) => setKrForm((v) => ({ ...v, objectiveId: String(id || '') }))}
                  placeholder={tt('okr.placeholder.selectOwnObjective', 'Select your objective')}
                  allowClear={false}
                />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{tt('table.description', 'Description')}</label>
              <RichTextEditor
                value={krForm.description || ''}
                onChange={(html) => setKrForm((v) => ({ ...v, description: html }))}
                placeholder={tt('okr.placeholder.krDescription', 'Describe the measurable outcome and assumptions')}
                className="min-h-[200px]"
              />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="okr-kr-unit" className="block text-sm font-medium text-gray-700 mb-1">
                  {tt('okr.field.unit', 'Unit')}
                </label>
                <input
                  id="okr-kr-unit"
                  className={inputStyle}
                  value={krForm.unit}
                  onChange={(e) => setKrForm((v) => ({ ...v, unit: e.target.value }))}
                />
              </div>
              <div>
                <label htmlFor="okr-kr-status" className="block text-sm font-medium text-gray-700 mb-1">
                  {tt('okr.field.status', 'Status')}
                </label>
                <select
                  id="okr-kr-status"
                  className={inputStyle}
                  value={krForm.status}
                  onChange={(e) => setKrForm((v) => ({ ...v, status: e.target.value as OkrKeyResultStatus }))}
                >
                  {['Not Started', 'On Track', 'At Risk', 'Completed'].map((status) => (
                    <option key={status} value={status}>
                      {tt(`okr.status.${status}`, status)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="okr-kr-start" className="block text-sm font-medium text-gray-700 mb-1">
                  {tt('okr.field.startValue', 'Start Value')}
                </label>
                <input
                  id="okr-kr-start"
                  type="number"
                  className={inputStyle}
                  value={krForm.startValue}
                  onChange={(e) => setKrForm((v) => ({ ...v, startValue: e.target.value }))}
                />
              </div>
              <div>
                <label htmlFor="okr-kr-current" className="block text-sm font-medium text-gray-700 mb-1">
                  {tt('okr.field.currentValue', 'Current Value')}
                </label>
                <input
                  id="okr-kr-current"
                  type="number"
                  className={inputStyle}
                  value={krForm.currentValue}
                  onChange={(e) => setKrForm((v) => ({ ...v, currentValue: e.target.value }))}
                />
              </div>
              <div>
                <label htmlFor="okr-kr-target" className="block text-sm font-medium text-gray-700 mb-1">
                  {tt('okr.field.targetValue', 'Target Value')}
                </label>
                <input
                  id="okr-kr-target"
                  type="number"
                  className={inputStyle}
                  value={krForm.targetValue}
                  onChange={(e) => setKrForm((v) => ({ ...v, targetValue: e.target.value }))}
                />
              </div>
              <div>
                <label htmlFor="okr-kr-weight" className="block text-sm font-medium text-gray-700 mb-1">
                  {tt('okr.field.weight', 'Weight')}
                </label>
                <input
                  id="okr-kr-weight"
                  type="number"
                  className={inputStyle}
                  value={krForm.weight}
                  onChange={(e) => setKrForm((v) => ({ ...v, weight: e.target.value }))}
                />
              </div>
              <div>
                <label htmlFor="okr-kr-confidence" className="block text-sm font-medium text-gray-700 mb-1">
                  {tt('okr.field.confidence', 'Confidence (0-100)')}
                </label>
                <input
                  id="okr-kr-confidence"
                  type="number"
                  min={0}
                  max={100}
                  className={inputStyle}
                  value={krForm.confidence}
                  onChange={(e) => setKrForm((v) => ({ ...v, confidence: e.target.value }))}
                  placeholder={tt('okr.placeholder.confidence', 'Optional')}
                />
              </div>
            </div>
          </div>
        )
      ) : (
        <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 space-y-4">
          {!editingKr && (
            <div className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
              {tt('okr.progress.hint.saveFirst', 'Save this key result first, then add progress follow-ups.')}
            </div>
          )}

          <div className="space-y-3">
            {krProgressLoading ? (
              <div className="text-center py-6 text-gray-400 text-sm bg-white rounded-xl border border-dashed border-gray-200">
                {tt('common.loading', 'Loading...')}
              </div>
            ) : krProgressEntries.length === 0 ? (
              <div className="text-center py-6 text-gray-400 text-sm bg-white rounded-xl border border-dashed border-gray-200">
                {tt('okr.progress.empty', 'No progress follow-ups yet.')}
              </div>
            ) : (
              <div className="relative before:absolute before:inset-0 before:ml-6 before:w-0.5 before:bg-gray-200">
                {krProgressEntries.map((entry) => (
                  <div key={entry.id} className="relative pl-12 py-2 group">
                    <div className="absolute left-4 top-4 w-4 h-4 -ml-2 rounded-full border-2 border-white shadow-sm z-10 flex items-center justify-center bg-white">
                      <div className="w-2 h-2 rounded-full bg-blue-500" />
                    </div>
                    <div className="p-4 rounded-xl border shadow-sm bg-white border-gray-200 hover:shadow-md transition-shadow">
                      <div className="flex justify-between items-start mb-2">
                        <div className="flex items-center gap-2 text-xs text-gray-500">
                          <span className="inline-flex items-center gap-1 font-semibold text-gray-700">
                            <Clock size={12} />
                            {formatDisplayDate(entry.followUpDate)}
                          </span>
                          <span>•</span>
                          <span>{formatDisplayDate(entry.createdAt)}</span>
                        </div>
                        {!krDrawerReadOnly && (
                          <button
                            type="button"
                            className="p-1 text-gray-400 hover:text-red-600 rounded hover:bg-red-50 transition-colors opacity-0 group-hover:opacity-100"
                            onClick={() => removeKrProgressFollowUp(entry.id)}
                            title={tt('common.delete', 'Delete')}
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                      <div
                        className="text-sm text-gray-700 prose prose-sm max-w-none prose-p:my-1 prose-ul:my-1 prose-img:rounded-lg"
                        dangerouslySetInnerHTML={{ __html: entry.comment }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  </StandardDrawer>
);

export default OkrKeyResultDrawer;
