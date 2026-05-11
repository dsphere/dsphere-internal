
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { Order, Customer, Quote } from '../../types';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { useAuth } from '../../contexts/useAuth';
import {
    Building2, Receipt, CreditCard, FolderOpen, Settings,
    FileText, Edit2, Server, Cloud, Database, Loader2, Plus
} from 'lucide-react';
import StandardSubPage from '../uicontrols/StandardSubPage';
import OrderDrawer from './OrderDrawer';
import OrderTabEditDrawer from './OrderTabEditDrawer';
import { ReadonlyBasicInfo, ReadonlyMode, ReadonlyQuotation, ReadonlyPayment } from './OrderDetailReadonly';
import OrderDocuments from './OrderDocuments';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import { reportUsage } from '../../utils/reportUsage';

type OrderDetailTab = 'BASIC' | 'MODE' | 'QUOTATION' | 'PAYMENT' | 'DOCUMENTS';

const TAB_STYLE_ACTIVE = 'border-blue-500 text-blue-600';
const TAB_STYLE_INACTIVE = 'border-transparent text-gray-500 hover:text-gray-700';
const TAB_BUTTON_CLASS = 'px-6 py-4 font-medium text-sm transition-colors border-b-2 whitespace-nowrap flex items-center gap-2';

interface CustomerDir {
    id: string;
    companyName: string;
    shortName?: string;
    logo?: string;
}

interface OrderDetailProps {
  className?: string;
}

