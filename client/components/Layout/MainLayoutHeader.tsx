import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { NavLink } from 'react-router-dom';
import {
  Bell,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  History,
  Languages,
  LayoutDashboard,
  ListTodo,
  LogOut,
  Settings,
  User as UserIcon,
} from 'lucide-react';
import NotificationPanel from '../NotificationPanel';
import {
  canAccessProfilePage,
  canAccessMainNav,
  isTenantPlanNavPending,
} from '../../utils/accessControl';
import { usePlanNavAccess } from '../../contexts/PlanNavAccessContext';
import { UI_NAV } from '../../constants/permissions';
import UserNameAvatar from '../uicontrols/UserNameAvatar';
import UiButton from '../uicontrols/UiButton';
import type { Language } from '../../utils/translations';

interface MainLayoutHeaderProps {
  t: (key: string) => string;
  language: Language;
  availableLanguages: Language[];
  user: any;
  userAvatarUrl?: string | null;
  avatarLoadFailed: boolean;
  setAvatarLoadFailed: (failed: boolean) => void;
  pendingAssignedTaskCount: number;
  /** 审批内核待办条数（含病假等），与 ListTodo 的待办数分开展示 */
  approvalCenterPendingCount?: number;
  unreadNotificationCount: number;
  showNotificationPanel: boolean;
  setShowNotificationPanel: (visible: boolean) => void;
  showUserMenu: boolean;
  setShowUserMenu: (visible: boolean) => void;
  userMenuPosition: { top: number; left: number };
  userMenuRef: React.RefObject<HTMLDivElement>;
  userMenuButtonRef: React.RefObject<HTMLButtonElement>;
  userMenuPanelRef: React.RefObject<HTMLDivElement>;
  onSelectLanguage: (lang: Language) => void;
  onOpenTaskDrawer: () => void;
  onLogout: () => void;
  onNotificationCountChange: (count: number) => void;
}

