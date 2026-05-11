import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Cable, Loader2, Settings2, Timer } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '../../../contexts/useLanguage';
import { api } from '../../../services/api';
import StandardDrawer from '../../uicontrols/StandardDrawer';
import UiButton from '../../uicontrols/UiButton';
import EmailCompose from '../EmailCompose.tsx';
import EmailInbox from '../EmailInbox.tsx';
import EmailSettings from '../EmailSettings';
import TopToolbar from './components/TopToolbar';
import LeftRail from './components/LeftRail';
import RightUtilityRail from './components/RightUtilityRail';
import CategoryTabs from './components/CategoryTabs';
import { GmailCategoryKey, GmailFolder, GmailLabel } from './components/types';

type StatusState = { type: 'success' | 'error' | null; message: string };
type MailAutoSyncState = { enabled: boolean; intervalMinutes: 1 | 2 | 5 | 10 };
type EmailProfileOption = { id: number; profileName: string; emailAddress: string; isDefault: boolean };

const getErrorMessage = (error: unknown, fallback: string): string => {
  if (error && typeof error === 'object') {
    const candidate = error as { message?: string; error?: string };
    if (candidate.error) return candidate.error;
    if (candidate.message) return candidate.message;
  }
  return fallback;
};

const isEmailConfigReady = (config: any): boolean => {
  // Mailbox listing/sync depends on IMAP; SMTP is only required for sending.
  return Boolean(config?.imapHost && config?.emailAddress && config?.hasImapPassword);
};

