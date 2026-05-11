
import React, { useState, useRef, useEffect } from 'react';
import { Order, Customer, MemberSimpleDirectoryMember } from '../../types';
import { useLanguage } from '../../contexts/useLanguage';
import { RefreshCw, ArrowUpCircle, Server, Cloud, Database, Building2, ArrowUpDown, ChevronUp, ChevronDown, Filter, CheckCircle2 } from 'lucide-react';
import { formatCurrency } from '../../utils/formatters';
import CustomerHoverPopup from '../customer/CustomerHoverPopup';
import { STANDARD_CARD_LIST_STYLES } from '../uicontrols/StandardCardList';
import UserNameAvatar from '../uicontrols/UserNameAvatar';


interface OrderTableProps {
    orders: Order[];
    onRowClick: (order: Order) => void;
    onRenew: (e: React.MouseEvent, order: Order) => void;
    onUpgrade: (e: React.MouseEvent, order: Order) => void;
    onPreviewDocument?: (url: string) => void;
    loading?: boolean;
    customers?: Customer[];
    memberMap?: Record<string, MemberSimpleDirectoryMember>;
    deploymentFilter: string[];
    payModeFilter: string[];
    onChangeDeploymentFilter: (values: string[]) => void;
    onChangePayModeFilter: (values: string[]) => void;
}

