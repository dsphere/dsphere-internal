import React from 'react';
import { Link } from 'lucide-react';
import { useLanguage } from '../../../../contexts/useLanguage';
import StandardDrawer from '../../../uicontrols/StandardDrawer';
import PlainTextInput from '../../../uicontrols/PlainTextInput';

interface SkillImportUrlDrawerProps {
  isOpen: boolean;
  skillUrl: string;
  importing: boolean;
  onClose: () => void;
  onChangeUrl: (next: string) => void;
  onSubmit: () => void;
}

const SkillImportUrlDrawer: React.FC<SkillImportUrlDrawerProps> = ({
  isOpen,
  skillUrl,
  importing,
  onClose,
  onChangeUrl,
  onSubmit
}) => {
  const { t } = useLanguage();
  
  return (
    <StandardDrawer
      isOpen={isOpen}
      onClose={onClose}
      title={t('skill.drawer.import.title') || 'Import Skill URL'}
      subtitle={t('skill.drawer.import.subtitle') || 'Import from skills.sh'}
      headerIcon={<Link size={18} />}
      footerRightActions={[
        {
          id: 'cancel-import',
          label: t('common.cancel') || 'Cancel',
          variant: 'secondary',
          onClick: onClose,
          disabled: importing
        },
        {
          id: 'submit-import',
          label: importing ? t('common.importing') || 'Importing...' : t('skill.action.importSkill') || 'Import Skill',
          variant: 'primary',
          onClick: onSubmit,
          disabled: importing || !skillUrl.trim()
        }
      ]}
    >
      <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
          <Link size={16} />
          {t('skill.drawer.import.urlSection') || 'Import Source'}
        </h3>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">{t('skill.field.skillUrl') || 'Skill URL'}</label>
          <PlainTextInput
            type="text"
            value={skillUrl}
            onChange={(event) => onChangeUrl(event.target.value)}
            placeholder="https://skills.sh/vercel-labs/skills/find-skills"
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
          />
        </div>
        <p className="text-xs text-gray-500">
          {t('skill.import.urlHint') || 'Only `https://skills.sh/...` URLs are accepted.'}
        </p>
      </div>
    </StandardDrawer>
  );
};

export default SkillImportUrlDrawer;