const EmailPage: React.FC = () => {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [checkingConfig, setCheckingConfig] = useState(true);
  const [isConfigured, setIsConfigured] = useState(false);
  const [folders, setFolders] = useState<GmailFolder[]>([]);
  const [labels, setLabels] = useState<GmailLabel[]>([]);
  const [selectedFolder, setSelectedFolder] = useState('INBOX');
  const [selectedCategory, setSelectedCategory] = useState<GmailCategoryKey>('all');
  const [selectedLabelId, setSelectedLabelId] = useState<number | null>(null);
  const [searchKeyword, setSearchKeyword] = useState('');
  const [syncingFolders, setSyncingFolders] = useState(false);
  const [syncingMetadata, setSyncingMetadata] = useState(false);
  const [isComposeOpen, setIsComposeOpen] = useState(false);
  const [isSettingsDrawerOpen, setIsSettingsDrawerOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'connection' | 'autosync'>('connection');
  const [leftRailCollapsed, setLeftRailCollapsed] = useState(false);
  const [inboxRefreshToken, setInboxRefreshToken] = useState(0);
  const [mailAutoSync, setMailAutoSync] = useState<MailAutoSyncState>({ enabled: true, intervalMinutes: 2 });
  const [activeProfileName, setActiveProfileName] = useState('Default');
  const [activeProfileEmail, setActiveProfileEmail] = useState('');
  const [activeProfileId, setActiveProfileId] = useState<number | null>(null);
  const [profileOptions, setProfileOptions] = useState<EmailProfileOption[]>([]);
  const [switchingProfile, setSwitchingProfile] = useState(false);
  const [isSyncPausedForMissingPassword, setIsSyncPausedForMissingPassword] = useState(false);
  const [status, setStatus] = useState<StatusState>({ type: null, message: '' });
  const [settingsActionState, setSettingsActionState] = useState({ loading: false, testing: false, disconnecting: false });
  const hasInitializedMailboxRef = useRef(false);
  const settingsActionHandlersRef = useRef<{ save: () => void; test: () => void }>({
    save: () => undefined,
    test: () => undefined
  });

  const updateStatus = (next: StatusState) => setStatus(next);

  const normalizeAndApplyFolders = (folderList: GmailFolder[]) => {
    setFolders(folderList);
    if (folderList.length === 0) {
      setSelectedFolder('INBOX');
      return;
    }
    const stillExists = folderList.some((folder) => folder.path === selectedFolder);
    if (stillExists) return;
    const inboxPath = folderList.find((folder) => String(folder.type || '').toLowerCase() === 'inbox')?.path;
    setSelectedFolder(inboxPath || folderList[0].path);
  };

  const loadFolders = async (): Promise<GmailFolder[]> => {
    const folderList = await api.getEmailFolders();
    normalizeAndApplyFolders(folderList);
    return folderList;
  };

  const loadLabels = async () => {
    const labelRows = await api.getEmailLabels({ visibleOnly: true });
    setLabels(Array.isArray(labelRows) ? labelRows : []);
  };

  const loadProfileOptions = async () => {
    try {
      const result = await api.getEmailConfigs();
      const rows = Array.isArray(result?.configs) ? result.configs : [];
      const options = rows
        .map((item: any) => ({
          id: Number(item?.id),
          profileName: String(item?.profileName || 'Default'),
          emailAddress: String(item?.emailAddress || ''),
          isDefault: Boolean(item?.isDefault)
        }))
        .filter((item: EmailProfileOption) => Number.isFinite(item.id) && item.id > 0);
      setProfileOptions(options);
      const active = options.find((item) => item.isDefault) || options[0];
      if (active) {
        setActiveProfileId(active.id);
        setActiveProfileName(active.profileName);
        setActiveProfileEmail(active.emailAddress);
      } else {
        setActiveProfileId(null);
        setActiveProfileEmail('');
      }
    } catch {
      setProfileOptions([]);
      setActiveProfileId(null);
      setActiveProfileEmail('');
    }
  };

  const refreshMailboxReadiness = async () => {
    setCheckingConfig(true);
    try {
      const config = await api.getEmailConfig();
      const hasImapIdentity = Boolean(config?.imapHost && config?.emailAddress);
      const hasImapPassword = Boolean(config?.hasImapPassword);
      const ready = isEmailConfigReady(config);
      const interval = Number(config?.mailAutoSync?.intervalMinutes);
      const allowedIntervals: Array<1 | 2 | 5 | 10> = [1, 2, 5, 10];
      setMailAutoSync({
        enabled: Boolean(config?.mailAutoSync?.enabled),
        intervalMinutes: allowedIntervals.includes(interval as 1 | 2 | 5 | 10) ? (interval as 1 | 2 | 5 | 10) : 2
      });
      setActiveProfileName(String(config?.profileName || 'Default'));
      setActiveProfileEmail(String(config?.emailAddress || ''));
      setActiveProfileId(Number(config?.id) || null);
      setIsSyncPausedForMissingPassword(hasImapIdentity && !hasImapPassword);
      setIsConfigured(ready);
      if (ready) {
        await Promise.all([loadFolders(), loadLabels()]);
      } else {
        setFolders([]);
        setLabels([]);
        setSelectedFolder('INBOX');
        setActiveProfileName('Default');
        setActiveProfileEmail('');
        setActiveProfileId(null);
        setIsSyncPausedForMissingPassword(false);
      }
    } catch (error) {
      setIsConfigured(false);
      setActiveProfileName('Default');
      setActiveProfileEmail('');
      setActiveProfileId(null);
      setIsSyncPausedForMissingPassword(false);
      updateStatus({ type: 'error', message: getErrorMessage(error, t('email.page.verifyConfigFailed')) });
    } finally {
      setCheckingConfig(false);
    }
  };

  useEffect(() => {
    if (hasInitializedMailboxRef.current) return;
    hasInitializedMailboxRef.current = true;
    void refreshMailboxReadiness();
    void loadProfileOptions();
  }, []);

  const handleSwitchProfile = async (profileId: number) => {
    if (!profileId || profileId === activeProfileId || switchingProfile) return;
    setSwitchingProfile(true);
    try {
      await api.switchEmailConfig(profileId);
      await Promise.all([refreshMailboxReadiness(), loadProfileOptions()]);
      setInboxRefreshToken((prev) => prev + 1);
      updateStatus({ type: 'success', message: t('email.page.profileSwitched') });
    } catch (error) {
      updateStatus({ type: 'error', message: getErrorMessage(error, t('email.page.failedToSwitchProfile')) });
    } finally {
      setSwitchingProfile(false);
    }
  };

  const handleSyncFolders = useCallback(async ({ silent = false }: { silent?: boolean } = {}): Promise<boolean> => {
    if (syncingFolders) return false;
    setSyncingFolders(true);
    if (!silent) {
      updateStatus({ type: null, message: '' });
    }
    try {
      let availableFolders = folders;
      if (availableFolders.length === 0) {
        try {
          await api.syncEmailFolders();
          availableFolders = await loadFolders();
        } catch (folderBootstrapError) {
          if (!silent) {
            console.warn('[Email Page] Folder bootstrap failed, fallback to inbox warm-up:', getErrorMessage(folderBootstrapError, 'Unknown folder bootstrap error.'));
          }
        }
      }

      if (availableFolders.length > 0) {
        // syncAllFolders uses folder-level incremental sync internally.
        await api.syncAllFolders();
      } else {
        // Fallback for freshly switched/new profiles where provider folder discovery is delayed.
        await api.getInboxEmails(30, true);
      }
      await Promise.all([loadFolders(), loadLabels()]);
      setInboxRefreshToken((prev) => prev + 1);
      if (!silent) {
        updateStatus({ type: 'success', message: t('email.page.syncCompleted') });
      }
      return true;
    } catch (error) {
      if (!silent) {
        updateStatus({ type: 'error', message: getErrorMessage(error, t('email.page.failedToSyncMailbox')) });
      } else {
        console.warn('[Email Page] Auto sync failed:', getErrorMessage(error, 'Unknown sync error.'));
      }
      return false;
    } finally {
      setSyncingFolders(false);
    }
  }, [syncingFolders, folders.length, loadFolders, loadLabels]);

  const handleSyncAll = useCallback(async () => {
    if (syncingFolders || syncingMetadata) return;
    updateStatus({ type: null, message: '' });

    const folderSyncSuccess = await handleSyncFolders({ silent: true });
    if (!folderSyncSuccess) {
      updateStatus({ type: 'error', message: t('email.page.failedToSyncMailbox') });
      return;
    }

    setSyncingMetadata(true);
    try {
      await api.syncEmailProviderMetadata(800);
      await loadLabels();
      updateStatus({ type: 'success', message: t('email.page.labelsSynced') });
    } catch (error) {
      updateStatus({ type: 'error', message: getErrorMessage(error, t('email.page.failedToSyncLabels')) });
    } finally {
      setSyncingMetadata(false);
    }
  }, [syncingFolders, syncingMetadata, handleSyncFolders, loadLabels]);

  useEffect(() => {
    if (checkingConfig || !isConfigured || !mailAutoSync.enabled) return;
    const intervalMs = mailAutoSync.intervalMinutes * 60 * 1000;
    const timer = window.setInterval(() => {
      void handleSyncFolders({ silent: true });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [checkingConfig, isConfigured, mailAutoSync.enabled, mailAutoSync.intervalMinutes, handleSyncFolders]);

  const handleSyncMetadata = async () => {
    setSyncingMetadata(true);
    updateStatus({ type: null, message: '' });
    try {
      await api.syncEmailProviderMetadata(800);
      await loadLabels();
      updateStatus({ type: 'success', message: t('email.page.providerLabelsSynced') });
    } catch (error) {
      updateStatus({ type: 'error', message: getErrorMessage(error, t('email.page.failedToSyncProvider')) });
    } finally {
      setSyncingMetadata(false);
    }
  };

  const normalizedCategory = useMemo(() => {
    if (selectedLabelId != null) return 'all' as GmailCategoryKey;
    return selectedCategory;
  }, [selectedCategory, selectedLabelId]);

  const buildAssistantPrefill = (mode: 'search' | 'draft'): string => {
    if (mode === 'search') {
      const keyword = searchKeyword.trim() || '<keyword>';
      const folder = selectedFolder || 'INBOX';
      return `Search mailbox for "${keyword}" in folder "${folder}", then summarize top relevant emails.`;
    }
    return 'Draft an email to <recipient@example.com> about <topic>, with a professional tone and concise action items.';
  };

  return (
    <div className="h-full min-h-0 bg-white flex flex-col overflow-hidden">
      <TopToolbar
        searchValue={searchKeyword}
        onSearchChange={setSearchKeyword}
        onToggleLeftRail={() => setLeftRailCollapsed((prev) => !prev)}
        onOpenSettings={() => {
          setSettingsTab('connection');
          setIsSettingsDrawerOpen(true);
        }}
        onOpenCompose={() => {
          setIsComposeOpen(true);
        }}
        onSyncAll={() => {
          void handleSyncAll();
        }}
        onBackHome={() => navigate('/home')}
        syncingAll={syncingFolders || syncingMetadata}
        currentProfileId={activeProfileId}
        currentProfileName={activeProfileName}
        currentProfileEmail={activeProfileEmail}
        profileOptions={profileOptions}
        onSwitchProfile={(profileId) => { void handleSwitchProfile(profileId); }}
        switchingProfile={switchingProfile}
      />

      {status.message ? (
        <div className={`shrink-0 mx-4 mt-2 rounded-lg border px-4 py-2 text-sm ${status.type === 'success' ? 'bg-green-50 border-green-200 text-green-700' : 'bg-red-50 border-red-200 text-red-700'}`}>
          {status.message}
        </div>
      ) : null}
      {!checkingConfig && isSyncPausedForMissingPassword ? (
        <div className="shrink-0 mx-4 mt-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-amber-800 flex items-center justify-between gap-3">
          <div className="text-sm">
            {t('email.page.syncPaused')}
          </div>
          <UiButton
            type="button"
            onClick={() => {
              setSettingsTab('connection');
              setIsSettingsDrawerOpen(true);
            }}
            className="shrink-0 px-3 py-1.5 rounded-md border border-amber-300 bg-white text-amber-800 hover:bg-amber-100 text-xs font-medium"
          >
            {t('email.page.openSettings')}
          </UiButton>
        </div>
      ) : null}
      {isConfigured ? (
        <div className="shrink-0 mx-4 mt-2 text-xs text-gray-500">
          Active email profile: <span className="font-medium text-gray-700">{activeProfileName}</span>
        </div>
      ) : null}

      {checkingConfig ? (
        <div className="flex-1 min-h-0 flex items-center justify-center">
          <div className="flex items-center gap-2 text-gray-600">
            <Loader2 size={18} className="animate-spin" />
            {t('email.page.checkingConfig')}
          </div>
        </div>
      ) : !isConfigured ? (
        <div className="flex-1 min-h-0 flex items-center justify-center px-6">
          <div className="max-w-md text-center">
            <h2 className="text-lg font-semibold text-gray-800">{t('email.page.notConfigured')}</h2>
            <p className="text-sm text-gray-600 mt-2">
              {t('email.page.notConfiguredDesc')}
            </p>
            <UiButton
              type="button"
              onClick={() => {
                setSettingsTab('connection');
                setIsSettingsDrawerOpen(true);
              }}
              className="mt-5 inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
            >
              {t('email.page.openEmailSettings')}
            </UiButton>
          </div>
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex overflow-hidden">
          <LeftRail
            collapsed={leftRailCollapsed}
            folders={folders}
            labels={labels}
            selectedFolderPath={selectedFolder}
            selectedLabelId={selectedLabelId}
            onToggle={() => setLeftRailCollapsed((prev) => !prev)}
            onCompose={() => {
              setIsComposeOpen(true);
            }}
            onSelectFolder={(folderPath) => {
              setSelectedFolder(folderPath);
              setSelectedLabelId(null);
            }}
            onSelectLabel={(nextLabelId) => {
              setSelectedLabelId(nextLabelId);
              if (nextLabelId != null) {
                setSelectedCategory('all');
                setSelectedFolder('ALL_MAIL');
              }
            }}
          />

          <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
            <CategoryTabs
              value={normalizedCategory}
              onChange={(nextCategory) => {
                setSelectedCategory(nextCategory);
                setSelectedLabelId(null);
              }}
            />
            <div className="flex-1 min-h-0">
              <EmailInbox
                folderPath={selectedFolder}
                availableFolders={folders}
                categoryKey={normalizedCategory}
                labelId={selectedLabelId}
                globalSearchKeyword={searchKeyword}
                refreshToken={inboxRefreshToken}
              />
            </div>
          </div>
          <RightUtilityRail
            onOpenAssistant={(options) => {
              const prefillMode = options?.prefillMode;
              const prefill = prefillMode ? buildAssistantPrefill(prefillMode) : undefined;
              window.dispatchEvent(new CustomEvent('dsphere:open-ai-chat', {
                detail: prefill ? { prefill } : {}
              }));
            }}
          />
        </div>
      )}

      {isComposeOpen ? (
        <EmailCompose
          onClose={() => {
            setIsComposeOpen(false);
          }}
          onSent={() => updateStatus({ type: 'success', message: t('email.page.emailSent') })}
        />
      ) : null}

      <StandardDrawer
        isOpen={isSettingsDrawerOpen}
        onClose={() => {
          setIsSettingsDrawerOpen(false);
          setSettingsTab('connection');
        }}
        title={t('email.page.settingsTitle')}
        subtitle={t('email.page.settingsSubtitle')}
        widthClass="w-full md:w-[80vw] md:min-w-[800px]"
        headerIcon={<Settings2 size={18} />}
        headerTabItems={[
          {
            id: 'settings-tab-connection',
            label: t('email.page.connection'),
            icon: <Cable size={14} />,
            isActive: settingsTab === 'connection',
            onClick: () => setSettingsTab('connection')
          },
          {
            id: 'settings-tab-autosync',
            label: t('email.page.autoSync'),
            icon: <Timer size={14} />,
            isActive: settingsTab === 'autosync',
            onClick: () => setSettingsTab('autosync')
          }
        ]}
        footerRightActions={[
          {
            id: 'settings-close',
            label: t('email.page.cancel'),
            onClick: () => setIsSettingsDrawerOpen(false),
            variant: 'secondary'
          },
          {
            id: 'settings-test',
            label: settingsActionState.testing ? t('email.page.testing') : t('email.page.testConnection'),
            icon: settingsActionState.testing ? <Loader2 size={14} className="animate-spin" /> : undefined,
            onClick: () => settingsActionHandlersRef.current.test(),
            disabled: settingsTab !== 'connection' || settingsActionState.loading || settingsActionState.testing || settingsActionState.disconnecting,
            variant: 'secondary'
          },
          {
            id: 'settings-save',
            label: settingsActionState.loading ? t('email.page.saving') : t('email.page.saveSettings'),
            icon: settingsActionState.loading ? <Loader2 size={14} className="animate-spin" /> : undefined,
            onClick: () => settingsActionHandlersRef.current.save(),
            disabled: settingsActionState.loading || settingsActionState.testing || settingsActionState.disconnecting,
            variant: 'primary'
          }
        ]}
      >
        <EmailSettings
          activeTab={settingsTab}
          hideInlineActions={true}
          onActionStateChange={setSettingsActionState}
          onRegisterActions={(handlers) => {
            settingsActionHandlersRef.current = handlers;
          }}
          onConfigured={() => {
            void refreshMailboxReadiness();
            setIsSettingsDrawerOpen(false);
            setSettingsTab('connection');
            updateStatus({ type: 'success', message: t('email.page.settingsUpdated') });
          }}
          onDisconnected={() => {
            void refreshMailboxReadiness();
            setIsSettingsDrawerOpen(false);
            setSettingsTab('connection');
            updateStatus({ type: 'success', message: t('email.page.disconnected') });
          }}
        />
      </StandardDrawer>
    </div>
  );
};

export default EmailPage;