const MainLayoutHeader: React.FC<MainLayoutHeaderProps> = ({
  t,
  language,
  availableLanguages,
  user,
  userAvatarUrl,
  avatarLoadFailed,
  setAvatarLoadFailed,
  pendingAssignedTaskCount,
  approvalCenterPendingCount = 0,
  unreadNotificationCount,
  showNotificationPanel,
  setShowNotificationPanel,
  showUserMenu,
  setShowUserMenu,
  userMenuPosition,
  userMenuRef,
  userMenuButtonRef,
  userMenuPanelRef,
  onSelectLanguage,
  onOpenTaskDrawer,
  onLogout,
  onNotificationCountChange,
}) => {
  const [showLanguageSubmenu, setShowLanguageSubmenu] = useState(false);
  const planNav = usePlanNavAccess();
  const isDesktopRunnerShell = Boolean(window?.rdtaskJobs || window?.desktopRunner);
  const planNavPending = isTenantPlanNavPending(user, planNav, isDesktopRunnerShell);
  const nav = (k: string) =>
    planNavPending ? false : canAccessMainNav(user, k, planNav);
  const canDashboard = nav(UI_NAV.DASHBOARD);
  const canAudit = nav(UI_NAV.AUDIT);
  const canSettings = nav(UI_NAV.SETTINGS);
  const canProfile = canAccessProfilePage(user) && nav(UI_NAV.PROFILE);
  const showApprovalCenter = nav(UI_NAV.APPROVAL_CENTER);
  const showTaskDrawer = nav(UI_NAV.TASKS);
  const languageOptions = Array.isArray(availableLanguages) ? availableLanguages : [];
  useEffect(() => {
    if (!showUserMenu) {
      setShowLanguageSubmenu(false);
    }
  }, [showUserMenu]);
  return (
    <header className="h-16 bg-white border-b border-gray-200 flex items-center justify-between px-6 sticky top-0 z-20 shadow-sm">
      <div className="flex items-center gap-4" />
      <div className="flex items-center gap-4">
        {showApprovalCenter && (
          <NavLink
            to="/approval-center"
            className={({ isActive }) =>
              `inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg transition-colors relative ${isActive ? 'text-blue-600 bg-blue-50' : 'text-gray-500 hover:bg-gray-100'}`
            }
            title={t('approvalCenter.title') || 'Approval Center'}
          >
            <span className="relative inline-flex">
              <CheckSquare size={18} />
              {approvalCenterPendingCount > 0 && (
                <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-0.5 rounded-full bg-amber-500 text-white text-[9px] leading-4 text-center font-semibold">
                  {approvalCenterPendingCount > 99 ? '99+' : approvalCenterPendingCount}
                </span>
              )}
            </span>
            <span className="text-sm font-medium">{t('approvalCenter.title') || 'Approval Center'}</span>
          </NavLink>
        )}

        {showTaskDrawer && (
          <div className="relative">
            <UiButton
              onClick={onOpenTaskDrawer}
              className="p-2 text-gray-500 hover:bg-gray-100 rounded-lg transition-colors relative"
              title={t('app.tasks.title') || 'My Tasks'}
            >
              <ListTodo size={20} />
              {pendingAssignedTaskCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] leading-[18px] text-center font-semibold">
                  {pendingAssignedTaskCount > 99 ? '99+' : pendingAssignedTaskCount}
                </span>
              )}
            </UiButton>
          </div>
        )}

        <div className="relative">
          <UiButton
            onClick={() => setShowNotificationPanel(!showNotificationPanel)}
            className="p-2 text-gray-500 hover:bg-gray-100 rounded-lg transition-colors relative"
          >
            <Bell size={20} />
            {unreadNotificationCount > 0 && (
              <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 bg-red-500 rounded-full border-2 border-white"></span>
            )}
          </UiButton>

          {showNotificationPanel && (
            <div className="absolute right-0 top-full mt-2 z-50">
              <NotificationPanel
                isOpen={true}
                onClose={() => setShowNotificationPanel(false)}
                onNotificationCountChange={onNotificationCountChange}
              />
            </div>
          )}
        </div>

        <div className="relative" ref={userMenuRef}>
          <UiButton
            ref={userMenuButtonRef}
            onClick={() => {
              if (avatarLoadFailed) setAvatarLoadFailed(false);
              setShowUserMenu(!showUserMenu);
            }}
            className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-gray-100 transition-colors"
            title={t('app.profile')}
          >
            <UserNameAvatar
              name={user?.name || t('app.profile')}
              avatarUrl={avatarLoadFailed ? null : userAvatarUrl}
              avatarSize={32}
              textClassName="text-sm text-gray-700 max-w-[140px]"
            />
            <ChevronDown size={16} className="text-gray-500" />
          </UiButton>

          {showUserMenu && createPortal(
            <div
              ref={userMenuPanelRef}
              className="fixed w-56 bg-white rounded-lg shadow-xl border border-gray-100 py-1 overflow-visible z-[1001] text-gray-700"
              style={{ top: userMenuPosition.top, left: userMenuPosition.left }}
            >
              <div className="px-4 py-3 border-b border-gray-100 bg-gray-50">
                <p className="text-sm font-medium text-gray-900 truncate">{user?.name}</p>
                <p className="text-xs text-gray-500 truncate">{user?.email}</p>
              </div>
              {canProfile && (
                <NavLink
                  to="/profile"
                  onClick={() => setShowUserMenu(false)}
                  className="flex items-center gap-2 px-4 py-2 text-sm hover:bg-gray-50 transition-colors"
                >
                  <UserIcon size={16} />
                  {t('app.profile')}
                </NavLink>
              )}
              {canDashboard && (
                <NavLink
                  to="/dashboard"
                  onClick={() => setShowUserMenu(false)}
                  className="flex items-center gap-2 px-4 py-2 text-sm hover:bg-gray-50 transition-colors"
                >
                  <LayoutDashboard size={16} />
                  {t('sidebar.dashboard')}
                </NavLink>
              )}
              <div className="border-t border-gray-100 my-1"></div>
              <div className="relative px-1 py-1">
                <UiButton
                  onClick={() => setShowLanguageSubmenu((prev) => !prev)}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2 text-sm hover:bg-gray-50 rounded-md transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <Languages size={16} />
                    {t('auth.language.label')}
                  </span>
                  <ChevronRight
                    size={14}
                    className={`text-gray-500 transition-transform ${showLanguageSubmenu ? 'rotate-90' : ''}`}
                  />
                </UiButton>
                {showLanguageSubmenu && (
                  <div className="absolute right-full top-1 mr-2 w-44 rounded-md border border-gray-100 bg-white shadow-lg py-1 z-[1010]">
                    {languageOptions.map((lang) => (
                      <UiButton
                        key={lang}
                        onClick={() => {
                          onSelectLanguage(lang);
                          setShowLanguageSubmenu(false);
                          setShowUserMenu(false);
                        }}
                        className="w-full flex items-center justify-between gap-2 px-3 py-1.5 text-sm hover:bg-gray-50 transition-colors"
                      >
                        <span>{t(`app.language.${lang}`)}</span>
                        {language === lang ? <Check size={14} className="text-blue-600" /> : null}
                      </UiButton>
                    ))}
                  </div>
                )}
              </div>
              {canAudit && (
                <NavLink
                  to="/audit"
                  onClick={() => setShowUserMenu(false)}
                  className="flex items-center gap-2 px-4 py-2 text-sm hover:bg-gray-50 transition-colors"
                >
                  <History size={16} />
                  {t('sidebar.audit')}
                </NavLink>
              )}
              {canSettings && (
                <NavLink
                  to="/settings"
                  onClick={() => setShowUserMenu(false)}
                  className="flex items-center gap-2 px-4 py-2 text-sm hover:bg-gray-50 transition-colors"
                >
                  <Settings size={16} />
                  {t('sidebar.settings')}
                </NavLink>
              )}
              <div className="border-t border-gray-100 my-1"></div>
              <UiButton
                onClick={onLogout}
                className="w-full flex items-center gap-2 px-4 py-2 text-sm text-red-600 hover:bg-red-50 transition-colors"
              >
                <LogOut size={16} />
                {t('app.signOut')}
              </UiButton>
            </div>,
            document.body
          )}
        </div>
      </div>
    </header>
  );
};

export default MainLayoutHeader;
