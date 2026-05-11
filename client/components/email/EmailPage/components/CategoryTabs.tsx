import React from 'react';
import { useLanguage } from '../../../../contexts/useLanguage';
import UiButton from '../../../uicontrols/UiButton';
import { GmailCategoryKey } from './types';

interface GmailCategoryTabsProps {
  value: GmailCategoryKey;
  onChange: (next: GmailCategoryKey) => void;
}

const CATEGORY_ITEMS: Array<{ id: GmailCategoryKey; labelKey: string }> = [
  { id: 'all', labelKey: 'email.category.allMail' },
  { id: 'primary', labelKey: 'email.category.primary' },
  { id: 'social', labelKey: 'email.category.social' },
  { id: 'promotions', labelKey: 'email.category.promotions' },
  { id: 'updates', labelKey: 'email.category.updates' },
  { id: 'forums', labelKey: 'email.category.forums' },
  { id: 'other', labelKey: 'email.category.other' }
];

const GmailCategoryTabs: React.FC<GmailCategoryTabsProps> = ({ value, onChange }) => {
  const { t } = useLanguage();
  return (
    <div className="h-12 shrink-0 border-b border-gray-200 bg-white px-4 flex items-end gap-1 overflow-x-auto">
      {CATEGORY_ITEMS.map((item) => {
        const active = item.id === value;
        return (
          <UiButton
            key={item.id}
            type="button"
            onClick={() => onChange(item.id)}
            className={`h-10 px-4 text-sm font-medium whitespace-nowrap border-b-2 ${active ? 'border-blue-600 text-blue-700 bg-blue-50' : 'border-transparent text-gray-600 hover:text-gray-800 hover:bg-gray-50'}`}
          >
            {t(item.labelKey)}
          </UiButton>
        );
      })}
    </div>
  );
};

export default GmailCategoryTabs;
