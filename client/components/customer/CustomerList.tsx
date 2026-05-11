
import React, { useState, useRef, useEffect, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Customer, Order, Agency, CustomerDirectoryMember, ProductLine } from '../../types';
import { Building2, Handshake, FileText } from 'lucide-react';
import CustomerDrawer, { CustomerDrawerTab } from './CustomerDrawer';
import OrderCreateDrawer from '../order/OrderCreateDrawer';
import CustomerImportModal from './CustomerImportModal';
import ContactImportModal from './ContactImportModal';
import CustomerMarketingDocs from './CustomerMarketingDocs';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { useAuth } from '../../contexts/useAuth';
import CustomerListToolbar from './CustomerListToolbar';
import CustomerListTable from './CustomerListTable';
import CustomerHoverPopup from './CustomerHoverPopup';
import { applyCustomerView, applyStatusColumnFilter, useCustomerListQuery, useUpdateCustomerMutation } from '../../hooks/queries/customerQueries';
import { reportUsage } from '../../utils/reportUsage';
import { canSeeNavUi, canViewAllCustomers, hasPageActionPermission } from '../../utils/accessControl';
import { UI_NAV, PAGE_CUSTOMERS } from '../../constants/permissions';
import CardListFooterPager from '../uicontrols/CardListFooterPager';
import CustomerRegistrationMailConfigDrawer from './CustomerRegistrationMailConfigDrawer';

interface CustomerListProps {
  customers: Customer[];
  onSelectCustomer: (id: string) => void;
  onAddCustomer: (customer: Customer) => void;
  onUpdateCustomer: (customer: Customer) => void;
  onDeleteCustomer: (id: string) => void;
  onNavigateToProjects?: () => void;
}

const DEFAULT_CUSTOMER_STATUS_QUERY = '__exclude_churned__';

