import React from 'react';
import { CalendarDays, CheckSquare2, StickyNote, Plus, Bot } from 'lucide-react';
import { useLanguage } from '../../../../contexts/useLanguage';
import UiButton from '../../../uicontrols/UiButton';

interface GmailRightUtilityRailProps {
  onOpenAssistant: (options?: { prefillMode?: 'search' | 'draft' }) => void;
}

const GmailRightUtilityRail: React.FC<GmailRightUtilityRailProps> = ({ onOpenAssistant }) => {
  const { t } = useLanguage();
  return (
    <aside className="w-14 shrink-0 border-l border-gray-200 bg-white h-full min-h-0 flex flex-col items-center py-3 gap-2">
      <UiButton
        type="button"
        className="w-9 h-9 rounded-full text-blue-600 bg-blue-50 hover:bg-blue-100 flex items-center justify-center"
        title={t('email.rail.aiAssistant')}
        onClick={(event: React.MouseEvent<HTMLButtonElement>) => {
          if (event.altKey) {
            onOpenAssistant({ prefillMode: 'draft' });
            return;
          }
          if (event.shiftKey) {
            onOpenAssistant({ prefillMode: 'search' });
            return;
          }
          onOpenAssistant();
        }}
      >
        <Bot size={16} />
      </UiButton>
      <UiButton type="button" className="w-9 h-9 rounded-full text-gray-600 hover:bg-gray-100 flex items-center justify-center" title={t('email.rail.calendar')}>
        <CalendarDays size={16} />
      </UiButton>
      <UiButton type="button" className="w-9 h-9 rounded-full text-gray-600 hover:bg-gray-100 flex items-center justify-center" title={t('email.rail.tasks')}>
        <CheckSquare2 size={16} />
      </UiButton>
      <UiButton type="button" className="w-9 h-9 rounded-full text-gray-600 hover:bg-gray-100 flex items-center justify-center" title={t('email.rail.notes')}>
        <StickyNote size={16} />
      </UiButton>
      <div className="flex-1" />
      <UiButton type="button" className="w-9 h-9 rounded-full border border-gray-300 text-gray-700 hover:bg-gray-50 flex items-center justify-center" title={t('email.rail.addUtility')}>
        <Plus size={16} />
      </UiButton>
    </aside>
  );
};

export default GmailRightUtilityRail;
