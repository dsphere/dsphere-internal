
import React, { useEffect, useState } from 'react';
import { Routes, Route, Navigate, useNavigate, useParams, useLocation, useSearchParams } from 'react-router-dom';
import { Customer, Order } from './types';
import { api } from './services/api';
import { useLanguage } from './contexts/useLanguage';
import { useAuth } from './contexts/useAuth';
import { useDialog } from './hooks/useDialog';
import MainLayout from './components/Layout/MainLayout';
import SignIn from './components/SignIn';
import SessionProxyBridge from './components/auth/SessionProxyBridge';
import { TenantSignUp } from './components/auth/TenantSignUp';

interface AppProps {
  className?: string;
}

// Components
import Home from './components/Home';
import Dashboard from './components/Dashboard';
import CustomerList from './components/customer/CustomerList';
import CustomerDetail from './components/customer/CustomerDetail';
import MemberList from './components/teams/MemberList';
import RolePermissionsPage from './components/teams/RolePermissionsPage';
import SalesManagement from './components/sales/SalesManagement';
import QuoteList from './components/quote/QuoteList';
import OrderList from './components/order/OrderList';
import OrderDetail from './components/order/OrderDetail';
import DunPaymentList from './components/sales/DunPaymentList';
import PriceManagement from './components/sales/PriceManagement';
import AuditPage from './components/audit/AuditPage';
import SettingsPage from './components/Settings';
import UsageStatsPage from './components/audit/UsageStatsPage';
import ProjectList from './components/project/ProjectList';
import ExpenseManagement from './components/expense/ExpenseManagement';
import UserProfile from './components/UserProfile';
import ProjectDetail from './components/project/ProjectDetail';
import TicketList from './components/ticket/TicketList';
import TicketDetailPage from './components/ticket/TicketDetailPage';
import AutomationSettingsPage from './components/settings/AutomationSettingsPage';
import RDProjectList from './components/rdproject/RDProjectList';
import RDTaskJobsPage from './components/rdproject/RDTaskJobsPage';
import RecruitmentPage from './components/recruitment/RecruitmentPage';
import TaskPage from './components/tasks/TaskPage';
import ProductRoadmapList from './components/productroadmap';
import LicenseManagement from './components/license/LicenseManagement';
import ProductStructureDetail from './components/productroadmap/ProductLine/ProductStructureDetail';
import QAPage from './components/qa/QAPage';
import QAJobsPage from './components/qa/QAJobsPage';
import QATestCaseDetailPage from './components/qa/QATestCaseDetailPage';
import QAInventoryDetailPage from './components/qa/QAInventoryDetailPage';
import HRManagement from './components/hr/HRManagement';
import OKRManagement from './components/hr/OKRManagement';
import CustomerqaList from './components/knowledge/CustomerqaList';
import CustomerqaDetail from './components/knowledge/CustomerqaDetail';
import CustomerqaEditor from './components/knowledge/CustomerqaEditor';
import CustomerqaSearch from './components/knowledge/CustomerqaSearch';
import CustomerqaSettings from './components/knowledge/CustomerqaSettings';
import TechnicalCenterPage from './components/technical/TechnicalCenterPage';
import ApprovalCenterPage from './components/approval/ApprovalCenterPage';
import WorkspaceDetail from './components/agenticworkspace/WorkspaceDetail';

const AgenticWorkspacePage = React.lazy(() => import('./components/agenticworkspace/AgenticWorkspacePage'));
const ExecutionDetailPage = React.lazy(() => import('./components/agenticworkspace/ExecutionDetailPage'));
const TaskDetailPage = React.lazy(() => import('./components/agenticworkspace/TaskDetailPage'));
import BpmDesigner from './components/approval/BpmDesigner';
import SkillMarketplacePage from './components/skills/SkillMarketplacePage';
import AiLlmPage from './components/ailm/AiLlmPage';
import DlpPolicyPage from './components/llmGateway/DlpPolicyPage';