const OrderDetail: React.FC<OrderDetailProps> = ({ className }) => {
    const { orderId } = useParams<{ orderId: string }>();
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const { t } = useLanguage();
    const { showNotification, showApiError } = useNotification();
    const { user } = useAuth();

    const [order, setOrder] = useState<Order | null>(null);
    const [customerDir, setCustomerDir] = useState<CustomerDir | null>(null);
    const [quote, setQuote] = useState<Quote | null>(null);
    const [loading, setLoading] = useState(true);

    // Lazy-loaded data for the edit drawer
    const [drawerCustomers, setDrawerCustomers] = useState<Customer[] | null>(null);
    const [drawerLoadingRef] = useState<{ current: boolean }>({ current: false });

    const activeTab = (searchParams.get('tab') as OrderDetailTab) || 'BASIC';
    const setActiveTab = useCallback((tab: string) => {
        setSearchParams(prev => {
            const next = new URLSearchParams(prev);
            next.set('tab', tab);
            return next;
        }, { replace: true });
    }, [setSearchParams]);

    const isDrawerOpen = searchParams.get('editOrder') === 'true';
    const setDrawerOpen = useCallback((open: boolean) => {
        setSearchParams(prev => {
            const next = new URLSearchParams(prev);
            if (open) next.set('editOrder', 'true');
            else next.delete('editOrder');
            return next;
        }, { replace: true });
    }, [setSearchParams]);

    const action = searchParams.get('action');
    const deleteOrderId = searchParams.get('deleteOrderId');
    const showDeleteConfirm = action === 'delete-order';

    type EditTab = 'MODE' | 'QUOTATION' | 'PAYMENT';
    const [editingTab, setEditingTab] = useState<EditTab | null>(null);

    useEffect(() => {
        let mounted = true;
        const loadData = async () => {
            if (!orderId) return;
            try {
                setLoading(true);
                const fetchedOrder = await api.getOrderById(orderId);
                if (!mounted) return;
                setOrder(fetchedOrder);

                const promises: Promise<any>[] = [
                    api.getCustomerDirectory([fetchedOrder.customerId]),
                ];
                if (fetchedOrder.quoteId) {
                    promises.push(api.getQuotes(fetchedOrder.customerId));
                }

                const results = await Promise.all(promises);
                if (!mounted) return;

                const customerRows: CustomerDir[] = results[0] || [];
                const matchedCustomer = customerRows.find(c => c.id === fetchedOrder.customerId) || null;
                setCustomerDir(matchedCustomer);

                if (fetchedOrder.quoteId && results[1]) {
                    const quotes: Quote[] = results[1];
                    const matched = quotes.find(q => String(q.id) === String(fetchedOrder.quoteId)) || null;
                    setQuote(matched);
                }
            } catch (err) {
                if (mounted) {
                    console.error('Failed to load order data', err);
                    showApiError(err, t('error.load.generic') || 'Failed to load');
                }
            } finally {
                if (mounted) setLoading(false);
            }
        };
        loadData();
        return () => { mounted = false; };
    }, [orderId]);

    // Lazy-load full customer list when the drawer opens
    useEffect(() => {
        if (!isDrawerOpen || drawerCustomers !== null || drawerLoadingRef.current) return;
        drawerLoadingRef.current = true;
        api.getCustomers().then(customers => {
            setDrawerCustomers(customers);
        }).catch(err => {
            console.error('Failed to load drawer data', err);
        }).finally(() => {
            drawerLoadingRef.current = false;
        });
    }, [isDrawerOpen, drawerCustomers]);

    const normalizedRole = String(user?.role || '').trim().toLowerCase();
    const isSalesUser = normalizedRole === 'sales';
    const normalizedUserName = String(user?.name || '').trim().toLowerCase();

    const aclCustomers = useMemo(() => {
        if (!drawerCustomers) return [];
        if (!isSalesUser) return drawerCustomers;
        return drawerCustomers.filter(c =>
            String(c.followingSalesMember || '').trim().toLowerCase() === normalizedUserName
        );
    }, [drawerCustomers, isSalesUser, normalizedUserName]);

    const handleSave = async (orderData: Partial<Order>) => {
        try {
            if (orderData.id) {
                const updated = await api.updateOrder(orderData as Order);
                setOrder(updated);
                reportUsage('SALES', 'edit');
                showNotification(t('order.notify.updateSuccess'), 'success');
            }
            setDrawerOpen(false);
        } catch (e) {
            console.error(e);
            showNotification(t('order.notify.updateFailed'), 'error');
        }
    };

    const handleTabEditSave = async (orderData: Partial<Order>) => {
        try {
            if (orderData.id) {
                const updated = await api.updateOrder(orderData as Order);
                setOrder(updated);
                if (updated.quoteId && updated.quoteId !== order?.quoteId) {
                    const quotes = await api.getQuotes(updated.customerId);
                    setQuote(quotes.find((q: Quote) => String(q.id) === String(updated.quoteId)) || null);
                }
                reportUsage('SALES', 'edit');
                showNotification(t('order.notify.updateSuccess'), 'success');
            }
            setEditingTab(null);
        } catch (e) {
            console.error(e);
            showNotification(t('order.notify.updateFailed'), 'error');
        }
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
            cancelDelete();
            showNotification(t('order.notify.deleteSuccess'), 'success');
            navigate('/sales/orders');
        } catch (e) {
            console.error(e);
            showNotification(t('order.notify.deleteFailed'), 'error');
        }
    };

    const getRemainingDays = (endDate?: string) => {
        if (!endDate) return null;
        const end = new Date(endDate);
        const now = new Date();
        now.setHours(0, 0, 0, 0);
        return Math.ceil((end.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
    };

    const getDeploymentIcon = (type?: string) => {
        if (type === 'On-Premises') return <Server size={14} className="text-gray-400" />;
        if (type === 'Semi-SaaS') return <Database size={14} className="text-purple-400" />;
        return <Cloud size={14} className="text-blue-400" />;
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center min-h-[400px]">
                <Loader2 className="animate-spin text-blue-600" size={32} />
            </div>
        );
    }

    if (!order) {
        return (
            <div className="flex flex-col items-center justify-center min-h-[400px] text-gray-500">
                <p className="text-lg font-medium">{t('orderList.noResults')}</p>
                <button
                    onClick={() => navigate('/sales/orders')}
                    className="mt-4 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                >
                    {t('order.btn.back')}
                </button>
            </div>
        );
    }

    const remainingDays = getRemainingDays(order.endDate);
    const isExpired = remainingDays !== null && remainingDays < 0;

    return (
        <>
            <StandardSubPage
                title={
                    <span className="flex items-center gap-2">
                        {customerDir?.shortName || customerDir?.companyName || order.companyName || t('orderList.title')}
                        <span className="text-gray-400 font-normal text-base">/ {order.projectName}</span>
                    </span>
                }
                onBack={() => navigate('/sales/orders')}
                headerMeta={
                    <div className="flex flex-wrap items-center gap-2 mt-1">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                            order.orderType === 'Renew' ? 'bg-green-100 text-green-700' :
                            order.orderType === 'Upgrade' ? 'bg-blue-100 text-blue-700' :
                            'bg-gray-100 text-gray-700'
                        }`}>
                            {t(`order.type.${(order.orderType || 'New').toLowerCase()}`)}
                        </span>
                        <span className="flex items-center gap-1 text-xs text-gray-600">
                            {getDeploymentIcon(order.deploymentType)} {order.deploymentType}
                        </span>
                        <span className="text-xs text-gray-500">
                            {t('order.detail.dateRange', { start: order.startDate, end: order.endDate })}
                        </span>
                        {remainingDays !== null && (
                            <span className={`px-2 py-0.5 rounded text-[10px] font-medium ${
                                isExpired ? 'bg-red-100 text-red-700' : 'bg-green-100 text-green-700'
                            }`}>
                                {isExpired ? t('order.status.expired') : `${remainingDays} ${t('table.remainingDays')}`}
                            </span>
                        )}
                    </div>
                }
                headerActions={
                    <div className="flex items-center gap-2">
                        {activeTab === 'DOCUMENTS' && (
                            <button
                                onClick={() => {
                                    setSearchParams(prev => {
                                        const next = new URLSearchParams(prev);
                                        next.set('documentId', 'new');
                                        return next;
                                    }, { replace: true });
                                }}
                                className="flex items-center gap-2 px-4 py-2 bg-teal-600 text-white rounded-lg hover:bg-teal-700 transition-colors font-medium text-sm shadow-sm"
                            >
                                <Plus size={18} /> <span className="hidden sm:inline">{t('order.documents.add')}</span>
                            </button>
                        )}
                        {(activeTab === 'MODE' || activeTab === 'QUOTATION' || activeTab === 'PAYMENT') && (
                            <button
                                onClick={() => setEditingTab(activeTab as EditTab)}
                                className="flex items-center gap-2 px-4 py-2 bg-teal-600 text-white rounded-lg hover:bg-teal-700 transition-colors font-medium text-sm shadow-sm"
                            >
                                <Edit2 size={14} />
                                <span className="hidden sm:inline">{t('common.edit')}</span>
                            </button>
                        )}
                        <button
                            onClick={() => setDrawerOpen(true)}
                            className="flex items-center gap-2 px-4 py-2 border border-gray-200 rounded-lg text-gray-600 hover:bg-gray-50 hover:text-gray-900 font-medium transition-colors shadow-sm text-sm"
                            title={t('common.detail')}
                        >
                            <FileText size={16} />
                            <span className="hidden sm:inline">{t('common.detail')}</span>
                        </button>
                    </div>
                }
                tabs={
                    <>
                        <button
                            onClick={() => setActiveTab('BASIC')}
                            className={`${TAB_BUTTON_CLASS} ${activeTab === 'BASIC' ? TAB_STYLE_ACTIVE : TAB_STYLE_INACTIVE}`}
                        >
                            <Building2 size={16} /> {t('order.step.basic')}
                        </button>
                        <button
                            onClick={() => setActiveTab('MODE')}
                            className={`${TAB_BUTTON_CLASS} ${activeTab === 'MODE' ? TAB_STYLE_ACTIVE : TAB_STYLE_INACTIVE}`}
                        >
                            <Settings size={16} /> {t('order.step.mode')}
                        </button>
                        <button
                            onClick={() => setActiveTab('QUOTATION')}
                            className={`${TAB_BUTTON_CLASS} ${activeTab === 'QUOTATION' ? TAB_STYLE_ACTIVE : TAB_STYLE_INACTIVE}`}
                        >
                            <Receipt size={16} /> {t('order.step.quotation')}
                        </button>
                        <button
                            onClick={() => setActiveTab('PAYMENT')}
                            className={`${TAB_BUTTON_CLASS} ${activeTab === 'PAYMENT' ? TAB_STYLE_ACTIVE : TAB_STYLE_INACTIVE}`}
                        >
                            <CreditCard size={16} /> {t('order.step.invoice')}
                        </button>
                        <button
                            onClick={() => setActiveTab('DOCUMENTS')}
                            className={`${TAB_BUTTON_CLASS} ${activeTab === 'DOCUMENTS' ? TAB_STYLE_ACTIVE : TAB_STYLE_INACTIVE}`}
                        >
                            <FolderOpen size={16} /> {t('order.step.documents')}
                        </button>
                    </>
                }
            >
                {activeTab === 'BASIC' && (
                    <ReadonlyBasicInfo order={order} customer={customerDir} t={t} />
                )}

                {activeTab === 'MODE' && (
                    <ReadonlyMode order={order} t={t} />
                )}

                {activeTab === 'QUOTATION' && (
                    <ReadonlyQuotation order={order} quote={quote} t={t} />
                )}

                {activeTab === 'PAYMENT' && (
                    <ReadonlyPayment order={order} t={t} />
                )}

                {activeTab === 'DOCUMENTS' && (
                    <OrderDocuments orderId={order.id} />
                )}
            </StandardSubPage>

            <OrderDrawer
                isOpen={isDrawerOpen}
                onClose={() => setDrawerOpen(false)}
                initialOrder={order}
                customers={aclCustomers}
                onSave={handleSave}
                onDelete={confirmDelete}
            />

            {editingTab && (
                <OrderTabEditDrawer
                    isOpen={!!editingTab}
                    tab={editingTab}
                    order={order}
                    onClose={() => setEditingTab(null)}
                    onSave={handleTabEditSave}
                />
            )}

            <ConfirmDialog
                isOpen={showDeleteConfirm}
                title={t('order.delete.confirm.title')}
                message={t('order.delete.confirm.message')}
                onConfirm={handleDelete}
                onCancel={cancelDelete}
            />

        </>
    );
};

export default OrderDetail;
