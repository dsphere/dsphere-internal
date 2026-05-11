
import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { Barcode, ShoppingCart, Wallet, Tag, Boxes } from 'lucide-react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import TabSelector from '../uicontrols/TabSelector';
import { useLanguage } from '../../contexts/useLanguage';
import { useAuth } from '../../contexts/useAuth';
import { api } from '../../services/api';
import { Order } from '../../types';
import QuoteList from '../quote/QuoteList';
import OrderList from '../order/OrderList';
import DunPaymentList from './DunPaymentList';
import PriceManagement from './PriceManagement';
import { canViewPageTab } from '../../utils/accessControl';
import { SALES_TAB_KEY, type SalesTabId } from '../../constants/permissions';

const SalesManagement: React.FC = () => {
    const { t } = useLanguage();
    const { user } = useAuth();
    const allowedSalesTabs = useMemo(() => {
        const all: SalesTabId[] = ['QUOTES', 'ORDERS', 'DUN_PAYMENT', 'PRICE', 'SALES_MODULE'];
        return all.filter((id) => canViewPageTab(user, SALES_TAB_KEY, id));
    }, [user]);
    const navigate = useNavigate();
    const location = useLocation();

    // Determine active tab based on URL
    const getActiveTab = () => {
        const path = location.pathname;
        if (path.includes('/sales/orders')) return 'ORDERS';
        if (path.includes('/sales/quotes')) return 'QUOTES';
        if (path.includes('/sales/dun')) return 'DUN_PAYMENT';
        if (path.includes('/sales/module')) return 'SALES_MODULE';
        if (path.includes('/sales/price')) return 'PRICE';
        return 'QUOTES'; // Default
    };

    const [overrideActiveTab, setOverrideActiveTab] = useState<string | null>(null);
    const activeTab = overrideActiveTab ?? getActiveTab();

    const [dunCount, setDunCount] = useState(0);
    const isMounted = useRef(true);

    useEffect(() => {
        isMounted.current = true;
        return () => { isMounted.current = false; };
    }, []);

    const loadDunCount = useCallback(async () => {
        try {
            const orders = await api.getOrders();
            if (!isMounted.current) return;
            let count = 0;
            orders.forEach((order: Order) => {
                const schedule = order.paymentSchedule || [];
                const received = order.receivedPayment || 0;

                if (schedule.length > 0) {
                    const sortedSchedule = [...schedule].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
                    let runningTotal = 0;
                    sortedSchedule.forEach(item => {
                        const itemStart = runningTotal;
                        const itemEnd = runningTotal + item.amount;
                        runningTotal += item.amount;

                        if (received < itemEnd) {
                            const paidForThisItem = Math.max(0, received - itemStart);
                            const outstanding = item.amount - paidForThisItem;
                            if (outstanding > 0.01) count++;
                        }
                    });
                } else {
                    const outstanding = order.totalPrice - received;
                    if (outstanding > 0.01) count++;
                }
            });
            setDunCount(count);
        } catch (e) {
            console.error("Failed to load dun count", e);
        }
    }, []);

    useEffect(() => {
        loadDunCount();
    }, [loadDunCount]);
    
    // Clear override when location changes (real navigation)
    useEffect(() => {
        setOverrideActiveTab(null);
    }, [location.pathname]);

    const tabs = useMemo(() => {
        const byId: Record<SalesTabId, { id: string; label: string; icon: React.ReactNode; count?: number }> = {
            QUOTES: { id: 'QUOTES', label: t('sidebar.quotes'), icon: <Barcode size={18} /> },
            ORDERS: { id: 'ORDERS', label: t('sidebar.orders'), icon: <ShoppingCart size={18} /> },
            DUN_PAYMENT: { id: 'DUN_PAYMENT', label: t('sidebar.dun'), icon: <Wallet size={18} />, count: dunCount },
            PRICE: { id: 'PRICE', label: t('sidebar.price'), icon: <Tag size={18} /> },
            SALES_MODULE: { id: 'SALES_MODULE', label: t('sidebar.salesModule') || 'Sales Module', icon: <Boxes size={18} /> },
        };
        return allowedSalesTabs.map((id) => byId[id]);
    }, [allowedSalesTabs, dunCount, t]);

    const effectiveActiveTab = useMemo(() => {
        if (allowedSalesTabs.length === 0) return activeTab;
        if (allowedSalesTabs.includes(activeTab as SalesTabId)) return activeTab;
        return allowedSalesTabs[0];
    }, [allowedSalesTabs, activeTab]);

    useEffect(() => {
        if (allowedSalesTabs.length === 0) return;
        if (allowedSalesTabs.includes(activeTab as SalesTabId)) return;
        const first = allowedSalesTabs[0];
        switch (first) {
            case 'QUOTES':
                navigate('/sales/quotes', { replace: true });
                break;
            case 'ORDERS':
                navigate('/sales/orders', { replace: true });
                break;
            case 'DUN_PAYMENT':
                navigate('/sales/dun', { replace: true });
                break;
            case 'PRICE':
                navigate('/sales/price', { replace: true });
                break;
            case 'SALES_MODULE':
                navigate('/sales/module', { replace: true });
                break;
        }
    }, [activeTab, allowedSalesTabs, navigate]);

    const handleTabChange = (tabId: string) => {
        setOverrideActiveTab(tabId);
        switch (tabId) {
            case 'QUOTES':
                navigate('/sales/quotes');
                break;
            case 'ORDERS':
                navigate('/sales/orders');
                break;
            case 'DUN_PAYMENT':
                navigate('/sales/dun');
                break;
            case 'PRICE':
                navigate('/sales/price');
                break;
            case 'SALES_MODULE':
                navigate('/sales/module');
                break;
        }
    };

    return (
        <div className="h-full flex flex-col">
            <div className="mb-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                <div>
                    <h2 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
                        <ShoppingCart className="text-indigo-600" size={24} />
                        {t('sidebar.sales')}
                    </h2>
                    <p className="text-gray-500 text-sm mt-1">{t('sales.subtitle')}</p>
                </div>
                {allowedSalesTabs.length > 1 && (
                    <div className="md:ml-auto">
                        <TabSelector
                            tabs={tabs}
                            activeTab={effectiveActiveTab}
                            onTabChange={handleTabChange}
                        />
                    </div>
                )}
            </div>
            <div className="flex-1 bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                {overrideActiveTab ? (
                    overrideActiveTab === 'QUOTES' ? (
                        <QuoteList />
                    ) : overrideActiveTab === 'ORDERS' ? (
                        <OrderList />
                    ) : overrideActiveTab === 'PRICE' ? (
                        <PriceManagement mode="rules" />
                    ) : overrideActiveTab === 'SALES_MODULE' ? (
                        <PriceManagement mode="features" />
                    ) : (
                        <DunPaymentList />
                    )
                ) : (
                    <Outlet />
                )}
            </div>
        </div>
    );
};

export default SalesManagement;