import AgenticTaskHomePage from './components/agenticorchestrator/AgenticTaskHomePage';
import CapacityAssessmentPage from './components/capacityAssessment/CapacityAssessmentPage';
import EmailPage from './components/email/EmailPage';
import LeaveApplyPage from './components/leave/LeaveApplyPage';
import MyLeaveRequestsPage from './components/leave/MyLeaveRequestsPage';
import MyLeaveBalancesPage from './components/leave/MyLeaveBalancesPage';
import {
  canAccessCustomerModuleNav,
  canAccessTicketAutomationSettingsPage,
  canAccessAutomationSettingsPage,
  canAccessOkrNav,
  canAccessProfilePage,
  canAccessCapacityAssessmentUserRoutes,
  canAccessCapacityAssessmentRulesAdmin,
  canAccessMainNav,
  canAccessAiLlmPage,
  canAccessLlmSecurityPage,
} from './utils/accessControl';
import { usePlanNavAccess } from './contexts/PlanNavAccessContext';
import { UI_NAV } from './constants/permissions';

/** Old bookmarks → HR module tab + query (embedded leave admin). */
const HrLeaveTypeEditRedirect: React.FC = () => {
  const { id } = useParams();
  return (
    <Navigate
      to={`/hr?tab=leave&section=types&edit=${encodeURIComponent(String(id || ''))}`}
      replace
    />
  );
};

// Helper Wrappers for Route Params
const CustomerDetailWrapper: React.FC<{
  onUpdate: (c: Customer) => void;
  onDelete: (id: string) => void;
}> = ({ onUpdate, onDelete }) => {
  const navigate = useNavigate();

  return (
    <CustomerDetail
      customer={undefined}
      onBack={() => navigate('/customers')}
      onUpdateCustomer={onUpdate}
      onDeleteCustomer={onDelete}
      onNavigateToProjects={() => navigate('/salesprojects')}
    />
  );
};

const ProjectDetailWrapper: React.FC<{
  projects: any[];
  onUpdate: (p: any) => void;
  onDelete: (id: string) => void;
}> = ({ projects, onUpdate, onDelete }) => {
  const { id } = useParams();
  const navigate = useNavigate();
  // Try to find in cache, but ProjectDetail also handles fetching if not found/provided
  // However, since we pass 'project' prop, we should try to find it.
  const project = projects.find(p => p.id === id);

  // Note: If project is not in cache (e.g. refresh), ProjectDetail (refactored)
  // should handle it if we pass just ID or if we don't pass project.
  // But current ProjectDetail signature (as seen in App.tsx read) takes `project`.
  // I refactored ProjectDetail to accept optional project.

  return (
    <ProjectDetail
      project={project}
      onBack={() => navigate('/salesprojects')}
      onUpdateProject={onUpdate}
      onDeleteProject={onDelete}
    />
  );
};

/** Legacy `/tickets/settings` → 工单页打开自动化抽屉（保留 `autoTab` 查询参数）。 */
const TicketAutomationLegacyRedirect: React.FC = () => {
  const [sp] = useSearchParams();
  const tab = sp.get('tab');
  const qs = new URLSearchParams();
  qs.set('openAutomation', '1');
  if (tab) qs.set('autoTab', tab);
  return <Navigate to={`/tickets?${qs.toString()}`} replace />;
};

/** Redirect legacy flow definition routes to new BPM designer */
const ApprovalFlowDefinitionDetailWrapper: React.FC = () => {
  const { flowKey } = useParams<{ flowKey: string }>();
  const [searchParams] = useSearchParams();
  const isNew = searchParams.get('new') === '1';
  
  // Redirect to BPM designer with flowKey as query param
  const redirectUrl = isNew 
    ? `/approval-center/bpm/designer?flowKey=${encodeURIComponent(flowKey || '')}&new=1`
    : `/approval-center/bpm/designer?flowKey=${encodeURIComponent(flowKey || '')}`;
    
  return <Navigate to={redirectUrl} replace />;
};

