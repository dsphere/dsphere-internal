import React from 'react';
import { Code2, Loader2, Save, FileArchive } from 'lucide-react';
import type { QARunnerClientConfig } from '../../../types';
import FileSelectPreviewCard, { type FileSelectPreviewItem } from '../../uicontrols/FileSelectPreviewCard';
import StandardDrawer from '../../uicontrols/StandardDrawer';
import StandardCombox from '../../uicontrols/StandardCombox';

export interface RunnerClientFormState {
  systemType: QARunnerClientConfig['systemType'];
  runnerFileName: string;
  runnerFilePath: string;
  runnerFileUrl: string;
  fileSizeBytes: number | null;
}

interface RunnerClientDrawerProps {
  t: (key: string) => string;
  isOpen: boolean;
  editingId: string | null;
  saving: boolean;
  form: RunnerClientFormState;
  setForm: React.Dispatch<React.SetStateAction<RunnerClientFormState>>;
  selectedFiles: File[];
  persistedFiles: FileSelectPreviewItem[];
  systemOptions: Array<QARunnerClientConfig['systemType']>;
  getSystemLabel: (value?: string) => string;
  onClose: () => void;
  onSave: () => Promise<void> | void;
  onSelectFiles: (files: File[]) => Promise<void> | void;
}

const RunnerClientDrawer: React.FC<RunnerClientDrawerProps> = ({
  t,
  isOpen,
  editingId,
  saving,
  form,
  setForm,
  selectedFiles,
  persistedFiles,
  systemOptions,
  getSystemLabel,
  onClose,
  onSave,
  onSelectFiles,
}) => {
  const tt = (key: string, fallback: string) => {
    const translated = t(key);
    return translated && translated !== key ? translated : fallback;
  };
  const cardTitleClass = 'text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-3';
  const cardTitleIconClass = 'w-6 h-6 rounded bg-gray-100 text-gray-500 border border-gray-200 flex items-center justify-center shrink-0';
  const systemTypeOptions = systemOptions.map((item) => ({
    value: item,
    label: getSystemLabel(item),
  }));
  return (
    <StandardDrawer
      isOpen={isOpen}
      onClose={onClose}
      title={editingId
        ? (t('technical.dspherecli.drawer.edit') || 'Edit Runner Client')
        : (t('technical.dspherecli.drawer.create') || 'New Runner Client')}
      widthClass="NormalDrawerWidth"
      headerIcon={<Code2 size={18} />}
      headerGradientClass="bg-gradient-to-r from-indigo-600 to-blue-700"
      zIndexClass="z-50"
      footerRightActions={[
        {
          id: 'runner-client-cancel',
          label: t('common.cancel') || 'Cancel',
          onClick: onClose,
          variant: 'secondary'
        },
        {
          id: 'runner-client-save',
          label: saving ? (t('common.saving') || 'Saving...') : (t('common.save') || 'Save'),
          onClick: () => void onSave(),
          icon: saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />,
          disabled: saving || !String(form.runnerFilePath || '').trim() || !String(form.runnerFileName || '').trim(),
          variant: 'primary'
        }
      ]}
    >
      <div className="bg-white p-4 rounded-xl border border-gray-200 space-y-4">
        <h3 className={cardTitleClass}>
          <span className={cardTitleIconClass}>
            <FileArchive size={14} />
          </span>
          <span>{tt('technical.dspherecli.runnerClient.section.basicInfo', 'Basic Info')}</span>
        </h3>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">{t('technical.dspherecli.field.systemType') || 'System Type'} *</label>
          <StandardCombox
            options={systemTypeOptions}
            value={form.systemType}
            onChange={(value) => setForm((prev) => ({
              ...prev,
              systemType: String(value) as QARunnerClientConfig['systemType']
            }))}
            className="w-full"
          />
        </div>
        <FileSelectPreviewCard
          title={t('technical.dspherecli.field.runnerFile') || 'Runner File'}
          description={t('technical.dspherecli.field.runnerFileDescription') || 'Upload runner client file to OSS'}
          selectedFiles={selectedFiles}
          persistedFiles={persistedFiles}
          accept="*/*"
          multiple={false}
          disabled={saving}
          selectButtonLabel={saving ? (t('common.loading') || 'Loading...') : (t('technical.dspherecli.selectFile') || 'Select File')}
          previewButtonLabel={t('common.preview') || 'Preview'}
          selectedHintLabel={t('common.selected') || 'Selected'}
          emptyStateLabel={t('technical.dspherecli.emptyFile') || 'No runner file selected'}
          onSelectFiles={(files) => {
            void onSelectFiles(files);
          }}
        />
      </div>
    </StandardDrawer>
  );
};

export default RunnerClientDrawer;
