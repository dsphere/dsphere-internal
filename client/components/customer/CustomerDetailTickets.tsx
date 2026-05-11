import React, { useState, useEffect, useMemo } from 'react';
import { Ticket } from '../../types';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { AlertCircle, CheckCircle2, Clock, Loader2, ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';

interface CustomerDetailTicketsProps {
    customerId: string;
    onTicketClick?: (ticket: Ticket) => void;
    quickFilter?: 'all' | 'open' | 'overdue' | 'high' | 'mine';
    currentUserId?: string;
}

const CustomerDetailTickets: React.FC<CustomerDetailTicketsProps> = ({ customerId, onTicketClick, quickFilter = 'all', currentUserId }) => {
    const { t } = useLanguage();
    const [tickets, setTickets] = useState<Ticket[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [sortField, setSortField] = useState<'priority' | 'createdAt' | null>(null);
    const [sortDirection, setSortDirection] = useState<'asc' | 'desc' | null>(null);

    useEffect(() => {
        loadTickets();
    }, [customerId]);

    const loadTickets = async () => {
        try {
            setLoading(true);
            setError(null);
            const tickets = await api.getTicketsByCustomer(customerId);
            setTickets(tickets || []);
        } catch (error) {
            console.error('Failed to load tickets:', error);
            setError(t('ticket.error.load'));
        } finally {
            setLoading(false);
        }
    };

    const getStatusConfig = (status: Ticket['status']) => {
        const statusMap: Record<Ticket['status'], { color: string; icon: React.ReactNode; label: string }> = {
            Open: { color: 'bg-blue-100 text-blue-700', icon: <AlertCircle size={16} className="text-blue-500" />, label: t('ticket.status.Open') },
            'In Progress': { color: 'bg-yellow-100 text-yellow-700', icon: <Clock size={16} className="text-yellow-500" />, label: t('ticket.status.InProgress') },
            'Pending Customer': { color: 'bg-purple-100 text-purple-700', icon: <Clock size={16} className="text-purple-500" />, label: t('ticket.status.PendingCustomer') },
            Paused: { color: 'bg-amber-100 text-amber-700', icon: <Clock size={16} className="text-amber-500" />, label: t('ticket.status.Paused') },
            Resolved: { color: 'bg-green-100 text-green-700', icon: <CheckCircle2 size={16} className="text-green-500" />, label: t('ticket.status.Resolved') },
            Closed: { color: 'bg-gray-100 text-gray-700', icon: <CheckCircle2 size={16} className="text-gray-500" />, label: t('ticket.status.Closed') }
        };
        return statusMap[status] || statusMap.Open;
    };

    const getSlaConfig = (ticket: Ticket) => {
        if (!ticket.resolutionDueAt) {
            return { label: t('ticket.sla.none'), color: 'bg-gray-100 text-gray-700' };
        }
        const dueAt = new Date(ticket.resolutionDueAt);
        if (Number.isNaN(dueAt.getTime())) {
            return { label: t('ticket.sla.none'), color: 'bg-gray-100 text-gray-700' };
        }
        const now = new Date();
        const diffMs = dueAt.getTime() - now.getTime();
        if (diffMs < 0) {
            return { label: t('ticket.sla.breached'), color: 'bg-red-100 text-red-700' };
        }
        if (diffMs < 24 * 60 * 60 * 1000) {
            return { label: t('ticket.sla.atRisk'), color: 'bg-yellow-100 text-yellow-700' };
        }
        return { label: t('ticket.sla.onTrack'), color: 'bg-green-100 text-green-700' };
    };

    const visibleTickets = useMemo(() => {
        switch (quickFilter) {
            case 'open':
                return tickets.filter(ticket => ticket.status !== 'Closed' && ticket.status !== 'Resolved');
            case 'overdue':
                return tickets.filter(ticket => ticket.resolutionDueAt && new Date(ticket.resolutionDueAt).getTime() < Date.now());
            case 'high':
                return tickets.filter(ticket => ticket.priority === 'High' || ticket.priority === 'Urgent');
            case 'mine':
                return tickets.filter(ticket => currentUserId && String(ticket.assignedTo || '') === String(currentUserId));
            default:
                return tickets;
        }
    }, [tickets, quickFilter, currentUserId]);

    const sortedTickets = useMemo(() => {
        const result = [...visibleTickets];
        if (!sortField || !sortDirection) return result;

        if (sortField === 'priority') {
            const priorityOrder: Record<Ticket['priority'], number> = {
                Urgent: 4,
                High: 3,
                Medium: 2,
                Low: 1
            };

            result.sort((a, b) => {
                const aValue = priorityOrder[a.priority] || 0;
                const bValue = priorityOrder[b.priority] || 0;
                return sortDirection === 'desc' ? bValue - aValue : aValue - bValue;
            });
            return result;
        }

        result.sort((a, b) => {
            const aValue = a.createdAt ? new Date(a.createdAt).getTime() : 0;
            const bValue = b.createdAt ? new Date(b.createdAt).getTime() : 0;
            return sortDirection === 'desc' ? bValue - aValue : aValue - bValue;
        });
        return result;
    }, [visibleTickets, sortField, sortDirection]);

    const getColumnSortDirection = (field: 'priority' | 'createdAt') => {
        if (sortField !== field) return null;
        return sortDirection;
    };

    const handleColumnSort = (field: 'priority' | 'createdAt') => {
        const currentDirection = getColumnSortDirection(field);
        if (currentDirection === null) {
            setSortField(field);
            setSortDirection('desc');
        } else if (currentDirection === 'desc') {
            setSortField(field);
            setSortDirection('asc');
        } else {
            setSortField(null);
            setSortDirection(null);
        }
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center py-12">
                <Loader2 className="animate-spin text-blue-500" size={32} />
            </div>
        );
    }

    if (error) {
        return (
            <div className="text-center py-12 bg-white rounded-xl border border-gray-200">
                <AlertCircle size={48} className="mx-auto text-red-300 mb-3" />
                <p className="text-gray-700 mb-4">{error}</p>
                <button
                    type="button"
                    onClick={loadTickets}
                    className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 transition-colors"
                >
                    {t('common.retry')}
                </button>
            </div>
        );
    }

    if (sortedTickets.length === 0) {
        return (
            <div className="text-center py-12 bg-white rounded-xl border border-gray-200">
                <AlertCircle size={48} className="mx-auto text-gray-300 mb-3" />
                <p className="text-gray-500">{t('ticket.list.noTickets')}</p>
            </div>
        );
    }

    return (
        <div className="bg-white border border-gray-200 overflow-hidden">
            <table className="w-full text-left border-collapse">
                <thead>
                    <tr className="bg-gray-50 text-gray-500 text-xs uppercase tracking-wider border-b border-gray-200">
                        <th className="px-6 py-4 font-medium">{t('ticket.table.title')}</th>
                        <th className="px-6 py-4 font-medium">{t('ticket.table.status')}</th>
                        <th className="px-6 py-4 font-medium">{t('ticket.table.sla')}</th>
                        <th className="px-6 py-4 font-medium">
                            <div className="flex items-center gap-1">
                                <span>{t('ticket.table.priority')}</span>
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        handleColumnSort('priority');
                                    }}
                                    className={`p-1 rounded hover:bg-gray-200 transition-colors ${getColumnSortDirection('priority') ? 'text-blue-600' : ''}`}
                                    title="Sort by priority"
                                >
                                    {getColumnSortDirection('priority') === 'desc' ? (
                                        <ArrowDown size={14} />
                                    ) : getColumnSortDirection('priority') === 'asc' ? (
                                        <ArrowUp size={14} />
                                    ) : (
                                        <ArrowUpDown size={14} />
                                    )}
                                </button>
                            </div>
                        </th>
                        <th className="px-6 py-4 font-medium">{t('ticket.table.assignedTo')}</th>
                        <th className="px-6 py-4 font-medium">
                            <div className="flex items-center gap-1">
                                <span>{t('ticket.table.createdAt')}</span>
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        handleColumnSort('createdAt');
                                    }}
                                    className={`p-1 rounded hover:bg-gray-200 transition-colors ${getColumnSortDirection('createdAt') ? 'text-blue-600' : ''}`}
                                    title="Sort by created date"
                                >
                                    {getColumnSortDirection('createdAt') === 'desc' ? (
                                        <ArrowDown size={14} />
                                    ) : getColumnSortDirection('createdAt') === 'asc' ? (
                                        <ArrowUp size={14} />
                                    ) : (
                                        <ArrowUpDown size={14} />
                                    )}
                                </button>
                            </div>
                        </th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                    {sortedTickets.map((ticket) => {
                        const statusConfig = getStatusConfig(ticket.status);
                        const slaConfig = getSlaConfig(ticket);
                        return (
                            <tr
                                key={ticket.id}
                                onClick={() => onTicketClick?.(ticket)}
                                className="hover:bg-blue-50/20 transition-colors cursor-pointer"
                            >
                                <td className="px-6 py-4">
                                    <div className="flex items-center gap-2">
                                        {statusConfig.icon}
                                        <span className="font-semibold text-gray-900 text-sm">{ticket.title}</span>
                                    </div>
                                </td>
                                <td className="px-6 py-4">
                                    <span className={`px-3 py-1 rounded-full text-xs font-medium ${statusConfig.color}`}>
                                        {statusConfig.label}
                                    </span>
                                </td>
                                <td className="px-6 py-4">
                                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${slaConfig.color}`}>
                                        {slaConfig.label}
                                    </span>
                                </td>
                                <td className="px-6 py-4 text-sm text-gray-700">
                                    {ticket.priority ? t(`ticket.priority.${ticket.priority}`) : '-'}
                                </td>
                                <td className="px-6 py-4 text-sm text-gray-700">{ticket.assignedToName || '-'}</td>
                                <td className="px-6 py-4 text-sm text-gray-600">
                                    {ticket.createdAt ? new Date(ticket.createdAt).toLocaleDateString() : '-'}
                                </td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
};

export default CustomerDetailTickets;