const ProductStructureDetailWrapper: React.FC = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  if (!id) return <Navigate to="/license" />;
  const returnTo = (location.state as { returnTo?: string } | null)?.returnTo;
  return (
    <ProductStructureDetail
      versionId={id}
      onClose={() => navigate(returnTo || '/license')}
      isStandalone={true}
      onSaved={(record) => {
        if (record?.id && record.id !== id) navigate(`/license/resource/${record.id}`, { replace: true });
      }}
    />
  );
};

const AdminApp = React.lazy(() => import('./admin/AdminApp'));

const AdminAppSuspense: React.FC = () => {
  return (
    <React.Suspense fallback={
      <div className="min-h-screen flex items-center justify-center bg-gray-50 text-gray-600 text-sm">
        Loading...
      </div>
    }>
      <AdminApp />
    </React.Suspense>
  );
};

const normalizeTenantValue = (value: unknown): string | null => {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text ? text : null;
};

const extractRowTenantValue = (row: unknown): string | null => {
  if (!row || typeof row !== 'object') return null;
  const data = row as Record<string, unknown>;
  const nestedTenant = data.tenant;

  return normalizeTenantValue(
    data.tenantId
      ?? data.tenant_id
      ?? (nestedTenant && typeof nestedTenant === 'object'
        ? (nestedTenant as Record<string, unknown>).id ?? (nestedTenant as Record<string, unknown>).tenantId
        : nestedTenant)
  );
};

const applyTenantSanityFilter = <T,>(rows: unknown, tenantId: string | null, label: string): T[] => {
  const list = Array.isArray(rows) ? (rows as T[]) : [];
  const expectedTenant = normalizeTenantValue(tenantId);
  // Pre-migration / single-tenant mode: no tenant context to enforce client-side.
  if (!expectedTenant) return list;

  const filtered = list.filter((row) => {
    const rowTenant = extractRowTenantValue(row);
    // Backward compatible with existing APIs that don't expose tenant fields.
    if (!rowTenant) return true;
    return rowTenant === expectedTenant;
  });

  if (filtered.length !== list.length) {
    console.warn(
      `[Dashboard] Dropped ${list.length - filtered.length} ${label} row(s) due to tenant mismatch`,
      { expectedTenant }
    );
  }
  return filtered;
};

