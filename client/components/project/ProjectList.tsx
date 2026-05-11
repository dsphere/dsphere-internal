
import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Project, Customer, ProductLine, CustomerStatus } from '../../types';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { useAuth } from '../../contexts/useAuth';
import { Plus, FolderKanban, Calendar, Users, Clock, AlertCircle, MessageSquare, Filter } from 'lucide-react';
import ProjectDrawer from './ProjectDrawer';
import CustomerHoverPopup from '../customer/CustomerHoverPopup';
import TabSelector from '../uicontrols/TabSelector';
import StatusBadge from '../uicontrols/StatusBadge';
import RiskBadge from '../uicontrols/RiskBadge';
import HealthScoreBadge from '../uicontrols/HealthScoreBadge';
import ProjectEventTagManager from './ProjectEventTagManager';
import { reportUsage } from '../../utils/reportUsage';
import { hasApiPermission, canViewPageTab } from '../../utils/accessControl';
import { SALES_PROJECTS_TAB_KEY, type SalesProjectsTabId } from '../../constants/permissions';
import StandardCardList, { STANDARD_CARD_LIST_STYLES } from '../uicontrols/StandardCardList';


interface ProjectListProps {
  onSelectProject?: (id: string) => void;
  onProjectsLoaded?: (projects: Project[]) => void;
}

