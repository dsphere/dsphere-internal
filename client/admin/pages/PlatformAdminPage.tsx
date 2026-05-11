import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { platformAdminService } from '../services/platformAdminService';
import { AdminClientError } from '../services/adminClient';
import { authService, opUserService } from '../services/authService';
import type { OpUser, OpPlatformUser } from '../services/authService';
import { useLanguage } from '../i18n/useLanguage';
import PlatformOssBucketsPanel from '../components/PlatformOssBucketsPanel';
import PlatformAlipaySettingsPanel from '../components/PlatformAlipaySettingsPanel';
import PlatformNotificationMailSettingsPanel from '../components/PlatformNotificationMailSettingsPanel';
import PlatformSystemSettingsPanel from '../components/PlatformSystemSettingsPanel';
import PlatformAiModelsPanel from '../components/PlatformAiModelsPanel';
import ActionOtpModal from '../components/ActionOtpModal';
import { adminTenantPath, parseAdminTenantPath } from '../opAdminPaths';
import { useOpAdminPageAuditBeacon } from '../useOpAdminPageAuditBeacon';
import {
  PAGE_SIZE,
  normalizePlanTrialPeriodDaysForMenuPolicy,
  normalizeTenantListItem,
  normalizeTenantDetail
} from './platform-admin/model';
import { buildAdminNavItems } from './platform-admin/adminNavConfig';
import AdminLayout from './platform-admin/AdminLayout';
import OverviewPanel from './platform-admin/sections/OverviewPanel';
import TenantsDirectoryPanel from './platform-admin/sections/TenantsDirectoryPanel';
import TenantMpaPanel from './platform-admin/sections/TenantMpaPanel';
import PlansPanel from './platform-admin/sections/PlansPanel';
import InvoiceRequestsPanel from './platform-admin/sections/InvoiceRequestsPanel';
import AuditLogPanel from './platform-admin/sections/AuditLogPanel';
import AdminUsersPanel from './platform-admin/sections/AdminUsersPanel';
import WalletConsumptionPanel from './platform-admin/sections/WalletConsumptionPanel';
import type {
  AdminTab,
  InvoiceRequestItem,
  ImpersonationIssueResult,
  PlanDisplayFeature,
  PlanCreatePayload,
  PlatformAdminAuditLogRow,
  PlatformTenantWalletBalanceRow,
  TenantCreatePayload,
  TenantDeletePayload,
  TenantDetail,
  TenantListItem,
  TenantMember,
  TenantPlan,
  ClientNavCatalogItem
} from '../types';

export interface PlatformAdminPageProps {
  currentUser: OpUser;
  onLogout: () => void;
  activeTab: AdminTab;
  /** When set, this entry only renders a single-tenant view (from `/admin/tenant/...` MPA) */
  tenantPage?: { tenantId: string; initialTab: 'details' | 'members' } | null;
  className?: string;
}

