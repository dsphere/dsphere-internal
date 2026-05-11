import React from 'react';
import { FileArchive, FileText, Upload } from 'lucide-react';
import { useLanguage } from '../../../../contexts/useLanguage';
import StandardDrawer from '../../../uicontrols/StandardDrawer';
import StandardFileUploadCard from '../../../uicontrols/StandardFileUploadCard';
import SkillMetadataFormFields from '../../../uicontrols/SkillMetadataFormFields';
import { SkillMetadataFormValues } from '../types';

interface SkillUploadDrawerProps {
  isOpen: boolean;
  uploading: boolean;
  uploadFile: File | null;
  uploadForm: SkillMetadataFormValues;
  onClose: () => void;
  onUpload: () => void;
  onFileChange: (next: File | null) => void;
  onFormChange: (next: SkillMetadataFormValues) => void;
}

const SkillUploadDrawer: React.FC<SkillUploadDrawerProps> = ({
  isOpen,
  uploading,
  uploadFile,
  uploadForm,
  onClose,
  onUpload,
  onFileChange,
  onFormChange
}) => {
  const { t } = useLanguage();
  
  return (
    <StandardDrawer
      isOpen={isOpen}
      onClose={onClose}
      title={t('skill.drawer.upload.title') || 'Upload Skill Package'}
      subtitle={t('skill.drawer.upload.subtitle') || 'Add a ZIP skill package and metadata'}
      headerIcon={<Upload size={18} />}
      footerRightActions={[
        {
          id: 'cancel-upload',
          label: t('common.cancel') || 'Cancel',
          variant: 'secondary',
          onClick: onClose,
          disabled: uploading
        },
        {
          id: 'submit-upload',
          label: uploading ? t('common.uploading') || 'Uploading...' : t('skill.action.uploadSkill') || 'Upload Skill',
          variant: 'primary',
          onClick: onUpload,
          disabled: uploading || !uploadFile
        }
      ]}
    >
      <div className="space-y-5">
        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
          <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
            <FileArchive size={16} />
            {t('skill.drawer.upload.packageSection') || 'Package File'}
          </h3>
          <StandardFileUploadCard
            label={t('skill.field.zipPackage') || 'Skill ZIP Package'}
            selectedFile={uploadFile}
            onFileChange={onFileChange}
            promptText={t('skill.upload.selectZip') || 'Select ZIP skill package'}
            helperText={t('skill.upload.zipHelper') || 'Supports any .zip package that contains at least one file'}
            accept=".zip"
          />
        </div>
        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
          <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
            <FileText size={16} />
            {t('skill.drawer.upload.metadataSection') || 'Skill Metadata'}
          </h3>
          <SkillMetadataFormFields
            values={uploadForm}
            onChange={onFormChange}
            compact={true}
          />
        </div>
      </div>
    </StandardDrawer>
  );
};

export default SkillUploadDrawer;
