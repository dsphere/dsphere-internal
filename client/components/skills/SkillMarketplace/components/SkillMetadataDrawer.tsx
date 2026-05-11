import React from 'react';
import { Download, Info, Trash2, Wrench } from 'lucide-react';
import { useLanguage } from '../../../../contexts/useLanguage';
import StandardDrawer, { StandardDrawerReadOnlyField } from '../../../uicontrols/StandardDrawer';
import UserNameAvatar from '../../../uicontrols/UserNameAvatar';
import { SkillItem } from '../types';

interface SkillMetadataDrawerProps {
  skill: SkillItem | null;
  canDeleteSkillPackages: boolean;
  deleting: boolean;
  downloading: boolean;
  onClose: () => void;
  onDelete: () => void;
  onDownload: () => void;
}

const SkillMetadataDrawer: React.FC<SkillMetadataDrawerProps> = ({
  skill,
  canDeleteSkillPackages,
  deleting,
  downloading,
  onClose,
  onDelete,
  onDownload
}) => {
  const { t } = useLanguage();
  
  return (
    <StandardDrawer
      isOpen={Boolean(skill)}
      onClose={onClose}
      title={skill?.name || t('skill.drawer.metadata.defaultTitle') || 'Skill Metadata'}
      subtitle={t('skill.drawer.metadata.subtitle') || 'Read-only metadata view'}
      headerIcon={<Wrench size={18} />}
      readOnly={true}
      readOnlyStyleMode="sales-overview"
      footerDeleteAction={canDeleteSkillPackages ? {
        id: 'delete-skill',
        label: deleting ? t('common.deleting') || 'Deleting...' : t('common.delete') || 'Delete',
        icon: <Trash2 size={14} />,
        onClick: onDelete,
        disabled: deleting
      } : undefined}
      footerRightActions={[
        {
          id: 'download-skill',
          label: downloading ? t('common.preparing') || 'Preparing...' : t('common.download') || 'Download',
          icon: <Download size={14} />,
          variant: 'secondary',
          onClick: onDownload,
          disabled: downloading || !skill
        }
      ]}
    >
      {skill ? (
        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
          <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
            <Info size={16} />
            {t('skill.drawer.metadata.title') || 'Skill Details'}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <StandardDrawerReadOnlyField label={t('skill.field.name') || 'Skill Name'} value={skill.name} />
            <StandardDrawerReadOnlyField label={t('skill.field.version') || 'Version'} value={skill.version || '-'} />
            <div>
              <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('skill.field.uploader') || 'Uploader'}</div>
              <div className="mt-1">
                <UserNameAvatar
                  name={skill.createdByName || '-'}
                  avatarUrl={skill.createdByAvatarUrl || undefined}
                  avatarSize={24}
                  textClassName="text-sm text-gray-900"
                />
              </div>
            </div>
            <StandardDrawerReadOnlyField label={t('skill.field.status') || 'Status'} value={skill.installed ? t('skill.status.installed') || 'Installed' : t('skill.status.notInstalled') || 'Not Installed'} />
            <StandardDrawerReadOnlyField
              label={t('skill.field.runtimeIds') || 'Runtime IDs'}
              value={(skill.skillIds || []).join(', ') || '-'}
              className="md:col-span-2"
            />
            <StandardDrawerReadOnlyField
              label={t('skill.field.tags') || 'Tags'}
              value={(skill.tags || []).join(', ') || '-'}
              className="md:col-span-2"
            />
            <StandardDrawerReadOnlyField
              label={t('skill.field.description') || 'Description'}
              value={skill.description || '-'}
              className="md:col-span-2"
            />
          </div>
        </div>
      ) : null}
    </StandardDrawer>
  );
};

export default SkillMetadataDrawer;
