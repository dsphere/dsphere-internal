
import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Order, Customer, MemberSimpleDirectoryMember, Quote } from '../../types';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { useAuth } from '../../contexts/useAuth';
import { hasApiPermission } from '../../utils/accessControl';
import { Plus, ShoppingCart } from 'lucide-react';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import PDFPreviewModal from '../uicontrols/PDFPreviewModal';
import StandardCardList, { STANDARD_CARD_LIST_STYLES } from '../uicontrols/StandardCardList';
import OrderTable from './OrderTable';
import OrderCreateDrawer from './OrderCreateDrawer';
import { reportUsage } from '../../utils/reportUsage';

interface OrderListProps {
  className?: string;
}

const OrderList: React.FC<OrderListProps> = ({ className }) => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t } = useLanguage();
  const { showNotification, showApiError } = useNotification();
  const { user } = useAuth();
  const [orders, setOrders] = useState<Order[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [memberMap, setMemberMap] = useState<Record<string, MemberSimpleDirectoryMember>>({});
  const [quoteUserCountByQuoteId, setQuoteUserCountByQuoteId] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);

  const urlSearchQuery = searchParams.get('q') || '';
  const orderTypeFilter = searchParams.get('type') ? searchParams.get('type')!.split(',') : [];
  const deploymentFilter = searchParams.get('deployment') ? searchParams.get('deployment')!.split(',') : [];
  const payModeFilter = searchParams.get('payMode') ? searchParams.get('payMode')!.split(',') : [];

  const [searchTerm, setSearchTerm] = useState(urlSearchQuery);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchTerm !== urlSearchQuery) {
        setSearchParams(prev => {
          const newParams = new URLSearchParams(prev);
          if (searchTerm) newParams.set('q', searchTerm);
          else newParams.delete('q');
          return newParams;
        }, { replace: true });
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [searchTerm, searchParams, urlSearchQuery, setSearchParams]);

  const updateFilter = (key: string, values: string[]) => {
    setSearchParams(prev => {
      const newParams = new URLSearchParams(prev);
      if (values.length > 0) newParams.set(key, values.join(','));
      else newParams.delete(key);
      return newParams;
    }, { replace: true });
  };

  const isCreateDrawerOpen = searchParams.get('create') === 'true';
  const [createPrefill, setCreatePrefill] = useState<Partial<Order>>({});

  const action = searchParams.get('action');
  const deleteOrderId = searchParams.get('deleteOrderId');
  const showDeleteConfirm = action === 'delete-order';

  const [showPdfPreview, setShowPdfPreview] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('');
  const [previewTitle, setPreviewTitle] = useState('');

  useEffect(() => {
    let mounted = true;
    loadData(mounted);
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const loadLinkedQuoteUserCounts = async () => {
      const ordersWithLinkedQuotes = orders.filter(
        (order) => Boolean(order.quoteId) && Boolean(order.customerId)
      );

      if (ordersWithLinkedQuotes.length === 0) {
        setQuoteUserCountByQuoteId({});
        return;
      }

      const customerIds = Array.from(new Set(ordersWithLinkedQuotes.map((order) => order.customerId)));

      try {
        const quoteLists = await Promise.all(
          customerIds.map((customerId) => api.getQuotes(customerId).catch(() => []))
        );

        if (cancelled) return;

        const nextMap: Record<string, number> = {};
        quoteLists.flat().forEach((quote) => {
          const typedQuote = quote as Quote;
          nextMap[String(typedQuote.id)] = Number(typedQuote.userCount ?? 0);
        });
        setQuoteUserCountByQuoteId(nextMap);
      } catch {
        if (!cancelled) {
          setQuoteUserCountByQuoteId({});
        }
      }
    };

    void loadLinkedQuoteUserCounts();
    return () => {
      cancelled = true;
    };
  }, [orders]);

  const loadData = async (mounted: boolean = true) => {
    try {
      setLoading(true);
      const [fetchedOrders, fetchedCustomers, members] = await Promise.all([
        api.getOrders(),
        api.getCustomers(),
        api.getMemberSimpleDirectory().catch(() => [])
      ]);
      if (mounted) {
        setOrders(fetchedOrders);
        setCustomers(fetchedCustomers);
        const map: Record<string, MemberSimpleDirectoryMember> = {};
        members.forEach((m: MemberSimpleDirectoryMember) => { map[m.name] = m; });
        setMemberMap(map);
      }
    } catch (err) {
      if (mounted) {
        console.error('Failed to load order data', err);
        showApiError(err, t('error.load.generic') || 'Failed to load');
      }
    } finally {
      if (mounted) {
        setLoading(false);
      }
    }
  };

  const openCreateDrawer = (prefill?: Partial<Order>) => {
    setCreatePrefill(prefill || {});
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      next.set('create', 'true');
      return next;
    }, { replace: true });
  };

  const closeCreateDrawer = () => {
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      next.delete('create');
      return next;
    }, { replace: true });
  };

  const handleAddNew = () => openCreateDrawer();

  const handleRowClick = (order: Order) => {
    navigate(order.id);
  };

  const handleRenew = (e: React.MouseEvent, order: Order) => {
    e.stopPropagation();

    let newStartDate = '';
    let newEndDate = '';

    if (order.endDate) {
      const prevEnd = new Date(order.endDate);
      const nextStart = new Date(prevEnd);
      nextStart.setDate(prevEnd.getDate() + 1);

      const nextEnd = new Date(nextStart);
      nextEnd.setFullYear(nextStart.getFullYear() + 1);
      nextEnd.setDate(nextEnd.getDate() - 1);

      newStartDate = nextStart.toISOString().split('T')[0];
      newEndDate = nextEnd.toISOString().split('T')[0];
    }

    openCreateDrawer({
      ...order,
      id: undefined,
      startDate: newStartDate,
      endDate: newEndDate,
      orderType: 'Renew',
      totalPrice: order.totalPrice,
      receivedPayment: 0,
      invoiceUrl: '',
      contractUrl: '',
      paymentSchedule: []
    });
  };

  const handleUpgrade = (e: React.MouseEvent, order: Order) => {
    e.stopPropagation();
    openCreateDrawer({
      ...order,
      id: undefined,
      orderType: 'Upgrade',
      userCount: 0,
      totalPrice: 0,
      receivedPayment: 0,
      invoiceUrl: '',
      contractUrl: '',
      paymentSchedule: []
    });
  };

  const confirmDelete = async (id: string) => {
    setSearchParams(prev => {
        const next = new URLSearchParams(prev);
        next.set('action', 'delete-order');
        next.set('deleteOrderId', id);
        return next;
    }, { replace: true });
  };

  const cancelDelete = () => {
      setSearchParams(prev => {
        const next = new URLSearchParams(prev);
        next.delete('action');
        next.delete('deleteOrderId');
        return next;
      }, { replace: true });
  };

  const handleDelete = async () => {
    if (!deleteOrderId) return;

    try {
      await api.deleteOrder(deleteOrderId);
      setOrders(prev => prev.filter(o => o.id !== deleteOrderId));
      cancelDelete();
      showNotification(t('order.notify.deleteSuccess'), 'success');
    } catch (e) {
      console.error(e);
      showNotification(t('order.notify.deleteFailed'), 'error');
    }
  };

  const handleSave = async (orderData: Partial<Order>) => {
    try {
      if (orderData.id) {
        const updated = await api.updateOrder(orderData as Order);
        setOrders(prev => prev.map(o => o.id === updated.id ? updated : o));
        reportUsage('SALES', 'edit');
        showNotification(t('order.notify.updateSuccess'), 'success');
        navigate('/sales/orders');
      } else {
        const created = await api.createOrder(orderData as Order);
        setOrders(prev => [created, ...prev]);
        reportUsage('SALES', 'create');
        showNotification(t('order.notify.createSuccess'), 'success');
        navigate(`/sales/orders/${created.id}`);
      }
    } catch (e) {
      console.error(e);
      showNotification(t('order.notify.updateFailed'), 'error');
    }
  };

  const handlePreviewDocument = (url: string) => {
    if (url.toLowerCase().endsWith('.pdf')) {
      setPreviewUrl(url);
      setPreviewTitle(url.includes('contract') ? t('order.contract.title') : t('order.invoice.title'));
      setShowPdfPreview(true);
    } else {
      window.open(url, '_blank');
    }
  };

  const filteredOrders = useMemo(() => orders.filter(o => {
    const customer = customers.find(c => c.id === o.customerId);
    const searchLower = searchTerm.toLowerCase();
    const matchesSearch = o.projectName.toLowerCase().includes(searchLower) ||
      (o.companyName || '').toLowerCase().includes(searchLower) ||
      (customer?.shortName || '').toLowerCase().includes(searchLower);

    const matchesType = orderTypeFilter.length === 0 || orderTypeFilter.includes(o.orderType);
    const matchesDeployment = deploymentFilter.length === 0 || deploymentFilter.includes(o.deploymentType);
    const matchesPayMode = payModeFilter.length === 0 || payModeFilter.includes(o.payMode);

    return matchesSearch && matchesType && matchesDeployment && matchesPayMode;
  }), [orders, customers, searchTerm, orderTypeFilter, deploymentFilter, payModeFilter]);

  const isAdmin = hasApiPermission(user, 'SETTINGS', 'READ');
  const currentUserName = String(user?.name || '').trim();

  const aclCustomers = customers;

  const aclFilteredOrders = useMemo(() => {
    if (isAdmin) return filteredOrders;
    return filteredOrders.filter((o) => o.createdBy === currentUserName);
  }, [filteredOrders, isAdmin, currentUserName]);

  const ordersWithLinkedQuoteUserCount = useMemo(() => {
    return aclFilteredOrders.map((order) => {
      const linkedQuoteUserCount = order.quoteId
        ? quoteUserCountByQuoteId[String(order.quoteId)]
        : undefined;
      if (linkedQuoteUserCount === undefined) return order;
      return {
        ...order,
        userCount: linkedQuoteUserCount
      };
    });
  }, [aclFilteredOrders, quoteUserCountByQuoteId]);

  return (
    <>
      <StandardCardList
        title={t('orderList.title')}
        titleIcon={<ShoppingCart size={22} className="text-indigo-600" />}
        searchPlaceholder={t('orderList.searchPlaceholder')}
        searchValue={searchTerm}
        onSearchChange={setSearchTerm}
        onSearchClear={() => setSearchTerm('')}
        headerActions={
          <button onClick={handleAddNew} className={STANDARD_CARD_LIST_STYLES.headerActionButtonPrimary}>
            <Plus size={18} /> <span className="hidden sm:inline">{t('orderList.addOrder')}</span>
          </button>
        }
      >
        <div className={STANDARD_CARD_LIST_STYLES.listWrapper}>
          <OrderTable
            orders={ordersWithLinkedQuoteUserCount}
            customers={aclCustomers}
            memberMap={memberMap}
            loading={loading}
            deploymentFilter={deploymentFilter}
            payModeFilter={payModeFilter}
            onChangeDeploymentFilter={(values) => updateFilter('deployment', values)}
            onChangePayModeFilter={(values) => updateFilter('payMode', values)}
            onRowClick={handleRowClick}
            onRenew={handleRenew}
            onUpgrade={handleUpgrade}
            onPreviewDocument={handlePreviewDocument}
          />
        </div>
      </StandardCardList>

      <OrderCreateDrawer
        isOpen={isCreateDrawerOpen}
        onClose={closeCreateDrawer}
        customers={aclCustomers}
        onSave={handleSave}
        prefill={createPrefill}
      />

      <ConfirmDialog
        isOpen={showDeleteConfirm}
        title={t('order.delete.confirm.title')}
        message={t('order.delete.confirm.message')}
        onConfirm={handleDelete}
        onCancel={cancelDelete}
      />

      <PDFPreviewModal
        isOpen={showPdfPreview}
        url={previewUrl}
        onClose={() => setShowPdfPreview(false)}
        title={previewTitle}
      />
    </>
  );
};

export default OrderList;
