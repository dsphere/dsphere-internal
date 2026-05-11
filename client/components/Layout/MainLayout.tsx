
import React, { useState, useEffect } from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import { useLanguage } from '../../contexts/useLanguage';
import { useAuth } from '../../contexts/useAuth';
import { useDialog } from '../../hooks/useDialog';
import { canAccessAiAssistant, canAccessMainNav } from '../../utils/accessControl';
import { UI_NAV } from '../../constants/permissions';
import { usePlanNavAccess } from '../../contexts/PlanNavAccessContext';
import { pathnameMatchesTrialNavKeys } from '../../utils/trialNavPathMapping';
import { reportUsage } from '../../utils/reportUsage';
import { getUsageFromPath } from '../../utils/usageRouteMapping';
import { getPrivateAvatarProxyUrl } from '../../utils/avatar';
import { Order, Todo } from '../../types';
import QuickCommandPalette from '../QuickCommandPalette';
import MainLayoutSidebar from './MainLayoutSidebar';
import MainLayoutHeader from './MainLayoutHeader';
import MainLayoutTaskDrawer from './MainLayoutTaskDrawer';
import MainLayoutChatWidget from './MainLayoutChatWidget';
import TrialWorkspaceFooterBanner from './TrialWorkspaceFooterBanner';
import { useChatBubbleDrag } from './hooks/useChatBubbleDrag';
import { useMainLayoutPolling } from './hooks/useMainLayoutPolling';
import { useMainLayoutTasks } from './hooks/useMainLayoutTasks';
import { useUserMenuAnchor } from './hooks/useUserMenuAnchor';
import { useSidebarCollapseState } from './hooks/useSidebarCollapseState';

interface MainLayoutProps {
  orders?: Order[];
}

