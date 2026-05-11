import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Building2,
  Users,
  ShoppingCart,
  FolderKanban,
  Receipt,
  Ticket,
  Rocket,
  Target,
  Home as HomeIcon,
  Map,
  Bug,
  Briefcase,
  BookOpen,
  Code2,
  ClipboardList,
  Bot,
  Brain,
  Cpu,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import {
  canSeeNavUi,
  canAccessCustomerModuleNav,
  canAccessOkrNav,
  canAccessMainNav,
  isTenantPlanNavPending,
} from '../../utils/accessControl';
import { usePlanNavAccess } from '../../contexts/PlanNavAccessContext';
import { UI_NAV } from '../../constants/permissions';

const canAccessHrmModule = (user: any) => canSeeNavUi(user, UI_NAV.HR);

interface MainLayoutSidebarProps {
  t: (key: string) => string;
  user: any;
  isSidebarCollapsed: boolean;
  onExpandSidebar: () => void;
  onToggleSidebar: () => void;
  navLinkClass: ({ isActive }: { isActive: boolean }) => string;
  expenseNavLinkClass: ({ isActive }: { isActive: boolean }) => string;
  unfinishedInterviewsCount: number;
}

const MainLayoutSidebar: React.FC<MainLayoutSidebarProps> = ({
  t,
  user,
  isSidebarCollapsed,
  onExpandSidebar,
  onToggleSidebar,
  navLinkClass,
  expenseNavLinkClass,
  unfinishedInterviewsCount,
}) => {
  const isDesktopRunnerShell = Boolean(window?.rdtaskJobs || window?.desktopRunner);
  const planNav = usePlanNavAccess();
  const planNavPending = isTenantPlanNavPending(user, planNav, isDesktopRunnerShell);
  const nav = (k: string) => canAccessMainNav(user, k, planNav);
  return (
    <aside
      className={`bg-slate-900 text-white flex flex-col shadow-xl z-10 transition-all duration-300 ease-in-out ${isSidebarCollapsed ? 'w-20' : 'w-64'}`}
    >
      <div
        className={`flex h-16 shrink-0 items-center border-b border-slate-800 ${
          isSidebarCollapsed ? 'justify-center' : 'justify-between px-6'
        }`}
      >
        {isSidebarCollapsed ? (
          <button
            type="button"
            onClick={onExpandSidebar}
            className="flex h-10 w-10 items-center justify-center rounded-lg p-0 text-inherit focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-500"
            title={t('common.expand')}
            aria-label={t('common.expand')}
          >
            <img src="/res/favicon.png" alt="" className="h-10 w-10 rounded-lg object-contain" />
          </button>
        ) : (
          <>
            <div className="flex min-w-0 flex-1 items-center gap-3 overflow-hidden">
              <img src="/res/favicon.png" alt="DSphere Logo" className="h-10 w-10 shrink-0 rounded-lg object-contain" />
              <span className="text-xl font-bold tracking-tight whitespace-nowrap">{t('app.title')}</span>
            </div>
            <button
              type="button"
              onClick={onToggleSidebar}
              className="rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
              title={t('common.collapse')}
              aria-label={t('common.collapse')}
            >
              <ChevronLeft size={20} />
            </button>
          </>
        )}
      </div>

      <nav className="flex-1 p-4 space-y-2 overflow-x-hidden overflow-y-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:'none'] [scrollbar-width:'none']">
        {isDesktopRunnerShell && (
          <>
            <NavLink to="/qa/jobs" className={navLinkClass} title={isSidebarCollapsed ? (t('sidebar.qaJobs') || 'QA Jobs') : ''}>
              <Bug size={20} className="shrink-0" />
              <span className={`font-medium whitespace-nowrap transition-all duration-300 ${isSidebarCollapsed ? 'w-0 opacity-0 absolute' : 'w-auto opacity-100 ml-3'}`}>
                {t('sidebar.qaJobs') || 'QA Jobs'}
              </span>
            </NavLink>
            <NavLink to="/rdtasks/jobs" className={navLinkClass} title={isSidebarCollapsed ? (t('sidebar.rdtaskJobs') || 'RDTASK Jobs') : ''}>
              <ClipboardList size={20} className="shrink-0" />
              <span className={`font-medium whitespace-nowrap transition-all duration-300 ${isSidebarCollapsed ? 'w-0 opacity-0 absolute' : 'w-auto opacity-100 ml-3'}`}>
                {t('sidebar.rdtaskJobs') || 'RDTASK Jobs'}
              </span>
            </NavLink>
          </>
        )}
        {!isDesktopRunnerShell && (
          <>
        {planNavPending ? (
          <div
            className="space-y-2"
            role="status"
            aria-busy="true"
            aria-live="polite"
            aria-label={t('sidebar.menuLoading') || 'Loading menu'}
          >
            {Array.from({ length: isSidebarCollapsed ? 8 : 12 }).map((_, i) => (
              <div
                key={i}
                className={`flex w-full animate-pulse rounded-lg bg-slate-800/40 ${
                  isSidebarCollapsed ? 'h-10 justify-center' : 'items-center gap-3 px-4 py-3'
                }`}
              >
                {!isSidebarCollapsed && (
                  <>
                    <div className="h-5 w-5 shrink-0 rounded bg-slate-700/80" />
                    <div className="h-4 max-w-[70%] flex-1 rounded bg-slate-700/60" />
                  </>
                )}
              </div>
            ))}
          </div>
        ) : (
          <>
        {nav(UI_NAV.HOME) && (
        <NavLink to="/home" className={navLinkClass} title={isSidebarCollapsed ? t('sidebar.home') || 'Home' : ''}>
          <HomeIcon size={20} className="shrink-0" />
          <span className={`font-medium whitespace-nowrap transition-all duration-300 ${isSidebarCollapsed ? 'w-0 opacity-0 absolute' : 'w-auto opacity-100 ml-3'}`}>
            {t('sidebar.home') || 'Home'}
          </span>
        </NavLink>
        )}

        {nav(UI_NAV.EMAIL) && (
          <NavLink to="/email" className={navLinkClass} title={isSidebarCollapsed ? (t('sidebar.email') || 'Email') : ''}>
            <Mail size={20} className="shrink-0" />
            <span className={`font-medium whitespace-nowrap transition-all duration-300 ${isSidebarCollapsed ? 'w-0 opacity-0 absolute' : 'w-auto opacity-100 ml-3'}`}>
              {t('sidebar.email') || 'Email'}
            </span>
          </NavLink>
        )}

        {canAccessOkrNav(user) && nav(UI_NAV.OKR) && (
          <NavLink to="/hr-okr" className={navLinkClass} title={isSidebarCollapsed ? (t('sidebar.okr') || 'OKR') : ''}>
            <Target size={20} className="shrink-0" />
            <span className={`font-medium whitespace-nowrap transition-all duration-300 ${isSidebarCollapsed ? 'w-0 opacity-0 absolute' : 'w-auto opacity-100 ml-3'}`}>
              {t('sidebar.okrManagement') || 'OKR Management'}
            </span>
          </NavLink>
        )}

        {canAccessCustomerModuleNav(user) && (nav(UI_NAV.CUSTOMERS) || nav(UI_NAV.AGENCIES)) && (
          <NavLink to="/customers" className={navLinkClass} title={isSidebarCollapsed ? t('sidebar.customers') : ''}>
            <Building2 size={20} className="shrink-0" />
            <span className={`font-medium whitespace-nowrap transition-all duration-300 ${isSidebarCollapsed ? 'w-0 opacity-0 absolute' : 'w-auto opacity-100 ml-3'}`}>
              {t('sidebar.customers')}
            </span>
          </NavLink>
        )}

        {nav(UI_NAV.SALES) && (
          <NavLink to="/sales" className={navLinkClass} title={isSidebarCollapsed ? t('sidebar.sales') : ''}>
            <ShoppingCart size={20} className="shrink-0" />
            <span className={`font-medium whitespace-nowrap transition-all duration-300 ${isSidebarCollapsed ? 'w-0 opacity-0 absolute' : 'w-auto opacity-100 ml-3'}`}>
              {t('sidebar.sales')}
            </span>
          </NavLink>
        )}

        {nav(UI_NAV.SALES_PROJECTS) && (
          <NavLink to="/salesprojects" className={navLinkClass} title={isSidebarCollapsed ? t('sidebar.projects') : ''}>
            <FolderKanban size={20} className="shrink-0" />
            <span className={`font-medium whitespace-nowrap transition-all duration-300 ${isSidebarCollapsed ? 'w-0 opacity-0 absolute' : 'w-auto opacity-100 ml-3'}`}>
              {t('sidebar.projects')}
            </span>
          </NavLink>
        )}

        {nav(UI_NAV.PRODUCT_ROADMAP) && (
          <NavLink to="/product" className={navLinkClass} title={isSidebarCollapsed ? t('sidebar.productRoadmap') : ''}>
            <Map size={20} className="shrink-0" />
            <span className={`font-medium whitespace-nowrap transition-all duration-300 ${isSidebarCollapsed ? 'w-0 opacity-0 absolute' : 'w-auto opacity-100 ml-3'}`}>
              {t('sidebar.productRoadmap')}
            </span>
          </NavLink>
        )}

        {nav(UI_NAV.RD_PROJECTS) && (
          <NavLink to="/rdprojects" className={navLinkClass} title={isSidebarCollapsed ? t('sidebar.rdProjects') : ''}>
            <Rocket size={20} className="shrink-0" />
            <span className={`font-medium whitespace-nowrap transition-all duration-300 ${isSidebarCollapsed ? 'w-0 opacity-0 absolute' : 'w-auto opacity-100 ml-3'}`}>
              {t('sidebar.rdProjects')}
            </span>
          </NavLink>
        )}

        {nav(UI_NAV.QA) && (
          <NavLink to="/qa" className={navLinkClass} title={isSidebarCollapsed ? t('sidebar.qa') : ''}>
            <Bug size={20} className="shrink-0" />
            <span className={`font-medium whitespace-nowrap transition-all duration-300 ${isSidebarCollapsed ? 'w-0 opacity-0 absolute' : 'w-auto opacity-100 ml-3'}`}>
              {t('sidebar.qa')}
            </span>
          </NavLink>
        )}


        {nav(UI_NAV.TECHNICAL_CENTER) && (
          <NavLink to="/technical-center" className={navLinkClass} title={isSidebarCollapsed ? (t('sidebar.technicalCenter') || 'Technical Center') : ''}>
            <Code2 size={20} className="shrink-0" />
            <span className={`font-medium whitespace-nowrap transition-all duration-300 ${isSidebarCollapsed ? 'w-0 opacity-0 absolute' : 'w-auto opacity-100 ml-3'}`}>
              {t('sidebar.technicalCenter') || 'Technical Center'}
            </span>
          </NavLink>
        )}

        {nav(UI_NAV.SKILL_MARKETPLACE) && (
          <NavLink to="/skill-marketplace" className={navLinkClass} title={isSidebarCollapsed ? (t('sidebar.skillMarketplace') || 'Skill Marketplace') : ''}>
            <Bot size={20} className="shrink-0" />
            <span className={`font-medium whitespace-nowrap transition-all duration-300 ${isSidebarCollapsed ? 'w-0 opacity-0 absolute' : 'w-auto opacity-100 ml-3'}`}>
              {t('sidebar.skillMarketplace') || 'Skill Marketplace'}
            </span>
          </NavLink>
        )}

        {nav(UI_NAV.AI_LLM) && (
          <NavLink to="/ai-llm" className={navLinkClass} title={isSidebarCollapsed ? (t('sidebar.aiLlm') || 'AI LLM') : ''}>
            <Brain size={20} className="shrink-0" />
            <span className={`font-medium whitespace-nowrap transition-all duration-300 ${isSidebarCollapsed ? 'w-0 opacity-0 absolute' : 'w-auto opacity-100 ml-3'}`}>
              {t('sidebar.aiLlm') || 'AI LLM'}
            </span>
          </NavLink>
        )}

        {nav(UI_NAV.LLM_SECURITY) && (
          <NavLink to="/llm-security" className={navLinkClass} title={isSidebarCollapsed ? (t('sidebar.llmSecurity') || 'LLM Security') : ''}>
            <ShieldCheck size={20} className="shrink-0" />
            <span className={`font-medium whitespace-nowrap transition-all duration-300 ${isSidebarCollapsed ? 'w-0 opacity-0 absolute' : 'w-auto opacity-100 ml-3'}`}>
              {t('sidebar.llmSecurity') || 'LLM Security'}
            </span>
          </NavLink>
        )}

        {nav(UI_NAV.AGENTIC_WORKSPACE) && (
          <NavLink to="/agentic-workspace" className={navLinkClass} title={isSidebarCollapsed ? (t('sidebar.agenticWorkspace') || 'Agentic Workspace') : ''}>
            <Cpu size={20} className="shrink-0" />
            <span className={`font-medium whitespace-nowrap transition-all duration-300 ${isSidebarCollapsed ? 'w-0 opacity-0 absolute' : 'w-auto opacity-100 ml-3'}`}>
              {t('sidebar.agenticWorkspace') || 'Agentic Workspace'}
            </span>
          </NavLink>
        )}

        {nav(UI_NAV.TICKETS) && (
          <NavLink to="/tickets" className={navLinkClass} title={isSidebarCollapsed ? t('sidebar.tickets') : ''}>
            <Ticket size={20} className="shrink-0" />
            <span className={`font-medium whitespace-nowrap transition-all duration-300 ${isSidebarCollapsed ? 'w-0 opacity-0 absolute' : 'w-auto opacity-100 ml-3'}`}>
              {t('sidebar.tickets')}
            </span>
          </NavLink>
        )}

        {nav(UI_NAV.KNOWLEDGE) && (
          <NavLink to="/knowledge" className={navLinkClass} title={isSidebarCollapsed ? (t('sidebar.knowledge') || 'Knowledge') : ''}>
            <BookOpen size={20} className="shrink-0" />
            <span className={`font-medium whitespace-nowrap transition-all duration-300 ${isSidebarCollapsed ? 'w-0 opacity-0 absolute' : 'w-auto opacity-100 ml-3'}`}>
              {t('sidebar.knowledge') || 'Knowledge Base'}
            </span>
          </NavLink>
        )}

        {nav(UI_NAV.RECRUITMENT) && (
          <NavLink to="/recruitment" className={navLinkClass} title={isSidebarCollapsed ? t('sidebar.recruitment') : ''}>
            <div className="relative">
              <Briefcase size={20} className="shrink-0" />
              {unfinishedInterviewsCount > 0 && isSidebarCollapsed && (
                <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-orange-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-orange-500"></span>
                </span>
              )}
            </div>
            <span className={`font-medium whitespace-nowrap transition-all duration-300 ${isSidebarCollapsed ? 'w-0 opacity-0 absolute' : 'w-auto opacity-100 ml-3'}`}>
              {t('sidebar.recruitment')}
            </span>
            {unfinishedInterviewsCount > 0 && !isSidebarCollapsed && (
              <span className="ml-auto bg-orange-500 text-white text-xs font-bold px-2 py-0.5 rounded-full">
                {unfinishedInterviewsCount}
              </span>
            )}
          </NavLink>
        )}

        {canAccessHrmModule(user) && nav(UI_NAV.HR) && (
          <NavLink to="/hr" end className={navLinkClass} title={isSidebarCollapsed ? (t('sidebar.hr') || 'HR') : ''}>
            <img src="/res/favicon.png" alt="HRM" className="w-5 h-5 shrink-0 object-contain rounded" />
            <span className={`font-medium whitespace-nowrap transition-all duration-300 ${isSidebarCollapsed ? 'w-0 opacity-0 absolute' : 'w-auto opacity-100 ml-3'}`}>
              {t('sidebar.hrManagement') || 'HR Management'}
            </span>
          </NavLink>
        )}

        {nav(UI_NAV.EXPENSE) && (
          <NavLink to="/expense/claims" className={expenseNavLinkClass} title={isSidebarCollapsed ? t('sidebar.expense') : ''}>
            <Receipt size={20} className="shrink-0" />
            <span className={`font-medium whitespace-nowrap transition-all duration-300 ${isSidebarCollapsed ? 'w-0 opacity-0 absolute' : 'w-auto opacity-100 ml-3'}`}>
              {t('sidebar.expense')}
            </span>
          </NavLink>
        )}

        {nav(UI_NAV.MEMBERS) && (
          <NavLink to="/members" className={navLinkClass} title={isSidebarCollapsed ? t('sidebar.members') : ''}>
            <Users size={20} className="shrink-0" />
            <span className={`font-medium whitespace-nowrap transition-all duration-300 ${isSidebarCollapsed ? 'w-0 opacity-0 absolute' : 'w-auto opacity-100 ml-3'}`}>
              {t('sidebar.members')}
            </span>
          </NavLink>
        )}
          </>
        )}
          </>
        )}

      </nav>

      <div className="shrink-0 border-t border-slate-800 p-3">
        <button
          type="button"
          onClick={onToggleSidebar}
          className={`flex w-full items-center rounded-lg text-slate-300 transition-colors hover:bg-slate-800 hover:text-white ${
            isSidebarCollapsed ? 'justify-center p-2' : 'gap-3 px-4 py-3'
          }`}
          title={isSidebarCollapsed ? t('common.expand') : t('common.collapse')}
          aria-label={isSidebarCollapsed ? t('common.expand') : t('common.collapse')}
        >
          {isSidebarCollapsed ? <ChevronRight size={20} className="shrink-0" /> : <ChevronLeft size={20} className="shrink-0" />}
          <span className={`font-medium whitespace-nowrap transition-all duration-300 ${isSidebarCollapsed ? 'w-0 opacity-0 absolute' : 'w-auto opacity-100'}`}>
            {isSidebarCollapsed ? t('common.expand') : t('common.collapse')}
          </span>
        </button>
      </div>
    </aside>
  );
};

export default MainLayoutSidebar;
