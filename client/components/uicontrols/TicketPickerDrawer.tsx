import React, { useEffect, useMemo, useState } from 'react';
import { Search, Ticket } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { Ticket as TicketType } from '../../types';
import StandardDrawer from './StandardDrawer';

interface TicketPickerDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    tickets: TicketType[];
    selectedTicketIds: string[];
    onApply: (selectedIds: string[]) => void;
    title?: string;
}

const TicketPickerDrawer: React.FC<TicketPickerDrawerProps> = ({
    isOpen,
    onClose,
    tickets,
    selectedTicketIds,
    onApply,
    title = 'Ticket Picker'
}) => {
    const { t: rawT } = useLanguage();
    const t = (key: string, fallback?: string) => {
        const value = rawT(key);
        if (value && value !== key) return value;
        return fallback || key;
    };

    const [search, setSearch] = useState('');
    const [localSelectedIds, setLocalSelectedIds] = useState<string[]>([]);
    const [baselineSelectedIds, setBaselineSelectedIds] = useState<string[]>([]);

    useEffect(() => {
        if (!isOpen) return;
        setSearch('');
        setLocalSelectedIds(selectedTicketIds);
        setBaselineSelectedIds(selectedTicketIds);
    }, [isOpen, selectedTicketIds]);

    const filteredTickets = useMemo(() => {
        const keyword = search.trim().toLowerCase();
        return (tickets || []).filter((ticket) => {
            if (!keyword) return true;
            return (
                String(ticket.title || '').toLowerCase().includes(keyword)
                || String(ticket.id || '').toLowerCase().includes(keyword)
                || String(ticket.assignedToName || '').toLowerCase().includes(keyword)
                || String(ticket.createdByName || '').toLowerCase().includes(keyword)
            );
        });
    }, [tickets, search]);

    const pendingAddCount = useMemo(() => {
        const baseline = new Set(baselineSelectedIds);
        return localSelectedIds.filter((id) => !baseline.has(id)).length;
    }, [localSelectedIds, baselineSelectedIds]);

    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={onClose}
            title={title}
            subtitle={`${t('qa.ticketPicker.alreadyLinked', 'Already linked')}: ${baselineSelectedIds.length} | ${t('qa.ticketPicker.pendingAdd', 'Pending add')}: ${pendingAddCount}`}
            widthClass="WideDrawerWidth"
            headerIcon={<Ticket size={20} />}
            footerRightActions={[
                {
                    id: 'cancel',
                    label: t('common.cancel', 'Cancel'),
                    onClick: onClose,
                    variant: 'secondary',
                },
                {
                    id: 'add',
                    label: t('common.add', 'Add'),
                    onClick: () => {
                        onApply(localSelectedIds);
                        onClose();
                    },
                    variant: 'primary',
                },
            ]}
        >
            <div className="-mx-6 -mt-6 flex flex-col min-h-0">
                <div className="px-6 py-3 bg-white border-b border-gray-200 shrink-0">
                    <div className="relative w-full md:w-80">
                        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                        <input
                            type="text"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder={t('qa.ticketPicker.searchPlaceholder', 'Search by title, assignee, creator, or ID')}
                            className="w-full pl-9 pr-3 py-2 border border-gray-200 bg-white rounded-lg text-sm text-gray-800 placeholder:text-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none"
                        />
                    </div>
                </div>
                <div className="overflow-auto bg-white flex-1">
                    <table className="w-full text-left border-collapse table-fixed">
                        <thead>
                            <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider border-b border-gray-200">
                                <th className="px-6 py-4 font-medium">{t('qa.ticketPicker.link', 'Link')}</th>
                                <th className="px-6 py-4 font-medium w-[32%]">{t('qa.table.title') || 'Title'}</th>
                                <th className="px-6 py-4 font-medium">{t('qa.field.caseStatus') || 'Status'}</th>
                                <th className="px-6 py-4 font-medium">{t('qa.field.priority') || 'Priority'}</th>
                                <th className="px-6 py-4 font-medium">{t('qa.ticketPicker.assignee', 'Assignee')}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {filteredTickets.map((ticket) => {
                                const checked = localSelectedIds.includes(ticket.id);
                                return (
                                    <tr key={ticket.id} className="hover:bg-blue-50/30">
                                        <td className="px-6 py-4 text-sm text-gray-700">
                                            <input
                                                type="checkbox"
                                                checked={checked}
                                                onChange={() => {
                                                    setLocalSelectedIds((prev) =>
                                                        checked ? prev.filter((id) => id !== ticket.id) : [...prev, ticket.id]
                                                    );
                                                }}
                                                className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                                            />
                                        </td>
                                        <td className="px-6 py-4 text-sm text-gray-700 w-[32%]">
                                            <div className="font-medium text-gray-800 truncate max-w-[360px]" title={ticket.title}>
                                                {ticket.title}
                                            </div>
                                            <div className="text-xs text-gray-500">{ticket.id}</div>
                                        </td>
                                        <td className="px-6 py-4 text-sm text-gray-700">{ticket.status || '-'}</td>
                                        <td className="px-6 py-4 text-sm text-gray-700">{ticket.priority || '-'}</td>
                                        <td className="px-6 py-4 text-sm text-gray-700">{ticket.assignedToName || ticket.createdByName || '-'}</td>
                                    </tr>
                                );
                            })}
                            {filteredTickets.length === 0 && (
                                <tr>
                                    <td colSpan={5} className="px-6 py-14 text-center text-sm text-gray-400">
                                        {t('qa.ticketPicker.empty', 'No tickets found.')}
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </StandardDrawer>
    );
};

export default TicketPickerDrawer;
