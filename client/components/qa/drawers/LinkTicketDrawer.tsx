import React from 'react';
import { Ticket } from '../../../types';
import StandardDrawer from '../../uicontrols/StandardDrawer';

type LinkTicketDrawerProps = {
    isOpen: boolean;
    onClose: () => void;
    t: (key: string) => string;
    tickets: Ticket[];
    selectedIds: string[];
    onToggleId: (id: string, checked: boolean) => void;
    getStatusBadgeClass: (status?: string | null) => string;
    onConfirm: () => void;
};

const LinkTicketDrawer: React.FC<LinkTicketDrawerProps> = ({
    isOpen,
    onClose,
    t,
    tickets,
    selectedIds,
    onToggleId,
    getStatusBadgeClass,
    onConfirm
}) => {
    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={onClose}
            title={t('qa.action.linkTicket')}
            widthClass="MiddleDrawerWidth"
            footer={(
                <>
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50"
                    >
                        {t('common.cancel')}
                    </button>
                    <button
                        type="button"
                        onClick={onConfirm}
                        className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                    >
                        {t('common.add')}
                    </button>
                </>
            )}
        >
            <div className="space-y-4">
                    <div className="max-h-[520px] overflow-auto border border-gray-200 rounded-lg divide-y divide-gray-100">
                        {tickets.map((ticket) => (
                            <label key={ticket.id} className="flex items-center gap-3 px-3 py-2 text-sm hover:bg-gray-50 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={selectedIds.includes(ticket.id)}
                                    onChange={(e) => onToggleId(ticket.id, e.target.checked)}
                                />
                                <span className="font-medium text-gray-800">{ticket.title}</span>
                                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${getStatusBadgeClass(ticket.status)}`}>
                                    {ticket.status || '-'}
                                </span>
                            </label>
                        ))}
                    </div>
            </div>
        </StandardDrawer>
    );
};

export default LinkTicketDrawer;

