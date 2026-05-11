import React from 'react';
import { FileText } from 'lucide-react';
import { getFileName } from '../../../utils/previewEncryptedFile';
import FileSelectPreviewCard from '../../uicontrols/FileSelectPreviewCard';

interface EmployeeResumeTabProps {
  tt: (key: string, fallback: string) => string;
  resumeFileUrl: string;
  isUploading: boolean;
  readOnly?: boolean;
  onOpenUploadDrawer: () => void;
  onPreview: () => void;
}

const EmployeeResumeTab: React.FC<EmployeeResumeTabProps> = ({
  tt,
  resumeFileUrl,
  isUploading,
  readOnly = false,
  onOpenUploadDrawer,
  onPreview
}) => {
  const persistedFiles = resumeFileUrl
    ? [{
      id: 'resume',
      name: getFileName(resumeFileUrl) || resumeFileUrl,
      onPreview
    }]
    : [];

  return (
    <div className="space-y-4">
      <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
          <FileText size={16} /> {tt('hr.field.resume', 'Resume')}
        </h3>
        <FileSelectPreviewCard
        title={tt('hr.field.resume', 'Resume')}
        description={tt('hr.file.resumeHint', 'Upload and preview encrypted resume file')}
        selectedFiles={[]}
        persistedFiles={persistedFiles}
        multiple={false}
        disabled={readOnly || isUploading}
        selectButtonLabel={isUploading ? tt('common.uploading', 'Uploading...') : tt('common.selectFile', 'Select File')}
        previewButtonLabel={tt('common.preview', 'Preview')}
        selectedHintLabel={tt('common.selected', 'Selected')}
        emptyStateLabel={tt('hr.placeholder.noResume', 'No resume uploaded')}
        onSelectFiles={() => {}}
        onSelectButtonClick={onOpenUploadDrawer}
      />
      </div>
    </div>
  );
};

export default EmployeeResumeTab;
