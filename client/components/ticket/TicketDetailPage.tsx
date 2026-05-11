import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Customer, CustomerDirectoryMember, CustomerStatus, ProductLine, SalesMember, Ticket } from '../../types';
import { api } from '../../services/api';
import { reportUsage } from '../../utils/reportUsage';
import TicketDrawer from './TicketDrawer';
import { Loader2 } from 'lucide-react';
import { useDialog } from '../../hooks/useDialog';
import { useLanguage } from '../../contexts/useLanguage';
import { LOGGED_IN_USER_ROLE_NAME } from '../../constants/permissions';
import { useTrackRecentItem } from '../../hooks/useTrackRecentItem';

const TicketDetailPage: React.FC = () => {
    const { t } = useLanguage();
    const navigate = useNavigate();
    const location = useLocation();
    const [searchParams] = useSearchParams();
    const { id } = useParams<{ id: string }>();
    const { showError, showApiError } = useDialog();

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [ticket, setTicket] = useState<Ticket | null>(null);
    const [customers, setCustomers] = useState<Customer[]>([]);
    const [members, setMembers] = useState<SalesMember[]>([]);
    const [productLines, setProductLines] = useState<ProductLine[]>([]);

    useTrackRecentItem(id && id !== 'new' ? 'ticket' : undefined, id, ticket?.title, id ? `/tickets/${id}` : undefined);

    const mapDirectoryMembersToSalesMembers = (rows: CustomerDirectoryMember[]): SalesMember[] =>
        (Array.isArray(rows) ? rows : []).map((member) => ({
            id: String(member.id),
            name: member.name || '-',
            email: '',
            role: LOGGED_IN_USER_ROLE_NAME,
            roles: [LOGGED_IN_USER_ROLE_NAME],
            activeClients: 0,
            totalRevenue: 0,
            avatarUrl: member.avatarUrl || undefined,
            roleTitle: member.title || undefined,
            teamName: member.teamName || undefined
        }));

    const mapDirectoryCustomersToCustomerType = (
        rows: Array<{ id: string; companyName: string; shortName?: string; logo?: string }>
    ): Customer[] =>
        (Array.isArray(rows) ? rows : []).map((customer) => ({
            id: String(customer.id),
            companyName: customer.companyName || customer.shortName || '-',
            shortName: customer.shortName || customer.companyName || '-',
            logo: customer.logo,
            industry: '',
            status: CustomerStatus.Active,
            addresses: [],
            website: '',
            contacts: [],
            interactions: [],
            tags: []
        }));

    const backTarget = useMemo(() => {
        const from = (location.state as any)?.from;
        return typeof from === 'string' && from.startsWith('/tickets') ? from : '/tickets';
    }, [location.state]);

    useEffect(() => {
        let mounted = true;
        const load = async () => {
            try {
                setLoading(true);

                if (id && id !== 'new') {
                    const detail = await api.getTicketById(id);
                    if (!mounted) return;
                    setTicket(detail || null);

                    const customerIds = detail?.customerId ? [String(detail.customerId)] : [];
                    const memberIdSet = new Set<string>();
                    if (detail?.createdBy) memberIdSet.add(String(detail.createdBy));
                    if (detail?.assignedTo) memberIdSet.add(String(detail.assignedTo));
                    (detail?.watcherIds || []).forEach((w) => memberIdSet.add(String(w)));
                    const memberIds = Array.from(memberIdSet).filter(Boolean);
                    const [directoryCustomers, directoryMembers] = await Promise.all([
                        api.getCustomerDirectory(customerIds),
                        memberIds.length > 0 ? api.getCustomerDirectoryMembers(memberIds) : Promise.resolve([])
                    ]);
                    if (!mounted) return;
                    setCustomers(mapDirectoryCustomersToCustomerType(Array.isArray(directoryCustomers) ? directoryCustomers : []));
                    setMembers(mapDirectoryMembersToSalesMembers(Array.isArray(directoryMembers) ? directoryMembers : []));
                } else {
                    setTicket(null);
                    const [custBootstrap, simpleMembers] = await Promise.all([
                        api.getCustomers({ limit: 50, page: 1, search: '' }),
                        api.getMemberSimpleDirectory()
                    ]);
                    if (!mounted) return;
                    const rawCust = Array.isArray((custBootstrap as any)?.data) ? (custBootstrap as any).data : [];
                    setCustomers(
                        mapDirectoryCustomersToCustomerType(
                            rawCust.map((c: any) => ({
                                id: String(c.id),
                                companyName: c.companyName ?? c.company_name ?? '',
                                shortName: c.shortName ?? c.short_name ?? undefined,
                                logo: c.logo
                            }))
                        )
                    );
                    const simpleRows = (Array.isArray(simpleMembers) ? simpleMembers : []).map((m: any) => ({
                        id: String(m.id),
                        name: m.name || '-',
                        avatarUrl: m.avatarUrl ?? undefined,
                        title: null,
                        teamName: m.team ?? null
                    }));
                    setMembers(mapDirectoryMembersToSalesMembers(simpleRows));
                }
            } catch (error) {
                console.error('Error loading ticket detail page:', error);
                showApiError(error, t('ticket.error.load') || 'Failed to load');
            } finally {
                if (mounted) {
                    setLoading(false);
                }
            }
        };

        load();
        return () => {
            mounted = false;
        };
    }, [id]);

    useEffect(() => {
        if (loading) return;
        if (productLines.length > 0) return;
        let mounted = true;
        (async () => {
            try {
                const lines = await api.getProductLines();
                if (mounted) setProductLines(Array.isArray(lines) ? lines : []);
            } catch (error) {
                console.error('Error loading ticket product lines:', error);
            }
        })();
        return () => { mounted = false; };
    }, [loading, productLines.length]);

    const handleSave = async (ticketData: Partial<Ticket>) => {
        try {
            setSaving(true);
            if (ticket?.id) {
                const updated = await api.updateTicket({ ...ticketData, id: ticket.id });
                setTicket(updated);
                reportUsage('TICKETS', 'edit');
            } else {
                const created = await api.createTicket(ticketData);
                reportUsage('TICKETS', 'create');
                navigate(`/tickets/${created.id}`, { replace: true, state: { from: backTarget } });
            }
        } catch (error) {
            console.error('Error saving ticket:', error);
            showError('Failed to save ticket');
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (ticketId: string) => {
        try {
            await api.deleteTicket(ticketId);
            navigate(backTarget);
        } catch (error) {
            console.error('Error deleting ticket:', error);
            showError('Failed to delete ticket');
        }
    };

    if (loading || saving) {
        return (
            <div className="flex items-center justify-center h-64">
                <Loader2 className="animate-spin text-blue-600" size={42} />
            </div>
        );
    }

    return (
        <TicketDrawer
            mode="page"
            ticket={ticket}
            customers={customers}
            members={members}
            productLines={productLines}
            onBack={() => navigate(backTarget)}
            onClose={() => navigate(backTarget)}
            onSave={handleSave}
            onDelete={ticket ? handleDelete : undefined}
            initialTab={(searchParams.get('ticketTab') as 'details' | 'progress' | 'attachments' | 'linkedTasks') || 'details'}
            autoOpenProgress={searchParams.get('autoOpenProgress') === 'true'}
        />
    );
};

export default TicketDetailPage;