const OrderTable: React.FC<OrderTableProps> = ({
    orders,
    customers,
    memberMap = {},
    onRowClick,
    onRenew,
    onUpgrade,
    onPreviewDocument,
    loading,
    deploymentFilter,
    payModeFilter,
    onChangeDeploymentFilter,
    onChangePayModeFilter
}) => {
    const { t } = useLanguage();

    // Hover Popup State
    const [hoveredCustomer, setHoveredCustomer] = useState<Customer | null>(null);
    const [popupPosition, setPopupPosition] = useState<{ x: number, y: number } | null>(null);
    const hoverTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    // Sorting State
    const [sortConfig, setSortConfig] = useState<{ key: string, direction: 'asc' | 'desc' } | null>(null);
    const [showDeploymentFilter, setShowDeploymentFilter] = useState(false);
    const [showPayModeFilter, setShowPayModeFilter] = useState(false);

    const handleSort = (key: string) => {
        let direction: 'asc' | 'desc' = 'asc';
        if (sortConfig && sortConfig.key === key && sortConfig.direction === 'asc') {
            direction = 'desc';
        }
        setSortConfig({ key, direction });
    };

    const sortedOrders = React.useMemo(() => {
        if (!sortConfig) return orders;
        return [...orders].sort((a, b) => {
            if (sortConfig.key === 'remainingDays') {
                // Sort by endDate efficiently
                if (!a.endDate) return 1;
                if (!b.endDate) return -1;
                return sortConfig.direction === 'asc'
                    ? a.endDate.localeCompare(b.endDate)
                    : b.endDate.localeCompare(a.endDate);
            }
            return 0;
        });
    }, [orders, sortConfig]);

    useEffect(() => {
        if (!showDeploymentFilter && !showPayModeFilter) return;
        const handleClickOutside = (event: MouseEvent) => {
            const target = event.target as HTMLElement;
            if (!target.closest('.filter-dropdown') && !target.closest('.filter-button')) {
                setShowDeploymentFilter(false);
                setShowPayModeFilter(false);
            }
        };
        const timeoutId = setTimeout(() => {
            document.addEventListener('mousedown', handleClickOutside);
        }, 10);
        return () => {
            clearTimeout(timeoutId);
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, [showDeploymentFilter, showPayModeFilter]);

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

    const getStatus = (endDate?: string) => {
        if (!endDate) return null;
        const today = new Date().toISOString().split('T')[0];
        return endDate < today ? 'expired' : 'inService';
    };

    const getDeploymentIcon = (type: string) => {
        if (type === 'On-Premises') return <Server size={14} className="text-gray-400" />;
        if (type === 'Semi-SaaS') return <Database size={14} className="text-purple-400" />;
        return <Cloud size={14} className="text-blue-400" />;
    };

    const getPayModeStyle = (mode: string) => {
        if (mode === 'Annual') return 'bg-purple-100 text-purple-700';
        if (mode === 'OneTime') return 'bg-orange-100 text-orange-700';
        if (mode === 'Installment') return 'bg-teal-100 text-teal-700';
        return 'bg-gray-100 text-gray-700';
    };

    const getPayModeLabel = (mode: string) => {
        if (mode === 'Annual') return t('order.form.payMode.annual');
        if (mode === 'OneTime') return t('order.form.payMode.onetime');
        if (mode === 'Installment') return t('order.form.payMode.installment');
        return mode;
    };

    const getRemainingDays = (endDate?: string) => {
        if (!endDate) return null;
        const end = new Date(endDate);
        const now = new Date();
        now.setHours(0, 0, 0, 0); // Reset time to start of day for accurate day diff
        const diffTime = end.getTime() - now.getTime();
        return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    };

    return (
        <>
            <table className={STANDARD_CARD_LIST_STYLES.listTable}>
                    <thead>
                        <tr className={STANDARD_CARD_LIST_STYLES.listHeadRow}>
                            <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} w-[240px]`}>{t('table.company')} / {t('table.project')}</th>
                            <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} relative whitespace-nowrap overflow-visible`}>
                                <div className="flex items-center gap-1">
                                    <span>{t('table.deployment')}</span>
                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            setShowDeploymentFilter(!showDeploymentFilter);
                                            setShowPayModeFilter(false);
                                        }}
                                        className={`${STANDARD_CARD_LIST_STYLES.filterButton} ${deploymentFilter.length > 0 ? 'text-blue-600' : ''}`}
                                    >
                                        <Filter size={14} />
                                    </button>
                                </div>
                                {showDeploymentFilter && (
                                    <div className={`${STANDARD_CARD_LIST_STYLES.filterDropdown} min-w-[180px]`}>
                                        <div className="py-1 flex flex-col">
                                            <button
                                                type="button"
                                                onClick={() => onChangeDeploymentFilter([])}
                                                className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 ${deploymentFilter.length === 0 ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}
                                            >
                                                {t('common.all')}
                                            </button>
                                            {(['SaaS', 'On-Premises', 'Semi-SaaS'] as const).map((value) => {
                                                const selected = deploymentFilter.includes(value);
                                                return (
                                                    <button
                                                        type="button"
                                                        key={value}
                                                        onClick={() => {
                                                            const next = selected
                                                                ? deploymentFilter.filter((x) => x !== value)
                                                                : [...deploymentFilter, value];
                                                            onChangeDeploymentFilter(next);
                                                        }}
                                                        className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 flex items-center justify-between ${selected ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}
                                                    >
                                                        <span>{value}</span>
                                                        {selected && <CheckCircle2 size={12} />}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}
                            </th>
                            <th className={STANDARD_CARD_LIST_STYLES.listHeadCell}>{t('table.dates')}</th>
                            <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} whitespace-nowrap`}>{t('table.userQuantity')}</th>
                            <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} whitespace-nowrap`}>{t('table.creator')}</th>
                            <th
                                className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} cursor-pointer hover:bg-gray-100 transition-colors select-none group`}
                                onClick={() => handleSort('remainingDays')}
                            >
                                <div className="flex items-center gap-1">
                                    {t('table.remainingDays')}
                                    {sortConfig?.key === 'remainingDays' ? (
                                        sortConfig.direction === 'asc' ? <ChevronUp size={14} /> : <ChevronDown size={14} />
                                    ) : (
                                        <ArrowUpDown size={14} className="text-gray-400 opacity-0 group-hover:opacity-100" />
                                    )}
                                </div>
                            </th>
                            <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} relative whitespace-nowrap overflow-visible`}>
                                <div className="flex items-center gap-1">
                                    <span>{t('table.payMode')}</span>
                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            setShowPayModeFilter(!showPayModeFilter);
                                            setShowDeploymentFilter(false);
                                        }}
                                        className={`${STANDARD_CARD_LIST_STYLES.filterButton} ${payModeFilter.length > 0 ? 'text-blue-600' : ''}`}
                                    >
                                        <Filter size={14} />
                                    </button>
                                </div>
                                {showPayModeFilter && (
                                    <div className={`${STANDARD_CARD_LIST_STYLES.filterDropdown} min-w-[180px]`}>
                                        <div className="py-1 flex flex-col">
                                            <button
                                                type="button"
                                                onClick={() => onChangePayModeFilter([])}
                                                className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 ${payModeFilter.length === 0 ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}
                                            >
                                                {t('common.all')}
                                            </button>
                                            {(['Annual', 'OneTime', 'Installment'] as const).map((value) => {
                                                const selected = payModeFilter.includes(value);
                                                return (
                                                    <button
                                                        type="button"
                                                        key={value}
                                                        onClick={() => {
                                                            const next = selected
                                                                ? payModeFilter.filter((x) => x !== value)
                                                                : [...payModeFilter, value];
                                                            onChangePayModeFilter(next);
                                                        }}
                                                        className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-100 flex items-center justify-between ${selected ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-700'}`}
                                                    >
                                                        <span>{getPayModeLabel(value)}</span>
                                                        {selected && <CheckCircle2 size={12} />}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}
                            </th>
                            <th className={`${STANDARD_CARD_LIST_STYLES.listHeadCell} text-right`}>{t('table.payment')}</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                        {sortedOrders.map(order => {
                            const status = getStatus(order.endDate);
                            const customer = customers?.find(c => c.id === order.customerId);
                            const remainingDays = getRemainingDays(order.endDate);

                            return (
                                <tr
                                    key={order.id}
                                    onClick={() => onRowClick(order)}
                                    className={STANDARD_CARD_LIST_STYLES.listRow}
                                >
                                    <td className={`${STANDARD_CARD_LIST_STYLES.listCell} max-w-[240px]`}>
                                        <div className="flex items-start gap-3">
                                            {/* Company Logo */}
                                            <div className="w-10 h-10 rounded-lg bg-gray-50 border border-gray-100 flex items-center justify-center shrink-0 overflow-hidden">
                                                {customer?.logo ? (
                                                    <img src={customer.logo} alt={customer.shortName} className="w-full h-full object-contain p-1" />
                                                ) : (
                                                    <Building2 size={18} className="text-gray-300" />
                                                )}
                                            </div>

                                            <div>
                                                <div
                                                    className="font-semibold text-gray-800 group-hover:text-blue-700 transition-colors w-fit"
                                                    onMouseEnter={(e) => handleMouseEnter(e, customer)}
                                                    onMouseLeave={handleMouseLeave}
                                                >
                                                    {customer?.shortName || order.companyName}
                                                </div>
                                                <div className="text-xs mb-1">
                                                    <span className="text-gray-500 font-normal">{t('table.project')}: </span>
                                                    <span className="text-blue-600 font-medium">{order.projectName}</span>
                                                </div>
                                            </div>
                                        </div>
                                    </td>
                                    <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                                        <div className="flex items-center gap-1.5 text-sm text-gray-700">
                                            {getDeploymentIcon(order.deploymentType)}
                                            {order.deploymentType}
                                        </div>
                                    </td>
                                    <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                                        <div className="text-sm text-gray-600 leading-5">
                                            <div className="whitespace-nowrap">{order.startDate || '-'}</div>
                                            <div className="whitespace-nowrap text-gray-400">{order.endDate || '-'}</div>
                                        </div>
                                    </td>
                                    <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                                        <span className="text-sm font-medium text-gray-700">{order.userCount ?? 0}</span>
                                    </td>
                                    <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                                        {(() => {
                                            const member = order.createdBy ? memberMap[order.createdBy] : null;
                                            return (
                                                <UserNameAvatar
                                                    name={order.createdBy || '-'}
                                                    avatarUrl={member?.avatarUrl}
                                                    avatarSize={24}
                                                    textClassName="text-sm text-gray-700 truncate"
                                                />
                                            );
                                        })()}
                                    </td>
                                    <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                                        <div className="flex items-center gap-2">
                                            <div className={`text-sm font-semibold ${remainingDays !== null && remainingDays < 0 ? 'text-red-500' : remainingDays !== null && remainingDays < 30 ? 'text-orange-500' : 'text-gray-700'}`}>
                                                {remainingDays !== null ? remainingDays : '-'}
                                            </div>
                                            {status && (
                                                <span className={`px-2 py-0.5 rounded text-[10px] font-medium ${status === 'inService' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                                                    {t(`order.status.${status}`)}
                                                </span>
                                            )}
                                        </div>
                                    </td>
                                    <td className={STANDARD_CARD_LIST_STYLES.listCell}>
                                        <span className={`px-2 py-1 rounded text-xs font-medium ${getPayModeStyle(order.payMode)}`}>
                                            {getPayModeLabel(order.payMode)}
                                        </span>
                                    </td>
                                    <td className={`${STANDARD_CARD_LIST_STYLES.listCell} font-mono text-sm font-medium text-gray-800 text-right relative`}>
                                        <span className="group-hover:opacity-0 transition-opacity whitespace-nowrap">
                                            ¥{formatCurrency(order.receivedPayment)} / ¥{formatCurrency(order.totalPrice)}
                                        </span>
                                        {/* Floating Actions overlaying the price on hover */}
                                        <div className="absolute inset-y-0 right-6 flex items-center justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity bg-gradient-to-l from-blue-50/20 via-blue-50/20 to-transparent pl-4">
                                            <button
                                                onClick={(e) => onRenew(e, order)}
                                                className={`${STANDARD_CARD_LIST_STYLES.hoverActionLabelButton} bg-green-100 text-green-700 border border-green-200 hover:bg-green-200 shadow-sm`}
                                                title={t('order.action.renew')}
                                            >
                                                <RefreshCw size={14} /> {t('order.action.renew')}
                                            </button>
                                            <button
                                                onClick={(e) => onUpgrade(e, order)}
                                                className={`${STANDARD_CARD_LIST_STYLES.hoverActionLabelButton} bg-blue-100 text-blue-700 border border-blue-200 hover:bg-blue-200 shadow-sm`}
                                                title={t('order.action.upgrade')}
                                            >
                                                <ArrowUpCircle size={14} /> {t('order.action.upgrade')}
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            );
                        })}
                        {!loading && orders.length === 0 && (
                            <tr>
                                <td colSpan={8} className="px-6 py-12 text-center text-gray-500">
                                    {t('orderList.noResults')}
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            <CustomerHoverPopup
                customer={hoveredCustomer}
                position={popupPosition}
            />
        </>
    );
};

export default OrderTable;