const CustomerList: React.FC<CustomerListProps> = ({ customers, onSelectCustomer, onAddCustomer, onUpdateCustomer, onDeleteCustomer, onNavigateToProjects }) => {
  const { t } = useLanguage();
  const { showNotification } = useNotification();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  type CustomerListTab = 'CUSTOMERS' | 'AGENCIES' | 'MARKETING_DOCS';
  const [overrideActiveTab, setOverrideActiveTab] = useState<CustomerListTab | null>(null);
  const activeTab: CustomerListTab = overrideActiveTab || ((searchParams.get('tab') as CustomerListTab) || 'CUSTOMERS');
  const canAccessAgencies = canSeeNavUi(user, UI_NAV.AGENCIES);
  const canAccessCustomers = canSeeNavUi(user, UI_NAV.CUSTOMERS);
  const canAccessMarketingDocs = hasPageActionPermission(user, PAGE_CUSTOMERS.TAB_MARKETING_DOCS);
  const canManageMailSettings = hasPageActionPermission(user, PAGE_CUSTOMERS.MAIL_SETTINGS_MANAGE);
  const canAccessCurrentTab =
    (activeTab === 'CUSTOMERS' && canAccessCustomers) ||
    (activeTab === 'AGENCIES' && canAccessAgencies) ||
    (activeTab === 'MARKETING_DOCS' && canAccessMarketingDocs);
  const customerListScope = canViewAllCustomers(user) ? 'all' : 'own';
  const searchTerm = searchParams.get('q') || '';
  const viewFilter = searchParams.get('view') || 'all';
  const quickFilter = searchParams.get('quick') || 'none';
  const [localSearchTerm, setLocalSearchTerm] = useState(searchTerm);
  const currentPage = parseInt(searchParams.get('page') || '1', 10);
  const pageSizeFromUrl = parseInt(searchParams.get('pageSize') || '10', 10);
  const itemsPerPage = [10, 20, 50, 100].includes(pageSizeFromUrl) ? pageSizeFromUrl : 10;
  const sortBy = searchParams.get('sortBy') || 'updated_at';
  const sortDir = (searchParams.get('sortDir') as 'asc' | 'desc') || 'desc';
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState(localSearchTerm);
  const [showStatusFilter, setShowStatusFilter] = useState(false);

  const statusFilterRaw = searchParams.get('statusFilter') || '';
  const statusFilter: string[] = statusFilterRaw ? statusFilterRaw.split(',') : [];
  const statusQuery = statusFilter.length > 0 ? statusFilter.join(',') : DEFAULT_CUSTOMER_STATUS_QUERY;
  const setStatusFilter = (keys: string[]) => {
    setSearchParams(prev => {
      const newParams = new URLSearchParams(prev);
      if (keys.length > 0) newParams.set('statusFilter', keys.join(','));
      else newParams.delete('statusFilter');
      newParams.delete('page');
      return newParams;
    }, { replace: true });
  };

  // Tab State
  const [agencies, setAgencies] = useState<Agency[]>([]);
  const [members, setMembers] = useState<CustomerDirectoryMember[]>([]);
  const [productLines, setProductLines] = useState<ProductLine[]>([]);
  const [loading, setLoading] = useState(false);

  // State Updaters
  const setActiveTab = (tab: CustomerListTab) => {
    setOverrideActiveTab(tab);
    setSearchParams(prev => {
      const newParams = new URLSearchParams(prev);
      newParams.set('tab', tab);
      newParams.delete('page'); // Reset page on tab change
      return newParams;
    }, { replace: true });
  };

  const setSearchTerm = (term: string) => {
    setLocalSearchTerm(term);
    setSearchParams(prev => {
      const newParams = new URLSearchParams(prev);
      if (term) newParams.set('q', term);
      else newParams.delete('q');
      newParams.delete('page');
      return newParams;
    }, { replace: true });
  };

  const setViewFilter = (view: string) => {
    setSearchParams(prev => {
      const newParams = new URLSearchParams(prev);
      if (view && view !== 'all') newParams.set('view', view);
      else newParams.delete('view');
      newParams.delete('page');
      return newParams;
    }, { replace: true });
  };

  const setQuickFilter = (filter: string) => {
    setSearchParams(prev => {
      const newParams = new URLSearchParams(prev);
      if (filter && filter !== 'none') newParams.set('quick', filter);
      else newParams.delete('quick');
      newParams.delete('page');
      return newParams;
    }, { replace: true });
  };

  const setCurrentPage = (page: number) => {
    setSearchParams(prev => {
      const newParams = new URLSearchParams(prev);
      newParams.set('page', Math.max(1, page).toString());
      return newParams;
    });
  };

  const setItemsPerPage = (size: number) => {
    setSearchParams(prev => {
      const newParams = new URLSearchParams(prev);
      newParams.set('pageSize', String(size));
      newParams.set('page', '1');
      return newParams;
    }, { replace: true });
  };

  const setSort = (field: string) => {
    setSearchParams(prev => {
      const newParams = new URLSearchParams(prev);
      const prevSortBy = newParams.get('sortBy') || 'updated_at';
      const prevSortDir = (newParams.get('sortDir') as 'asc' | 'desc') || 'desc';
      const nextSortDir: 'asc' | 'desc' = prevSortBy === field && prevSortDir === 'asc' ? 'desc' : 'asc';
      newParams.set('sortBy', field);
      newParams.set('sortDir', nextSortDir);
      newParams.delete('page');
      return newParams;
    }, { replace: true });
  };

  // Drawer State
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | Agency | null>(null);
  const [drawerTab, setDrawerTab] = useState<CustomerDrawerTab>('PROFILE');
  const [isSaving, setIsSaving] = useState(false);
  const [forceEditMode, setForceEditMode] = useState(false);

  // Import Modal State
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isImportContactModalOpen, setIsImportContactModalOpen] = useState(false);
  const [isMailConfigDrawerOpen, setIsMailConfigDrawerOpen] = useState(false);

  // Order Drawer State
  const [isOrderDrawerOpen, setIsOrderDrawerOpen] = useState(false);
  const [newOrderData, setNewOrderData] = useState<Partial<Order>>({});

  // Hover Popup State
  const [hoveredCustomer, setHoveredCustomer] = useState<Customer | null>(null);
  const [popupPosition, setPopupPosition] = useState<{ x: number, y: number } | null>(null);
  const hoverTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let mounted = true;
    if (activeTab === 'AGENCIES' && canAccessAgencies) {
      loadAgencies(mounted);
    }
    return () => { mounted = false; };
  }, [activeTab, canAccessAgencies]);

  useEffect(() => {
    if (activeTab === 'AGENCIES' && !canAccessAgencies && canAccessCustomers) {
      setActiveTab('CUSTOMERS');
    }
  }, [activeTab, canAccessAgencies, canAccessCustomers]);

  useEffect(() => {
    if (activeTab === 'CUSTOMERS' && !canAccessCustomers) {
      if (canAccessAgencies) setActiveTab('AGENCIES');
      else if (canAccessMarketingDocs) setActiveTab('MARKETING_DOCS');
    }
  }, [activeTab, canAccessAgencies, canAccessCustomers, canAccessMarketingDocs]);

  useEffect(() => {
    if (activeTab === 'MARKETING_DOCS' && !canAccessMarketingDocs) {
      if (canAccessCustomers) setActiveTab('CUSTOMERS');
      else if (canAccessAgencies) setActiveTab('AGENCIES');
    }
  }, [activeTab, canAccessMarketingDocs, canAccessCustomers, canAccessAgencies]);

  useEffect(() => {
    let mounted = true;
    const loadDirectories = async () => {
      try {
        const [memberData, productLineData] = await Promise.all([
          api.getCustomerDirectoryMembers(),
          api.getProductLines(),
        ]);
        if (!mounted) return;
        setMembers(memberData || []);
        setProductLines(Array.isArray(productLineData) ? productLineData : []);
      } catch (err) {
        console.error('Failed to load customer directories', err);
      }
    };
    loadDirectories();
    return () => {
      mounted = false;
    };
  }, [user]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchTerm(localSearchTerm);
    }, 300);
    return () => clearTimeout(timer);
  }, [localSearchTerm]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest('.filter-dropdown') && !target.closest('.filter-button')) {
        setShowStatusFilter(false);
      }
    };
    document.addEventListener('click', handler);
    return () => document.removeEventListener('click', handler);
  }, []);

  const customerQuery = useCustomerListQuery({
    page: currentPage,
    limit: itemsPerPage,
    search: debouncedSearchTerm || '',
    status: statusQuery,
    sortBy,
    sortDir,
    listScope: customerListScope,
    enabled: canAccessCustomers && activeTab === 'CUSTOMERS',
  });
  const updateCustomerMutation = useUpdateCustomerMutation();

  // Reset pagination when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab, searchTerm, viewFilter, quickFilter]);

  const loadAgencies = async (mounted: boolean = true) => {
    try {
      setLoading(true);
      const data = await api.getAgencies();
      if (mounted) {
        setAgencies(data);
      }
    } catch (err) {
      if (mounted) {
        console.error('Failed to load agencies', err);
        showNotification(t('agency.message.loadFailed'), 'error');
      }
    } finally {
      if (mounted) {
        setLoading(false);
      }
    }
  };

  const filteredAgencies = useMemo(() => agencies.filter(c => {
    const matchesSearch = (c.agencyName || c.companyName || '').toLowerCase().includes(localSearchTerm.toLowerCase()) ||
      (c.shortName || '').toLowerCase().includes(localSearchTerm.toLowerCase());
    return matchesSearch;
  }), [agencies, localSearchTerm]);

  const customersFromQuery = customerQuery.data?.data || [];
  const customersForList = useMemo(() => customersFromQuery, [customersFromQuery]);
  const statusColumnFiltered = useMemo(
    () => applyStatusColumnFilter(customersForList, statusFilter),
    [customersForList, statusFilter]
  );
  const viewFilteredCustomers = useMemo(
    () => applyCustomerView(statusColumnFiltered, viewFilter),
    [statusColumnFiltered, viewFilter]
  );
  const quickFilteredCustomers = useMemo(() => {
    if (quickFilter === 'recent') {
      const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
      return viewFilteredCustomers.filter(c => {
        if (!c.updatedAt) return false;
        const updated = new Date(c.updatedAt).getTime();
        return Number.isFinite(updated) && updated >= weekAgo;
      });
    }
    if (quickFilter === 'my_owner') {
      return viewFilteredCustomers.filter(c => c.followingSalesMember && user && c.followingSalesMember.toLowerCase().includes((user.name || '').toLowerCase()));
    }
    return viewFilteredCustomers;
  }, [viewFilteredCustomers, quickFilter, user]);

  // Pagination Logic
  const hasClientOnlyCustomerFilters = viewFilter !== 'all' || quickFilter !== 'none';
  const serverTotalCustomers = Number(customerQuery.data?.pagination?.total || 0);
  const totalItems = activeTab === 'CUSTOMERS'
    ? (!canAccessCustomers
        ? 0
        : (hasClientOnlyCustomerFilters ? quickFilteredCustomers.length : serverTotalCustomers))
    : (!canAccessAgencies ? 0 : filteredAgencies.length);
  const paginatedCustomers = quickFilteredCustomers;

  const paginatedAgencies = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filteredAgencies.slice(start, start + itemsPerPage);
  }, [filteredAgencies, currentPage, itemsPerPage]);

  const handleAddNew = () => {
    setEditingCustomer(null);
    setDrawerTab('PROFILE');
    setForceEditMode(true);
    setIsDrawerOpen(true);
  };

  const handleRowClick = (customer: Customer | Agency) => {
    if (activeTab === 'AGENCIES') {
      // Agency - Open drawer
      setEditingCustomer(customer);
      setDrawerTab('PROFILE');
      setForceEditMode(false);
      setIsDrawerOpen(true);
    } else {
      // Customer - Navigate to Detail (if clicked normally)
      onSelectCustomer(customer.id as string);
      navigate(`/customers/${customer.id}`);
    }
  };

  const handleCreateOrder = (e: React.MouseEvent, customer: Customer) => {
    e.stopPropagation();
    setNewOrderData({
      customerId: customer.id,
      projectName: '',
      requirement: '',
      startDate: '',
      endDate: '',
      deploymentType: 'SaaS',
      payMode: 'Annual',
      orderType: 'New',
      productFeatures: [],
      contractUrl: '',
      userCount: 0,
      totalPrice: 0,
      agreedUnitPrice: 0,
      receivedPayment: 0,
      invoiceUrl: ''
    });
    setIsOrderDrawerOpen(true);
  };

  const handleSaveOrder = async (orderData: Partial<Order>) => {
    try {
      await api.createOrder(orderData as Order);
      reportUsage('SALES', 'create');
      setIsOrderDrawerOpen(false);
      showNotification(t('settings.success'), 'success');
    } catch (e) {
      console.error(e);
      showNotification(t('customer.message.saveOrderFailed'), 'error');
    }
  };

  const handleSave = async (formData: Partial<Customer>) => {
    setIsSaving(true);
    try {
      if (activeTab === 'AGENCIES') {
        // Agency Save Logic
        if (editingCustomer) {
          const updated = await api.updateAgency({ ...editingCustomer, ...formData } as Agency);
          setAgencies(prev => prev.map(a => a.id === updated.id ? updated : a));
          reportUsage('AGENCY', 'edit');
          showNotification(t('agency.message.updated'), 'success');
        } else {
          const created = await api.createAgency(formData as Agency);
          setAgencies(prev => [created, ...prev]);
          reportUsage('AGENCY', 'create');
          showNotification(t('agency.message.created'), 'success');
        }
      } else {
        // Customer Save Logic
        if (editingCustomer) {
          const updated = await api.updateCustomer({ ...editingCustomer, ...formData } as Customer);
          onUpdateCustomer(updated);
          reportUsage('LIST', 'edit');
          await customerQuery.refetch();
          showNotification(t('customer.message.updated'), 'success');
        } else {
          const created = await api.createCustomer(formData as Omit<Customer, 'id' | 'contacts' | 'interactions'>);
          onAddCustomer(created);
          reportUsage('LIST', 'create');
          if (activeTab === 'CUSTOMERS') {
            setCurrentPage(1);
          }
          await customerQuery.refetch();
          showNotification(t('customer.message.created'), 'success');
        }
      }
      setIsDrawerOpen(false);
    } catch (error) {
      console.error("Failed to save", error);
      showNotification(t('customer.message.saveFailed'), 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      if (activeTab === 'AGENCIES') {
        await api.deleteAgency(id);
        setAgencies(prev => prev.filter(a => a.id !== id));
        showNotification(t('agency.message.deleted'), 'success');
      } else {
        await onDeleteCustomer(id); // Use prop function for consistency
      }
      setIsDrawerOpen(false);
    } catch (e) {
      console.error(e);
      showNotification(t('customer.message.deleteFailed'), 'error');
    }
  };

  const handleInlineUpdate = async (customerId: string, patch: Partial<Customer>) => {
    try {
      await updateCustomerMutation.mutateAsync({ customerId, patch });
      showNotification(t('customer.message.updatedInline'), 'success');
    } catch (error) {
      console.error('Inline update failed', error);
      showNotification(t('customer.message.updateFailed'), 'error');
    }
  };

  const handleBatchImport = async (data: any[]) => {
    try {
      await api.batchCreateCustomers(data);
      showNotification(t('customer.message.importedCustomers').replace('{count}', String(data.length)), 'success');
      // Reload page to reflect changes properly from backend
      setTimeout(() => window.location.reload(), 1000);
    } catch (e) {
      console.error(e);
      throw e; // Modal catches this
    }
  };

  const handleBatchContactImport = async (data: any[]) => {
    try {
      const res = await api.batchCreateContacts(data);
      let msg = t('customer.message.importedContacts').replace('{count}', String(res.count));
      if (res.skipped > 0) msg += ` ${t('customer.message.skippedContacts').replace('{count}', String(res.skipped))}`;
      showNotification(msg, 'success');
      setTimeout(() => window.location.reload(), 1000);
    } catch (e) {
      console.error(e);
      throw e;
    }
  };

  // Hover Handlers
  const handleMouseEnter = (e: React.MouseEvent, customer: Customer) => {
    if (activeTab === 'AGENCIES') return; // Disable hover for agencies
    const rect = e.currentTarget.getBoundingClientRect();
    const x = rect.left + rect.width + 10; // 10px offset to the right
    const y = rect.top;

    // Clear any existing timeout
    if (hoverTimeoutRef.current) clearTimeout(hoverTimeoutRef.current);

    // Small delay to prevent flickering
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

  return (
    <>
      <div className="space-y-6 animate-fade-in">
        {/* Header & Tabs */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
              <Building2 className="text-blue-600" size={28} />
              {t('sidebar.customers')}
            </h1>
            <p className="text-gray-500 text-sm mt-1">{t('customer.list.subtitle') || 'Manage your customer relationships and agency partners.'}</p>
          </div>

          <div className="flex bg-white p-1 rounded-xl border border-gray-200 shadow-sm overflow-x-auto">
            <button
              onClick={() => setActiveTab('CUSTOMERS')}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all whitespace-nowrap ${activeTab === 'CUSTOMERS'
                ? 'bg-blue-600 text-white shadow-md'
                : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                }`}
            >
              <Building2 size={18} />
              {t('sidebar.customers')}
            </button>
            <button
              onClick={() => setActiveTab('AGENCIES')}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all whitespace-nowrap ${activeTab === 'AGENCIES'
                ? 'bg-purple-600 text-white shadow-md'
                : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                }`}
            >
              <Handshake size={18} />
              {t('agency.title')}
            </button>
            {canAccessMarketingDocs && (
              <button
                onClick={() => setActiveTab('MARKETING_DOCS')}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all whitespace-nowrap ${activeTab === 'MARKETING_DOCS'
                  ? 'bg-teal-600 text-white shadow-md'
                  : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                  }`}
              >
                <FileText size={18} />
                {t('customer.marketingDocs.title')}
              </button>
            )}
          </div>
        </div>

        {activeTab === 'MARKETING_DOCS' ? (
          <CustomerMarketingDocs />
        ) : (
        <div className="bg-white rounded-xl shadow-md overflow-hidden min-h-[600px] flex flex-col relative">
          <CustomerListToolbar
            t={t}
            activeTab={activeTab as 'CUSTOMERS' | 'AGENCIES'}
            allowTabActions={canAccessCurrentTab}
            searchTerm={searchTerm}
            onSearchChange={setSearchTerm}
            viewFilter={viewFilter}
            onViewFilterChange={setViewFilter}
            quickFilter={quickFilter}
            onQuickFilterChange={setQuickFilter}
            onImportCustomers={() => setIsImportModalOpen(true)}
            onImportContacts={() => setIsImportContactModalOpen(true)}
            onAdd={handleAddNew}
            canManageMailSettings={canManageMailSettings}
            onOpenMailSettings={() => setIsMailConfigDrawerOpen(true)}
          />

          {canAccessCurrentTab ? (
          <CustomerListTable
            t={t}
            activeTab={activeTab as 'CUSTOMERS' | 'AGENCIES'}
            customers={paginatedCustomers}
            agencies={paginatedAgencies}
            members={members}
            productLines={productLines}
            loading={activeTab === 'CUSTOMERS' ? customerQuery.isLoading : loading}
            sortBy={sortBy}
            sortDir={sortDir}
            onSort={activeTab === 'CUSTOMERS' ? setSort : undefined}
            onRowClick={handleRowClick}
            onCreateOrder={handleCreateOrder}
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
            onInlineUpdate={handleInlineUpdate}
            statusFilter={statusFilter}
            showStatusFilter={showStatusFilter}
            onToggleStatusFilter={(e) => {
              e.stopPropagation();
              setShowStatusFilter(prev => !prev);
            }}
            onStatusFilterChange={setStatusFilter}
          />
          ) : (
            <div className="flex flex-col items-center justify-center min-h-[400px] px-6 text-center text-gray-500 border-t border-gray-100">
              <p className="text-sm">{t('customer.tab.noAccess')}</p>
            </div>
          )}

          <CardListFooterPager
            totalItems={totalItems}
            currentPage={currentPage}
            pageSize={itemsPerPage}
            onPageChange={setCurrentPage}
            onPageSizeChange={setItemsPerPage}
            labels={{
              showing: t('common.showing'),
              to: t('common.to'),
              of: t('common.of'),
              results: t('common.results'),
              page: t('common.page'),
              go: t('customerList.pagination.go'),
            }}
          />
        </div>
        )}
      </div>

      {/* Hover Popup */}
      <CustomerHoverPopup
        customer={activeTab === 'CUSTOMERS' ? hoveredCustomer : null}
        position={popupPosition}
      />

      {/* Unified Drawer */}
      <CustomerDrawer
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        initialCustomer={editingCustomer}
        initialTab={drawerTab}
        initialEditMode={forceEditMode}
        onSave={handleSave}
        onUpdate={onUpdateCustomer}
        onDelete={handleDelete}
        isSaving={isSaving}
        defaultValues={activeTab === 'AGENCIES' ? { salesChannel: 'Agency Factor' } : { salesChannel: 'Direct Selling' }}
        isAgencyView={activeTab === 'AGENCIES'}
        onNavigateToProjects={onNavigateToProjects}
      />

      <OrderCreateDrawer
        isOpen={isOrderDrawerOpen}
        onClose={() => setIsOrderDrawerOpen(false)}
        customers={customers}
        onSave={handleSaveOrder}
        prefill={newOrderData}
      />

      <CustomerImportModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onImport={handleBatchImport}
      />

      <ContactImportModal
        isOpen={isImportContactModalOpen}
        onClose={() => setIsImportContactModalOpen(false)}
        onImport={handleBatchContactImport}
      />

      {canManageMailSettings ? (
        <CustomerRegistrationMailConfigDrawer
          isOpen={isMailConfigDrawerOpen}
          onClose={() => setIsMailConfigDrawerOpen(false)}
        />
      ) : null}
    </>
  );
};

export default CustomerList;