const ProjectList: React.FC<ProjectListProps> = ({ onSelectProject, onProjectsLoaded }) => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const pageTab = (searchParams.get('pageTab') as SalesProjectsTabId) || 'SALES_PROJECTS';
  const handlePageTabChange = useCallback(
    (tabId: string) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('pageTab', tabId);
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );
  const { t } = useLanguage();
  const { showNotification, showApiError } = useNotification();
  const { user } = useAuth();

  const allowedProjectTabs = useMemo(() => {
    const all: SalesProjectsTabId[] = ['SALES_PROJECTS'];
    return all.filter((id) => canViewPageTab(user, SALES_PROJECTS_TAB_KEY, id));
  }, [user]);

  const [projects, setProjects] = useState<Project[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [isCustomersLoading, setIsCustomersLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [salesPhaseFilter, setSalesPhaseFilter] = useState('All');
  const [deliveryStatusFilter, setDeliveryStatusFilter] = useState('All');
  const [companyFilter, setCompanyFilter] = useState('All');
  const [showSalesPhaseFilterMenu, setShowSalesPhaseFilterMenu] = useState(false);
  const [showDeliveryStatusFilterMenu, setShowDeliveryStatusFilterMenu] = useState(false);
  const [showCompanyFilterMenu, setShowCompanyFilterMenu] = useState(false);
  const [riskFilters, setRiskFilters] = useState({
    atRisk: false,
    stale: false,
    overdue: false
  });
  const allProjectPageTabs = useMemo(
    () =>
      [
        { id: 'SALES_PROJECTS' as const, label: t('sidebar.projects'), icon: <FolderKanban size={18} /> }
      ] as const,
    [t]
  );

  const projectListTabsForSelector = useMemo(() => {
    return allProjectPageTabs.filter((tab) => {
      if (!allowedProjectTabs.includes(tab.id)) return false;
      return true;
    });
  }, [allProjectPageTabs, allowedProjectTabs]);

  const effectivePageTab = useMemo((): SalesProjectsTabId => {
    if (projectListTabsForSelector.length === 0) return pageTab;
    if (projectListTabsForSelector.some((tab) => tab.id === pageTab)) return pageTab;
    return projectListTabsForSelector[0].id;
  }, [projectListTabsForSelector, pageTab]);

  useEffect(() => {
    if (
      allowedProjectTabs.length > 0 &&
      !allowedProjectTabs.includes(pageTab as SalesProjectsTabId)
    ) {
      handlePageTabChange(allowedProjectTabs[0]);
    }
  }, [allowedProjectTabs, pageTab, handlePageTabChange]);

  const [productLines, setProductLines] = useState<ProductLine[]>([]);
  const [isProductLinesLoading, setIsProductLinesLoading] = useState(false);


  // Drawer State
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [drawerInitialTab, setDrawerInitialTab] = useState<'OVERVIEW' | 'HISTORY'>('OVERVIEW');
  const [isSaving, setIsSaving] = useState(false);
  const [isTagManagerOpen, setIsTagManagerOpen] = useState(false);

  // Hover Popup State
  const [hoveredCustomer, setHoveredCustomer] = useState<Customer | null>(null);
  const [popupPosition, setPopupPosition] = useState<{ x: number, y: number } | null>(null);
  const hoverTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const salesPhaseFilterRef = useRef<HTMLTableCellElement | null>(null);
  const deliveryStatusFilterRef = useRef<HTMLButtonElement | null>(null);
  const companyFilterRef = useRef<HTMLDivElement | null>(null);

  const loadCustomersIfNeeded = async (mounted: boolean): Promise<Customer[]> => {
    if (customers.length > 0) return customers;
    if (isCustomersLoading) return customers;
    try {
      if (mounted) setIsCustomersLoading(true);
      const fetchedCustomers = await api.getProjectRelatedCustomers();
      const customerRows = Array.isArray(fetchedCustomers) ? fetchedCustomers : [];
      const normalizedCustomers: Customer[] = customerRows.map((row: any) => ({
        id: String(row.id),
        companyName: row.companyName || '',
        shortName: row.shortName || '',
        industry: row.industry || '',
        region: row.region || '',
        city: row.city || '',
        location: row.location || '',
        status: CustomerStatus.Active,
        addresses: [],
        website: row.website || '-',
        logo: row.logo || '',
        contacts: [],
        interactions: [],
        followingSalesMember: row.followingSalesMember || '-',
        tags: Array.isArray(row.tags) ? row.tags : []
      }));
      if (mounted) {
        setCustomers(normalizedCustomers);
      }
      return normalizedCustomers;
    } catch (err) {
      console.error('Failed to load customers', err);
      if (mounted) showApiError(err, t('error.load.generic') || 'Failed to load');
      return customers;
    } finally {
      if (mounted) setIsCustomersLoading(false);
    }
  };

  const loadProductLinesIfNeeded = async (mounted: boolean) => {
    if (productLines.length > 0 || isProductLinesLoading) return;
    try {
      if (mounted) setIsProductLinesLoading(true);
      const fetchedProductLines = await api.getProductLines();
      if (mounted) setProductLines(Array.isArray(fetchedProductLines) ? fetchedProductLines : []);
    } catch (err) {
      console.error('Failed to load product lines', err);
      if (mounted) showApiError(err, t('error.load.generic') || 'Failed to load');
    } finally {
      if (mounted) setIsProductLinesLoading(false);
    }
  };

  const handleMouseEnter = async (e: React.MouseEvent, projectId: string) => {
    const anchorEl = e.currentTarget as HTMLElement | null;
    if (!anchorEl) return;
    const rect = anchorEl.getBoundingClientRect();
    const x = rect.left + rect.width + 10;
    const y = rect.top;

    const mounted = true;
    const customerRows = await loadCustomersIfNeeded(mounted);

    // Find project to get customerId
    const project = projects.find(p => p.id === projectId);
    if (!project) return;

    const customer = customerRows.find(c => c.id === project.customerId) || customerMap.get(project.customerId);
    if (!customer) return;

    if (hoverTimeoutRef.current) clearTimeout(hoverTimeoutRef.current);

    hoverTimeoutRef.current = setTimeout(() => {
      setPopupPosition({ x, y });
      setHoveredCustomer(customer);
    }, 300);
  };

  const handleMouseLeave = () => {
    if (hoverTimeoutRef.current) clearTimeout(hoverTimeoutRef.current);
    setHoveredCustomer(null);
    setPopupPosition(null);
  };

  useEffect(() => {
    let mounted = true;
    loadData(mounted);
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (!showSalesPhaseFilterMenu && !showDeliveryStatusFilterMenu && !showCompanyFilterMenu) return;
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (salesPhaseFilterRef.current && !salesPhaseFilterRef.current.contains(target)) {
        setShowSalesPhaseFilterMenu(false);
        setShowDeliveryStatusFilterMenu(false);
      }
      if (companyFilterRef.current && !companyFilterRef.current.contains(target)) {
        setShowCompanyFilterMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showSalesPhaseFilterMenu, showDeliveryStatusFilterMenu, showCompanyFilterMenu]);

  const loadData = async (mounted: boolean) => {
    try {
      if (mounted) setLoading(true);
      const fetchedProjects = await api.getProjects();
      if (mounted) {
        setProjects(fetchedProjects);
        if (onProjectsLoaded) onProjectsLoaded(fetchedProjects);
      }
    } catch (err) {
      console.error('Failed to load project data', err);
      if (mounted) showApiError(err, t('rdproject.message.loadFailed') || 'Failed to load projects');
    } finally {
      if (mounted) setLoading(false);
    }
  };

  useEffect(() => {
    let mounted = true;
    const hasProductLineIds = projects.some((project) => Array.isArray(project.productLineIds) && project.productLineIds.length > 0);
    if (effectivePageTab === 'SALES_PROJECTS' && hasProductLineIds) {
      void loadProductLinesIfNeeded(mounted);
    }
    return () => { mounted = false; };
  }, [effectivePageTab, projects]);

  useEffect(() => {
    if (effectivePageTab === pageTab) return;
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('pageTab', effectivePageTab);
      return next;
    }, { replace: true });
  }, [effectivePageTab, pageTab, setSearchParams]);

  useEffect(() => {
    let mounted = true;
    const hasCustomersInList = projects.some((project) => !!project.customerId);
    if (effectivePageTab === 'SALES_PROJECTS' && hasCustomersInList && customers.length === 0 && !isCustomersLoading) {
      // Warm up customer cache in background so company logos appear quickly in the list.
      const timer = setTimeout(() => {
        void loadCustomersIfNeeded(mounted);
      }, 0);
      return () => {
        mounted = false;
        clearTimeout(timer);
      };
    }
    return () => { mounted = false; };
  }, [effectivePageTab, projects, customers.length, isCustomersLoading]);

  const handleAddNew = () => {
    setEditingProject(null);
    setDrawerInitialTab('OVERVIEW');
    setIsDrawerOpen(true);
  };

  const handleRowClick = (project: Project) => {
    navigate(`/salesprojects/${project.id}`);
  };

  const handleFollowUp = (e: React.MouseEvent, project: Project) => {
    e.stopPropagation();
    setEditingProject(project);
    setDrawerInitialTab('HISTORY');
    setIsDrawerOpen(true);
  };

  const handleDeleteProject = async (id: string) => {
    try {
      await api.deleteProject(id);
      setProjects(prev => prev.filter(p => p.id !== id));
      setIsDrawerOpen(false);
      showNotification(t('project.notify.deleted'), 'success');
    } catch (e: any) {
      console.error(e);
      showNotification(t('project.notify.deleteFailed'), 'error');
    }
  };

  const handleSave = async (projectData: Partial<Project>) => {
    setIsSaving(true);
    try {
      if (projectData.id) {
        const updated = await api.updateProject(projectData as Project);
        setProjects(prev => prev.map(p => p.id === updated.id ? updated : p));
        reportUsage('PROJECTS', 'edit');
        showNotification(t('project.notify.updated'), 'success');
      } else {
        const created = await api.createProject(projectData as Project);
        setProjects(prev => [created, ...prev]);
        reportUsage('PROJECTS', 'create');
        showNotification(t('project.notify.created'), 'success');
      }
      setIsDrawerOpen(false);
    } catch (e) {
      console.error(e);
      showNotification(t('project.notify.saveFailed'), 'error');
    } finally {
      setIsSaving(false);
    }
  };

  // Filter projects based on search term AND user access
  const filteredProjects = useMemo(() => {
    // First filter by ACL - only show projects where user is a member or is Admin
    const accessibleProjects = projects.filter(p => {
      if (!user) return false;
      // Admin can see all projects
      if (hasApiPermission(user, 'PROJECTS', 'READ')) return true;
      // Other users can only see projects they are members of
      return p.members && p.members.includes(user.id);
    });

    // Then filter by search term and status
    return accessibleProjects.filter(p => {
      const matchesSearch = p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (p.customerName || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (p.description || '').toLowerCase().includes(searchTerm.toLowerCase());

      const matchesSalesPhase = salesPhaseFilter === 'All' || p.salesPhase === salesPhaseFilter;
      const matchesDeliveryStatus = deliveryStatusFilter === 'All' || p.deliveryStatus === deliveryStatusFilter;
      const companyName = p.customerName || '';
      const companyShortName = p.customerShortName || '';
      const matchesCompany = companyFilter === 'All' ||
        companyName === companyFilter ||
        companyShortName === companyFilter;

      const isAtRisk = (p.healthScore ?? 100) < 70 || !!p.stageChecklistWarning || !!p.nextActionOverdue;
      const isStale = (p.staleDays ?? 0) > 7;
      const isOverdue = !!p.nextActionOverdue;
      const matchesRisk = (!riskFilters.atRisk || isAtRisk) &&
        (!riskFilters.stale || isStale) &&
        (!riskFilters.overdue || isOverdue);

      return matchesSearch && matchesSalesPhase && matchesDeliveryStatus && matchesCompany && matchesRisk;
    });
  }, [projects, searchTerm, user, salesPhaseFilter, deliveryStatusFilter, companyFilter, riskFilters]);

  const companyFilterOptions = useMemo(() => {
    const options = new Set<string>();
    projects.forEach((p) => {
      if (p.customerShortName) options.add(p.customerShortName);
      else if (p.customerName) options.add(p.customerName);
    });
    return Array.from(options).sort((a, b) => a.localeCompare(b));
  }, [projects]);

  const customerMap = useMemo(() => {
    const map = new Map<string, Customer>();
    customers.forEach((customer) => {
      if (customer?.id) {
        map.set(customer.id, customer);
      }
    });
    return map;
  }, [customers]);

  const getMemberNames = (project: Project) => {
    const memberIds = Array.isArray(project.members) ? project.members : [];
    if (memberIds.length === 0) return '-';
    if (Array.isArray(project.memberNames) && project.memberNames.length > 0) {
      return project.memberNames.join(', ');
    }
    return `${memberIds.length}${t('project.list.membersCount')}`;
  };

  const getSignalBadges = (project: Project) => {
    const hasBlockers = (project.blockerCount ?? 0) > 0;
    const hasBlockerAging = (project.oldestBlockerDays ?? 0) > 0;
    if (!hasBlockers && !hasBlockerAging) return null;
    return (
      <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
        {hasBlockers ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-orange-100 text-orange-700">
            <AlertCircle size={11} />
            {t('project.p1.blockers')}: {project.blockerCount}
          </span>
        ) : null}
        {hasBlockerAging ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-amber-100 text-amber-700">
            <Clock size={11} />
            {t('project.p1.blockerAging')}: {project.oldestBlockerDays}d
          </span>
        ) : null}
      </div>
    );
  };

  return (
    <>
      <div className="space-y-6 animate-fade-in">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
              <FolderKanban className="text-blue-600" size={28} />
              {t('sidebar.projects')}
            </h1>
            <p className="text-gray-500 text-sm mt-1">{t('project.list.description')}</p>
          </div>
          {allowedProjectTabs.length > 1 && (
            <div className="flex md:justify-end md:items-center">
              <TabSelector
                tabs={[...projectListTabsForSelector]}
                activeTab={effectivePageTab}
                onTabChange={handlePageTabChange}
              />
            </div>
          )}
        </div>

        <StandardCardList
          title={t('sidebar.projects')}
          subtitle={t('project.list.description')}
          titleIcon={<FolderKanban className="text-blue-600 shrink-0" size={20} />}
          searchPlaceholder={t('project.list.search')}
          searchValue={searchTerm}
          onSearchChange={setSearchTerm}
          onSearchClear={() => setSearchTerm('')}
          headerActions={
            <button
              type="button"
              onClick={handleAddNew}
              className={`${STANDARD_CARD_LIST_STYLES.headerActionButtonPrimary} bg-blue-600 hover:bg-blue-700`}
            >
              <Plus size={18} /> <span className="hidden sm:inline">{t('project.list.create')}</span>
            </button>
          }
          filterBar={
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setRiskFilters((prev) => ({ ...prev, atRisk: !prev.atRisk }))}
                className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${riskFilters.atRisk ? 'bg-red-100 text-red-700 border-red-200' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}
              >
                {t('project.list.filter.atRisk')}
              </button>
              <button
                type="button"
                onClick={() => setRiskFilters((prev) => ({ ...prev, stale: !prev.stale }))}
                className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${riskFilters.stale ? 'bg-amber-100 text-amber-700 border-amber-200' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}
              >
                {t('project.list.filter.stale')}
              </button>
              <button
                type="button"
                onClick={() => setRiskFilters((prev) => ({ ...prev, overdue: !prev.overdue }))}
                className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${riskFilters.overdue ? 'bg-rose-100 text-rose-700 border-rose-200' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}
              >
                {t('project.list.filter.overdueNextAction')}
              </button>
            </div>
          }
        >
          <div className={`${STANDARD_CARD_LIST_STYLES.listWrapper} min-h-[480px]`}>
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className={STANDARD_CARD_LIST_STYLES.listHeadRow}>
                  <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('table.project')}</th>
                  <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} relative overflow-visible`}>
                    <div className="flex items-center gap-1">
                      <span>{t('table.company')}</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setShowCompanyFilterMenu(prev => !prev);
                          setShowSalesPhaseFilterMenu(false);
                          setShowDeliveryStatusFilterMenu(false);
                        }}
                        className={`${STANDARD_CARD_LIST_STYLES.filterButton} ${companyFilter !== 'All' ? 'text-blue-600' : 'text-gray-500'}`}
                      >
                        <Filter size={14} />
                      </button>
                    </div>
                    {showCompanyFilterMenu && (
                      <div ref={companyFilterRef} className={`${STANDARD_CARD_LIST_STYLES.filterDropdown} min-w-[220px] max-h-72 overflow-y-auto`}>
                        <div className="py-1">
                          <button
                            type="button"
                            onClick={() => {
                              setCompanyFilter('All');
                              setShowCompanyFilterMenu(false);
                            }}
                            className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 ${companyFilter === 'All' ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}
                          >
                            {t('common.all')}
                          </button>
                          {companyFilterOptions.map(company => (
                            <button
                              type="button"
                              key={company}
                              onClick={() => {
                                setCompanyFilter(company);
                                setShowCompanyFilterMenu(false);
                              }}
                              className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 ${companyFilter === company ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}
                            >
                              {company}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </th>
                  <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} relative overflow-visible`} ref={salesPhaseFilterRef}>
                    <div className="flex items-center gap-1">
                      <span>{t('table.status')}</span>
                      <button
                        type="button"
                        title={t('label.salesPhase')}
                        onClick={(e) => {
                          e.stopPropagation();
                          setShowSalesPhaseFilterMenu(prev => !prev);
                          setShowDeliveryStatusFilterMenu(false);
                          setShowCompanyFilterMenu(false);
                        }}
                        className={`${STANDARD_CARD_LIST_STYLES.filterButton} ${salesPhaseFilter !== 'All' ? 'text-blue-600' : 'text-gray-500'}`}
                      >
                        <Filter size={14} />
                      </button>
                      <button
                        type="button"
                        ref={deliveryStatusFilterRef as any}
                        title={t('label.deliveryStatus')}
                        onClick={(e) => {
                          e.stopPropagation();
                          setShowDeliveryStatusFilterMenu(prev => !prev);
                          setShowSalesPhaseFilterMenu(false);
                          setShowCompanyFilterMenu(false);
                        }}
                        className={`${STANDARD_CARD_LIST_STYLES.filterButton} ${deliveryStatusFilter !== 'All' ? 'text-emerald-600' : 'text-gray-500'}`}
                      >
                        <Filter size={14} />
                      </button>
                    </div>
                    {showSalesPhaseFilterMenu && (
                      <div className={`${STANDARD_CARD_LIST_STYLES.filterDropdown} min-w-[160px]`}>
                        <div className="px-3 py-1.5 text-[10px] font-semibold text-gray-400 uppercase tracking-wider border-b border-gray-100">{t('label.salesPhase')}</div>
                        <div className="py-1">
                          <button
                            type="button"
                            onClick={() => { setSalesPhaseFilter('All'); setShowSalesPhaseFilterMenu(false); }}
                            className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 ${salesPhaseFilter === 'All' ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}
                          >
                            {t('common.all')}
                          </button>
                          {[
                            { value: 'Initiating', label: t('salesPhase.Initiating') },
                            { value: 'Initiated', label: t('salesPhase.Initiated') },
                            { value: 'Quoting', label: t('salesPhase.Quoting') },
                            { value: 'Contracted', label: t('salesPhase.Contracted') },
                            { value: 'Cancelled', label: t('salesPhase.Cancelled') },
                          ].map((opt) => (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => { setSalesPhaseFilter(opt.value); setShowSalesPhaseFilterMenu(false); }}
                              className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 ${salesPhaseFilter === opt.value ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    {showDeliveryStatusFilterMenu && (
                      <div className={`${STANDARD_CARD_LIST_STYLES.filterDropdown} min-w-[160px]`}>
                        <div className="px-3 py-1.5 text-[10px] font-semibold text-gray-400 uppercase tracking-wider border-b border-gray-100">{t('label.deliveryStatus')}</div>
                        <div className="py-1">
                          <button
                            type="button"
                            onClick={() => { setDeliveryStatusFilter('All'); setShowDeliveryStatusFilterMenu(false); }}
                            className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 ${deliveryStatusFilter === 'All' ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}
                          >
                            {t('common.all')}
                          </button>
                          {[
                            { value: 'Not Started', label: t('deliveryStatus.NotStarted') },
                            { value: 'Delivering', label: t('deliveryStatus.Delivering') },
                            { value: 'Completed', label: t('deliveryStatus.Completed') },
                            { value: 'On Hold', label: t('deliveryStatus.OnHold') },
                          ].map((opt) => (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => { setDeliveryStatusFilter(opt.value); setShowDeliveryStatusFilterMenu(false); }}
                              className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 ${deliveryStatusFilter === opt.value ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </th>
                  <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('table.health')}</th>
                  <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('table.dates')}</th>
                  <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} text-right`}>{t('project.list.members')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredProjects.map(project => (
                  <tr
                    key={project.id}
                    onClick={() => handleRowClick(project)}
                    className={`${STANDARD_CARD_LIST_STYLES.listRow} group relative`}
                  >
                    <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                      <div>
                        <div className="font-semibold text-gray-800 flex items-center gap-2">
                          {project.name}
                          {project.unfinishedTaskCount && project.unfinishedTaskCount > 0 ? (
                            <span className="flex items-center justify-center min-w-[20px] h-5 px-1.5 text-[10px] font-bold text-white bg-red-500 rounded-full shadow-sm" title={`${project.unfinishedTaskCount} ${t('project.list.unfinishedTasks')}`}>
                              {project.unfinishedTaskCount}
                            </span>
                          ) : null}
                        </div>
                        <div className="text-xs text-gray-500 truncate max-w-xs">{project.description}</div>
                        {getSignalBadges(project)}
                        {/* Product Line Tags */}
                        {project.productLineIds && project.productLineIds.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1.5">
                            {project.productLineIds.map(lineId => {
                              const line = productLines.find(pl => pl.id === lineId);
                              if (!line) return null;
                              return (
                                <div key={lineId} className="inline-flex items-center gap-1 px-2 py-0.5 bg-blue-50 text-blue-700 rounded text-xs font-medium">
                                  {line.logo_url && (
                                    <img
                                      src={line.logo_url}
                                      alt=""
                                      className="w-3 h-3 object-contain rounded"
                                    />
                                  )}
                                  <span>{line.name}</span>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </td>
                    <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                      <div
                        className="flex items-center gap-3 cursor-pointer hover:text-blue-600 transition-colors"
                        onMouseEnter={(e) => handleMouseEnter(e, project.id)}
                        onMouseLeave={handleMouseLeave}
                      >
                        {(() => {
                          const customer = customerMap.get(project.customerId);
                          return (
                            <div className="w-10 h-10 rounded-lg bg-gray-50 border border-gray-100 flex items-center justify-center overflow-hidden shrink-0 shadow-sm">
                              {customer?.logo ? (
                                <img
                                  src={customer.logo}
                                  alt={customer.companyName}
                                  className="w-full h-full object-cover"
                                  loading="lazy"
                                  decoding="async"
                                />
                              ) : (
                                <span className="text-sm font-bold text-gray-400">
                                  {(project.customerShortName || project.customerName || '?').charAt(0).toUpperCase()}
                                </span>
                              )}
                            </div>
                          );
                        })()}
                        <div>
                          {project.customerShortName && (
                            <div className="font-bold text-gray-900 text-base">{project.customerShortName}</div>
                          )}
                          <div className={`text-xs ${project.customerShortName ? 'text-gray-500' : 'text-gray-700 font-medium'}`}>
                            {project.customerName}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                      <div className="flex items-center gap-1.5 whitespace-nowrap flex-wrap">
                        <StatusBadge status={project.salesPhase} />
                        <StatusBadge status={project.deliveryStatus} />
                        {project.stageChecklistWarning ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-orange-100 text-orange-700">
                            <AlertCircle size={11} />
                            {t('project.list.signal.checklistWarning')}
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                      <div className="flex flex-col gap-1">
                        <div className="flex items-center gap-1.5">
                          <HealthScoreBadge score={project.healthScore ?? 100} title={(project.healthScoreReasons || []).join(' | ')} />
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium bg-indigo-100 text-indigo-700">
                            {t('project.p1.winProbability')}: {project.winProbability ?? '-'}%
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium bg-cyan-100 text-cyan-700">
                            {t('project.p1.stakeholderCoverage')}: {project.stakeholderCoveragePct ?? 0}%
                          </span>
                          <RiskBadge risk={project.forecastRisk === 'High' ? t('project.p1.forecast.high') : project.forecastRisk === 'Medium' ? t('project.p1.forecast.medium') : t('project.p1.forecast.low')} size="xs" />
                        </div>
                      </div>
                    </td>
                    <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-sm text-gray-600 whitespace-nowrap`}>
                      <div className="flex items-center gap-2 whitespace-nowrap">
                        <Calendar size={14} className="text-gray-400 shrink-0" />
                        <span className="whitespace-nowrap">
                          {project.startDate} - {project.endDate}
                        </span>
                      </div>
                    </td>
                    {/* Combined Members & Actions Column */}
                    <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-sm text-gray-600 text-right relative`}>
                      <div className="flex items-center justify-end gap-1.5 truncate max-w-xs" title={getMemberNames(project)}>
                        <Users size={14} className="text-gray-400 shrink-0" />
                        <span>{project.members?.length || 0}{t('project.list.membersCount')}</span>
                      </div>

                      {/* Floating Action Buttons Overlay */}
                      <div className="absolute inset-y-0 right-6 flex items-center justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity bg-gradient-to-l from-white via-white to-transparent pl-12">
                        <button
                          onClick={(e) => handleFollowUp(e, project)}
                          className={`${STANDARD_CARD_LIST_STYLES.hoverActionLabelButton} text-blue-600 bg-blue-50 border border-blue-200 hover:bg-blue-100 shadow-sm`}
                          title={t('project.list.followUp')}
                        >
                          <MessageSquare size={14} /> {t('project.list.followUp')}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {!loading && filteredProjects.length === 0 && (
                  <tr>
                    <td colSpan={6} className={`${STANDARD_CARD_LIST_STYLES.listCell} py-12 text-center text-gray-500`}>
                      {t('project.list.noProjects')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </StandardCardList>
      </div>

      <ProjectDrawer
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        initialProject={editingProject}
        onSave={handleSave}
        onDelete={handleDeleteProject}
        isSaving={isSaving}
        initialTab={drawerInitialTab}

      />

      <CustomerHoverPopup
        customer={hoveredCustomer}
        position={popupPosition}
      />

      <ProjectEventTagManager
        isOpen={isTagManagerOpen}
        onClose={() => setIsTagManagerOpen(false)}
      />
    </>
  );
};

export default ProjectList;
