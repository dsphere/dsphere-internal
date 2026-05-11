import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Info, Save, ShieldAlert, Sparkles, Users, Workflow } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import StandardDrawer from '../uicontrols/StandardDrawer';
import TicketAutomationSettingsPage from './TicketAutomationSettingsPage';
import type { TicketAutomationTabId } from './ticketAutomationConstants';

export type TicketAutomationSettingsDrawerProps = {
  isOpen: boolean;
  onClose: () => void;
  /** Applied when the drawer opens (deep link or parent). */
  initialTab?: TicketAutomationTabId;
  /** When false, footer shows only Close (no save). */
  canSave: boolean;
  /** Optional hook after save (e.g. Settings Feishu preview refresh). */
  onSaved?: () => void | Promise<void>;
};

/**
 * Ticket automation configuration in a StandardDrawer (tabs in header).
 * Used from the Tickets page and from System Settings → Feishu.
 */
const TicketAutomationSettingsDrawer: React.FC<TicketAutomationSettingsDrawerProps> = ({
  isOpen,
  onClose,
  initialTab = 'BASIC',
  canSave,
  onSaved,
}) => {
  const { t } = useLanguage();
  const [drawerTab, setDrawerTab] = useState<TicketAutomationTabId>(initialTab);
  const [saving, setSaving] = useState(false);
  const actionsRef = useRef<{ save: () => Promise<void> } | null>(null);
  const ANNOTATION_INSET_CLASS = 'mx-5';

  useEffect(() => {
    if (!isOpen) return;
    setDrawerTab(initialTab);
  }, [isOpen, initialTab]);

  const handleSaved = useCallback(async () => {
    await onSaved?.();
  }, [onSaved]);

  const headerTabItems = useMemo(
    () =>
      canSave
        ? [
            {
              id: 'BASIC',
              label: t('ticket.automation.settings.tab.basic') || 'Basic Info',
              icon: <Info size={16} aria-hidden />,
              isActive: drawerTab === 'BASIC',
              onClick: () => setDrawerTab('BASIC'),
            },
            {
              id: 'MODULE_WATCHERS',
              label: t('ticket.automation.settings.tab.moduleWatchers') || 'Module Watchers',
              icon: <Users size={16} aria-hidden />,
              isActive: drawerTab === 'MODULE_WATCHERS',
              onClick: () => setDrawerTab('MODULE_WATCHERS'),
            },
            {
              id: 'ACCESS_DENIAL',
              label: t('ticket.automation.settings.tab.accessDenial') || 'Access audit',
              icon: <ShieldAlert size={16} aria-hidden />,
              isActive: drawerTab === 'ACCESS_DENIAL',
              onClick: () => setDrawerTab('ACCESS_DENIAL'),
            },
            {
              id: 'SKILLS',
              label: t('ticket.automation.settings.tab.skills') || 'Skills',
              icon: <Sparkles size={16} aria-hidden />,
              isActive: drawerTab === 'SKILLS',
              onClick: () => setDrawerTab('SKILLS'),
            },
          ]
        : undefined,
    [t, canSave, drawerTab]
  );

  const drawerAnnotation = useMemo(() => {
    const annotations: Record<TicketAutomationTabId, { title: string; description: string; className: string }> = {
      BASIC: {
        title: 'Basic automation defaults',
        description:
          'Enable ticket automation and set the default customer, assignee, global watchers, and polling behavior used when new automation tasks are created.',
        className: ANNOTATION_INSET_CLASS,
      },
      MODULE_WATCHERS: {
        title: 'Module-level watcher routing',
        description:
          'Assign watcher members per first-level module. These assignments override global watchers for matching modules and control who is notified by automation.',
        className: ANNOTATION_INSET_CLASS,
      },
      ACCESS_DENIAL: {
        title: '403 access-denial handling',
        description:
          'Configure how the system reacts to permission-denied events: write logs, send Feishu notifications, optionally create ticket + group, and apply cooldown throttling.',
        className: ANNOTATION_INSET_CLASS,
      },
      SKILLS: {
        title: 'AI preprocessing skills',
        description:
          'Define reusable skills/prompts that normalize and enrich incoming ticket context before downstream automation logic runs.',
        className: ANNOTATION_INSET_CLASS,
      },
    };
    return annotations[drawerTab] || annotations.BASIC;
  }, [drawerTab, ANNOTATION_INSET_CLASS]);

  return (
    <StandardDrawer
      isOpen={isOpen}
      onClose={onClose}
      title={t('settings.feishu.automationSummaryTitle') || 'Ticket Automation'}
      subtitle={t('settings.automation.subtitle') || ''}
      widthClass="WideDrawerWidth"
      headerIcon={<div className="bg-white/20 p-2 rounded-lg"><Workflow size={22} className="text-white" /></div>}
      headerGradientClass="bg-gradient-to-r from-indigo-600 to-blue-700"
      headerTabItems={headerTabItems}
      annotation={drawerAnnotation}
      footerRightActions={
        canSave
          ? [
              {
                id: 'automation-cancel',
                label: t('common.cancel') || 'Cancel',
                onClick: onClose,
                variant: 'secondary' as const,
              },
              {
                id: 'automation-save',
                label: saving ? (t('settings.saving') || 'Saving...') : (t('settings.save') || 'Save'),
                onClick: () => {
                  void actionsRef.current?.save();
                },
                icon: saving ? (
                  <span className="animate-spin w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full" />
                ) : (
                  <Save size={14} />
                ),
                disabled: saving,
                variant: 'primary' as const,
              },
            ]
          : [
              {
                id: 'automation-close',
                label: t('common.close') || 'Close',
                onClick: onClose,
                variant: 'secondary' as const,
              },
            ]
      }
    >
      {isOpen && canSave ? (
        <TicketAutomationSettingsPage
          variant="drawer"
          drawerActiveTab={drawerTab}
          onDrawerTabChange={setDrawerTab}
          onRegisterActions={(a) => {
            actionsRef.current = { save: a.save };
            setSaving(a.saving);
          }}
          onSaved={async () => {
            await handleSaved();
          }}
        />
      ) : null}
    </StandardDrawer>
  );
};

export default TicketAutomationSettingsDrawer;
