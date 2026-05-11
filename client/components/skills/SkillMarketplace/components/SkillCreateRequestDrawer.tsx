import React from 'react';
import { Sparkles } from 'lucide-react';
import { useLanguage } from '../../../../contexts/useLanguage';
import StandardDrawer from '../../../uicontrols/StandardDrawer';
import PlainTextInput from '../../../uicontrols/PlainTextInput';

interface SkillCreateRequestDrawerProps {
  isOpen: boolean;
  form: { name: string; description: string };
  submitting: boolean;
  onClose: () => void;
  onChange: (next: { name: string; description: string }) => void;
  onSubmit: () => void;
}

const SkillCreateRequestDrawer: React.FC<SkillCreateRequestDrawerProps> = ({
  isOpen,
  form,
  submitting,
  onClose,
  onChange,
  onSubmit
}) => {
  const { t } = useLanguage();
  
  return (
    <StandardDrawer
      isOpen={isOpen}
      onClose={onClose}
      title={t('skill.drawer.create.title') || 'Create Skill'}
      subtitle={t('skill.drawer.create.subtitle') || 'Submit name and description to Skill Matcher'}
      headerIcon={<Sparkles size={18} />}
      footerRightActions={[
        {
          id: 'cancel-create',
          label: t('common.cancel') || 'Cancel',
          variant: 'secondary',
          onClick: onClose,
          disabled: submitting
        },
        {
          id: 'submit-create',
          label: submitting ? t('common.submitting') || 'Submitting...' : t('skill.action.submitRequest') || 'Submit Request',
          variant: 'primary',
          onClick: onSubmit,
          disabled: submitting || !form.name.trim() || !form.description.trim()
        }
      ]}
    >
      <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
          <Sparkles size={16} />
          {t('skill.drawer.create.requestDetails') || 'Skill Request'}
        </h3>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">{t('skill.field.name') || 'Skill Name'}</label>
          <PlainTextInput
            type="text"
            value={form.name}
            onChange={(event) => onChange({ ...form, name: event.target.value })}
            placeholder={t('skill.field.namePlaceholder') || 'Skill Name'}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">{t('skill.field.description') || 'Description'}</label>
          <textarea
            value={form.description}
            onChange={(event) => onChange({ ...form, description: event.target.value })}
            placeholder={t('skill.field.descriptionPlaceholder') || 'Describe what this skill should do'}
            rows={4}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 resize-none"
          />
        </div>
      </div>
    </StandardDrawer>
  );
};

export default SkillCreateRequestDrawer;