const MainLayout: React.FC<MainLayoutProps> = ({ orders = [] }) => {
  const { t, language, setLanguage } = useLanguage();
  const { user, logout } = useAuth();
  const planNav = usePlanNavAccess();
  const { showError } = useDialog();
  const navigate = useNavigate();
  const location = useLocation();

  const { isSidebarCollapsed, toggleSidebar, expandSidebar } = useSidebarCollapseState();

  useEffect(() => {
    document.body.style.setProperty('--sidebar-width', isSidebarCollapsed ? '5rem' : '16rem');
    return () => {
      document.body.style.removeProperty('--sidebar-width');
    };
  }, [isSidebarCollapsed]);

  const [showChatWidget, setShowChatWidget] = useState(false);
  const [chatPrefillRequest, setChatPrefillRequest] = useState<{ text: string; token: number } | null>(null);
  const [showTaskDrawer, setShowTaskDrawer] = useState(false);
  const [showNotificationPanel, setShowNotificationPanel] = useState(false);
  const [avatarLoadFailed, setAvatarLoadFailed] = useState(false);
  const {
    chatPos,
    bubblePos,
    isBubbleDragging,
    didBubbleDrag,
    handleDragStart,
    handleBubbleDragStart,
    handleBubbleTouchStart,
  } = useChatBubbleDrag();

  const {
    unfinishedInterviewsCount,
    unreadNotificationCount,
    setUnreadNotificationCount,
    pendingTaskCount,
    approvalCenterPendingCount,
    refreshPendingTaskCount,
  } = useMainLayoutPolling({ user, orders });

  const {
    taskDrawerTab,
    setTaskDrawerTab,
    myAssignedTasks,
    loadingMyAssignedTasks,
    completingTaskIds,
    pendingAssignedTaskCount,
    finishedAssignedTaskCount,
    displayedTasks,
    fetchMyAssignedTasks,
    handleToggleTaskStatus,
  } = useMainLayoutTasks({
    userId: user?.id,
    t,
    showError,
  });
  const {
    showUserMenu,
    setShowUserMenu,
    userMenuPosition,
    userMenuRef,
    userMenuButtonRef,
    userMenuPanelRef,
  } = useUserMenuAnchor();

  const availableLanguages: ('en' | 'zh')[] = ['en', 'zh'];
  const handleLogout = () => {
    void logout();
    setShowUserMenu(false);
  };
  const quickCommandEnabled = !!(user as any)?.preferences?.quickCommandPaletteEnabled;
  const userAvatarUrl = getPrivateAvatarProxyUrl((user as any)?.avatarUrl || (user as any)?.avatar);
  const canUseAiAssistant = canAccessAiAssistant(user);
  const navigateToTaskSource = (task: Todo) => {
    setShowTaskDrawer(false);
    if (task.projectId) {
      navigate(`/salesprojects/${task.projectId}?tab=TASKS&taskId=${task.id}`);
      return;
    }
    navigate('/tasks');
  };

  useEffect(() => {
    setAvatarLoadFailed(false);
  }, [userAvatarUrl]);

  useEffect(() => {
    const handleOpenAiChat = (event: Event) => {
      const custom = event as CustomEvent<{ prefill?: string }>;
      const prefill = String(custom?.detail?.prefill || '').trim();
      if (prefill) {
        setChatPrefillRequest({ text: prefill, token: Date.now() });
      }
      if (!canUseAiAssistant) {
        showError(t('ai.permission.disabledMessage'));
        return;
      }
      setShowChatWidget(true);
    };
    window.addEventListener('dsphere:open-ai-chat', handleOpenAiChat as EventListener);
    return () => {
      window.removeEventListener('dsphere:open-ai-chat', handleOpenAiChat as EventListener);
    };
  }, [canUseAiAssistant, showError, t]);

  // Report module/function usage on route change (for usage statistics)
  useEffect(() => {
    const uid = user?.id;
    const hasUser = user != null && (uid !== undefined && uid !== null && (typeof uid !== 'string' || uid.trim() !== ''));
    if (!hasUser) return;
    const usage = getUsageFromPath(location.pathname);
    if (usage) reportUsage(usage.module, usage.function);
  }, [location.pathname, user]);

  const navLinkClass = ({ isActive }: { isActive: boolean }) => `
    flex items-center ${isSidebarCollapsed ? 'justify-center px-0' : 'px-4'} py-3 w-full rounded-lg transition-all group relative
    ${isActive ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/50' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}
  `;
  const isExpenseRouteActive = location.pathname.startsWith('/expense');
  const isEmailCanvasRoute = location.pathname === '/email' || location.pathname.startsWith('/email/');
  const expenseNavLinkClass = ({ isActive }: { isActive: boolean }) => `
    flex items-center ${isSidebarCollapsed ? 'justify-center px-0' : 'px-4'} py-3 w-full rounded-lg transition-all group relative
    ${(isActive || isExpenseRouteActive) ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/50' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}
  `;

  const trial = planNav.trial;
  const canOpenSettingsUpgrade =
    Boolean(user) &&
    planNav.planNavReady &&
    canAccessMainNav(user, UI_NAV.SETTINGS, planNav);
  const showTrialWorkspaceFooter =
    Boolean(
      user?.tenantId &&
      planNav.planNavReady &&
      planNav.planNavRestricted &&
      trial?.isTrialMenusActive &&
      pathnameMatchesTrialNavKeys(location.pathname, trial?.activeTrialMenuKeys ?? []),
    );

  const handleTrialUpgradeClick = () => {
    navigate('/settings');
  };

  if (isEmailCanvasRoute) {
    return (
      <div className="h-screen bg-white text-gray-900">
        <main className="h-full min-h-0 min-w-0 overflow-hidden">
          <Outlet />
        </main>
        <MainLayoutChatWidget
          enabled={canUseAiAssistant}
          t={t}
          showChatWidget={showChatWidget}
          setShowChatWidget={setShowChatWidget}
          chatPrefillRequest={chatPrefillRequest}
          chatPos={chatPos}
          bubblePos={bubblePos}
          isBubbleDragging={isBubbleDragging}
          didBubbleDrag={didBubbleDrag}
          onChatDragStart={handleDragStart}
          onBubbleDragStart={handleBubbleDragStart}
          onBubbleTouchStart={handleBubbleTouchStart}
        />
        <QuickCommandPalette enabled={quickCommandEnabled} />
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-gray-50 font-sans text-gray-900">
      <MainLayoutSidebar
        t={t}
        user={user}
        isSidebarCollapsed={isSidebarCollapsed}
        onExpandSidebar={expandSidebar}
        onToggleSidebar={toggleSidebar}
        navLinkClass={navLinkClass}
        expenseNavLinkClass={expenseNavLinkClass}
        unfinishedInterviewsCount={unfinishedInterviewsCount}
      />

      <main className="flex flex-1 min-w-0 min-h-0 flex-col overflow-hidden relative z-0 [scrollbar-gutter:stable]">
        <MainLayoutHeader
          t={t}
          language={language}
          availableLanguages={availableLanguages}
          user={user}
          userAvatarUrl={userAvatarUrl}
          avatarLoadFailed={avatarLoadFailed}
          setAvatarLoadFailed={setAvatarLoadFailed}
          pendingAssignedTaskCount={pendingTaskCount}
          approvalCenterPendingCount={approvalCenterPendingCount}
          unreadNotificationCount={unreadNotificationCount}
          showNotificationPanel={showNotificationPanel}
          setShowNotificationPanel={setShowNotificationPanel}
          showUserMenu={showUserMenu}
          setShowUserMenu={setShowUserMenu}
          userMenuPosition={userMenuPosition}
          userMenuRef={userMenuRef}
          userMenuButtonRef={userMenuButtonRef}
          userMenuPanelRef={userMenuPanelRef}
          onSelectLanguage={(lang) => {
            void setLanguage(lang);
          }}
          onOpenTaskDrawer={() => {
            setTaskDrawerTab('PENDING');
            fetchMyAssignedTasks(true);
            refreshPendingTaskCount();
            setShowTaskDrawer(true);
          }}
          onLogout={handleLogout}
          onNotificationCountChange={setUnreadNotificationCount}
        />

        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="min-h-0 flex-1 overflow-auto">
            <div className="p-6 min-w-0 max-w-full pb-8">
              <Outlet />
            </div>
          </div>
          {showTrialWorkspaceFooter ? (
            <TrialWorkspaceFooterBanner
              endsAt={trial?.endsAt}
              language={language}
              t={t}
              onUpgrade={handleTrialUpgradeClick}
              canOpenSettingsUpgrade={canOpenSettingsUpgrade}
            />
          ) : null}
        </div>
      </main>

      <MainLayoutTaskDrawer
        isOpen={showTaskDrawer}
        t={t}
        myAssignedTasks={myAssignedTasks}
        loadingMyAssignedTasks={loadingMyAssignedTasks}
        taskDrawerTab={taskDrawerTab}
        setTaskDrawerTab={setTaskDrawerTab}
        pendingAssignedTaskCount={pendingAssignedTaskCount}
        finishedAssignedTaskCount={finishedAssignedTaskCount}
        displayedTasks={displayedTasks}
        completingTaskIds={completingTaskIds}
        onClose={() => setShowTaskDrawer(false)}
        onToggleTaskStatus={async (task, nextStatus) => {
          await handleToggleTaskStatus(task, nextStatus);
          refreshPendingTaskCount();
        }}
        onNavigateToTaskSource={navigateToTaskSource}
      />

      <MainLayoutChatWidget
        enabled={canUseAiAssistant}
        t={t}
        showChatWidget={showChatWidget}
        setShowChatWidget={setShowChatWidget}
        chatPrefillRequest={chatPrefillRequest}
        chatPos={chatPos}
        bubblePos={bubblePos}
        isBubbleDragging={isBubbleDragging}
        didBubbleDrag={didBubbleDrag}
        onChatDragStart={handleDragStart}
        onBubbleDragStart={handleBubbleDragStart}
        onBubbleTouchStart={handleBubbleTouchStart}
      />
      <QuickCommandPalette enabled={quickCommandEnabled} />
    </div>
  );
};

export default MainLayout;
