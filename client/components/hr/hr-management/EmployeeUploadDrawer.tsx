import React from 'react';
import { Upload, CalendarDays, Bell, FileText, ScrollText } from 'lucide-react';
import StandardDrawer from '../../uicontrols/StandardDrawer';
import DatePicker from '../../uicontrols/DatePicker';
import FileSelectPreviewCard from '../../uicontrols/FileSelectPreviewCard';
import RichTextEditor from '../../uicontrols/RichTextEditor';

interface EmployeeUploadDrawerProps {
  tt: (key: string, fallback: string) => string;
  isOpen: boolean;
  employeeUploadTarget: { type: 'RESUME' | 'LABOR_CONTRACT'; contractId?: string } | null;
  employeeUploadFile: File | null;
  employeeResumeUploading: boolean;
  employeeLaborContractUploadingId: string | null;
  employeeUploadLaborDraft: any;
  employeeFormResumeFileUrl: string;
  onClose: () => void;
  onSubmit: () => void;
  onRequestDeleteLaborContract: () => void;
  onSetEmployeeUploadFile: (file: File | null) => void;
  onSetEmployeeUploadLaborDraft: React.Dispatch<React.SetStateAction<any>>;
  onPreviewEmployeeFile: (fileData: any, title: string) => Promise<void>;
  getFileName: (filePath?: string) => string;
}

