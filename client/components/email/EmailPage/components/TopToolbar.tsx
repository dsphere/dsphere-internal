import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLanguage } from '../../../../contexts/useLanguage';
import {
  Menu,
  Search,
  SlidersHorizontal,
  RefreshCw,
  Settings,
  PenSquare,
  ArrowLeft,
  ChevronDown,
  Check
} from 'lucide-react';
import UiButton from '../../../uicontrols/UiButton';
import PlainTextInput from '../../../uicontrols/PlainTextInput';

interface GmailTopToolbarProps {
  searchValue: string;
  onSearchChange: (value: string) => void;
  onToggleLeftRail: () => void;
  onOpenSettings: () => void;
  onOpenCompose: () => void;
  onSyncAll: () => void;
  onBackHome: () => void;
  syncingAll: boolean;
  currentProfileId: number | null;
  currentProfileName: string;
  currentProfileEmail: string;
  profileOptions: Array<{ id: number; profileName: string; emailAddress: string; isDefault: boolean }>;
  onSwitchProfile: (profileId: number) => void;
  switchingProfile: boolean;
}

const GmailTopToolbar: React.FC<GmailTopToolbarProps> = ({
  searchValue,
  onSearchChange,
  onToggleLeftRail,
  onOpenSettings,
  onOpenCompose,
  onSyncAll,
  onBackHome,
  syncingAll,
  currentProfileId,
  currentProfileName,
  currentProfileEmail,
  profileOptions,
  onSwitchProfile,
  switchingProfile
}) => {
  const { t } = useLanguage();
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement | null>(null);
  const profileSwitchDisabled = switchingProfile || profileOptions.length <= 1;
  const activeProfileLabel = useMemo(
    () => (currentProfileEmail || currentProfileName || 'NO_ADDR_PLACEHOLDER').trim() || 'NO_ADDR_PLACEHOLDER',
    [currentProfileEmail, currentProfileName]
  );

  useEffect(() => {
    if (!profileMenuOpen) return undefined;
    const handleOutsideClick = (event: MouseEvent) => {
      if (!profileMenuRef.current) return;
      if (!profileMenuRef.current.contains(event.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [profileMenuOpen]);

  useEffect(() => {
    if (profileSwitchDisabled) {
      setProfileMenuOpen(false);
    }
  }, [profileSwitchDisabled]);

  const handleSelectProfile = (profileId: number) => {
    setProfileMenuOpen(false);
    if (profileId === currentProfileId || switchingProfile) return;
    onSwitchProfile(profileId);
  };

  return (
    <header className="h-16 shrink-0 border-b border-gray-200 bg-white px-4 flex items-center gap-3">
      <UiButton
        type="button"
        onClick={onToggleLeftRail}
        className="p-2 rounded-full text-gray-600 hover:bg-gray-100"
        title={t('email.toolbar.toggleRail')}
      >
        <Menu size={18} />
      </UiButton>

      <UiButton
        type="button"
        onClick={onBackHome}
        className="p-2 rounded-full text-gray-600 hover:bg-gray-100"
        title={t('email.toolbar.backHome')}
      >
        <ArrowLeft size={18} />
      </UiButton>

      <div className="flex items-center gap-2 min-w-[220px]">
        <div className="w-8 h-8 rounded-md bg-red-500 text-white flex items-center justify-center text-xs font-bold">M</div>
        <div className="relative" ref={profileMenuRef}>
          <UiButton
            type="button"
            onClick={() => {
              if (profileSwitchDisabled) return;
              setProfileMenuOpen((prev) => !prev);
            }}
            disabled={profileSwitchDisabled}
            className={`h-9 min-w-[180px] max-w-[260px] inline-flex items-center justify-between gap-2 rounded-lg border px-3 text-sm ${
              profileSwitchDisabled
                ? 'border-gray-200 bg-gray-100 text-gray-400 cursor-not-allowed'
                : 'border-gray-300 bg-white text-gray-700 hover:border-gray-400'
            }`}
            title={activeProfileLabel === 'NO_ADDR_PLACEHOLDER' ? t('email.common.noAddress') : activeProfileLabel}
          >
            <span className="truncate">{activeProfileLabel === 'NO_ADDR_PLACEHOLDER' ? t('email.common.noAddress') : activeProfileLabel}</span>
            <ChevronDown size={14} className={`shrink-0 transition-transform ${profileMenuOpen ? 'rotate-180' : ''}`} />
          </UiButton>

          {profileMenuOpen && (
            <div className="absolute left-0 top-11 z-20 w-[280px] max-w-[calc(100vw-2rem)] rounded-lg border border-gray-200 bg-white shadow-lg py-1">
              {profileOptions.map((item) => {
                const isActive = item.id === currentProfileId;
                return (
                  <UiButton
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectProfile(item.id)}
                    className={`w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-gray-50 ${
                      isActive ? 'text-gray-900 bg-gray-50' : 'text-gray-700'
                    }`}
                    title={item.emailAddress || item.profileName}
                  >
                    <span className="w-4 shrink-0 text-blue-600">{isActive ? <Check size={14} /> : null}</span>
                    <span className="flex-1 min-w-0 text-left">
                      <span className="block truncate text-sm">{item.emailAddress || item.profileName}</span>
                      {item.emailAddress && item.profileName && item.profileName !== item.emailAddress ? (
                        <span className="block truncate text-xs text-gray-500">
                          {item.profileName}
                        </span>
                      ) : null}
                    </span>
                  </UiButton>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="flex-1 max-w-3xl">
        <div className="h-11 rounded-2xl bg-gray-100 border border-gray-200 flex items-center px-3 gap-2">
          <Search size={17} className="text-gray-500" />
          <PlainTextInput
            value={searchValue}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder={t('email.toolbar.search')}
            className="w-full bg-transparent border-0 text-sm text-gray-700 placeholder-gray-500 focus:outline-none"
          />
          <UiButton
            type="button"
            disabled={true}
            className="p-1.5 rounded-full text-gray-500 hover:bg-gray-200 disabled:opacity-40 disabled:cursor-not-allowed"
            title={t('email.toolbar.advancedSearch')}
            aria-label={t('email.toolbar.advancedSearch')}
          >
            <SlidersHorizontal size={15} />
          </UiButton>
        </div>
      </div>

      <div className="flex items-center gap-1">
        <UiButton
          type="button"
          onClick={onSyncAll}
          disabled={syncingAll}
          className="p-2 rounded-full text-gray-600 hover:bg-gray-100 disabled:opacity-50"
          title={t('email.toolbar.syncMailbox')}
        >
          <RefreshCw size={17} className={syncingAll ? 'animate-spin' : ''} />
        </UiButton>
        <UiButton
          type="button"
          onClick={onOpenCompose}
          className="p-2 rounded-full text-gray-600 hover:bg-gray-100"
          title={t('email.toolbar.compose')}
        >
          <PenSquare size={17} />
        </UiButton>
        <UiButton
          type="button"
          onClick={onOpenSettings}
          className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-full text-gray-600 hover:bg-gray-100"
          title={t('email.toolbar.settings')}
          >
            <Settings size={17} />
            <span className="hidden md:inline text-sm">{t('email.toolbar.settings')}</span>
        </UiButton>
      </div>
    </header>
  );
};

export default GmailTopToolbar;
