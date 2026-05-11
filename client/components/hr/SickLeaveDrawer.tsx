import React from 'react';
import { CalendarDays, Save, User, ClipboardList } from 'lucide-react';
import StandardDrawer from '../uicontrols/StandardDrawer';
import DatePicker from '../uicontrols/DatePicker';
import StandardCombox from '../uicontrols/StandardCombox';
import { SalesMember } from '../../types';

interface SickLeaveFormState {
  employeeId: number | string;
  leaveType: string;
  startDate: string;
  endDate: string;
  reason: string;
}

interface SickLeaveDrawerProps {
  isOpen: boolean;
  isSaving: boolean;
  isHrRole: boolean;
  members: SalesMember[];
  formData: SickLeaveFormState;
  title: string;
  subtitle: string;
  employeeIdLabel: string;
  leaveTypeLabel: string;
  startDateLabel: string;
  endDateLabel: string;
  descriptionLabel: string;
  cancelLabel: string;
  saveLabel: string;
  savingLabel: string;
  onClose: () => void;
  onSave: () => void;
  onChange: (patch: Partial<SickLeaveFormState>) => void;
}

const inputStyle = 'w-full min-h-[42px] px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-200 focus:border-indigo-500';

const SickLeaveDrawer: React.FC<SickLeaveDrawerProps> = ({
  isOpen,
  isSaving,
  isHrRole,
  members,
  formData,
  title,
  subtitle,
  employeeIdLabel,
  leaveTypeLabel,
  startDateLabel,
  endDateLabel,
  descriptionLabel,
  cancelLabel,
  saveLabel,
  savingLabel,
  onClose,
  onSave,
  onChange
}) => {
  const memberOptions = members.map((member) => ({
    value: String(member.id),
    label: member.name || String(member.id)
  }));

  return (
    <StandardDrawer
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      headerIcon={<div className="bg-white/20 p-2 rounded-lg"><CalendarDays size={18} /></div>}
      widthClass="w-full md:w-[750px]"
      footerRightActions={[
        {
          id: 'sickleave-cancel',
          label: cancelLabel,
          onClick: onClose,
          variant: 'secondary'
        },
        {
          id: 'sickleave-save',
          label: isSaving ? savingLabel : saveLabel,
          icon: isSaving ? undefined : <Save size={18} />,
          onClick: onSave,
          disabled: isSaving,
          variant: 'primary'
        }
      ]}
    >
      <div className="space-y-4">
        {isHrRole && (
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
            <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
              <User size={14} className="rounded bg-gray-100 p-0.5 text-gray-500 shrink-0" />
              <span>Employee</span>
            </h3>
            <StandardCombox
              options={memberOptions}
              value={String(formData.employeeId || '')}
              onChange={(selectedId) => onChange({ employeeId: String(selectedId || '') })}
              placeholder={employeeIdLabel}
            />
          </div>
        )}
        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
          <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
            <ClipboardList size={14} className="rounded bg-gray-100 p-0.5 text-gray-500 shrink-0" />
            <span>Leave Details</span>
          </h3>
          <div className="space-y-4">
            <div>
              <label className="text-xs font-medium text-gray-500">{leaveTypeLabel}</label>
              <input
                className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                value={formData.leaveType}
                onChange={(e) => onChange({ leaveType: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-medium text-gray-500">{startDateLabel}</label>
                <div className="mt-1">
                  <DatePicker
                    value={formData.startDate}
                    onChange={(value) => onChange({ startDate: value })}
                  />
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-gray-500">{endDateLabel}</label>
                <div className="mt-1">
                  <DatePicker
                    value={formData.endDate}
                    onChange={(value) => onChange({ endDate: value })}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
          <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
            <ClipboardList size={14} className="rounded bg-gray-100 p-0.5 text-gray-500 shrink-0" />
            <span>{descriptionLabel}</span>
          </h3>
          <textarea
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none"
            rows={4}
            value={formData.reason}
            onChange={(e) => onChange({ reason: e.target.value })}
          />
        </div>
      </div>
    </StandardDrawer>
  );
};

export default SickLeaveDrawer;
