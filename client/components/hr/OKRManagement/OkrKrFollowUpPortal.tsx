import React from 'react';
import { createPortal } from 'react-dom';
import { Save, Clock, X } from 'lucide-react';
import type { OkrKeyResult } from '../../../types';
import RichTextEditor from '../../uicontrols/RichTextEditor';
import DatePicker from '../../uicontrols/DatePicker';

interface OkrKrFollowUpPortalProps {
  open: boolean;
  onClose: () => void;
  tt: (key: string, fallback: string) => string;
  followUpTargetKr: OkrKeyResult | null;
  krProgressDate: string;
  setKrProgressDate: (v: string) => void;
  krProgressComment: string;
  setKrProgressComment: (v: string) => void;
  krProgressSaving: boolean;
  onSave: () => void | Promise<void>;
}

const OkrKrFollowUpPortal: React.FC<OkrKrFollowUpPortalProps> = ({
  open,
  onClose,
  tt,
  followUpTargetKr,
  krProgressDate,
  setKrProgressDate,
  krProgressComment,
  setKrProgressComment,
  krProgressSaving,
  onSave
}) => {
  if (!open) return null;

  return createPortal(
    <>
      <div className="fixed inset-0 bg-black/30 backdrop-blur-sm z-40 transition-opacity" onClick={onClose} />
      <div
        className="fixed inset-y-0 right-0 w-full md:w-[680px] bg-white shadow-2xl z-50 flex flex-col transform transition-transform animate-slide-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-gray-100 bg-gradient-to-r from-indigo-600 to-indigo-700">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="bg-white/20 p-2 rounded-lg text-white">
                <Clock size={22} />
              </div>
              <div>
                <h3 className="text-xl font-bold text-white">{tt('okr.progress.tabTitle', 'Follow-ups')}</h3>
                <p className="text-xs text-indigo-100 truncate max-w-[420px]">
                  {followUpTargetKr?.title || tt('okr.krDrawer.subtitle', 'Define measurable outcomes for selected objective')}
                </p>
              </div>
            </div>
            <button type="button" onClick={onClose} className="p-2 text-white hover:bg-white/20 rounded-full transition-colors">
              <X size={22} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto bg-gray-50/50 p-6">
          <div className="space-y-6 max-w-4xl mx-auto">
            <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 space-y-4">
              <div className="grid grid-cols-1 gap-4">
                <div>
                  <DatePicker
                    label={tt('okr.progress.field.date', 'Follow-up Date')}
                    value={krProgressDate}
                    onChange={setKrProgressDate}
                    placeholder={tt('okr.progress.field.date', 'Follow-up Date')}
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">{tt('okr.progress.field.comment', 'Comment')}</label>
                <RichTextEditor
                  value={krProgressComment}
                  onChange={setKrProgressComment}
                  placeholder={tt('okr.progress.placeholder.comment', 'Add progress update, blockers, and next actions')}
                  className="min-h-[180px]"
                />
              </div>
            </div>
          </div>
        </div>
        <div className="p-6 border-t border-gray-100 bg-gray-50 flex justify-end items-center gap-3">
          <button
            type="button"
            className="px-6 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-100 transition-colors font-medium"
            onClick={onClose}
          >
            {tt('common.cancel', 'Cancel')}
          </button>
          <button
            type="button"
            className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium shadow-sm inline-flex items-center gap-2 disabled:opacity-60"
            disabled={krProgressSaving || !followUpTargetKr}
            onClick={onSave}
          >
            <Save size={16} />
            {krProgressSaving ? tt('common.saving', 'Saving...') : tt('common.save', 'Save')}
          </button>
        </div>
      </div>
    </>,
    document.body
  );
};

export default OkrKrFollowUpPortal;
