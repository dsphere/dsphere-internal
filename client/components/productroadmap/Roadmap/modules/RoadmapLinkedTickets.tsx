import React from 'react';
import { Plus, Ticket, X } from 'lucide-react';
import { useLanguage } from '../../../../contexts/useLanguage';

interface RoadmapLinkedTicketsProps {
    linkedTickets: any[];
    availableTickets: any[];
    isLinkingTicket: boolean;
    setIsLinkingTicket: (value: boolean) => void;
    handleLinkTicket: (ticketId: string) => void;
    handleUnlinkTicket: (ticketId: string) => void;
}

const RoadmapLinkedTickets: React.FC<RoadmapLinkedTicketsProps> = ({
    linkedTickets,
    availableTickets,
    isLinkingTicket,
    setIsLinkingTicket,
    handleLinkTicket,
    handleUnlinkTicket
}) => {
    const { t: rawT } = useLanguage();
    const t = (key: string) => {
        const value = rawT(key);
        if (value && value !== key) return value;
        const tail = key.split('.').pop() || key;
        return tail.replace(/([A-Z])/g, ' $1').replace(/[_-]/g, ' ').trim();
    };

    return (
        <>
            <div className="space-y-6 animate-fade-in">
                <div className="flex justify-between items-center">
                    <h3 className="text-lg font-medium text-gray-800">{t('roadmap.drawer.tab.tickets')}</h3>
                    <button
                        onClick={() => setIsLinkingTicket(true)}
                        className="flex items-center gap-2 px-3 py-1.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm"
                    >
                        <Plus size={16} /> {t('roadmap.tickets.link')}
                    </button>
                </div>

                {linkedTickets.length === 0 ? (
                    <div className="text-center py-12 bg-white rounded-lg border border-dashed border-gray-300">
                        <Ticket size={32} className="mx-auto text-gray-300 mb-2" />
                        <p className="text-gray-500">{t('roadmap.tickets.noTickets')}</p>
                    </div>
                ) : (
                    <div className="space-y-2">
                        {linkedTickets.map(ticket => (
                            <div key={ticket.id} className="flex items-center justify-between p-3 bg-white border rounded-lg hover:shadow-sm">
                                <div className="flex items-center gap-3">
                                    <span className={`px-2 py-0.5 text-xs rounded-full ${ticket.status === 'Open' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-700'}`}>
                                        {ticket.status}
                                    </span>
                                    <span className="font-medium text-gray-700">#{String(ticket.id).slice(0, 8)}</span>
                                    <span className="text-gray-900">{ticket.title}</span>
                                </div>
                                <button
                                    onClick={() => handleUnlinkTicket(ticket.id)}
                                    className="text-gray-400 hover:text-red-500 p-1"
                                    title={t('roadmap.tickets.remove')}
                                >
                                    <X size={16} />
                                </button>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* Link Ticket Drawer */}
            {isLinkingTicket && (
                <>
                    {/* Backdrop */}
                    <div
                        className="fixed inset-0 bg-black/30 z-[70] transition-opacity"
                        onClick={() => setIsLinkingTicket(false)}
                    />

                    {/* Drawer */}
                    <div className="fixed right-0 top-0 h-full w-full max-w-2xl bg-white shadow-2xl z-[71] transform transition-transform flex flex-col">
                        {/* Header */}
                        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-gradient-to-r from-blue-600 to-blue-700">
                            <h2 className="text-xl font-bold text-white">
                                {t('roadmap.tickets.link')}
                            </h2>
                            <button
                                onClick={() => setIsLinkingTicket(false)}
                                className="p-2 hover:bg-white/10 rounded-lg transition-colors text-white"
                            >
                                <X size={20} />
                            </button>
                        </div>

                        {/* Content */}
                        <div className="flex-1 overflow-y-auto p-6">
                            <div className="space-y-4">
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-2">
                                        {t('roadmap.tickets.search')}
                                    </label>
                                    <select
                                        className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none bg-white transition-all"
                                        onChange={(e) => {
                                            if (e.target.value) {
                                                handleLinkTicket(e.target.value);
                                                setIsLinkingTicket(false);
                                            }
                                        }}
                                        defaultValue=""
                                    >
                                        <option value="">{t('roadmap.tickets.selectToLink')}</option>
                                        {availableTickets
                                            .filter(t => !linkedTickets.find(lt => String(lt.id) === String(t.id)))
                                            .map(t => (
                                                <option key={t.id} value={t.id}>#{String(t.id).slice(0, 8)} - {t.title}</option>
                                            ))
                                        }
                                    </select>
                                </div>

                                {/* Available Tickets List */}
                                <div className="mt-6">
                                    <h4 className="text-sm font-medium text-gray-700 mb-3">{t('roadmap.tickets.available')}</h4>
                                    <div className="space-y-2 max-h-96 overflow-y-auto">
                                        {availableTickets
                                            .filter(t => !linkedTickets.find(lt => String(lt.id) === String(t.id)))
                                            .map(ticket => (
                                                <div
                                                    key={ticket.id}
                                                    onClick={() => {
                                                        handleLinkTicket(String(ticket.id));
                                                        setIsLinkingTicket(false);
                                                    }}
                                                    className="p-3 border border-gray-200 rounded-lg hover:bg-blue-50 hover:border-blue-300 cursor-pointer transition-all"
                                                >
                                                    <div className="flex items-center gap-3">
                                                        <span className={`px-2 py-0.5 text-xs rounded-full ${ticket.status === 'Open' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-700'}`}>
                                                            {ticket.status}
                                                        </span>
                                                        <span className="font-medium text-gray-700">#{String(ticket.id).slice(0, 8)}</span>
                                                        <span className="text-gray-900 flex-1">{ticket.title}</span>
                                                    </div>
                                                </div>
                                            ))
                                        }
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Footer */}
                        <div className="px-6 py-4 border-t border-gray-200 bg-gray-50 flex justify-end">
                            <button
                                onClick={() => setIsLinkingTicket(false)}
                                className="px-5 py-2.5 text-gray-700 bg-white border border-gray-300 hover:bg-gray-50 rounded-lg transition-colors font-medium"
                            >
                                Close
                            </button>
                        </div>
                    </div>
                </>
            )}
        </>
    );
};

export default RoadmapLinkedTickets;
