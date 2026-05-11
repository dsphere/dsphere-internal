import React from 'react';
import { Code2, Loader2, Save, Package } from 'lucide-react';
import type { DSphereBrowserExtensionConfig } from '../../../types';
import FileSelectPreviewCard, { type FileSelectPreviewItem } from '../../uicontrols/FileSelectPreviewCard';
import StandardDrawer from '../../uicontrols/StandardDrawer';
import StandardCombox from '../../uicontrols/StandardCombox';

export interface BrowserExtensionFormState {
  browser: DSphereBrowserExtensionConfig['browser'];
  version: string;
  fileName: string;
  filePath: string;
  fileUrl: string;
  fileSizeBytes: number | null;
}

interface BrowserExtensionDrawerProps {
  t: (key: string) => string;
  isOpen: boolean;
  editingId: string | null;
  saving: boolean;
  form: BrowserExtensionFormState;
  setForm: React.Dispatch<React.SetStateAction<BrowserExtensionFormState>>;
  selectedFiles: File[];
  persistedFiles: FileSelectPreviewItem[];
  browserOptions: Array<DSphereBrowserExtensionConfig['browser']>;
  getBrowserLabel: (value?: string) => string;
  onClose: () => void;
  onSave: () => Promise<void> | void;
  onSelectFiles: (files: File[]) => Promise<void> | void;
}

const BrowserExtensionDrawer: React.FC<BrowserExtensionDrawerProps> = ({
  t,
  isOpen,
  editingId,
  saving,
  form,
  setForm,
  selectedFiles,
  persistedFiles,
  browserOptions,
  getBrowserLabel,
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
  const browserSelectOptions = browserOptions.map((item) => ({
    value: item,
    label: getBrowserLabel(item),
  }));
  return (
    <StandardDrawer
      isOpen={isOpen}
      onClose={onClose}
      title={editingId
        ? (t('technical.dspherecli.browserExtension.drawer.edit') || 'Edit DSphere Browser Extension')
        : (t('technical.dspherecli.browserExtension.drawer.create') || 'New DSphere Browser Extension')}
      widthClass="NormalDrawerWidth"
      headerIcon={<Code2 size={18} />}
      headerGradientClass="bg-gradient-to-r from-indigo-600 to-blue-700"
      zIndexClass="z-50"
      footerRightActions={[
        {
          id: 'browser-extension-cancel',
          label: t('common.cancel') || 'Cancel',
          onClick: onClose,
          variant: 'secondary'
        },
        {
          id: 'browser-extension-save',
          label: saving ? (t('common.saving') || 'Saving...') : (t('common.save') || 'Save'),
          onClick: () => void onSave(),
          icon: saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />,
          disabled: saving
            || !String(form.version || '').trim()
            || !String(form.filePath || '').trim()
            || !String(form.fileName || '').trim(),
          variant: 'primary'
        }
      ]}
    >
      <div className="bg-white p-4 rounded-xl border border-gray-200 space-y-4">
        <h3 className={cardTitleClass}>
          <span className={cardTitleIconClass}>
            <Package size={14} />
          </span>
          <span>{tt('technical.dspherecli.browserExtension.section.basicInfo', 'Basic Info')}</span>
        </h3>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">{t('technical.dspherecli.browserExtension.field.browser') || 'Browser'} *</label>
          <StandardCombox
            options={browserSelectOptions}
            value={form.browser}
            onChange={(value) => setForm((prev) => ({
              ...prev,
              browser: String(value) as DSphereBrowserExtensionConfig['browser']
            }))}
            className="w-full"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">{t('technical.dspherecli.browserExtension.field.version') || 'Version'} *</label>
          <input
            type="text"
            value={form.version}
            onChange={(e) => setForm((prev) => ({ ...prev, version: e.target.value }))}
            placeholder="e.g. 1.0.0"
            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none"
          />
        </div>
        <FileSelectPreviewCard
          title={t('technical.dspherecli.browserExtension.field.file') || 'Extension ZIP File'}
          description={t('technical.dspherecli.browserExtension.field.fileDesc') || 'Upload browser extension ZIP package to OSS'}
          selectedFiles={selectedFiles}
          persistedFiles={persistedFiles}
          accept=".zip,application/zip,application/x-zip-compressed"
          multiple={false}
          disabled={saving}
          selectButtonLabel={saving ? (t('common.loading') || 'Loading...') : (t('technical.dspherecli.selectFile') || 'Select File')}
          previewButtonLabel={t('common.preview') || 'Preview'}
          selectedHintLabel={t('common.selected') || 'Selected'}
          emptyStateLabel={t('technical.dspherecli.browserExtension.emptyFile') || 'No ZIP file selected'}
          onSelectFiles={(files) => {
            void onSelectFiles(files);
          }}
        />
      </div>
    </StandardDrawer>
  );
};

export default BrowserExtensionDrawer;
