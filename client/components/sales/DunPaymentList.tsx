
import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { Order, Customer, MemberSimpleDirectoryMember } from '../../types';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { useAuth } from '../../contexts/useAuth';
import { hasApiPermission } from '../../utils/accessControl';
import { Wallet, CheckCircle2, Calendar, Building2 } from 'lucide-react';
import StandardCardList, { STANDARD_CARD_LIST_STYLES } from '../uicontrols/StandardCardList';
import PaymentCollectionDrawer from './PaymentCollectionDrawer';
import CustomerHoverPopup from '../customer/CustomerHoverPopup';
import { formatCurrency } from '../../utils/formatters';
import { getPrivateAvatarProxyUrl } from '../../utils/avatar';
import { reportUsage } from '../../utils/reportUsage';

interface DunItem {
    id: string; // scheduleId or orderId if no schedule
    order: Order;
    projectName: string;
    amount: number; // Outstanding amount for this item
    totalAmount: number; // Total amount for this item (schedule amount or order total)
    dueDate: string;
    isSchedule: boolean;
    percentagePaid: number;
}



interface DunPaymentListProps {
    onUpdate?: () => void;
}

const DunPaymentList: React.FC<DunPaymentListProps> = ({ onUpdate }) => {
    const { t } = useLanguage();
    const { showNotification, showApiError } = useNotification();
    const { user } = useAuth();
    const { orderId } = useParams<{ orderId: string }>();
    const navigate = useNavigate();
    const location = useLocation();

    const [orders, setOrders] = useState<Order[]>([]);
    const [customers, setCustomers] = useState<Customer[]>([]);
    const [memberMap, setMemberMap] = useState<Record<string, MemberSimpleDirectoryMember>>({});
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');

    // Drawer State derived from URL
    const [activeOrder, setActiveOrder] = useState<Partial<Order>>({});
    const [activeOutstanding, setActiveOutstanding] = useState(0);

    // Hover Popup State
    const [hoveredCustomer, setHoveredCustomer] = useState<Customer | null>(null);
    const [popupPosition, setPopupPosition] = useState<{ x: number, y: number } | null>(null);
    const hoverTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const handleMouseEnter = (e: React.MouseEvent, customer?: Customer) => {
        if (!customer) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const x = rect.left + rect.width + 10;
        const y = rect.top;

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
        loadData();
    }, []);

    // Sync URL with Drawer State
    useEffect(() => {
        if (!loading && orders.length > 0) {
            if (orderId) {
                const order = orders.find(o => o.id === orderId);
                if (order) {
                    setActiveOrder(order);
                    
                    // Try to get amount from state
                    if (location.state && typeof (location.state as any).amount === 'number') {
                        setActiveOutstanding((location.state as any).amount);
                    } else {
                        // Fallback: calculate total outstanding
                        const received = order.receivedPayment || 0;
                        setActiveOutstanding(Math.max(0, order.totalPrice - received));
                    }
                }
            } else {
                setActiveOrder({});
                setActiveOutstanding(0);
            }
        }
    }, [orderId, orders, loading, location.state]);

    const loadData = async () => {
        try {
            setLoading(true);
            const [fetchedOrders, fetchedCustomers, members] = await Promise.all([
                api.getOrders(),
                api.getCustomers(),
                api.getMemberSimpleDirectory().catch(() => [])
            ]);
            setOrders(fetchedOrders);
            setCustomers(fetchedCustomers);
            const map: Record<string, MemberSimpleDirectoryMember> = {};
            members.forEach((m: MemberSimpleDirectoryMember) => { map[m.name] = m; });
            setMemberMap(map);
            if (onUpdate) onUpdate();
        } catch (err) {
            console.error('Failed to load data', err);
            showApiError(err, t('error.load.generic') || 'Failed to load');
        } finally {
            setLoading(false);
        }
    };

    const isAdmin = hasApiPermission(user, 'SETTINGS', 'READ');
    const currentUserName = String(user?.name || '').trim();
    const aclOrders = isAdmin
        ? orders
        : orders.filter((o) => o.createdBy === currentUserName);

    const handleRowClick = (order: Order, outstandingAmount: number) => {
        navigate(order.id, { state: { amount: outstandingAmount } });
    };

    const handleSave = async (orderData: Partial<Order>) => {
        try {
            if (orderData.id) {
                const updated = await api.updateOrder(orderData as Order);
                setOrders(prev => prev.map(o => o.id === updated.id ? updated : o));
                reportUsage('SALES', 'edit');
            }
            navigate('/sales/dun');
            showNotification('Payment record updated successfully', 'success');
            if (onUpdate) onUpdate();
        } catch (e) {
            console.error(e);
            showNotification('Failed to update order', 'error');
        }
    };

    // Flatten orders into DunItems based on schedules
    const dunItems: DunItem[] = [];

    aclOrders.forEach(order => {
        const schedule = order.paymentSchedule || [];
        const received = order.receivedPayment || 0;
        const matchesSearch = order.projectName.toLowerCase().includes(searchTerm.toLowerCase()) ||
            (order.companyName || '').toLowerCase().includes(searchTerm.toLowerCase());

        if (!matchesSearch) return;

        if (schedule.length > 0) {
            // Sort by date
            const sortedSchedule = [...schedule].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
            let runningTotal = 0;

            sortedSchedule.forEach(item => {
                const itemStart = runningTotal;
                const itemEnd = runningTotal + item.amount;
                runningTotal += item.amount;

                // If received payment doesn't fully cover this schedule item
                if (received < itemEnd) {
                    const paidForThisItem = Math.max(0, received - itemStart);
                    const outstanding = item.amount - paidForThisItem;

                    if (outstanding > 0.01) {
                        dunItems.push({
                            id: item.id,
                            order: order,
                            projectName: `${order.projectName} (Installment)`,
                            amount: outstanding,
                            totalAmount: item.amount,
                            dueDate: item.date, // Maps to payment_schedule item date
                            isSchedule: true,
                            percentagePaid: (paidForThisItem / item.amount) * 100
                        });
                    }
                }
            });
        } else {
            // Fallback logic for orders without schedule
            const outstanding = order.totalPrice - received;
            if (outstanding > 0.01) {
                dunItems.push({
                    id: order.id,
                    order: order,
                    projectName: order.projectName,
                    amount: outstanding,
                    totalAmount: order.totalPrice,
                    dueDate: order.endDate || '-', // Maps to order.end_date as fallback
                    isSchedule: false,
                    percentagePaid: (received / order.totalPrice) * 100
                });
            }
        }
    });

    // Sort DunItems by Due Date (if available)
    dunItems.sort((a, b) => {
        if (a.dueDate === '-') return 1;
        if (b.dueDate === '-') return -1;
        return new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
    });

    return (
        <>
            <StandardCardList
                title={<>{t('dunList.title')} <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-600 text-xs font-bold ml-2">{dunItems.length}</span></>}
                titleIcon={<Wallet size={22} className="text-indigo-600" />}
                searchPlaceholder={t('orderList.searchPlaceholder')}
                searchValue={searchTerm}
                onSearchChange={setSearchTerm}
                onSearchClear={() => setSearchTerm('')}
            >
                <div className={STANDARD_CARD_LIST_STYLES.listWrapper}>
                    <table className={STANDARD_CARD_LIST_STYLES.listTable}>
                        <thead>
                            <tr className={STANDARD_CARD_LIST_STYLES.listHeadRow}>
                                <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('table.company')} / {t('table.project')}</th>
                                <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} whitespace-nowrap`}>{t('table.creator')}</th>
                                <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('table.dueDate')}</th>
                                <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} text-right`}>{t('table.totalPrice')}</th>
                                <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} text-right text-red-600`}>{t('dunList.outstanding')}</th>
                                <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} text-center`}>{t('table.actions')}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {dunItems.map(item => {
                                const customer = customers.find(c => c.id === item.order.customerId);
                                return (
                                    <tr
                                        key={`${item.order.id}-${item.id}`}
                                        className={STANDARD_CARD_LIST_STYLES.listRow}
                                        onClick={() => handleRowClick(item.order, item.amount)}
                                    >
                                        <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                                            <div className="flex items-start gap-3">
                                                <div className="w-10 h-10 rounded-lg bg-gray-50 border border-gray-100 flex items-center justify-center shrink-0 overflow-hidden">
                                                    {customer?.logo ? (
                                                        <img src={customer.logo} alt={customer.shortName} className="w-full h-full object-contain p-1" />
                                                    ) : (
                                                        <Building2 size={18} className="text-gray-300" />
                                                    )}
                                                </div>
                                                <div>
                                                    <div
                                                        className="font-semibold text-gray-800 w-fit"
                                                        onMouseEnter={(e) => handleMouseEnter(e, customer)}
                                                        onMouseLeave={handleMouseLeave}
                                                    >
                                                        {customer?.shortName || item.order.companyName}
                                                    </div>
                                                    <div className="text-xs text-blue-600 font-medium mb-1">
                                                        {item.projectName}
                                                    </div>
                                                </div>
                                            </div>
                                        </td>
                                        <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                                            {(() => {
                                                const creator = item.order.createdBy;
                                                const member = creator ? memberMap[creator] : null;
                                                const avatarUrl = getPrivateAvatarProxyUrl(member?.avatarUrl ?? undefined);
                                                return (
                                                    <div className="flex items-center gap-2">
                                                        {avatarUrl ? (
                                                            <img src={avatarUrl} alt={creator} className="w-6 h-6 rounded-full object-cover" />
                                                        ) : (
                                                            <span className="w-6 h-6 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-600 text-[10px] font-bold shrink-0">
                                                                {(creator || '?').charAt(0).toUpperCase()}
                                                            </span>
                                                        )}
                                                        <span className="text-sm text-gray-700 truncate">{creator || '-'}</span>
                                                    </div>
                                                );
                                            })()}
                                        </td>
                                        <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-sm text-gray-600`}>
                                            <div className="flex items-center gap-1.5">
                                                <Calendar size={14} className="text-gray-400" />
                                                <span className={item.dueDate !== '-' && new Date(item.dueDate) < new Date() ? 'text-red-600 font-medium' : ''}>
                                                    {item.dueDate}
                                                </span>
                                            </div>
                                        </td>
                                        <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-right`}>
                                            <div className="flex flex-col items-end">
                                                <span className="font-mono text-sm text-gray-600">¥{formatCurrency(item.totalAmount)}</span>
                                                <div className="w-16 h-1 bg-gray-200 rounded-full mt-1 overflow-hidden">
                                                    <div
                                                        className={`h-full rounded-full ${item.percentagePaid > 80 ? 'bg-green-500' : item.percentagePaid > 50 ? 'bg-yellow-500' : 'bg-red-500'}`}
                                                        style={{ width: `${item.percentagePaid}%` }}
                                                    ></div>
                                                </div>
                                            </div>
                                        </td>
                                        <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-right`}>
                                            <div className="font-bold text-red-600 font-mono">
                                                ¥{formatCurrency(item.amount)}
                                            </div>
                                        </td>
                                        <td className={`${STANDARD_CARD_LIST_STYLES.listCell} text-center`}>
                                            <button
                                                onClick={(e) => { e.stopPropagation(); handleRowClick(item.order, item.amount); }}
                                                className={STANDARD_CARD_LIST_STYLES.hoverActionLabelButton + ' bg-blue-100 text-blue-700 border border-blue-200 hover:bg-blue-200 shadow-sm mx-auto'}
                                            >
                                                <Wallet size={14} /> {t('dunList.collect')}
                                            </button>
                                        </td>
                                    </tr>
                                );
                            })}
                            {!loading && dunItems.length === 0 && (
                                <tr>
                                    <td colSpan={6} className="px-6 py-16 text-center text-gray-500">
                                        <div className="flex flex-col items-center justify-center">
                                            <div className="w-12 h-12 bg-green-100 text-green-600 rounded-full flex items-center justify-center mb-3">
                                                <CheckCircle2 size={24} />
                                            </div>
                                            <p className="font-medium">{t('dunList.noResults')}</p>
                                        </div>
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </StandardCardList>

            <PaymentCollectionDrawer
                isOpen={!!orderId}
                onClose={() => navigate('/sales/dun')}
                order={activeOrder}
                onSave={handleSave}
                defaultPaymentAmount={activeOutstanding}
            />

            <CustomerHoverPopup
                customer={hoveredCustomer}
                position={popupPosition}
            />
        </>
    );
};

export default DunPaymentList;
