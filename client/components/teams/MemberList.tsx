
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { SalesMember, Team, SystemRole } from '../../types';
import { Mail, Phone, MapPin, Briefcase, Building2, Users, Loader2, Plus, Shield, FolderOpen, ChevronLeft, ChevronRight } from 'lucide-react';
import { api } from '../../services/api';
import { reportUsage } from '../../utils/reportUsage';
import MemberDrawer from './MemberDrawer';
import RoleList from './RoleList';
import PageLayout from '../uicontrols/PageLayout';
import StandardCardList from '../uicontrols/StandardCardList';
import CardListActionButton from '../uicontrols/CardListActionButton';
import CardListFooterPager from '../uicontrols/CardListFooterPager';
import EmailVerificationDialog from '../uicontrols/EmailVerificationDialog';
import { useLanguage } from '../../contexts/useLanguage';
import { useAuth } from '../../contexts/useAuth';
import { useNotification } from '../../contexts/useNotification';
import { maskEmail, maskPhone, shouldMaskData } from '../../utils/maskData';
import { getPrivateAvatarProxyUrl } from '../../utils/avatar';
import { canSeeNavUi, canViewPageTab, hasApiPermission, userHasImplicitMembersGovernanceRole } from '../../utils/accessControl';
import { resolveUserFacingRoleLabels } from '../../utils/userFacingRoleLabel';
import { UI_NAV, MEMBERS_TAB_KEY, type MembersTabId } from '../../constants/permissions';

import MemberSeatLimitDialog from '../uicontrols/MemberSeatLimitDialog';
import TeamCatalogCreateModal from './TeamCatalogCreateModal';
import { getMemberSeatLimitFromApiError } from '../../utils/memberSeatLimitError';

const SERVER_PAGINATION_THRESHOLD = 100;

/** Reserved `/members/:id` segments that are not member UUIDs (drawer must stay closed). */
/** `user-permission` removed as a tab; kept here so `/members/user-permission` does not open the member drawer before redirect. */
const MEMBERS_SPECIAL_ROUTES = new Set(['roles', 'user-permission', 'new']);

interface MemberListProps { }