export default function PlatformAdminPage({ currentUser, onLogout, activeTab, tenantPage = null, className }: PlatformAdminPageProps) {
  const { t } = useLanguage();
  const [error, setError] = useState<string | null>(null);
  const [actionOtpOpen, setActionOtpOpen] = useState(false);
  const [actionOtpRequest, setActionOtpRequest] = useState<
    | { action: 'delete'; targetType: 'tenant' | 'op_user'; targetId: string; title: string }
    | null
  >(null);
  const [otpSubmitting, setOtpSubmitting] = useState(false);
  const [pendingOpUserIdToDelete, setPendingOpUserIdToDelete] = useState<number | null>(null);
  const [pendingTenantDelete, setPendingTenantDelete] = useState<'safe' | TenantDeletePayload | null>(null);
  const [auditRows, setAuditRows] = useState<PlatformAdminAuditLogRow[]>([]);
  const [auditTotal, setAuditTotal] = useState(0);
  const [auditPageNum, setAuditPageNum] = useState(1);
  const [auditLoading, setAuditLoading] = useState(false);

  useOpAdminPageAuditBeacon({ activeTab, tenantPage });

  const [stats, setStats] = useState<{
    total_tenants: number;
    active_tenants: number;
    trial_tenants: number;
    total_users: number;
  } | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);

  const [tenants, setTenants] = useState<TenantListItem[]>([]);
  const [tenantsTotal, setTenantsTotal] = useState(0);
  const [tenantsPage, setTenantsPage] = useState(1);
  const [tenantsLoading, setTenantsLoading] = useState(false);
  const [tenantSearchInput, setTenantSearchInput] = useState('');
  const [tenantSearch, setTenantSearch] = useState('');
  const [walletRows, setWalletRows] = useState<PlatformTenantWalletBalanceRow[]>([]);
  const [walletTotal, setWalletTotal] = useState(0);
  const [walletPage, setWalletPage] = useState(1);
  const [walletLoading, setWalletLoading] = useState(false);
  const [walletSearchInput, setWalletSearchInput] = useState('');
  const [walletSearch, setWalletSearch] = useState('');

  const [selectedTenantId, setSelectedTenantId] = useState<string | null>(null);
  const [tenantDetail, setTenantDetail] = useState<TenantDetail | null>(null);
  const [tenantDetailLoading, setTenantDetailLoading] = useState(false);
  const [tenantSaving, setTenantSaving] = useState(false);
  const [tenantFormName, setTenantFormName] = useState('');
  const [tenantFormStatus, setTenantFormStatus] = useState('active');
  const [tenantFormPlanId, setTenantFormPlanId] = useState<string>('');
  const [tenantFormSeatCount, setTenantFormSeatCount] = useState('');
  const [tenantImpersonation, setTenantImpersonation] = useState<ImpersonationIssueResult | null>(null);
  const [tenantDrawerTab, setTenantDrawerTab] = useState<'details' | 'members'>('details');
  const [tenantMembers, setTenantMembers] = useState<TenantMember[]>([]);
  const [tenantMembersLoading, setTenantMembersLoading] = useState(false);
  const [tenantCreateSaving, setTenantCreateSaving] = useState(false);
  const [tenantDeleteSaving, setTenantDeleteSaving] = useState(false);
  const [forceDeleteArmed, setForceDeleteArmed] = useState(false);
  const [forceDeleteInput, setForceDeleteInput] = useState('');
  const [isCreateTenantDrawerOpen, setIsCreateTenantDrawerOpen] = useState(false);
  const [isTenantDetailDrawerOpen, setIsTenantDetailDrawerOpen] = useState(false);
  const [isPlanDrawerOpen, setIsPlanDrawerOpen] = useState(false);
  const [isAddUserDrawerOpen, setIsAddUserDrawerOpen] = useState(false);
  const [tenantCreateForm, setTenantCreateForm] = useState<TenantCreatePayload>({
    name: '',
    slug: '',
    status: 'trial',
    adminEmail: '',
    adminName: '',
    password: ''
  });

  const [plans, setPlans] = useState<TenantPlan[]>([]);
  const [plansLoading, setPlansLoading] = useState(false);
  const [planSaving, setPlanSaving] = useState(false);
  const [editingPlanId, setEditingPlanId] = useState<number | null>(null);
  const [planDrawerTab, setPlanDrawerTab] = useState<'details' | 'features' | 'product-menu'>('details');
  const [planNavCatalog, setPlanNavCatalog] = useState<ClientNavCatalogItem[]>([]);
  const [planMenuRestricted, setPlanMenuRestricted] = useState(false);
  const [planNavBaseChecks, setPlanNavBaseChecks] = useState<Record<string, boolean>>({});
  const [planNavTrialChecks, setPlanNavTrialChecks] = useState<Record<string, boolean>>({});
  const [planMenuTrialDays, setPlanMenuTrialDays] = useState<number | ''>('');
  const [planMenuTrialDesc, setPlanMenuTrialDesc] = useState('');
  const [planFeatureDraft, setPlanFeatureDraft] = useState<PlanDisplayFeature[]>([
    { feature_key: `display_feature__seat_billing_${Date.now()}`, label: 'Flexible Seat Billing', enabled: true },
    { feature_key: `display_feature__billing_cycle_${Date.now()}`, label: 'Monthly / Yearly Billing Cycle', enabled: true },
    { feature_key: `display_feature__invoice_support_${Date.now()}`, label: 'Invoice Request Support', enabled: true },
  ]);
  const [planDraft, setPlanDraft] = useState<PlanCreatePayload>({
    name: '',
    price_monthly: 0,
    price_yearly: 0,
    max_members: null,
    unit_price_monthly: 0,
    unit_price_yearly: 0,
    storage_unit_price_monthly: 0,
    storage_unit_price_yearly: 0,
    yearly_discount_rate: 0,
    description: '',
    is_public: true,
    included_storage_gb: 0
  });

  useEffect(() => {
    if (!isPlanDrawerOpen || planDrawerTab !== 'product-menu' || planNavCatalog.length) return;
    void (async () => {
      try {
        const r = await platformAdminService.getClientNavCatalog();
        setPlanNavCatalog(r.keys || []);
      } catch (e: any) {
        setError(e?.message || 'Failed to load product nav catalog');
      }
    })();
  }, [isPlanDrawerOpen, planDrawerTab, planNavCatalog.length]);

  useEffect(() => {
    if (!planMenuRestricted || planNavCatalog.length === 0) return;
    setPlanNavBaseChecks((prev) => {
      const next = { ...prev };
      for (const { key } of planNavCatalog) {
        if (next[key] === undefined) next[key] = false;
      }
      return next;
    });
    setPlanNavTrialChecks((prev) => {
      const next = { ...prev };
      for (const { key } of planNavCatalog) {
        if (next[key] === undefined) next[key] = false;
      }
      return next;
    });
  }, [planMenuRestricted, planNavCatalog]);

  // ── Invoice Requests state ───────────────────────────────────────────────
  const [invoiceRequests, setInvoiceRequests] = useState<InvoiceRequestItem[]>([]);
  const [invoiceRequestsLoading, setInvoiceRequestsLoading] = useState(false);
  const [invoiceActionLoadingId, setInvoiceActionLoadingId] = useState<number | null>(null);
  const [invoiceRejectReasons, setInvoiceRejectReasons] = useState<Record<number, string>>({});
  const [isInvoiceDrawerOpen, setIsInvoiceDrawerOpen] = useState(false);
  const [selectedInvoiceRequestId, setSelectedInvoiceRequestId] = useState<number | null>(null);

  // ── Admin Users state ────────────────────────────────────────────────────
  const [opUsers, setOpUsers] = useState<OpPlatformUser[]>([]);
  const [opUsersLoading, setOpUsersLoading] = useState(false);
  const [opUserForm, setOpUserForm] = useState({ email: '', displayName: '', isAdmin: false });
  const [opUserSaving, setOpUserSaving] = useState(false);

  const loadOpUsers = useCallback(async () => {
    setOpUsersLoading(true);
    try {
      setOpUsers(await opUserService.list());
    } catch (e: any) {
      setError(e?.message || 'Failed to load admin users');
    } finally {
      setOpUsersLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'admin-users') void loadOpUsers();
  }, [activeTab, loadOpUsers]);

  useEffect(() => {
    if (activeTab !== 'audit') return;
    setAuditLoading(true);
    setError(null);
    void (async () => {
      try {
        const d = await platformAdminService.getAuditLogs({ page: auditPageNum, pageSize: 20 });
        setAuditRows(d.rows);
        setAuditTotal(d.total);
      } catch (e: any) {
        setError(e?.message || 'Failed to load audit log');
      } finally {
        setAuditLoading(false);
      }
    })();
  }, [activeTab, auditPageNum]);

  async function handleCreateOpUser(e: React.FormEvent) {
    e.preventDefault();
    const email = opUserForm.email.trim();
    if (!email) { setError('Email is required'); return; }
    setOpUserSaving(true);
    setError(null);
    try {
      await opUserService.create({
        email,
        displayName: opUserForm.displayName.trim() || undefined,
        isAdmin: opUserForm.isAdmin,
      });
      setOpUserForm({ email: '', displayName: '', isAdmin: false });
      setIsAddUserDrawerOpen(false);
      await loadOpUsers();
    } catch (e: any) {
      setError(e?.message || 'Failed to create user');
    } finally {
      setOpUserSaving(false);
    }
  }

  async function handleToggleOpUserStatus(u: OpPlatformUser) {
    setError(null);
    try {
      await opUserService.update(u.id, { status: u.status === 'active' ? 'inactive' : 'active' });
      await loadOpUsers();
    } catch (e: any) {
      setError(e?.message || 'Failed to update user');
    }
  }

  async function handleToggleOpUserAdmin(u: OpPlatformUser) {
    setError(null);
    try {
      await opUserService.update(u.id, { isAdmin: !u.isAdmin });
      await loadOpUsers();
    } catch (e: any) {
      setError(e?.message || 'Failed to update user');
    }
  }

  function openDeleteOpUserOtp(u: OpPlatformUser) {
    setError(null);
    setActionOtpRequest({
      action: 'delete',
      targetType: 'op_user',
      targetId: String(u.id),
      title: 'Delete operation user'
    });
    setPendingOpUserIdToDelete(u.id);
    setActionOtpOpen(true);
  }

  // ─────────────────────────────────────────────────────────────────────────

  const navBase = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');
  const nav = useMemo(() => buildAdminNavItems(navBase, t), [navBase, t]);

  const loadStats = useCallback(async () => {
    setStatsLoading(true);
    setError(null);
    try {
      const data = await platformAdminService.getStats();
      setStats(data);
    } catch (e: any) {
      setError(e?.message || 'Failed to load platform stats');
    } finally {
      setStatsLoading(false);
    }
  }, []);

  const loadTenants = useCallback(
    async (page = 1, search = tenantSearch) => {
      setTenantsLoading(true);
      setError(null);
      try {
        const data = await platformAdminService.getTenants({
          page,
          pageSize: PAGE_SIZE,
          search
        });
        setTenants(((data.rows || []) as unknown[]).map((row) => normalizeTenantListItem((row || {}) as Record<string, unknown>)));
        setTenantsTotal(data.total);
        setTenantsPage(data.page);
      } catch (e: any) {
        setError(e?.message || 'Failed to load tenants');
      } finally {
        setTenantsLoading(false);
      }
    },
    [tenantSearch]
  );

  const loadWalletBalances = useCallback(
    async (page = 1, search = walletSearch) => {
      setWalletLoading(true);
      setError(null);
      try {
        const data = await platformAdminService.getWalletBalances({
          page,
          pageSize: PAGE_SIZE,
          search
        });
        setWalletRows(data.rows || []);
        setWalletTotal(data.total);
        setWalletPage(data.page);
      } catch (e: any) {
        setError(e?.message || 'Failed to load wallet balances');
      } finally {
        setWalletLoading(false);
      }
    },
    [walletSearch]
  );

  const loadTenantDetail = useCallback(async (tenantId: string) => {
    setTenantDetailLoading(true);
    setError(null);
    try {
      const raw = await platformAdminService.getTenant(tenantId);
      const data = normalizeTenantDetail(raw as unknown as Record<string, unknown>);
      setTenantDetail(data);
      setTenantFormName(data.name || '');
      setTenantFormStatus(data.status || 'active');
      setTenantFormPlanId(data.plan_id != null ? String(data.plan_id) : '');
      setTenantFormSeatCount(() => {
        if (data.seat_count != null && data.seat_count >= 1) return String(data.seat_count);
        if (data.sub_status && String(data.sub_status).toLowerCase() !== 'cancelled') return '1';
        return '';
      });
      setTenantImpersonation(null);
    } catch (e: any) {
      setError(e?.message || 'Failed to load tenant details');
    } finally {
      setTenantDetailLoading(false);
    }
  }, []);

  const loadTenantMembers = useCallback(async (tenantId: string) => {
    setTenantMembersLoading(true);
    setError(null);
    try {
      const data = await platformAdminService.getTenantMembers(tenantId);
      setTenantMembers(Array.isArray(data) ? data : []);
    } catch (e: any) {
      setError(e?.message || 'Failed to load tenant members');
    } finally {
      setTenantMembersLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!tenantPage) return;
    const onPop = () => {
      const p = parseAdminTenantPath(window.location.pathname);
      if (p && p.tenantId === tenantPage.tenantId) {
        setTenantDrawerTab(p.tab);
        if (p.tab === 'members') void loadTenantMembers(tenantPage.tenantId);
        void platformAdminService
          .postAuditActivity({ pageKey: 'tenant', tenantId: tenantPage.tenantId, tab: p.tab })
          .catch(() => {});
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [tenantPage, loadTenantMembers]);

  const loadPlans = useCallback(async () => {
    setPlansLoading(true);
    setError(null);
    try {
      const data = await platformAdminService.getPlans();
      setPlans(data);
    } catch (e: any) {
      setError(e?.message || 'Failed to load plans');
    } finally {
      setPlansLoading(false);
    }
  }, []);

  const loadInvoiceRequests = useCallback(async () => {
    setInvoiceRequestsLoading(true);
    setError(null);
    try {
      const data = await platformAdminService.getInvoiceRequests();
      setInvoiceRequests(Array.isArray(data) ? data : []);
    } catch (e: any) {
      setError(e?.message || 'Failed to load invoice requests');
    } finally {
      setInvoiceRequestsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  useEffect(() => {
    if (activeTab === 'tenants') {
      void loadTenants(1, tenantSearch);
      if (plans.length === 0) {
        void loadPlans();
      }
    }
    if (activeTab === 'wallet-consumption') {
      void loadWalletBalances(1, walletSearch);
    }
    if (activeTab === 'plans') {
      void loadPlans();
    }
    if (activeTab === 'invoice-requests') {
      void loadInvoiceRequests();
    }
  }, [activeTab, tenantSearch, walletSearch, loadPlans, loadTenants, loadWalletBalances, loadInvoiceRequests, plans.length]);

  useEffect(() => {
    if (activeTab !== 'tenants' || !tenantPage) return;
    setSelectedTenantId(tenantPage.tenantId);
    setIsTenantDetailDrawerOpen(true);
    setTenantDrawerTab(tenantPage.initialTab);
    void loadTenantDetail(tenantPage.tenantId);
    void loadPlans();
    if (tenantPage.initialTab === 'members') {
      void loadTenantMembers(tenantPage.tenantId);
    }
  }, [activeTab, tenantPage, loadTenantDetail, loadPlans, loadTenantMembers]);

  useEffect(() => {
    if (activeTab !== 'tenants' || tenantDrawerTab !== 'members') return;
    const tid = tenantPage?.tenantId || (isTenantDetailDrawerOpen ? selectedTenantId : null);
    if (tid) void loadTenantMembers(tid);
  }, [activeTab, isTenantDetailDrawerOpen, tenantDrawerTab, selectedTenantId, tenantPage, loadTenantMembers]);

  useEffect(() => {
    if (tenantPage) return;
    setForceDeleteArmed(false);
    setForceDeleteInput('');
    setTenantDrawerTab('details');
    setTenantMembers([]);
  }, [selectedTenantId, tenantPage]);

  const totalPages = useMemo(
    () => Math.max(1, Math.ceil(tenantsTotal / PAGE_SIZE)),
    [tenantsTotal]
  );
  const walletTotalPages = useMemo(
    () => Math.max(1, Math.ceil(walletTotal / PAGE_SIZE)),
    [walletTotal]
  );

  const tenantCanEditPurchasedSeats = Boolean(
    tenantDetail?.sub_status && String(tenantDetail.sub_status).toLowerCase() !== 'cancelled'
  );
  const tenantInitialSeatCountNorm =
    tenantDetail?.seat_count != null && tenantDetail.seat_count >= 1
      ? Number(tenantDetail.seat_count)
      : tenantCanEditPurchasedSeats
        ? 1
        : null;
  const tenantDraftSeatCount = (() => {
    const n = parseInt(String(tenantFormSeatCount || '').replace(/\D/g, ''), 10);
    return Number.isFinite(n) ? n : NaN;
  })();
  const tenantSeatCountDirty =
    !!tenantDetail &&
    tenantCanEditPurchasedSeats &&
    tenantInitialSeatCountNorm != null &&
    tenantDraftSeatCount >= 1 &&
    tenantDraftSeatCount !== tenantInitialSeatCountNorm;

  const canSaveTenant =
    !!tenantDetail &&
    (tenantFormName.trim() !== (tenantDetail.name || '').trim() ||
      tenantFormStatus !== (tenantDetail.status || '') ||
      String(tenantFormPlanId || '') !== String(tenantDetail.plan_id ?? '') ||
      tenantSeatCountDirty);
  const requiredForceDeleteText = tenantDetail ? `DELETE ${tenantDetail.slug}` : '';
  const canForceDelete =
    !!tenantDetail &&
    forceDeleteArmed &&
    forceDeleteInput.trim() === requiredForceDeleteText &&
    !tenantDeleteSaving;
  const selectedInvoiceRequest = useMemo(
    () => invoiceRequests.find((item) => item.id === selectedInvoiceRequestId) || null,
    [invoiceRequests, selectedInvoiceRequestId]
  );
  const isInvoiceTerminalStatus = useCallback((status: string | null | undefined) => {
    const normalized = String(status || '').toLowerCase();
    return normalized === 'approved' || normalized === 'rejected' || normalized === 'void' || normalized === 'issued';
  }, []);

  async function onSaveTenant() {
    if (!tenantDetail || !canSaveTenant) return;
    setTenantSaving(true);
    setError(null);
    try {
      await platformAdminService.updateTenant(tenantDetail.id, {
        name: tenantFormName.trim(),
        status: tenantFormStatus,
        planId: tenantFormPlanId ? Number(tenantFormPlanId) : undefined,
        ...(tenantSeatCountDirty ? { seatCount: tenantDraftSeatCount } : {})
      });
      await Promise.all([loadTenantDetail(tenantDetail.id), loadTenants(tenantsPage, tenantSearch)]);
    } catch (e: any) {
      setError(e?.message || 'Failed to update tenant');
    } finally {
      setTenantSaving(false);
    }
  }

  async function onIssueImpersonation() {
    if (!tenantDetail) return;
    setError(null);
    try {
      const issued = await platformAdminService.impersonateTenant(tenantDetail.id);
      setTenantImpersonation(issued);
    } catch (e: any) {
      setError(e?.message || 'Failed to issue impersonation token');
    }
  }

  function onTenantSubTab(t: 'details' | 'members') {
    if (!tenantDetail) return;
    setTenantDrawerTab(t);
    if (tenantPage) {
      const next = new URL(
        `${navBase}admin/tenant/${encodeURIComponent(tenantDetail.id)}/${t}`,
        window.location.origin
      );
      window.history.pushState({ tab: t }, '', next.pathname + next.search);
      void platformAdminService
        .postAuditActivity({ pageKey: 'tenant', tenantId: tenantDetail.id, tab: t })
        .catch(() => {});
    }
    if (t === 'members') void loadTenantMembers(tenantDetail.id);
  }

  async function onCreateTenant() {
    const name = String(tenantCreateForm.name || '').trim();
    if (!name) {
      setError('Tenant name is required');
      return;
    }
    setTenantCreateSaving(true);
    setError(null);
    try {
      const created = await platformAdminService.createTenant({
        name,
        slug: String(tenantCreateForm.slug || '').trim() || undefined,
        status: String(tenantCreateForm.status || 'trial').trim() || 'trial',
        adminEmail: String(tenantCreateForm.adminEmail || '').trim() || undefined,
        adminName: String(tenantCreateForm.adminName || '').trim() || undefined,
        password: String(tenantCreateForm.password || '').trim() || undefined
      });
      setTenantCreateForm({
        name: '',
        slug: '',
        status: 'trial',
        adminEmail: '',
        adminName: '',
        password: ''
      });
      const createdTenantId = created?.tenant?.id;
      await loadTenants(1, tenantSearch);
      setIsCreateTenantDrawerOpen(false);
      if (createdTenantId) {
        window.location.assign(
          new URL(`${navBase}admin/tenant/${encodeURIComponent(createdTenantId)}/details`, window.location.origin).toString()
        );
        return;
      }
      await loadStats();
    } catch (e: any) {
      setError(e?.message || 'Failed to create tenant');
    } finally {
      setTenantCreateSaving(false);
    }
  }

  function openSafeTenantDeleteOtp() {
    if (!tenantDetail) return;
    setError(null);
    setPendingTenantDelete('safe');
    setActionOtpRequest({
      action: 'delete',
      targetType: 'tenant',
      targetId: tenantDetail.id,
      title: 'Delete tenant (safe)'
    });
    setActionOtpOpen(true);
  }

  function openForceTenantDeleteOtp() {
    if (!tenantDetail) return;
    if (!canForceDelete) {
      setError('Type the exact confirmation text before executing force delete.');
      return;
    }
    setError(null);
    setPendingTenantDelete({ force: true, confirmationText: forceDeleteInput.trim() });
    setActionOtpRequest({
      action: 'delete',
      targetType: 'tenant',
      targetId: tenantDetail.id,
      title: 'Force delete tenant'
    });
    setActionOtpOpen(true);
  }

  async function performTenantDeleteAfterOtp(
    code: string,
    mode: 'safe' | TenantDeletePayload
  ) {
    if (!tenantDetail) return;
    setTenantDeleteSaving(true);
    setError(null);
    const payload: TenantDeletePayload | undefined =
      mode === 'safe' ? undefined : mode;
    try {
      await platformAdminService.deleteTenant(tenantDetail.id, payload, code);
      setTenantDetail(null);
      setSelectedTenantId(null);
      setForceDeleteArmed(false);
      setForceDeleteInput('');
      setActionOtpOpen(false);
      setPendingTenantDelete(null);
      setActionOtpRequest(null);
      if (tenantPage) {
        window.location.assign(new URL(`${navBase}admin/tenants`, window.location.origin).toString());
        return;
      }
      await loadTenants(1, tenantSearch);
      await loadStats();
    } catch (e: any) {
      if (e instanceof AdminClientError && e.status === 409) {
        setForceDeleteArmed(true);
        if (payload?.force) {
          setError(e.message || 'Force delete is blocked by related records. Check dependencies and retry.');
        } else {
          setError('Safe delete is blocked because this tenant still has related data. Use Force Delete with explicit confirmation below.');
        }
        return;
      }
      if (e instanceof AdminClientError && e.status === 400 && e.code === 'force_delete_confirmation_required') {
        setForceDeleteArmed(true);
        const required = String(e?.payload?.requiredConfirmationText || '').trim();
        setError(
          required
            ? `Confirmation text mismatch. Please type exactly: ${required}`
            : (e.message || 'Confirmation text mismatch.')
        );
        return;
      }
      setError(e?.message || 'Failed to delete tenant');
    } finally {
      setTenantDeleteSaving(false);
    }
  }

  async function onCopyImpersonationToken() {
    if (!tenantImpersonation?.token) return;
    try {
      await navigator.clipboard.writeText(tenantImpersonation.token);
    } catch {
      setError('Unable to copy token to clipboard');
    }
  }

  function resetPlanDraft() {
    setEditingPlanId(null);
    setPlanDrawerTab('details');
    setPlanDraft({
      name: '',
      price_monthly: 0,
      price_yearly: 0,
      max_members: null,
      unit_price_monthly: 0,
      unit_price_yearly: 0,
      storage_unit_price_monthly: 0,
      storage_unit_price_yearly: 0,
      yearly_discount_rate: 0,
      description: '',
      is_public: true,
      included_storage_gb: 0
    });
    setPlanFeatureDraft([
      { feature_key: `display_feature__seat_billing_${Date.now()}`, label: 'Flexible Seat Billing', enabled: true },
      { feature_key: `display_feature__billing_cycle_${Date.now()}`, label: 'Monthly / Yearly Billing Cycle', enabled: true },
      { feature_key: `display_feature__invoice_support_${Date.now()}`, label: 'Invoice Request Support', enabled: true },
    ]);
    setPlanMenuRestricted(false);
    setPlanNavBaseChecks({});
    setPlanNavTrialChecks({});
    setPlanMenuTrialDays('');
    setPlanMenuTrialDesc('');
  }

  async function onSavePlan() {
    const payload = {
      ...planDraft,
      name: String(planDraft.name || '').trim()
    };
    if (!payload.name) {
      setError('Plan name is required');
      return;
    }
    setError(null);
    setPlanSaving(true);
    try {
      let planId: number;
      if (editingPlanId) {
        await platformAdminService.updatePlan(editingPlanId, payload);
        planId = editingPlanId;
      } else {
        const created = await platformAdminService.createPlan(payload);
        const newId = Number(created?.id || 0) || null;
        if (!newId) {
          setError('Create plan failed — no id returned');
          return;
        }
        planId = newId;
      }
      await platformAdminService.updatePlanFeatures(
        planId,
        {
          displayFeatures: planFeatureDraft
            .map((f) => ({
              feature_key: String(f.feature_key || '').trim(),
              label: String(f.label || '').trim(),
              enabled: f.enabled !== false
            }))
            .filter((f) => f.label.length > 0)
        }
      );
      const includedNavKeys = planNavCatalog.map((c) => c.key).filter((key) => planNavBaseChecks[key]);
      const trialNavKeys = planNavCatalog.map((c) => c.key).filter((key) => planNavTrialChecks[key]);
      const trialPeriodDays = normalizePlanTrialPeriodDaysForMenuPolicy(planMenuTrialDays);
      await platformAdminService.updatePlanMenuPolicy(
        planId,
        {
          restricted: Boolean(planMenuRestricted),
          includedNavKeys,
          trialNavKeys,
          trialPeriodDays,
          trialFeaturesDescription: planMenuTrialDesc.trim() ? planMenuTrialDesc.trim() : null
        }
      );
      setIsPlanDrawerOpen(false);
      resetPlanDraft();
      try {
        await loadPlans();
      } catch (reloadErr: any) {
        setError(reloadErr?.message || 'Plan saved, but failed to refresh the plan list. Use Refresh to retry.');
      }
    } catch (e: any) {
      setError(e?.message || 'Failed to save plan');
    } finally {
      setPlanSaving(false);
    }
  }

  async function handleActionOtpConfirm(code: string) {
    const req = actionOtpRequest;
    if (!req) return;
    setOtpSubmitting(true);
    setError(null);
    try {
      if (req.action === 'delete' && req.targetType === 'op_user' && pendingOpUserIdToDelete) {
        await opUserService.remove(pendingOpUserIdToDelete, code);
        setActionOtpOpen(false);
        setActionOtpRequest(null);
        setPendingOpUserIdToDelete(null);
        await loadOpUsers();
        return;
      }
      if (req.action === 'delete' && req.targetType === 'tenant' && tenantDetail && pendingTenantDelete) {
        if (pendingTenantDelete === 'safe') {
          await performTenantDeleteAfterOtp(code, 'safe');
        } else {
          await performTenantDeleteAfterOtp(code, pendingTenantDelete);
        }
        return;
      }
    } catch (e: any) {
      setError(e?.message || 'Action failed');
    } finally {
      setOtpSubmitting(false);
    }
  }

  async function beginEditPlan(plan: TenantPlan) {
    setEditingPlanId(Number(plan.id));
    setPlanDrawerTab('details');
    setPlanDraft({
      name: plan.name,
      price_monthly: plan.price_monthly,
      price_yearly: plan.price_yearly,
      max_members: plan.max_members,
      unit_price_monthly: plan.unit_price_monthly ?? 0,
      unit_price_yearly: plan.unit_price_yearly ?? 0,
      storage_unit_price_monthly: plan.storage_unit_price_monthly ?? 0,
      storage_unit_price_yearly: plan.storage_unit_price_yearly ?? 0,
      yearly_discount_rate: plan.yearly_discount_rate ?? 0,
      description: plan.description || '',
      is_public: !!plan.is_public,
      included_storage_gb: plan.included_storage_gb ?? 0
    });
    setPlanFeatureDraft(
      Array.isArray(plan.display_features)
        ? plan.display_features.map((f, idx) => ({
          feature_key: String(f.feature_key || `display_feature__${plan.id}_${idx}`),
          label: String(f.label || '').trim(),
          enabled: f.enabled !== false
        }))
        : []
    );
    let cat = planNavCatalog;
    if (!cat.length) {
      try {
        const r = await platformAdminService.getClientNavCatalog();
        cat = r.keys || [];
        setPlanNavCatalog(cat);
      } catch (e: any) {
        setError(e?.message || 'Failed to load product nav catalog');
      }
    }
    const restricted = !!plan.nav_menu_policy?.planNavRestricted;
    setPlanMenuRestricted(restricted);
    const base: Record<string, boolean> = {};
    const trial: Record<string, boolean> = {};
    for (const { key } of cat) {
      base[key] = restricted && (plan.nav_menu_policy?.includedNavKeysEnabled?.includes(key) ?? false);
      trial[key] = restricted && (plan.nav_menu_policy?.trialNavKeysEnabled?.includes(key) ?? false);
    }
    setPlanNavBaseChecks(base);
    setPlanNavTrialChecks(trial);
    setPlanMenuTrialDays(plan.trial_period_days != null ? Number(plan.trial_period_days) : '');
    setPlanMenuTrialDesc(plan.trial_features_description || '');
    setIsPlanDrawerOpen(true);
  }

  function closePlanDrawer() {
    setIsPlanDrawerOpen(false);
    resetPlanDraft();
  }

  function addPlanFeatureRow() {
    setPlanFeatureDraft((prev) => [
      ...prev,
      {
        feature_key: `display_feature__custom_${Date.now()}_${prev.length}`,
        label: '',
        enabled: true
      }
    ]);
  }

  function removePlanFeatureRow(index: number) {
    setPlanFeatureDraft((prev) => prev.filter((_, idx) => idx !== index));
  }

  async function handleLogout() {
    try { await authService.logout(); } catch { /* ignore */ }
    onLogout();
  }

  async function onInvoiceStatusChange(
    requestId: number,
    status: 'approved' | 'issued' | 'rejected' | 'void'
  ) {
    const target = invoiceRequests.find((item) => item.id === requestId) || null;
    if (!target) return;
    if (isInvoiceTerminalStatus(target.status)) return;
    setInvoiceActionLoadingId(requestId);
    setError(null);
    try {
      await platformAdminService.updateInvoiceRequestStatus(requestId, {
        status,
        rejectedReason: status === 'rejected' ? String(invoiceRejectReasons[requestId] || '').trim() || undefined : undefined,
        handledBy: String(currentUser?.id || '')
      });
      await loadInvoiceRequests();
    } catch (e: any) {
      setError(e?.message || 'Failed to update invoice status');
    } finally {
      setInvoiceActionLoadingId(null);
    }
  }

  async function onInvoiceFileUpload(requestId: number, file: File | null) {
    if (!file) return;
    const target = invoiceRequests.find((item) => item.id === requestId) || null;
    if (!target) return;
    if (isInvoiceTerminalStatus(target.status)) return;
    setInvoiceActionLoadingId(requestId);
    setError(null);
    try {
      await platformAdminService.uploadInvoiceFile(requestId, file);
      await loadInvoiceRequests();
    } catch (e: any) {
      setError(e?.message || 'Failed to upload invoice file');
    } finally {
      setInvoiceActionLoadingId(null);
    }
  }

  function openInvoiceRequestDrawer(requestId: number) {
    setSelectedInvoiceRequestId(requestId);
    setIsInvoiceDrawerOpen(true);
    setError(null);
  }

  function onOpenTenantFromDirectory(t: TenantListItem) {
    setError(null);
    setSelectedTenantId(t.id);
    setIsTenantDetailDrawerOpen(true);
    setTenantDrawerTab('details');
    setTenantImpersonation(null);
    void loadTenantDetail(t.id);
    if (plans.length === 0) void loadPlans();
  }

  function closeTenantDirectoryDrawer() {
    setIsTenantDetailDrawerOpen(false);
    setSelectedTenantId(null);
    setTenantDetail(null);
    setTenantImpersonation(null);
    setForceDeleteArmed(false);
    setForceDeleteInput('');
  }

  return (
    <div className={className}>
      <AdminLayout
        currentUser={currentUser}
        onLogout={handleLogout}
        nav={nav}
        activeTab={activeTab}
        error={error}
      >
        {activeTab === 'overview' && (
          <OverviewPanel statsLoading={statsLoading} stats={stats} />
        )}

        {activeTab === 'tenants' && !tenantPage && (
          <TenantsDirectoryPanel
            tenantSearchInput={tenantSearchInput}
            setTenantSearchInput={setTenantSearchInput}
            tenantSearch={tenantSearch}
            setTenantSearch={setTenantSearch}
            setIsCreateTenantDrawerOpen={setIsCreateTenantDrawerOpen}
            loadTenants={loadTenants}
            tenantsLoading={tenantsLoading}
            tenants={tenants}
            tenantsPage={tenantsPage}
            totalPages={totalPages}
            isCreateTenantDrawerOpen={isCreateTenantDrawerOpen}
            onCreateTenant={onCreateTenant}
            tenantCreateSaving={tenantCreateSaving}
            tenantCreateForm={tenantCreateForm}
            setTenantCreateForm={setTenantCreateForm}
            onOpenTenantFromDirectory={onOpenTenantFromDirectory}
          />
        )}

        {activeTab === 'tenants' && (tenantPage || (isTenantDetailDrawerOpen && selectedTenantId)) && (
          <TenantMpaPanel
            mpaMode={!!tenantPage}
            isDrawerOpen={tenantPage ? true : isTenantDetailDrawerOpen}
            onCloseDrawer={
              tenantPage
                ? () => { window.location.assign(new URL(`${navBase}admin/tenants`, window.location.origin).toString()); }
                : closeTenantDirectoryDrawer
            }
            navBase={navBase}
            tenantDetail={tenantDetail}
            tenantDetailLoading={tenantDetailLoading}
            tenantDrawerTab={tenantDrawerTab}
            onTenantSubTab={onTenantSubTab}
            tenantFormName={tenantFormName}
            setTenantFormName={setTenantFormName}
            tenantFormStatus={tenantFormStatus}
            setTenantFormStatus={setTenantFormStatus}
            tenantFormPlanId={tenantFormPlanId}
            setTenantFormPlanId={setTenantFormPlanId}
            tenantFormSeatCount={tenantFormSeatCount}
            setTenantFormSeatCount={setTenantFormSeatCount}
            tenantCanEditPurchasedSeats={tenantCanEditPurchasedSeats}
            canSaveTenant={canSaveTenant}
            tenantSaving={tenantSaving}
            onSaveTenant={onSaveTenant}
            onIssueImpersonation={onIssueImpersonation}
            onCopyImpersonationToken={onCopyImpersonationToken}
            openSafeTenantDeleteOtp={openSafeTenantDeleteOtp}
            forceDeleteArmed={forceDeleteArmed}
            setForceDeleteArmed={setForceDeleteArmed}
            requiredForceDeleteText={requiredForceDeleteText}
            forceDeleteInput={forceDeleteInput}
            setForceDeleteInput={setForceDeleteInput}
            canForceDelete={canForceDelete}
            openForceTenantDeleteOtp={openForceTenantDeleteOtp}
            tenantDeleteSaving={tenantDeleteSaving}
            tenantImpersonation={tenantImpersonation}
            plans={plans}
            tenantMembers={tenantMembers}
            tenantMembersLoading={tenantMembersLoading}
          />
        )}

        {activeTab === 'plans' && (
          <PlansPanel
            plans={plans}
            plansLoading={plansLoading}
            loadPlans={loadPlans}
            resetPlanDraft={resetPlanDraft}
            setIsPlanDrawerOpen={setIsPlanDrawerOpen}
            isPlanDrawerOpen={isPlanDrawerOpen}
            closePlanDrawer={closePlanDrawer}
            editingPlanId={editingPlanId}
            planDrawerTab={planDrawerTab}
            setPlanDrawerTab={setPlanDrawerTab}
            planSaving={planSaving}
            onSavePlan={onSavePlan}
            planDraft={planDraft}
            setPlanDraft={setPlanDraft}
            planFeatureDraft={planFeatureDraft}
            setPlanFeatureDraft={setPlanFeatureDraft}
            addPlanFeatureRow={addPlanFeatureRow}
            removePlanFeatureRow={removePlanFeatureRow}
            planNavCatalog={planNavCatalog}
            planMenuRestricted={planMenuRestricted}
            setPlanMenuRestricted={setPlanMenuRestricted}
            planNavBaseChecks={planNavBaseChecks}
            setPlanNavBaseChecks={setPlanNavBaseChecks}
            planNavTrialChecks={planNavTrialChecks}
            setPlanNavTrialChecks={setPlanNavTrialChecks}
            planMenuTrialDays={planMenuTrialDays}
            setPlanMenuTrialDays={setPlanMenuTrialDays}
            planMenuTrialDesc={planMenuTrialDesc}
            setPlanMenuTrialDesc={setPlanMenuTrialDesc}
            beginEditPlan={beginEditPlan}
          />
        )}

        {activeTab === 'storage' && <PlatformOssBucketsPanel setError={setError} />}
        {activeTab === 'notification-mail' && <PlatformNotificationMailSettingsPanel setError={setError} />}
        {activeTab === 'alipay' && <PlatformAlipaySettingsPanel setError={setError} />}
        {activeTab === 'wallet-consumption' && (
          <WalletConsumptionPanel
            walletSearchInput={walletSearchInput}
            setWalletSearchInput={setWalletSearchInput}
            walletSearch={walletSearch}
            setWalletSearch={setWalletSearch}
            walletRows={walletRows}
            walletLoading={walletLoading}
            walletPage={walletPage}
            totalPages={walletTotalPages}
            loadWalletBalances={loadWalletBalances}
          />
        )}
        {activeTab === 'ai-models' && <PlatformAiModelsPanel setError={setError} />}

        {activeTab === 'invoice-requests' && (
          <InvoiceRequestsPanel
            loadInvoiceRequests={loadInvoiceRequests}
            invoiceRequestsLoading={invoiceRequestsLoading}
            invoiceRequests={invoiceRequests}
            openInvoiceRequestDrawer={openInvoiceRequestDrawer}
            isInvoiceDrawerOpen={isInvoiceDrawerOpen}
            setIsInvoiceDrawerOpen={setIsInvoiceDrawerOpen}
            setSelectedInvoiceRequestId={setSelectedInvoiceRequestId}
            selectedInvoiceRequest={selectedInvoiceRequest}
            onInvoiceStatusChange={onInvoiceStatusChange}
            invoiceActionLoadingId={invoiceActionLoadingId}
            invoiceRejectReasons={invoiceRejectReasons}
            setInvoiceRejectReasons={setInvoiceRejectReasons}
            onInvoiceFileUpload={onInvoiceFileUpload}
            isInvoiceTerminalStatus={isInvoiceTerminalStatus}
          />
        )}

        {activeTab === 'audit' && (
          <AuditLogPanel
            auditPageNum={auditPageNum}
            setAuditPageNum={setAuditPageNum}
            auditLoading={auditLoading}
            setAuditLoading={setAuditLoading}
            setError={setError}
            auditRows={auditRows}
            setAuditRows={setAuditRows}
            auditTotal={auditTotal}
            setAuditTotal={setAuditTotal}
          />
        )}

        {activeTab === 'system' && <PlatformSystemSettingsPanel setError={setError} />}

        {activeTab === 'admin-users' && (
          <AdminUsersPanel
            loadOpUsers={loadOpUsers}
            opUsersLoading={opUsersLoading}
            opUsers={opUsers}
            handleToggleOpUserAdmin={handleToggleOpUserAdmin}
            handleToggleOpUserStatus={handleToggleOpUserStatus}
            openDeleteOpUserOtp={openDeleteOpUserOtp}
            isAddUserDrawerOpen={isAddUserDrawerOpen}
            setIsAddUserDrawerOpen={setIsAddUserDrawerOpen}
            opUserForm={opUserForm}
            setOpUserForm={setOpUserForm}
            opUserSaving={opUserSaving}
            handleCreateOpUser={handleCreateOpUser}
          />
        )}
      </AdminLayout>
      <ActionOtpModal
        open={actionOtpOpen}
        request={actionOtpRequest}
        isSubmitting={otpSubmitting}
        onClose={() => {
          setActionOtpOpen(false);
          setActionOtpRequest(null);
          setPendingOpUserIdToDelete(null);
          setPendingTenantDelete(null);
        }}
        onConfirm={(code) => { void handleActionOtpConfirm(code); }}
      />
    </div>
  );
}
