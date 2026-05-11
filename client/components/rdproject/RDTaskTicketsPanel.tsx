import React from 'react';
import { Link as LinkIcon, X } from 'lucide-react';
import { RDTask, Ticket } from '../../types';
import TicketPickerDrawer from '../uicontrols/TicketPickerDrawer';

interface RDTaskTicketsPanelProps {
    formData: Partial<RDTask>;
    tickets: Ticket[];
    isEditing: boolean;
    isTicketDropdownOpen: boolean;
    setIsTicketDropdownOpen: React.Dispatch<React.SetStateAction<boolean>>;
    ticketDropdownRef: React.RefObject<HTMLDivElement>;
    handleTicketBulkSelection: (ticketIds: string[]) => Promise<void> | void;
    handleTicketSelection: (ticket: Ticket, isCurrentlySelected: boolean) => Promise<void> | void;
    t: (key: string) => string;
    showTicketMeta?: boolean;
    showSelectedTicketsLabel?: boolean;
    emptyIconSize?: number;
    wrapperClassName?: string;
}

const RDTaskTicketsPanel: React.FC<RDTaskTicketsPanelProps> = ({
    formData,
    tickets,
    isEditing,
    isTicketDropdownOpen,
    setIsTicketDropdownOpen,
    ticketDropdownRef,
    handleTicketBulkSelection,
    handleTicketSelection,
    t,
    showTicketMeta = false,
    showSelectedTicketsLabel = false,
    emptyIconSize = 32,
    wrapperClassName = 'bg-white p-5 rounded-xl border border-purple-200 shadow-sm'
}) => {
    const selectedTicketIds = formData.ticketIds || [];

    return (
        <div className={wrapperClassName}>
            <div className="flex justify-between items-center mb-4">
                <h3 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
                    <LinkIcon size={20} className="text-purple-600" />
                    {t('rdtask.drawer.relatedTickets')} ({formData.ticketIds?.length || 0})
                </h3>
            </div>

            <div className="mb-4">
                <label className="block text-sm font-medium text-gray-700 mb-2">{t('rdtask.drawer.selectTickets')}</label>
                <div className="relative" ref={ticketDropdownRef}>
                    <button
                        type="button"
                        className={`w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 border rounded-lg transition-colors shadow-sm ${
                            !isEditing
                                ? 'border-gray-200 bg-gray-100 text-gray-400 cursor-not-allowed'
                                : 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 hover:border-blue-300'
                        }`}
                        onClick={() => isEditing && setIsTicketDropdownOpen(true)}
                        disabled={!isEditing}
                    >
                        <span className="text-sm font-medium">{t('rdtask.drawer.selectTickets')}</span>
                        <span className="text-xs">
                            ({selectedTicketIds.length} {t('rdtask.drawer.ticketsSelected')})
                        </span>
                    </button>
                </div>
            </div>

            {(formData.ticketIds?.length || 0) > 0 ? (
                <div className="space-y-2">
                    {showSelectedTicketsLabel && (
                        <label className="block text-sm font-medium text-gray-700 mb-2">{t('rdtask.drawer.selectedTickets')}</label>
                    )}
                    {formData.ticketIds?.map((ticketId, idx) => {
                        const ticket = tickets.find((t) => t.id === ticketId);
                        const ticketTitle = formData.ticketTitles?.[idx] || ticket?.title;
                        if (!ticketTitle) return null;

                        return (
                            <div
                                key={ticketId}
                                className="flex items-center justify-between p-3 bg-purple-50 border border-purple-200 rounded-lg"
                            >
                                <div className="flex-1 min-w-0">
                                    <p className="text-sm font-medium text-purple-900 truncate">{ticketTitle}</p>
                                    {showTicketMeta && ticket && (
                                        <div className="flex items-center gap-2 mt-1">
                                            <span className="text-xs text-gray-500">
                                                {ticket.customerShortName || ticket.customerName}
                                            </span>
                                            <span className={`text-xs px-1.5 py-0.5 rounded ${ticket.status === 'Open' ? 'bg-blue-100 text-blue-700' :
                                                ticket.status === 'In Progress' ? 'bg-yellow-100 text-yellow-700' :
                                                    ticket.status === 'Paused' ? 'bg-amber-100 text-amber-700' :
                                                        ticket.status === 'Resolved' ? 'bg-green-100 text-green-700' :
                                                            'bg-gray-100 text-gray-700'
                                                }`}>
                                                {ticket.status.replace(/_/g, ' ')}
                                            </span>
                                        </div>
                                    )}
                                </div>
                                {isEditing && ticket && (
                                    <button
                                        onClick={() => handleTicketSelection(ticket, true)}
                                        className="ml-2 text-purple-400 hover:text-purple-600 transition-colors"
                                    >
                                        <X size={16} />
                                    </button>
                                )}
                                {isEditing && !ticket && (
                                    <button
                                        onClick={() => {
                                            const nextIds = selectedTicketIds.filter((id) => String(id) !== String(ticketId));
                                            void Promise.resolve(handleTicketBulkSelection(nextIds));
                                        }}
                                        className="ml-2 text-purple-400 hover:text-purple-600 transition-colors"
                                    >
                                        <X size={16} />
                                    </button>
                                )}
                            </div>
                        );
                    })}
                </div>
            ) : (
                <div className="text-center py-12 text-gray-400">
                    <LinkIcon size={emptyIconSize} className="mx-auto mb-2 opacity-20" />
                    <p className="text-sm">{t('rdtask.drawer.noRelatedTicket')}</p>
                </div>
            )}

            <TicketPickerDrawer
                isOpen={Boolean(isTicketDropdownOpen && isEditing)}
                onClose={() => setIsTicketDropdownOpen(false)}
                tickets={tickets}
                selectedTicketIds={selectedTicketIds}
                onApply={(ids) => { void Promise.resolve(handleTicketBulkSelection(ids)); }}
                title={t('rdtask.drawer.selectTickets')}
            />
        </div>
    );
};

export default RDTaskTicketsPanel;