const MemberList: React.FC<MemberListProps> = () => {
  const { t } = useLanguage();
  const { user } = useAuth();

  const allowedTabs = useMemo(() => {
    const all: MembersTabId[] = ['members', 'roles'];
    const fromKeys = all.filter((id) => canViewPageTab(user, MEMBERS_TAB_KEY, id));
    if (userHasImplicitMembersGovernanceRole(user) && canSeeNavUi(user, UI_NAV.MEMBERS)) {
      return [...all];
    }
    return fromKeys;
  }, [user]);

  const navigate = useNavigate();
  const { id: routeParam } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { showNotification } = useNotification();

  const currentPage = parseInt(searchParams.get('page') || '1', 10);
  const pageSizeFromUrl = parseInt(searchParams.get('pageSize') || '10', 10);
  const pageSize = [10, 20, 50, 100].includes(pageSizeFromUrl) ? pageSizeFromUrl : 10;

  const setCurrentPage = useCallback((page: number) => {
    setSearchParams((prev) => {
      const newParams = new URLSearchParams(prev);
      newParams.set('page', Math.max(1, page).toString());
      return newParams;
    });
  }, [setSearchParams]);

  const setPageSize = useCallback((size: number) => {
    setSearchParams((prev) => {
      const newParams = new URLSearchParams(prev);
      newParams.set('pageSize', String(size));
      newParams.set('page', '1');
      return newParams;
    }, { replace: true });
  }, [setSearchParams]);

  // Derived State
  const activeTab = useMemo((): string => {
    if (routeParam === 'roles') return 'roles';
    return 'members';
  }, [routeParam]);

  const isDrawerOpen = useMemo(() => {
    if (!routeParam) return false;
    if (routeParam === 'new') return true;
    return !MEMBERS_SPECIAL_ROUTES.has(routeParam);
  }, [routeParam]);

  const [members, setMembers] = useState<SalesMember[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [roles, setRoles] = useState<SystemRole[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState('');
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);
  const [totalMemberCount, setTotalMemberCount] = useState(0);
  const [serverPaginationTotal, setServerPaginationTotal] = useState(0);

  const useServerPagination = totalMemberCount >= SERVER_PAGINATION_THRESHOLD;
  const [isDrawerOverrideOpen, setIsDrawerOverrideOpen] = useState(false);
  const [selectedMemberOverride, setSelectedMemberOverride] = useState<SalesMember | null>(null);
  const [pendingDeleteMemberId, setPendingDeleteMemberId] = useState<string | null>(null);
  const [isDeleteVerificationOpen, setIsDeleteVerificationOpen] = useState(false);
  const [isDeletingMember, setIsDeletingMember] = useState(false);
  const [catalogCollapsed, setCatalogCollapsed] = useState(false);
  const [expandedTeams, setExpandedTeams] = useState<Record<string, boolean>>({});
  const [teamCatalogModalOpen, setTeamCatalogModalOpen] = useState(false);
  const [teamCatalogDefaultParentId, setTeamCatalogDefaultParentId] = useState<string | null>(null);
  const [permissionMapMemberId, setPermissionMapMemberId] = useState<string | null>(null);
  const [uiPageFilterContainer, setUiPageFilterContainer] = useState<HTMLDivElement | null>(null);
  const [memberSeatLimitDialog, setMemberSeatLimitDialog] = useState<{ current: number; max: number } | null>(null);
  const [subscriptionStats, setSubscriptionStats] = useState<{
    memberCount: number | null;
    purchasedSeats: number | null;
  }>({ memberCount: null, purchasedSeats: null });

  const applySubscriptionPayload = useCallback((d: unknown) => {
    if (!d || typeof d !== 'object') {
      setSubscriptionStats({ memberCount: null, purchasedSeats: null });
      return;
    }
    const payload = d as {
      memberCount?: number;
      seatCount?: number;
      subscription?: { seatCount?: number } | null;
    };
    const purchased =
      payload.subscription != null && typeof payload.subscription.seatCount === 'number'
        ? payload.subscription.seatCount
        : typeof payload.seatCount === 'number'
          ? payload.seatCount
          : null;
    const mc = typeof payload.memberCount === 'number' ? payload.memberCount : null;
    setSubscriptionStats({ memberCount: mc, purchasedSeats: purchased });
  }, []);

  const fetchSubscriptionStats = useCallback(async () => {
    try {
      const d = await api.getSubscription();
      applySubscriptionPayload(d);
    } catch {
      setSubscriptionStats({ memberCount: null, purchasedSeats: null });
    }
  }, [applySubscriptionPayload]);

  const selectedMember = useMemo(() => {
    if (!routeParam || MEMBERS_SPECIAL_ROUTES.has(routeParam)) return null;
    return members.find(m => m.id === routeParam) || null;
  }, [members, routeParam]);

  // Determine if data should be masked based on user role
  const shouldMask = useMemo(() => shouldMaskData(user?.role), [user?.role]);

  const canManageMembers = useMemo(() => canSeeNavUi(user, UI_NAV.MEMBERS), [user]);
  const canEditMembers = useMemo(() => hasApiPermission(user, 'MEMBERS', 'EDIT'), [user]);

  /** Permission roles tab + org tree + system-role column — same gate as members module (MEMBERS legacy or API_MEMBERS_*). */
  const canManageOrgAndPermissionRoles = canManageMembers;

  const tabs = useMemo(() => {
    const db = [{ id: 'members', label: t('member.tabs.members') || 'Team Members' }];
    if (canManageMembers) {
      db.push({ id: 'roles', label: t('role.list.permissionRoles') });
    }
    return db.filter((tab) => allowedTabs.includes(tab.id as MembersTabId));
  }, [allowedTabs, canManageMembers, t]);

  const effectiveTab = useMemo(() => {
    if (tabs.length === 0) return activeTab;
    if (tabs.some((tab) => tab.id === activeTab)) return activeTab;
    return tabs[0].id;
  }, [tabs, activeTab]);

  useEffect(() => {
    if (allowedTabs.length > 0 && !allowedTabs.includes(activeTab as MembersTabId)) {
      const first = allowedTabs[0];
      if (first === 'members') navigate('/members', { replace: true });
      else navigate(`/members/${first}`, { replace: true });
    }
  }, [allowedTabs, activeTab, navigate]);

  useEffect(() => {
    if (tabs.length === 0) return;
    if (tabs.some((tab) => tab.id === activeTab)) return;
    const first = tabs[0].id;
    if (first === 'members') navigate('/members', { replace: true });
    else navigate(`/members/${first}`, { replace: true });
  }, [activeTab, tabs, navigate]);

  useEffect(() => {
    if (routeParam === 'reports' || routeParam === 'user-permission') {
      navigate('/members', { replace: true });
    }
  }, [routeParam, navigate]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchTerm(searchTerm);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  useEffect(() => {
    setCurrentPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setCurrentPage is stable, only reset page on filter changes
  }, [debouncedSearchTerm, selectedTeamId]);

  const loadData = useCallback(async (mounted = true, options?: { serverPaginated?: boolean; page?: number; pageSize?: number; search?: string; teamId?: string | null }) => {
    try {
      setLoading(true);

      if (options?.serverPaginated) {
        const [paginatedResult, teamsData, rolesData, subRes] = await Promise.all([
          api.getMembersPaginated({
            page: options.page || 1,
            pageSize: options.pageSize || 10,
            search: options.search || '',
            teamId: options.teamId || undefined,
          }),
          api.getTeams(),
          api.getRoles(),
          api.getSubscription().catch(() => null),
        ]);
        if (mounted) {
          setMembers(paginatedResult.data);
          setServerPaginationTotal(paginatedResult.pagination.total);
          setTeams(teamsData);
          setRoles(rolesData);
          applySubscriptionPayload(subRes);
        }
      } else {
        const [membersData, teamsData, rolesData, subRes] = await Promise.all([
          api.getMembers(),
          api.getTeams(),
          api.getRoles(),
          api.getSubscription().catch(() => null),
        ]);
        if (mounted) {
          setMembers(membersData);
          setTotalMemberCount(membersData.length);
          setTeams(teamsData);
          setRoles(rolesData);
          applySubscriptionPayload(subRes);
        }
      }
    } catch (err) {
      console.error('Failed to load data', err);
      if (mounted) {
        showNotification(t('member.message.loadFailed'), 'error');
      }
    } finally {
      if (mounted) {
        setLoading(false);
      }
    }
  }, [applySubscriptionPayload, showNotification, t]);

  useEffect(() => {
    let mounted = true;
    loadData(mounted);
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (!useServerPagination) return;
    let mounted = true;
    loadData(mounted, {
      serverPaginated: true,
      page: currentPage,
      pageSize,
      search: debouncedSearchTerm,
      teamId: selectedTeamId,
    });
    return () => { mounted = false; };
  }, [useServerPagination, currentPage, pageSize, debouncedSearchTerm, selectedTeamId, loadData]);

  // Handle Tab Change
  const handleTabChange = (id: string) => {
    if (id === 'members') navigate('/members');
    else navigate(`/members/${id}`);
  };

  // Reload roles when switching to members tab to catch any new roles created in Roles tab
  useEffect(() => {
    if (effectiveTab === 'members') {
      const fetchRoles = async () => {
        try {
          const rolesData = await api.getRoles();
          setRoles(rolesData);
        } catch (err) {
          console.error('Failed to reload roles', err);
        }
      };
      fetchRoles();
    }
  }, [effectiveTab]);

  const loadMembers = useCallback(async () => {
    try {
      if (useServerPagination) {
        const result = await api.getMembersPaginated({
          page: currentPage,
          pageSize,
          search: debouncedSearchTerm,
          teamId: selectedTeamId || undefined,
        });
        setMembers(result.data);
        setServerPaginationTotal(result.pagination.total);
      } else {
        const data = await api.getMembers();
        setMembers(data);
        setTotalMemberCount(data.length);
      }
      void fetchSubscriptionStats();
    } catch (err) {
      console.error(err);
    }
  }, [useServerPagination, currentPage, pageSize, debouncedSearchTerm, selectedTeamId, fetchSubscriptionStats]);

  const openTeamCatalogCreate = useCallback((parentId: string | null) => {
    setTeamCatalogDefaultParentId(parentId);
    setTeamCatalogModalOpen(true);
  }, []);

  const handleTeamCatalogCreated = useCallback(async (created: Team) => {
    try {
      const teamsData = await api.getTeams();
      setTeams(teamsData);
      const id = String(created.id);
      setSelectedTeamId(id);
      setExpandedTeams((prev) => {
        const next = { ...prev, [id]: true };
        let pid: string | undefined = created.parentId ? String(created.parentId) : undefined;
        while (pid) {
          next[pid] = true;
          const row = teamsData.find((x) => String(x.id) === pid);
          pid = row?.parentId ? String(row.parentId) : undefined;
        }
        return next;
      });
    } catch (err) {
      console.error(err);
    }
  }, []);

  const handleAddNew = () => {
    if (!canEditMembers) return;
    setSelectedMemberOverride(null);
    setIsDrawerOverrideOpen(true);
    navigate('new');
  };

  const handleRowClick = (member: SalesMember) => {
    setSelectedMemberOverride(member);
    setIsDrawerOverrideOpen(true);
    navigate(member.id);
  };

  const handleCloseDrawer = () => {
    setIsDrawerOverrideOpen(false);
    navigate('/members');
  };

  const handleSaveMember = async (memberData: SalesMember) => {
    if (!canEditMembers) {
      showNotification(t('error.permission.denied'), 'error');
      return;
    }
    setLoading(true);
    try {
      if (memberData.id) {
        await api.updateMember(memberData);
        reportUsage('MEMBERS', 'edit');
        showNotification(t('member.message.updated'), 'success');
      } else {
        await api.createMember(memberData);
        reportUsage('MEMBERS', 'create');
        showNotification(t('member.message.created'), 'success');
      }
      await loadMembers();
      setIsDrawerOverrideOpen(false);
      setSelectedMemberOverride(null);
      navigate('/members');
    } catch (e) {
      console.error(e);
      const seatLimit = getMemberSeatLimitFromApiError(e);
      if (seatLimit) {
        setMemberSeatLimitDialog(seatLimit);
      } else {
        showNotification(t('member.message.saveFailed'), 'error');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteMember = async (memberId: string) => {
    setPendingDeleteMemberId(memberId);
    setIsDeleteVerificationOpen(true);
  };

  const handleSendDeleteVerificationCode = async () => {
    if (!user?.email) {
      const message = t('qa.inventory.userEmailNotFound') || 'User email not found';
      showNotification(message, 'error');
      throw new Error(message);
    }
    try {
      await api.sendLoginCode(user.email, 'ACTION_VERIFICATION', t('member.message.deleted') || 'Delete Member');
      showNotification(t('common.verification.codeSentToEmail') || 'Verification code sent to your email', 'success');
    } catch (error) {
      console.error('Failed to send member delete verification code:', error);
      showNotification(t('common.verification.sendCodeFailed') || 'Failed to send verification code', 'error');
      throw error;
    }
  };

  const handleConfirmDeleteMember = async (code: string) => {
    if (!pendingDeleteMemberId) return;
    try {
      setIsDeletingMember(true);
      await api.deleteMember(pendingDeleteMemberId, { verificationCode: code });
      await loadMembers();
      setIsDrawerOverrideOpen(false);
      setSelectedMemberOverride(null);
      setPendingDeleteMemberId(null);
      setIsDeleteVerificationOpen(false);
      navigate('/members');
      showNotification(t('member.message.deleted'), 'success');
    } catch (e: any) {
      console.error(e);
      const errorMessage = e?.response?.data?.error || t('member.message.deleteFailed');
      showNotification(errorMessage, 'error');
      throw e;
    } finally {
      setIsDeletingMember(false);
    }
  };

  const organizationBadge = useMemo(() => {
    const org = user?.tenantName?.trim();
    if (!org) return null;
    const label = t('member.page.organizationName');
    return (
      <span
        role="group"
        aria-label={`${label}: ${org}`}
        className="inline-flex max-w-full items-center gap-2 rounded-full border border-gray-200 bg-gray-50 px-3 py-1.5 text-xs font-medium text-gray-700 shadow-sm"
        title={`${label}: ${org}`}
      >
        <Building2 size={14} className="shrink-0 text-gray-500" aria-hidden />
        <span className="shrink-0 text-gray-500">{label}</span>
        <span className="truncate font-semibold text-gray-800">{org}</span>
      </span>
    );
  }, [t, user?.tenantName]);

  const seatCountBadges = useMemo(() => {
    const displayedMembers = subscriptionStats.memberCount ?? members.length;
    const purchased = subscriptionStats.purchasedSeats;
    const overLimit = purchased != null && displayedMembers > purchased;
    const purchasedDisplay = purchased != null ? String(purchased) : '—';
    const ratioText = `${displayedMembers}/${purchasedDisplay}`;
    const ariaPurchased = purchased != null ? String(purchased) : '—';
    const ariaLabel = t('member.badge.seatsRatioAria')
      .replace('{members}', String(displayedMembers))
      .replace('{purchased}', ariaPurchased);
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium shadow-sm tabular-nums ${
          overLimit
            ? 'border-amber-300 bg-amber-50 text-amber-900'
            : 'border-gray-200 bg-gray-50 text-gray-700'
        }`}
        title={`${t('settings.subscription.seatUsedAmount')}: ${displayedMembers} · ${t('settings.subscription.seatPurchasedAmount')}: ${purchasedDisplay}`}
        aria-label={ariaLabel}
      >
        <Users size={12} className="shrink-0 opacity-70" aria-hidden />
        <span className="font-semibold">{ratioText}</span>
      </span>
    );
  }, [members.length, subscriptionStats.memberCount, subscriptionStats.purchasedSeats, t]);

  const membersMatchingSearch = useMemo(
    () =>
      members.filter(
        (m) =>
          (m.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
          (m.roles || [m.role]).some((r) => (r || '').toLowerCase().includes(searchTerm.toLowerCase())) ||
          (m.email || '').toLowerCase().includes(searchTerm.toLowerCase()),
      ),
    [members, searchTerm],
  );

  const filteredMembers = useMemo(() => {
    if (!selectedTeamId) return membersMatchingSearch;
    return membersMatchingSearch.filter((m) => m.teamId && String(m.teamId) === String(selectedTeamId));
  }, [membersMatchingSearch, selectedTeamId]);

  const displayedMembers = useMemo(() => {
    if (useServerPagination) {
      return members;
    }
    const start = (currentPage - 1) * pageSize;
    return filteredMembers.slice(start, start + pageSize);
  }, [useServerPagination, members, filteredMembers, currentPage, pageSize]);

  const totalItemsForPagination = useMemo(() => {
    if (useServerPagination) {
      return serverPaginationTotal;
    }
    return filteredMembers.length;
  }, [useServerPagination, serverPaginationTotal, filteredMembers.length]);

  const teamMemberCount = useMemo(() => {
    const countMap = new Map<string, number>();
    membersMatchingSearch.forEach((m) => {
      const teamId = String(m.teamId || '').trim();
      if (!teamId) return;
      countMap.set(teamId, (countMap.get(teamId) || 0) + 1);
    });
    return countMap;
  }, [membersMatchingSearch]);

  const childrenByParent = useMemo(() => {
    const map = new Map<string, Team[]>();
    teams.forEach((team) => {
      const parentId = String(team.parentId || '').trim() || '__ROOT__';
      if (!map.has(parentId)) map.set(parentId, []);
      map.get(parentId)!.push(team);
    });
    map.forEach((rows) => rows.sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''))));
    return map;
  }, [teams]);

  const rootTeams = useMemo(() => childrenByParent.get('__ROOT__') || [], [childrenByParent]);

  const toggleTeamExpand = (teamId: string) => {
    setExpandedTeams((prev) => ({ ...prev, [teamId]: !prev[teamId] }));
  };

  const renderTeamNode = (team: Team, depth = 0): React.ReactNode => {
    const teamId = String(team.id);
    const children = childrenByParent.get(teamId) || [];
    const hasChildren = children.length > 0;
    const isExpanded = expandedTeams[teamId] ?? true;
    const isSelected = selectedTeamId === teamId;
    return (
      <div key={teamId} className="group/teamrow">
        <div className="flex items-stretch gap-0.5 min-w-0">
          <button
            type="button"
            onClick={() => setSelectedTeamId(teamId)}
            className={`min-w-0 flex-1 flex items-center gap-2 px-2 py-1.5 rounded text-sm ${isSelected ? 'bg-blue-50 text-blue-700' : 'text-gray-700 hover:bg-gray-100'}`}
            style={{ paddingLeft: `${depth * 14 + 8}px` }}
          >
            {hasChildren ? (
              <span
                className="p-0.5 hover:bg-gray-200 rounded shrink-0"
                onClick={(event) => {
                  event.stopPropagation();
                  toggleTeamExpand(teamId);
                }}
              >
                <ChevronRight size={12} className={`${isExpanded ? 'rotate-90' : ''} transition-transform`} />
              </span>
            ) : (
              <span className="w-[14px] shrink-0" />
            )}
            <FolderOpen size={14} className={`shrink-0 ${isSelected ? 'text-blue-500' : 'text-gray-400'}`} />
            <span className="truncate flex-1 text-left">{team.name}</span>
            <span className="text-xs text-gray-400 shrink-0">{teamMemberCount.get(teamId) || 0}</span>
          </button>
          {canManageOrgAndPermissionRoles ? (
            <button
              type="button"
              className="shrink-0 self-center p-1 rounded text-gray-400 hover:text-blue-600 hover:bg-gray-100 opacity-0 group-hover/teamrow:opacity-100 transition-opacity"
              title={t('member.teamCatalog.addChild')}
              aria-label={t('member.teamCatalog.addChild')}
              onClick={(e) => {
                e.stopPropagation();
                openTeamCatalogCreate(teamId);
              }}
            >
              <Plus size={14} />
            </button>
          ) : null}
        </div>
        {hasChildren && isExpanded && (
          <div className="mt-0.5">
            {children.map((child) => renderTeamNode(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <Loader2 className="animate-spin text-blue-600" size={32} />
      </div>
    );
  }

  return (
    <>
      <PageLayout
        title={t('sidebar.team')}
        subtitle={t('member.page.subtitle')}
        titleExtra={
          <>
            {organizationBadge}
            {seatCountBadges}
          </>
        }
        icon={<Users size={28} />}
        tabs={allowedTabs.length > 1 ? tabs : undefined}
        activeTab={allowedTabs.length > 1 ? effectiveTab : undefined}
        onTabChange={allowedTabs.length > 1 ? (id) => handleTabChange(id) : undefined}
      >
        {effectiveTab === 'roles' && canManageOrgAndPermissionRoles ? (
          <RoleList />
        ) : (
          <StandardCardList
            title={t('member.tabs.members')}
            subtitle={t('member.page.subtitle')}
            searchPlaceholder={t('common.search.members')}
            searchValue={searchTerm}
            onSearchChange={setSearchTerm}
            onSearchClear={() => setSearchTerm('')}
            headerActions={
              canEditMembers ? (
                <CardListActionButton
                  onClick={handleAddNew}
                  icon={<Plus size={18} />}
                  label={t('common.add')}
                  variant="primary"
                  className="bg-indigo-600 hover:bg-indigo-700"
                />
              ) : null
            }
          >
            <div className="flex min-h-[600px]">
              <aside className={`${catalogCollapsed ? 'w-14' : 'w-64'} border-r border-gray-200 bg-gray-50/60 p-2 transition-all duration-200`}>
                <div
                  className={`flex items-center gap-0.5 mb-1 ${catalogCollapsed ? 'flex-col py-0.5' : 'justify-between px-1 py-1'}`}
                >
                  {!catalogCollapsed && (
                    <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider min-w-0 flex-1 truncate">
                      {t('hr.people.teamCatalog')}
                    </div>
                  )}
                  <div className={`flex items-center gap-0.5 shrink-0 ${catalogCollapsed ? 'flex-col' : ''}`}>
                    {canManageOrgAndPermissionRoles ? (
                      <button
                        type="button"
                        onClick={() => openTeamCatalogCreate(selectedTeamId)}
                        className="p-1 rounded hover:bg-gray-200 text-blue-600"
                        title={t('member.teamCatalog.addDepartment')}
                        aria-label={t('member.teamCatalog.addDepartment')}
                      >
                        <Plus size={14} />
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => setCatalogCollapsed((prev) => !prev)}
                      className="p-1 rounded hover:bg-gray-200 text-gray-500"
                      title={catalogCollapsed ? t('common.expand') : t('common.collapse')}
                      aria-label={catalogCollapsed ? t('common.expand') : t('common.collapse')}
                    >
                      <ChevronLeft size={14} className={`transition-transform ${catalogCollapsed ? 'rotate-180' : ''}`} />
                    </button>
                  </div>
                </div>
                {!catalogCollapsed && (
                  <>
                    <button
                      type="button"
                      onClick={() => setSelectedTeamId(null)}
                      className={`w-full flex items-center gap-2 px-2 py-1.5 rounded text-sm mb-1 ${selectedTeamId === null ? 'bg-blue-50 text-blue-700' : 'text-gray-700 hover:bg-gray-100'}`}
                    >
                      <FolderOpen size={14} className={selectedTeamId === null ? 'text-blue-500' : 'text-gray-400'} />
                      <span className="flex-1 text-left">{t('hr.people.allTeams')}</span>
                      <span className="text-xs text-gray-400">{membersMatchingSearch.length}</span>
                    </button>
                    <div className="space-y-0.5 max-h-[540px] overflow-auto">
                      {rootTeams.map((team) => renderTeamNode(team))}
                      {rootTeams.length === 0 && (
                        <div className="px-2 py-3 text-xs text-gray-400">{t('hr.people.noTeams')}</div>
                      )}
                    </div>
                  </>
                )}
              </aside>
              <div className="flex-1 overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-gray-50 text-gray-600 text-xs uppercase tracking-wider">
                      <th className="px-4 py-3 font-medium">{t('member.drawer.fullName')}</th>
                      {canManageOrgAndPermissionRoles && <th className="px-4 py-3 font-medium">{t('member.drawer.systemRole')}</th>}
                      <th className="px-4 py-3 font-medium">{t('member.drawer.contactDetails')}</th>
                      <th className="px-4 py-3 font-medium">{t('table.location')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {displayedMembers.map((member) => {
                      const rowAvatarUrl = getPrivateAvatarProxyUrl(member.avatarUrl);
                      const rowInitials = (member.name || '?').slice(0, 2).toUpperCase();
                      return (
                        <tr
                          key={member.id}
                          className={`hover:bg-gray-50/60 ${canManageMembers ? 'cursor-pointer' : ''} group`}
                          onClick={() => canManageMembers && handleRowClick(member)}
                        >
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              {rowAvatarUrl && rowAvatarUrl.length > 10 ? (
                                <img
                                  src={rowAvatarUrl}
                                  alt={member.name}
                                  className="w-9 h-9 rounded-full object-cover font-bold text-sm shrink-0"
                                />
                              ) : (
                                <div className="w-9 h-9 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center font-bold text-sm shrink-0">
                                  {rowInitials}
                                </div>
                              )}
                              <div>
                                <div className="font-semibold text-gray-800">{member.name}</div>
                                <div className="text-xs text-gray-500 flex items-center gap-1">
                                  <Briefcase size={12} /> {member.roleTitle || t('member.role.defaultTitle')}
                                </div>
                              </div>
                            </div>
                          </td>
                          {canManageOrgAndPermissionRoles && (
                            <td className="px-4 py-3">
                              {(() => {
                                const labels = resolveUserFacingRoleLabels(member.role, member.roles, roles);
                                if (labels.length === 0) {
                                  return (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-600 border border-gray-200 mr-1">
                                      {t('member.role.defaultTitle')}
                                    </span>
                                  );
                                }
                                return labels.map((label) =>
                                  label === 'Admin' ? (
                                    <span key={label} className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-purple-100 text-purple-700 border border-purple-200 mr-1">
                                      <Shield size={10} /> Admin
                                    </span>
                                  ) : (
                                    <span key={label} className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-600 border border-gray-200 mr-1">
                                      {label}
                                    </span>
                                  ),
                                );
                              })()}
                            </td>
                          )}
                          <td className="px-4 py-3">
                            <div className="space-y-1">
                              <div className="flex items-center gap-2 text-sm text-gray-600">
                                <Mail size={14} className="text-gray-400" />
                                {shouldMask ? maskEmail(member.email) : member.email}
                              </div>
                              <div className="flex items-center gap-2 text-sm text-gray-600">
                                <Phone size={14} className="text-gray-400" />
                                {shouldMask ? maskPhone(member.phone) : member.phone}
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-gray-600">
                            <div className="flex items-center gap-2 text-sm">
                              <MapPin size={14} className="text-gray-400" /> {member.location}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {displayedMembers.length === 0 && (
                      <tr>
                        <td colSpan={canManageOrgAndPermissionRoles ? 4 : 3} className="px-6 py-10 text-center text-gray-500">
                          {t('member.table.noMembers')}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
            <CardListFooterPager
              totalItems={totalItemsForPagination}
              currentPage={currentPage}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
              onPageSizeChange={setPageSize}
              labels={{
                showing: t('common.showing'),
                to: t('common.to'),
                of: t('common.of'),
                results: t('common.results'),
                page: t('common.page'),
                go: t('customerList.pagination.go'),
              }}
            />
          </StandardCardList>
        )}
      </PageLayout>

      <TeamCatalogCreateModal
        isOpen={teamCatalogModalOpen}
        onClose={() => setTeamCatalogModalOpen(false)}
        teams={teams}
        members={members}
        defaultParentId={teamCatalogDefaultParentId}
        onSuccess={handleTeamCatalogCreated}
      />

      <MemberDrawer
        isOpen={isDrawerOpen || isDrawerOverrideOpen}
        onClose={handleCloseDrawer}
        member={isDrawerOverrideOpen ? selectedMemberOverride : selectedMember}
        onSave={handleSaveMember}
        onDelete={handleDeleteMember}
        allMembers={members}
        allTeams={teams}
        allRoles={roles}
        currentUserRole={user?.role}
        canManageMembers={canEditMembers}
      />

      <MemberSeatLimitDialog
        isOpen={memberSeatLimitDialog != null}
        onClose={() => setMemberSeatLimitDialog(null)}
        current={memberSeatLimitDialog?.current ?? 0}
        max={memberSeatLimitDialog?.max ?? 0}
      />

      <EmailVerificationDialog
        isOpen={isDeleteVerificationOpen}
        title={t('dialog.confirmDelete.title') || 'Confirm Deletion'}
        message={t('dialog.confirmDelete.message') || 'A verification code will be sent to your email. Enter it to continue.'}
        userEmail={user?.email || ''}
        onSendCode={handleSendDeleteVerificationCode}
        onConfirm={handleConfirmDeleteMember}
        onCancel={() => {
          if (isDeletingMember) return;
          setIsDeleteVerificationOpen(false);
          setPendingDeleteMemberId(null);
        }}
      />
    </>
  );
};
export default MemberList;