const EmployeeUploadDrawer: React.FC<EmployeeUploadDrawerProps> = ({
  tt,
  isOpen,
  employeeUploadTarget,
  employeeUploadFile,
  employeeResumeUploading,
  employeeLaborContractUploadingId,
  employeeUploadLaborDraft,
  employeeFormResumeFileUrl,
  onClose,
  onSubmit,
  onRequestDeleteLaborContract,
  onSetEmployeeUploadFile,
  onSetEmployeeUploadLaborDraft,
  onPreviewEmployeeFile,
  getFileName
}) => {
  return (
    <StandardDrawer
      isOpen={isOpen}
      onClose={onClose}
      title={employeeUploadTarget?.type === 'LABOR_CONTRACT' ? tt('hr.field.laborContract', 'Labor Contract Upload') : tt('hr.field.resume', 'Resume Upload')}
      subtitle={tt('hr.section.fileAttachments', 'File Attachments')}
      widthClass={employeeUploadTarget?.type === 'LABOR_CONTRACT' ? 'MiddleDrawerWidth' : 'w-full md:w-[460px]'}
      zIndexClass="z-[70]"
      footerDeleteAction={employeeUploadTarget?.type === 'LABOR_CONTRACT' && employeeUploadTarget?.contractId ? {
        label: tt('common.delete', 'Delete'),
        onClick: onRequestDeleteLaborContract
      } : undefined}
      footerRightActions={[
        {
          id: 'cancel-upload',
          label: tt('common.cancel', 'Cancel'),
          onClick: onClose,
          variant: 'secondary'
        },
        {
          id: 'submit-upload',
          label: employeeResumeUploading || !!employeeLaborContractUploadingId
            ? tt('common.uploading', 'Uploading...')
            : tt('common.upload', 'Upload'),
          icon: employeeResumeUploading || !!employeeLaborContractUploadingId ? undefined : <Upload size={18} />,
          onClick: onSubmit,
          disabled: (
            (employeeUploadTarget?.type === 'RESUME' && !employeeUploadFile)
            || employeeResumeUploading
            || !!employeeLaborContractUploadingId
          ),
          variant: 'primary'
        }
      ]}
    >
      <div className="space-y-4">
        {employeeUploadTarget?.type === 'LABOR_CONTRACT' ? (
          <>
            {/* Contract Dates Card */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
                <CalendarDays size={14} className="rounded bg-gray-100 p-0.5 text-gray-500 shrink-0" />
                <span>Contract Dates</span>
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="text-xs font-medium text-gray-500">{tt('hr.field.signedDate', 'Signed Date')}</label>
                  <div className="mt-1">
                    <DatePicker
                      value={employeeUploadLaborDraft.signedDate}
                      onChange={(value) => onSetEmployeeUploadLaborDraft((prev: any) => ({ ...prev, signedDate: value }))}
                      placeholder={tt('hr.field.signedDate', 'Signed Date')}
                    />
                  </div>
                </div>
                <div>
                  <label className="text-xs font-medium text-gray-500">{tt('hr.field.startDate', 'Start Date')}</label>
                  <div className="mt-1">
                    <DatePicker
                      value={employeeUploadLaborDraft.startDate}
                      onChange={(value) => onSetEmployeeUploadLaborDraft((prev: any) => ({ ...prev, startDate: value }))}
                      placeholder={tt('hr.field.startDate', 'Start Date')}
                    />
                  </div>
                </div>
                <div>
                  <label className="text-xs font-medium text-gray-500">{tt('hr.field.endDate', 'End Date')}</label>
                  <div className="mt-1">
                    <DatePicker
                      value={employeeUploadLaborDraft.endDate}
                      onChange={(value) => onSetEmployeeUploadLaborDraft((prev: any) => ({ ...prev, endDate: value }))}
                      placeholder={tt('hr.field.endDate', 'End Date')}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Reminder Settings Card */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
                <Bell size={14} className="rounded bg-gray-100 p-0.5 text-gray-500 shrink-0" />
                <span>Reminder Settings</span>
              </h3>
              <div>
                <label className="text-xs font-medium text-gray-500">{tt('hr.field.expirationReminderDays', 'Reminder Days Before End Date')}</label>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={employeeUploadLaborDraft.expirationReminderDays ?? ''}
                  onChange={(e) => onSetEmployeeUploadLaborDraft((prev: any) => ({ ...prev, expirationReminderDays: e.target.value }))}
                  placeholder={tt('hr.field.expirationReminderDaysHint', 'e.g. 30')}
                  className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                />
                <div className="mt-1 text-[11px] text-gray-500">
                  {tt(
                    'hr.field.expirationReminderDaysHelp',
                    'Admin and HR members will receive email + in-app reminders before contract end date.'
                  )}
                </div>
              </div>
            </div>

            {/* Contract File Card */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
                <FileText size={14} className="rounded bg-gray-100 p-0.5 text-gray-500 shrink-0" />
                <span>{tt('hr.field.laborContract', 'Labor Contract File')}</span>
              </h3>
              <FileSelectPreviewCard
                title=""
                description={tt('hr.file.laborContractHint', 'Pick one file and preview selected/current file')}
                selectedFiles={employeeUploadFile ? [employeeUploadFile] : []}
                persistedFiles={employeeUploadLaborDraft.contractFileUrl ? [{
                  id: `persisted-labor-${employeeUploadLaborDraft.contractId || 'draft'}`,
                  name: getFileName(employeeUploadLaborDraft.contractFileUrl) || employeeUploadLaborDraft.contractFileUrl,
                  onPreview: () => onPreviewEmployeeFile(employeeUploadLaborDraft.contractFileUrl, tt('hr.field.laborContract', 'Labor Contract')),
                  hint: tt('common.current', 'Current')
                }] : []}
                multiple={false}
                selectButtonLabel={tt('common.selectFile', 'Select File')}
                previewButtonLabel={tt('common.preview', 'Preview')}
                selectedHintLabel={tt('common.selected', 'Selected')}
                emptyStateLabel={tt('hr.placeholder.noLaborContract', 'No labor contract uploaded')}
                onSelectFiles={(files) => onSetEmployeeUploadFile(files[0] || null)}
              />
            </div>

            {/* Description Card */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
                <ScrollText size={14} className="rounded bg-gray-100 p-0.5 text-gray-500 shrink-0" />
                <span>{tt('table.description', 'Description')}</span>
              </h3>
              <div className="border border-gray-200 rounded-lg overflow-hidden bg-white">
                <RichTextEditor
                  value={employeeUploadLaborDraft.description}
                  onChange={(value) => onSetEmployeeUploadLaborDraft((prev: any) => ({ ...prev, description: value }))}
                  placeholder={tt('table.description', 'Description')}
                  className="min-h-[140px]"
                />
              </div>
            </div>
          </>
        ) : (
          <>
            {/* Resume File Card */}
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
              <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
                <FileText size={14} className="rounded bg-gray-100 p-0.5 text-gray-500 shrink-0" />
                <span>{tt('hr.field.resume', 'Resume File')}</span>
              </h3>
              <FileSelectPreviewCard
                title=""
                description={tt('hr.file.resumeHint', 'Pick one file and preview selected/current file')}
                selectedFiles={employeeUploadFile ? [employeeUploadFile] : []}
                persistedFiles={employeeFormResumeFileUrl ? [{
                  id: 'persisted-resume',
                  name: getFileName(employeeFormResumeFileUrl) || employeeFormResumeFileUrl,
                  onPreview: () => onPreviewEmployeeFile(employeeFormResumeFileUrl, tt('hr.field.resume', 'Resume')),
                  hint: tt('common.current', 'Current')
                }] : []}
                multiple={false}
                selectButtonLabel={tt('common.selectFile', 'Select File')}
                previewButtonLabel={tt('common.preview', 'Preview')}
                selectedHintLabel={tt('common.selected', 'Selected')}
                emptyStateLabel={tt('hr.placeholder.noResume', 'No resume uploaded')}
                onSelectFiles={(files) => onSetEmployeeUploadFile(files[0] || null)}
              />
            </div>
          </>
        )}
      </div>
    </StandardDrawer>
  );
};

export default EmployeeUploadDrawer;