const App = () => {
  const { t } = useLanguage();
  const { user, isLoading: isAuthLoading } = useAuth();
  const planNav = usePlanNavAccess();
  const nav = (k: string) => canAccessMainNav(user, k, planNav);
  const { showError } = useDialog();
  const navigate = useNavigate();
  const location = useLocation();
  const isDesktopRunnerShell = Boolean(window?.rdtaskJobs || window?.desktopRunner);

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [projects, setProjects] = useState<any[]>([]); // Cache projects
  const [dashboardDataTenantKey, setDashboardDataTenantKey] = useState<string | null>(null);
  const tenantKey = user?.tenantId ?? '__no_tenant__';

  useEffect(() => {
    // Load only when dashboard is visible to avoid eager full-reference fetches on app mount.
    if (location.pathname !== '/dashboard' || dashboardDataTenantKey === tenantKey) return;
    let cancelled = false;

    const loadDashboardData = async () => {
      try {
        const [fetchedCustomers, fetchedOrders] = await Promise.all([
          api.getCustomers(),
          api.getOrders(),
        ]);
        if (cancelled) return;
        const tenantScopedCustomers = applyTenantSanityFilter<Customer>(
          fetchedCustomers,
          user?.tenantId ?? null,
          'customer'
        );
        const tenantScopedOrders = applyTenantSanityFilter<Order>(
          fetchedOrders,
          user?.tenantId ?? null,
          'order'
        );
        setCustomers(tenantScopedCustomers);
        setOrders(tenantScopedOrders);
        setDashboardDataTenantKey(tenantKey);
      } catch (err) {
        if (cancelled) return;
        console.error('Failed to load dashboard data', err);
      }
    };

    void loadDashboardData();

    return () => {
      cancelled = true;
    };
  }, [location.pathname, dashboardDataTenantKey, tenantKey]);

  const refreshNewCustomerCount = async () => {
    // This is handled by polling in MainLayout now, but we might need to trigger it
    // if we add/delete customers locally.
    // Ideally MainLayout exposes a ref or context, but for now we rely on polling/updates.
    // Or we can just ignore it as polling will catch up.
  };

  const handleUpdateCustomer = (updated: Customer) => {
    const oldCustomer = customers.find(c => c.id === updated.id);
    setCustomers(prev => prev.map(c => c.id === updated.id ? updated : c));
  };

  const handleAddCustomer = (newCustomer: Customer) => {
    setCustomers(prev => [newCustomer, ...prev]);
  };

  const handleDeleteCustomer = async (id: string) => {
    try {
      await api.deleteCustomer(id);
      setCustomers(prev => prev.filter(c => c.id !== id));
      navigate('/customers');
    } catch (e) {
      console.error("Failed to delete customer", e);
      showError(t('common.error'));
    }
  };

  const handleUpdateProject = (updated: any) => {
    setProjects(prev => prev.map(p => p.id === updated.id ? updated : p));
  };

  const handleDeleteProject = async (id: string) => {
    try {
      await api.deleteProject(id);
      setProjects(prev => prev.filter(p => p.id !== id));
      navigate('/salesprojects');
    } catch (e: any) {
      console.error(e);
      const errorMessage = e.response?.data?.error || 'Failed to delete project';
      showError(errorMessage);
    }
  };

  if (isAuthLoading) {
    return (
      <div
        className="min-h-screen flex flex-col items-center justify-center gap-3 bg-[#f5f5f5] text-gray-600"
        role="status"
        aria-live="polite"
        aria-busy="true"
      >
        <div
          className="h-10 w-10 border-2 border-gray-300 border-t-blue-600 rounded-full animate-spin"
          aria-hidden
        />
        <p className="text-sm">{t('auth.bootstrapLoading')}</p>
      </div>
    );
  }

  if (location.pathname === '/auth/session-proxy') {
    return <SessionProxyBridge />;
  }

  // /admin is handled by operation-platform with its own auth
  if (location.pathname.startsWith('/admin/') || location.pathname === '/admin') {
    return (
      <Routes>
        <Route path="/admin/*" element={<AdminAppSuspense />} />
      </Routes>
    );
  }

  if (!user) {
    if (location.pathname === '/signup') {
      return <TenantSignUp />;
    }
    return <SignIn />;
  }

  if (isDesktopRunnerShell) {
    return (
      <Routes>
        <Route element={<MainLayout orders={orders} />}>
          <Route path="/" element={<Navigate to="/qa/jobs" replace />} />
          <Route path="/qa/jobs" element={<QAJobsPage />} />
          <Route path="/rdtasks/jobs" element={<RDTaskJobsPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/qa/jobs" replace />} />
      </Routes>
    );
  }

  return (
    <Routes>
      <Route element={<MainLayout orders={orders} />}>
        <Route path="/" element={<Navigate to={isDesktopRunnerShell ? '/rdtasks/jobs' : '/home'} replace />} />

        <Route path="/home" element={<Home />} />
        <Route path="/email" element={
          nav(UI_NAV.EMAIL) ? <EmailPage /> : <Navigate to="/home" />
        } />

        <Route path="/dashboard" element={
          nav(UI_NAV.DASHBOARD) ? <Dashboard customers={customers} orders={orders} /> : <Navigate to="/home" />
        } />

        <Route path="/customers" element={
          canAccessCustomerModuleNav(user) && (nav(UI_NAV.CUSTOMERS) || nav(UI_NAV.AGENCIES)) ? (
            <CustomerList
              customers={customers}
              onSelectCustomer={(id) => navigate(`/customers/${id}`)}
              onAddCustomer={handleAddCustomer}
              onUpdateCustomer={handleUpdateCustomer}
              onDeleteCustomer={handleDeleteCustomer}
              onNavigateToProjects={() => navigate('/salesprojects')}
            />
          ) : <Navigate to="/home" />
        } />

        <Route path="/customers/:id" element={
          canAccessCustomerModuleNav(user) && (nav(UI_NAV.CUSTOMERS) || nav(UI_NAV.AGENCIES)) ? (
            <CustomerDetailWrapper
              onUpdate={handleUpdateCustomer}
              onDelete={handleDeleteCustomer}
            />
          ) : <Navigate to="/home" />
        } />

        <Route path="/agencies" element={<Navigate to="/customers" replace />} />

        <Route path="/members/role-permissions" element={
          nav(UI_NAV.MEMBERS) ? <RolePermissionsPage /> : <Navigate to="/home" />
        } />
        <Route path="/members" element={
          nav(UI_NAV.MEMBERS) ? <MemberList /> : <Navigate to="/home" />
        } />
        <Route path="/members/:id" element={
          nav(UI_NAV.MEMBERS) ? <MemberList /> : <Navigate to="/home" />
        } />

        <Route path="/sales" element={
          nav(UI_NAV.SALES) ? <SalesManagement /> : <Navigate to="/home" />
        }>
            <Route index element={<Navigate to="quotes" replace />} />
            <Route path="quotes" element={<QuoteList />} />
            <Route path="quotes/:quoteId" element={<QuoteList />} />
            <Route path="orders" element={<OrderList />} />
            <Route path="orders/:orderId" element={<OrderDetail />} />
            <Route path="dun" element={<DunPaymentList />} />
            <Route path="dun/:orderId" element={<DunPaymentList />} />
            <Route path="price" element={<PriceManagement mode="rules" />} />
            <Route path="module" element={<PriceManagement mode="features" />} />
        </Route>

        <Route path="/salesprojects" element={
          nav(UI_NAV.SALES_PROJECTS) ? (
            <ProjectList
              onSelectProject={(id) => navigate(`/salesprojects/${id}`)}
              onProjectsLoaded={setProjects}
            />
          ) : <Navigate to="/home" />
        } />

        <Route path="/salesprojects/:id" element={
          nav(UI_NAV.SALES_PROJECTS) ? (
            <ProjectDetailWrapper
              projects={projects}
              onUpdate={handleUpdateProject}
              onDelete={handleDeleteProject}
            />
          ) : <Navigate to="/home" />
        } />

        <Route
          path="/capacity-assessment"
          element={
            canAccessCapacityAssessmentUserRoutes(user) || canAccessCapacityAssessmentRulesAdmin(user) ? (
              <CapacityAssessmentPage />
            ) : (
              <Navigate to="/home" />
            )
          }
        />

        <Route path="/capacity-assessment/admin" element={<Navigate to="/capacity-assessment?tab=rules" replace />} />

        <Route path="/rdprojects/*" element={
          nav(UI_NAV.RD_PROJECTS) ? <RDProjectList /> : <Navigate to="/home" />
        } />
        <Route path="/tickets" element={
          nav(UI_NAV.TICKETS) ? <TicketList /> : <Navigate to="/home" />
        } />
        <Route path="/tickets/new" element={
          nav(UI_NAV.TICKETS) ? <TicketDetailPage /> : <Navigate to="/home" />
        } />
        <Route path="/tickets/:id" element={
          nav(UI_NAV.TICKETS) ? <TicketDetailPage /> : <Navigate to="/home" />
        } />
        <Route path="/tickets/settings" element={
          canAccessTicketAutomationSettingsPage(user) ? <TicketAutomationLegacyRedirect /> : <Navigate to="/tickets" replace />
        } />
        <Route path="/settings/automation" element={
          canAccessAutomationSettingsPage(user) ? <AutomationSettingsPage /> : <Navigate to="/home" replace />
        } />
        <Route path="/system-logs" element={
          <Navigate to="/audit?tab=system-logs" replace />
        } />

        <Route path="/tasks/*" element={
          nav(UI_NAV.TASKS) ? <TaskPage /> : <Navigate to="/home" />
        } />

        <Route path="/product/*" element={
          nav(UI_NAV.PRODUCT_ROADMAP) ? <ProductRoadmapList /> : <Navigate to="/home" />
        } />

        <Route path="/skill-marketplace" element={
          nav(UI_NAV.SKILL_MARKETPLACE) ? <SkillMarketplacePage /> : <Navigate to="/home" />
        } />
        <Route path="/ai-llm" element={
          canAccessAiLlmPage(user, planNav) ? <AiLlmPage /> : <Navigate to="/home" />
        } />
        <Route path="/llm-security" element={
          canAccessLlmSecurityPage(user, planNav) ? <DlpPolicyPage /> : <Navigate to="/home" />
        } />
        {/* Task 6 SP3: agentic orchestrator home. No UI_NAV permission key yet —
            tracked as FU-T6-PERM-01 until server permissions catalog adds UI_NAV_DSPHERE. */}
        <Route path="/agenticorchestrator" element={
          nav(UI_NAV.DSPHERE) ? <AgenticTaskHomePage /> : <Navigate to="/home" />
        } />
        <Route path="/dsphere" element={<Navigate to="/agenticorchestrator" replace />} />

        <Route path="/expense/*" element={
          nav(UI_NAV.EXPENSE) ? <ExpenseManagement /> : <Navigate to="/home" />
        } />

        <Route path="/recruitment/*" element={
          nav(UI_NAV.RECRUITMENT) ? <RecruitmentPage /> : <Navigate to="/home" />
        } />

        <Route path="/hr" element={
          nav(UI_NAV.HR) ? <HRManagement /> : <Navigate to="/home" />
        } />
        <Route path="/hr/okr" element={<Navigate to="/hr-okr" replace />} />
        <Route path="/hr-okr" element={
          canAccessOkrNav(user) && nav(UI_NAV.OKR) ? <OKRManagement /> : <Navigate to="/home" />
        } />

        <Route path="/settings" element={
          nav(UI_NAV.SETTINGS) ? <SettingsPage /> : <Navigate to="/home" />
        } />
        <Route path="/subscription" element={<Navigate to="/settings" replace />} />
        <Route path="/settings/usage" element={
          nav(UI_NAV.USAGE) ? (
            nav(UI_NAV.AUDIT) ? (
              <Navigate to="/audit?tab=module-usage&usageTab=by_module" replace />
            ) : (
              <UsageStatsPage />
            )
          ) : (
            <Navigate to="/settings" replace />
          )
        } />
        <Route path="/technical-center" element={
          nav(UI_NAV.TECHNICAL_CENTER) ? <Navigate to="/technical-center/vibe" replace /> : <Navigate to="/home" />
        } />
        <Route path="/technical-center/:topTab" element={
          nav(UI_NAV.TECHNICAL_CENTER) ? <TechnicalCenterPage /> : <Navigate to="/home" />
        } />

        <Route path="/qa" element={
          nav(UI_NAV.QA) ? <QAPage /> : <Navigate to="/home" />
        } />
        <Route path="/qa/new" element={
          nav(UI_NAV.QA) ? <QATestCaseDetailPage /> : <Navigate to="/home" />
        } />
        <Route path="/qa/inventory/:id" element={
          nav(UI_NAV.QA) ? <QAInventoryDetailPage /> : <Navigate to="/home" />
        } />
        <Route path="/qa/:id" element={
          nav(UI_NAV.QA) ? <QATestCaseDetailPage /> : <Navigate to="/home" />
        } />

        <Route path="/profile" element={
          canAccessProfilePage(user) && nav(UI_NAV.PROFILE) ? <UserProfile /> : <Navigate to="/home" />
        } />

        <Route path="/audit" element={
          nav(UI_NAV.AUDIT) ? <AuditPage /> : <Navigate to="/home" />
        } />

        <Route path="/license" element={
          nav(UI_NAV.LICENSE) ? (
            <LicenseManagement
               onViewResourceDetail={(id) => navigate(`/license/resource/${id}`)}
            />
          ) : <Navigate to="/home" />
        } />

        <Route path="/license/resource/:id" element={
          nav(UI_NAV.LICENSE) ? <ProductStructureDetailWrapper /> : <Navigate to="/home" />
        } />

        <Route path="/knowledge" element={
          nav(UI_NAV.KNOWLEDGE) ? <CustomerqaList /> : <Navigate to="/home" />
        } />
        <Route path="/knowledge/search" element={
          nav(UI_NAV.KNOWLEDGE) ? <CustomerqaSearch /> : <Navigate to="/home" />
        } />
        <Route path="/knowledge/settings" element={
          nav(UI_NAV.KNOWLEDGE) ? <CustomerqaSettings /> : <Navigate to="/home" />
        } />
        <Route path="/knowledge/new" element={
          nav(UI_NAV.KNOWLEDGE) ? <CustomerqaEditor mode="create" /> : <Navigate to="/home" />
        } />
        <Route path="/knowledge/:id" element={
          nav(UI_NAV.KNOWLEDGE) ? <CustomerqaDetail /> : <Navigate to="/home" />
        } />
        <Route path="/knowledge/:id/edit" element={
          nav(UI_NAV.KNOWLEDGE) ? <CustomerqaEditor mode="edit" /> : <Navigate to="/home" />
        } />
        <Route path="/approval-center" element={
          nav(UI_NAV.APPROVAL_CENTER) ? <ApprovalCenterPage /> : <Navigate to="/home" />
        } />
        <Route path="/approval-center/definitions/:flowKey" element={
          nav(UI_NAV.APPROVAL_CENTER) ? <ApprovalFlowDefinitionDetailWrapper /> : <Navigate to="/home" />
        } />
        <Route path="/approval-center/bpm/designer" element={
          nav(UI_NAV.APPROVAL_CENTER) ? <BpmDesigner /> : <Navigate to="/home" />
        } />
        <Route path="/approval-center/bpm/designer/:definitionId" element={
          nav(UI_NAV.APPROVAL_CENTER) ? <BpmDesigner /> : <Navigate to="/home" />
        } />

        {/* Leave admin UIs live under /hr?tab=leave&section=… — keep redirects for old links */}
        <Route path="/admin/leave/types" element={<Navigate to="/hr?tab=leave&section=types" replace />} />
        <Route path="/admin/leave/types/edit/:id" element={<HrLeaveTypeEditRedirect />} />
        <Route path="/admin/leave/balances" element={<Navigate to="/hr?tab=leave&section=balances" replace />} />
        <Route path="/leave/apply" element={<LeaveApplyPage />} />
        <Route path="/leave/my-requests" element={<MyLeaveRequestsPage />} />
        <Route path="/leave/my-balances" element={<MyLeaveBalancesPage />} />

        <Route
          path="/agentic-workspace"
          element={
            nav(UI_NAV.AGENTIC_WORKSPACE) ? (
              <React.Suspense fallback={<div className="min-h-screen flex items-center justify-center text-gray-500">Loading...</div>}>
                <AgenticWorkspacePage />
              </React.Suspense>
            ) : <Navigate to="/home" />
          }
        >
          <Route path=":workspaceId" element={
            <React.Suspense fallback={<div className="flex items-center justify-center py-8 text-gray-500">Loading...</div>}>
              <WorkspaceDetail />
            </React.Suspense>
          } />
          <Route path=":workspaceId/executions/:executionId" element={
            <React.Suspense fallback={<div className="flex items-center justify-center py-8 text-gray-500">Loading...</div>}>
              <ExecutionDetailPage />
            </React.Suspense>
          } />
          <Route path=":workspaceId/tasks/:taskId" element={
            <React.Suspense fallback={<div className="flex items-center justify-center py-8 text-gray-500">Loading...</div>}>
              <TaskDetailPage />
            </React.Suspense>
          } />
        </Route>

      </Route>

      {/* Fallback for unknown routes */}
      <Route path="*" element={<Navigate to="/home" replace />} />
    </Routes>
  );
};

export default App;
