
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Customer, Order, Quote, Contact, Project, Ticket, RDTask, CustomerDirectoryMember, RDProject, ProductLine, SalesMember } from '../../types';
import { ArrowLeft, Globe, MapPin, Trash2, Loader2, FileText, Users, Calendar, FolderOpen, Building2, ClipboardList, ListTodo, Plus, Rocket, Boxes } from 'lucide-react';
import { api } from '../../services/api';
import { reportUsage } from '../../utils/reportUsage';
import { fetchAndDecryptFile, isEncryptedFile, revokeObjectURL, getOssProxyUrl, isPdfFile } from '../../utils/previewEncryptedFile';
import { uploadEncryptedFile } from '../../utils/uploadEncryptedFile';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { useAuth } from '../../contexts/useAuth';
import CustomerDrawer from './CustomerDrawer';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import CustomerDetailOrders from './CustomerDetailOrders';
import CustomerDetailContracts from './CustomerDetailContracts';
import CustomerDetailContacts from './CustomerDetailContacts';
import ContactDrawer from './ContactDrawer';
import CustomerDetailQuotes from './CustomerDetailQuotes';
import CustomerDetailProjects from './CustomerDetailProjects';
import CustomerDetailTickets from './CustomerDetailTickets';
import CustomerDetailRDTasks from './CustomerDetailRDTasks';
import CustomerDetailRequirements from './CustomerDetailRequirements';
import CustomerDetailFollowUps from './CustomerDetailFollowUps';
import CustomerDetailDeployLogs from './CustomerDetailDeployLogs';
import CustomerDetailSalesModules, { type CustomerDetailSalesModulesRef } from './CustomerDetailSalesModules';
import FilterChipBar from '../uicontrols/FilterChipBar';
import StandardDrawer from '../uicontrols/StandardDrawer';
import type { CustomerDetailTabId } from '../../constants/permissions';
import {
    hasApiPermission,
    canDeleteCustomerRecord,
    canDeleteCustomerContact,
    canViewCustomerTab,
} from '../../utils/accessControl';
import { customerQueryKeys } from '../../hooks/queries/customerQueries';

const ALL_DETAIL_TAB_IDS: readonly CustomerDetailTabId[] = [
    'CONTACTS',
    'QUOTES',
    'ORDERS',
    'CONTRACTS',
    'SALES_PROJECTS',
    'TICKETS',
    'RD_TASKS',
    'REQUIREMENTS',
    'FOLLOW_UPS',
    'SALES_MODULES',
    'DEPLOY_LOGS',
];

import PDFPreviewModal from '../uicontrols/PDFPreviewModal';
import QuoteDrawer from '../quote/QuoteDrawer';
import ProjectDrawer from '../project/ProjectDrawer';
import TicketDrawer from '../ticket/TicketDrawer';
import RDTaskDrawer from '../rdproject/RDTaskDrawer';

interface CustomerDetailProps {
    customer?: Customer;
    onBack?: () => void;
    onUpdateCustomer?: (updated: Customer) => void;
    onDeleteCustomer?: (id: string) => void;
    onNavigateToProjects?: () => void;
}

const useCustomerSync = (id: string | undefined, initialCustomer?: Customer) => {
    const [customer, setCustomer] = useState<Customer | null>(initialCustomer || null);
    const prevInitialRef = useRef(initialCustomer);

    useEffect(() => {
        if (initialCustomer && initialCustomer !== prevInitialRef.current) {
            setCustomer(prev => {
                if (!prev) return initialCustomer;
                const merged = { ...prev, ...initialCustomer };
                // Preserve detailed arrays if missing in update
                if (!initialCustomer.contacts?.length && prev.contacts?.length) merged.contacts = prev.contacts;
                if (!initialCustomer.interactions?.length && prev.interactions?.length) merged.interactions = prev.interactions;
                if (!initialCustomer.bankAccounts?.length && prev.bankAccounts?.length) merged.bankAccounts = prev.bankAccounts;
                return merged;
            });
            prevInitialRef.current = initialCustomer;
        }
    }, [initialCustomer]);

    useEffect(() => {
        let mounted = true;
        const targetId = id || initialCustomer?.id;
        if (!targetId) return;

        const loadFullDetails = async () => {
            try {
                const fullData = await api.getCustomerById(targetId);
                if (mounted && fullData) {
                    setCustomer(prev => prev ? { ...prev, ...fullData } : fullData);
                }
            } catch (e) {
                console.error("Failed to load full customer details", e);
            }
        };
        loadFullDetails();
        return () => { mounted = false; };
    }, [id, initialCustomer?.id]);

    return { customer, setCustomer };
};

const toOrderArray = (value: any): Order[] => {
    if (Array.isArray(value)) return value as Order[];
    if (Array.isArray(value?.data)) return value.data as Order[];
    return [];
};

const CustomerDetail: React.FC<CustomerDetailProps> = ({ customer: initialCustomer, onBack, onUpdateCustomer, onDeleteCustomer, onNavigateToProjects }) => {
    const { t } = useLanguage();
    const { showNotification } = useNotification();
    const { user } = useAuth();
    const canEditCustomers = hasApiPermission(user, 'CUSTOMERS', 'EDIT');
    const canDeleteCustomerRecordPerm = canDeleteCustomerRecord(user);
    const canRemoveContactPerm = canDeleteCustomerContact(user);
    const canViewAllCustomerProjects = hasApiPermission(user, 'PROJECTS', 'READ');
    const { id } = useParams<{ id: string }>();
    const navigate = useNavigate();
    const queryClient = useQueryClient();

    const { customer, setCustomer } = useCustomerSync(id, initialCustomer);
    const customerId = customer?.id;


    const handleBack = () => {
        if (onBack) {
            onBack();
        } else {
            navigate('/customers');
        }
    };

    const [searchParams, setSearchParams] = useSearchParams();

    const updateParams = (newParams: Record<string, string | null>) => {
        setSearchParams(prev => {
            const next = new URLSearchParams(prev);
            Object.entries(newParams).forEach(([key, value]) => {
                if (value === null) {
                    next.delete(key);
                } else {
                    next.set(key, value);
                }
            });
            return next;
        }, { replace: true });
    };

    const allowedDetailTabs = useMemo(
        () => ALL_DETAIL_TAB_IDS.filter((tab) => canViewCustomerTab(user, tab)),
        [user],
    );

    const urlTabRaw = searchParams.get('tab');
    const urlTabNormalized: CustomerDetailTabId | null =
        urlTabRaw === 'DETAILS' || urlTabRaw === 'BANK_ACCOUNTS'
            ? 'CONTACTS'
            : urlTabRaw && ALL_DETAIL_TAB_IDS.includes(urlTabRaw as CustomerDetailTabId)
              ? (urlTabRaw as CustomerDetailTabId)
              : null;

    /** Only tabs granted by page permissions; never fall back to CONTACTS when that tab is not allowed. */
    const activeTab: CustomerDetailTabId | null = useMemo(() => {
        if (allowedDetailTabs.length === 0) return null;
        if (urlTabNormalized && allowedDetailTabs.includes(urlTabNormalized)) {
            return urlTabNormalized;
        }
        return allowedDetailTabs[0];
    }, [urlTabNormalized, allowedDetailTabs]);

    const quickFilter = (searchParams.get('quickFilter') as 'all' | 'open' | 'overdue' | 'high' | 'mine' | null) || 'all';

    const setActiveTab = (tab: string) => {
        updateParams({ tab });
    };

    useEffect(() => {
        if (allowedDetailTabs.length === 0) {
            if (urlTabNormalized != null) {
                updateParams({ tab: null });
            }
            return;
        }
        if (urlTabNormalized && !allowedDetailTabs.includes(urlTabNormalized)) {
            updateParams({ tab: allowedDetailTabs[0] });
        }
    }, [urlTabNormalized, allowedDetailTabs]);

    const setQuickFilter = (filter: 'all' | 'open' | 'overdue' | 'high' | 'mine') => {
        updateParams({ quickFilter: filter === 'all' ? null : filter });
    };

    const activeTabLabelMap: Record<string, string> = {
        CONTACTS: t('detail.tab.contacts'),
        QUOTES: t('drawer.tab.quotes'),
        ORDERS: t('detail.tab.orders'),
        CONTRACTS: t('detail.tab.contracts'),
        SALES_PROJECTS: t('detail.tab.salesProjects'),
        TICKETS: t('detail.tab.tickets'),
        RD_TASKS: t('detail.tab.rdTasks'),
        REQUIREMENTS: t('detail.tab.requirements'),
        FOLLOW_UPS: t('detail.tab.followUps'),
        SALES_MODULES: t('detail.tab.salesModules'),
        DEPLOY_LOGS: t('detail.tab.deployLogs'),
    };

    const renderCustomerDetailTabIcon = (tabId: CustomerDetailTabId) => {
        switch (tabId) {
            case 'CONTACTS':
                return <Users size={16} />;
            case 'QUOTES':
                return <FileText size={16} />;
            case 'ORDERS':
                return <Calendar size={16} />;
            case 'CONTRACTS':
                return <FolderOpen size={16} />;
            case 'SALES_PROJECTS':
                return <Building2 size={16} />;
            case 'TICKETS':
                return <ClipboardList size={16} />;
            case 'RD_TASKS':
                return <ListTodo size={16} />;
            case 'REQUIREMENTS':
                return <ClipboardList size={16} />;
            case 'FOLLOW_UPS':
                return <Calendar size={16} />;
            case 'SALES_MODULES':
                return <Boxes size={16} />;
            case 'DEPLOY_LOGS':
                return <Rocket size={16} />;
            default:
                return null;
        }
    };

    const [orders, setOrders] = useState<Order[]>([]);
    const [quotes, setQuotes] = useState<Quote[]>([]);
    const [members, setMembers] = useState<CustomerDirectoryMember[]>([]);
    const [tickets, setTickets] = useState<Ticket[]>([]);
    const [productLines, setProductLines] = useState<ProductLine[]>([]);
    const [isUploadingContract, setIsUploadingContract] = useState(false);
    const [isAddContractDrawerOpen, setIsAddContractDrawerOpen] = useState(false);
    const [isSavingContract, setIsSavingContract] = useState(false);
    const [contractDraft, setContractDraft] = useState<{
        projectName: string;
        orderType: 'New' | 'Renew' | 'Upgrade';
        payMode: 'Annual' | 'OneTime' | 'Installment';
        startDate: string;
        endDate: string;
        contractUrl: any;
    }>({
        projectName: '',
        orderType: 'New',
        payMode: 'Annual',
        startDate: '',
        endDate: '',
        contractUrl: '' as any
    });

    useEffect(() => {
        const loadAuxData = async () => {
            try {
                const [membersData, productLinesData] = await Promise.all([
                    api.getCustomerDirectoryMembers(),
                    api.getProductLines()
                ]);
                setMembers(membersData);
                setProductLines(productLinesData);
            } catch (error) {
                console.error('Failed to load auxiliary data:', error);
            }
        };
        loadAuxData();
    }, []);

    const [rdProjects, setRdProjects] = useState<RDProject[]>([]);
    const salesModulesRef = useRef<CustomerDetailSalesModulesRef | null>(null);

    // Drawer State for editing
    const isDrawerOpen = searchParams.get('editMode') === 'true';
    const [isSaving, setIsSaving] = useState(false);

    // Quote Drawer State
    const quoteId = searchParams.get('quoteId');
    const isQuoteDrawerOpen = !!quoteId;
    const [transientQuote, setTransientQuote] = useState<Quote | null>(null);

    const derivedQuote = React.useMemo(() => {
        if (!quoteId || quoteId === 'new') return null;
        return quotes.find(q => q.id === quoteId) || null;
    }, [quotes, quoteId]);

    const editingQuote = transientQuote || derivedQuote;

    // Reset transient quote when drawer closes
    useEffect(() => {
        if (!isQuoteDrawerOpen) {
            setTransientQuote(null);
        }
    }, [isQuoteDrawerOpen]);

    // Dialog State - URL Driven
    const action = searchParams.get('action');
    const deleteContactId = searchParams.get('deleteContactId');

    // Verification State for Customer Deletion
    const showVerification = action === 'verify-delete';
    const [verificationCode, setVerificationCode] = useState('');
    const [isVerifying, setIsVerifying] = useState(false);
    const [pendingDeleteCustomerId, setPendingDeleteCustomerId] = useState<string | null>(null);

    // Contact Drawer State
    const contactId = searchParams.get('contactId');
    const isContactDrawerOpen = !!contactId;
    const editingContact = React.useMemo(() => {
        if (!contactId || contactId === 'new') return null;
        return customer?.contacts?.find(c => c.id === contactId) || null;
    }, [customer?.contacts, contactId]);

    // Preview Modal State
    // Using local state for Preview to support Encrypted Blob URLs which cannot be put in URL params.
    const [showPdfPreviewState, setShowPdfPreviewState] = useState(false);
    const [previewUrlState, setPreviewUrlState] = useState('');
    const [previewTitleState, setPreviewTitleState] = useState('');

    // Project Drawer State
    const editProjectId = searchParams.get('editProjectId');
    const isProjectDrawerOpen = !!editProjectId;
    const [editingProject, setEditingProject] = useState<Project | null>(null);

    // Fetch project if needed (e.g. page refresh)
    useEffect(() => {
        if (!customerId) return;
        if (editProjectId && (!editingProject || editingProject.id !== editProjectId)) {
            const fetchProject = async () => {
                try {
                    const projects = await api.getProjectsByCustomer(customerId);
                    const found = projects.find(p => p.id === editProjectId);
                    if (found) setEditingProject(found);
                } catch (e) {
                    console.error("Failed to fetch project for drawer", e);
                }
            };
            fetchProject();
        }
    }, [editProjectId, editingProject, customerId]);

    // Ticket Drawer State
    const ticketId = searchParams.get('ticketId');
    const isTicketDrawerOpen = !!ticketId;
    const selectedTicket = React.useMemo(() => {
        if (!ticketId || ticketId === 'new') return null;
        return tickets.find(t => t.id === ticketId) || null;
    }, [tickets, ticketId]);

    // RD Task Drawer State
    const rdTaskId = searchParams.get('rdTaskId');
    const isRDTaskDrawerOpen = !!rdTaskId;
    const [editingRDTask, setEditingRDTask] = useState<RDTask | null>(null);

    // Fetch RD Task if needed
    useEffect(() => {
        if (!customerId) return;
        if (rdTaskId && rdTaskId !== 'new' && (!editingRDTask || editingRDTask.id !== rdTaskId)) {
            const fetchTask = async () => {
                try {
                    const response = await api.getCustomerRDTasks(customerId, 1, 200);
                    const found = (response?.data || []).find(t => t.id === rdTaskId);
                    if (found) {
                        setEditingRDTask(found);
                        return;
                    }
                    console.warn(`RD task ${rdTaskId} not found in customer projects`);
                } catch (e) {
                    console.error("Failed to fetch RD task for drawer", e);
                }
            };
            fetchTask();
        }
    }, [rdTaskId, editingRDTask, customerId]);

    // Counts for badges
    const [unfinishedProjectsCount, setUnfinishedProjectsCount] = useState(0);
    const [unfinishedTicketsCount, setUnfinishedTicketsCount] = useState(0);
    const [unfinishedRDTasksCount, setUnfinishedRDTasksCount] = useState(0);

    useEffect(() => {
        if (!customerId) return;
        let mounted = true;
        // Fetch orders and quotes for this customer
        const fetchData = async () => {
            const [ordersResult, quotesResult, ticketsResult, rdProjectsResult] = await Promise.allSettled([
                api.getOrders(customerId),
                api.getQuotes(customerId),
                api.getTicketsByCustomer(customerId),
                api.getCustomerRDProjects(customerId)
            ]);

            if (!mounted) return;

            if (ordersResult.status === 'fulfilled') {
                setOrders(toOrderArray(ordersResult.value));
            } else {
                console.warn('Failed to load customer orders', ordersResult.reason);
            }

            if (quotesResult.status === 'fulfilled') {
                setQuotes(quotesResult.value.sort((a, b) => new Date(b.issueDate).getTime() - new Date(a.issueDate).getTime()));
            } else {
                console.warn('Failed to load customer quotes', quotesResult.reason);
            }

            if (ticketsResult.status === 'fulfilled') {
                setTickets(ticketsResult.value);
            } else {
                console.warn('Failed to load customer tickets', ticketsResult.reason);
            }

            if (rdProjectsResult.status === 'fulfilled') {
                setRdProjects(rdProjectsResult.value);
            } else {
                setRdProjects([]);
                console.warn('Failed to load customer R&D projects', rdProjectsResult.reason);
            }
        };
        fetchData();
        return () => { mounted = false; };
    }, [customerId]);

    // Calculate unfinished projects count
    useEffect(() => {
        if (!customerId) return;
        const fetchProjectsCount = async () => {
            try {
                const customerProjects = await api.getProjectsByCustomer(customerId);
                const visibleCustomerProjects = customerProjects.filter(p => {
                    if (canViewAllCustomerProjects) return true;
                    return p.members && user && p.members.includes(user.id);
                });
                // Count projects that are not completed
                const unfinished = visibleCustomerProjects.filter(p => p.status !== 'Completed').length;
                setUnfinishedProjectsCount(unfinished);
            } catch (error) {
                console.error('Failed to load projects count:', error);
            }
        };
        fetchProjectsCount();
    }, [customerId, user, canViewAllCustomerProjects]);

    // Calculate unfinished tickets count
    useEffect(() => {
        if (!customerId) return;
        const fetchTicketsCount = async () => {
            try {
                const customerTickets = await api.getTicketsByCustomer(customerId);
                // Count tickets that are not closed or resolved
                const unfinished = customerTickets.filter(t =>
                    t.status !== 'Closed' && t.status !== 'Resolved'
                ).length;
                setUnfinishedTicketsCount(unfinished);
            } catch (error) {
                console.error('Failed to load tickets count:', error);
            }
        };
        fetchTicketsCount();
    }, [customerId]);

    // Calculate unfinished RD tasks count
    useEffect(() => {
        if (!customerId) return;
        const fetchRDTasksCount = async () => {
            try {
                const response = await api.getCustomerRDTasks(customerId, 1, 500);
                const unfinishedCount = (response?.data || []).filter(t =>
                    t.status !== 'Closed' && t.status !== 'Deployed' && t.status !== 'Online' && t.status !== 'Rejected'
                ).length;
                setUnfinishedRDTasksCount(unfinishedCount);
            } catch (error) {
                console.error('Failed to load RD tasks count:', error);
            }
        };
        fetchRDTasksCount();
    }, [customerId]);

    // Keep hook order stable between loading and loaded renders.
    if (!customer) {
        return (
            <div className="flex justify-center items-center h-full">
                <Loader2 className="animate-spin text-blue-600" size={48} />
            </div>
        );
    }

    const handleSaveCustomer = async (formData: Partial<Customer>) => {
        setIsSaving(true);
        try {
            // API update returns a sparse object (only updated fields)
            const updatedPartial = await api.updateCustomer({ ...customer, ...formData } as Customer);
            reportUsage('LIST', 'edit');
            // We must merge manually to keep contacts/interactions visible
            const fullUpdated = {
                ...customer,
                ...updatedPartial,
                contacts: customer.contacts,
                interactions: customer.interactions,
                bankAccounts: customer.bankAccounts
            };

            setCustomer(fullUpdated);
            if (onUpdateCustomer) onUpdateCustomer(fullUpdated);
            queryClient.invalidateQueries({ queryKey: customerQueryKeys.all });
            updateParams({ editMode: null });
            showNotification('Customer updated successfully', 'success');
        } catch (error) {
            console.error("Failed to save customer", error);
            showNotification(t('customer.message.saveCustomerFailed'), 'error');
        } finally {
            setIsSaving(false);
        }
    };

    const handleSaveSalesModules = async (salesModuleIds: string[]) => {
        try {
            const updatedPartial = await api.updateCustomer({
                id: customer.id,
                salesModuleIds,
            } as Partial<Customer>);
            const fullUpdated = {
                ...customer,
                ...updatedPartial,
                salesModuleIds,
                contacts: customer.contacts,
                interactions: customer.interactions,
                bankAccounts: customer.bankAccounts
            };
            setCustomer(fullUpdated);
            if (onUpdateCustomer) onUpdateCustomer(fullUpdated);
            queryClient.invalidateQueries({ queryKey: customerQueryKeys.all });
            showNotification(t('customer.salesModule.saveSuccess') || 'Sales modules updated successfully', 'success');
        } catch (error) {
            console.error('Failed to update customer sales modules', error);
            showNotification(t('customer.salesModule.saveFailed') || 'Failed to update sales modules', 'error');
        }
    };

    const handleDeleteClick = (targetCustomerId?: string) => {
        if (!canDeleteCustomerRecordPerm) {
            showNotification(t('customer.error.deletePermission'), 'error');
            return;
        }
        setPendingDeleteCustomerId(targetCustomerId || customer.id);
        updateParams({ action: 'verify-delete' });
    };

    const handleSendCode = async () => {
        if (!user?.email) {
            showNotification('User email not found', 'error');
            return;
        }
        try {
            await api.sendActionCode(user.email, `客户删除 / Customer Deletion: ${customer.companyName}`);
            showNotification(`Verification code sent to ${user.email}`, 'success');
        } catch (e) {
            console.error('Failed to send verification code', e);
            showNotification('Failed to send verification code', 'error');
        }
    };

    const handleVerifyAndDelete = async () => {
        if (!verificationCode || !user?.email) return;
        setIsVerifying(true);
        try {
            await api.verifyActionCode(user.email, verificationCode);
            const deleteId = pendingDeleteCustomerId || customer.id;
            if (onDeleteCustomer) onDeleteCustomer(deleteId);
            updateParams({ action: null });
            showNotification('Customer deleted successfully', 'success');
        } catch (e) {
            console.error('Verification or deletion failed', e);
            showNotification('Invalid verification code or deletion failed', 'error');
        } finally {
            setIsVerifying(false);
            setPendingDeleteCustomerId(null);
        }
    };

    // Sync back from Drawer updates (contacts/bank accounts) which are updated locally in drawer
    const handleDrawerUpdate = (updated: Customer) => {
        setCustomer(updated);
        if (onUpdateCustomer) onUpdateCustomer(updated);
    };

    const handlePreviewDocument = async (url: string) => {
        // Cleanup previous
        if (previewUrlState && previewUrlState.startsWith('blob:')) {
            revokeObjectURL(previewUrlState);
        }

        // Check for encrypted file
        if (isEncryptedFile(url)) {
            const loadingToast = showNotification('Decrypting secure file...', 'info');
            try {
                // Fetch and decrypt
                const blobUrl = await fetchAndDecryptFile(url);

                setPreviewUrlState(blobUrl);
                setPreviewTitleState(t('order.contract.title'));
                setShowPdfPreviewState(true);
            } catch (error) {
                console.error("Decryption failed", error);
                showNotification('Failed to decrypt file', 'error');
            }
            return;
        }

        const proxyUrl = getOssProxyUrl(url);

        // Standard PDF handling
        if (isPdfFile(url)) {
            setPreviewUrlState(proxyUrl);
            setPreviewTitleState(t('order.contract.title'));
            setShowPdfPreviewState(true);
        } else {
            // Other files - try to open directly (might download)
            window.open(proxyUrl, '_blank');
        }
    };

    const handleDownloadQuote = async (id: string) => {
        try {
            await api.downloadQuotePdf(id);
        } catch (e) {
            showNotification('Failed to download quote PDF', 'error');
        }
    };

    const handleViewQuote = (quote: Quote) => {
        updateParams({ quoteId: quote.id });
    };

    const handleProjectClick = (project: Project) => {
        setEditingProject(project);
        updateParams({ editProjectId: project.id });
    };

    const handleTicketClick = (ticket: Ticket) => {
        updateParams({ ticketId: ticket.id });
    };

    const handleRDTaskClick = (task: RDTask) => {
        setEditingRDTask(task);
        updateParams({ rdTaskId: task.id });
    };

    const handleCreateTicket = () => {
        updateParams({ tab: 'TICKETS' });
        showNotification('Use ticket list action to create a new ticket for this customer', 'info');
    };

    const handleCreateRDTask = () => {
        updateParams({ tab: 'RD_TASKS' });
        showNotification('Use R&D task list action to create a task linked to this customer', 'info');
    };

    const handleCreateRequirement = () => {
        updateParams({ tab: 'REQUIREMENTS' });
    };

    const handleCopyQuote = (quote: Quote) => {
        const newQuote = {
            ...quote,
            id: undefined,
            quoteNumber: `Q-${new Date().getFullYear()}${Math.floor(1000 + Math.random() * 9000)}`,
            status: 'Draft',
            issueDate: new Date().toISOString().split('T')[0],
            title: `${quote.title} (Copy)`,
            createdAt: undefined,
            updatedAt: undefined
        };
        setTransientQuote(newQuote as any);
        updateParams({ quoteId: 'new' });
    };

    const handleSaveQuote = async (quoteData: Partial<Quote>) => {
        try {
            if (quoteData.id) {
                const updated = await api.updateQuote(quoteData as Quote);
                setQuotes(prev => prev.map(q => q.id === updated.id ? updated : q));
                reportUsage('SALES', 'edit');
                showNotification('Quote updated successfully', 'success');
            } else {
                const created = await api.createQuote(quoteData as Quote);
                setQuotes(prev => [created, ...prev]);
                reportUsage('SALES', 'create');
                showNotification('Quote created successfully', 'success');
            }
            updateParams({ quoteId: null });
            setTransientQuote(null);
        } catch (e) {
            console.error(e);
            showNotification('Failed to save quote', 'error');
        }
    };

    const handleDeleteQuote = async (id: string) => {
        try {
            await api.deleteQuote(id);
            setQuotes(prev => prev.filter(q => q.id !== id));
            updateParams({ quoteId: null });
            setTransientQuote(null);
            showNotification('Quote deleted successfully', 'success');
        } catch (e: any) {
            console.error(e);
            const errorMessage = e.response?.data?.error || t('customer.message.deleteQuoteFailed');
            showNotification(errorMessage, 'error');
        }
    };


    const handleEditContact = (contact: Contact) => {
        if (!canEditCustomers) {
            showNotification(t('customer.error.contactEditPermission'), 'warning');
            return;
        }
        updateParams({ contactId: contact.id });
    };

    const handleAddContact = () => {
        if (!canEditCustomers) {
            showNotification(t('customer.error.contactAddPermission'), 'warning');
            return;
        }
        updateParams({ contactId: 'new' });
    };

    const handleAddFollowUp = () => {
        updateParams({ tab: 'FOLLOW_UPS', followUpId: 'new' });
    };

    const handleAddContract = () => {
        setContractDraft({
            projectName: `${customer.companyName} Contract ${new Date().toISOString().slice(0, 10)}`,
            orderType: 'New',
            payMode: 'Annual',
            startDate: '',
            endDate: '',
            contractUrl: ''
        });
        setIsAddContractDrawerOpen(true);
    };

    const handleAddContractFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
            setIsUploadingContract(true);
            const uploadResult = await uploadEncryptedFile(file, 'orders/contracts');
            setContractDraft(prev => ({ ...prev, contractUrl: uploadResult as any }));
            showNotification('Contract file uploaded successfully', 'success');
        } catch (error) {
            console.error('Failed to upload contract from customer detail', error);
            showNotification('Failed to upload contract', 'error');
        } finally {
            setIsUploadingContract(false);
            e.target.value = '';
        }
    };

    const resolveContractUrl = (value: any): string => {
        if (!value) return '';
        if (typeof value === 'string') return value;
        return String(value.filePath || value.ossUrl || value.url || '').trim();
    };

    const handlePreviewDraftContract = () => {
        const url = resolveContractUrl(contractDraft.contractUrl);
        if (!url) return;
        handlePreviewDocument(url);
    };

    const handleSaveContractFromDrawer = async () => {
        const contractUrl = resolveContractUrl(contractDraft.contractUrl);
        if (!contractUrl) {
            showNotification('Please upload a contract file first', 'warning');
            return;
        }
        try {
            setIsSavingContract(true);
            const created = await api.createOrder({
                customerId: customer.id,
                projectName: contractDraft.projectName || `${customer.companyName} Contract ${new Date().toISOString().slice(0, 10)}`,
                orderType: contractDraft.orderType,
                payMode: contractDraft.payMode,
                startDate: contractDraft.startDate || undefined,
                endDate: contractDraft.endDate || undefined,
                contractUrl: contractDraft.contractUrl
            });
            reportUsage('SALES', 'create');
            const latestOrders = await api.getOrders(customer.id);
            const normalizedLatestOrders = toOrderArray(latestOrders);
            if (normalizedLatestOrders.length > 0) {
                setOrders(normalizedLatestOrders);
            } else {
                setOrders(prev => [created, ...prev]);
            }
            setIsAddContractDrawerOpen(false);
            if (canViewCustomerTab(user, 'CONTRACTS')) {
                setActiveTab('CONTRACTS');
            } else if (allowedDetailTabs[0]) {
                setActiveTab(allowedDetailTabs[0]);
            }
            showNotification('Contract added successfully', 'success');
        } catch (error) {
            console.error('Failed to save contract from drawer', error);
            showNotification('Failed to save contract', 'error');
        } finally {
            setIsSavingContract(false);
        }
    };

    const handleSaveContact = (savedContact: Contact) => {
        const updatedContacts = [...(customer.contacts || [])];
        const existingIndex = updatedContacts.findIndex(c => c.id === savedContact.id);

        if (existingIndex >= 0) {
            updatedContacts[existingIndex] = savedContact;
        } else {
            updatedContacts.push(savedContact);
        }

        const updatedCustomer = { ...customer, contacts: updatedContacts };
        setCustomer(updatedCustomer);
        if (onUpdateCustomer) onUpdateCustomer(updatedCustomer);
        showNotification('Contact saved successfully', 'success');
        // Drawer is closed by the drawer component or manually here?
        // Drawer component calls onClose after onSave, but let's be safe.
        // Actually ContactDrawer logic: onSave() then onClose(). so it closes itself.
        // But the parent state needs to be updated? 
        // ContactDrawer calls onClose prop.
        // Here we just update data.
    };

    const handleDeleteContact = (contactId: string) => {
        if (!canRemoveContactPerm) {
            showNotification('Read-only mode: insufficient permission to delete contacts', 'warning');
            return;
        }
        updateParams({ action: 'delete-contact', deleteContactId: contactId });
    };

    const confirmDeleteContact = async () => {
        if (!deleteContactId) return;

        try {
            await api.deleteContact(deleteContactId);
            const updatedContacts = customer.contacts?.filter(c => c.id !== deleteContactId) || [];
            const updatedCustomer = { ...customer, contacts: updatedContacts };
            setCustomer(updatedCustomer);
            if (onUpdateCustomer) onUpdateCustomer(updatedCustomer);
            showNotification('Contact deleted successfully', 'success');
        } catch (error) {
            console.error(error);
            showNotification('Failed to delete contact', 'error');
        } finally {
            updateParams({ action: null, deleteContactId: null });
        }
    };

    const staleDays = customer.updatedAt
        ? Math.max(0, Math.floor((Date.now() - new Date(customer.updatedAt).getTime()) / (1000 * 60 * 60 * 24)))
        : null;
    const healthCards = [
        { label: 'Open Projects', value: unfinishedProjectsCount, tone: unfinishedProjectsCount > 0 ? 'text-blue-700' : 'text-gray-700' },
        { label: 'Open Tickets', value: unfinishedTicketsCount, tone: unfinishedTicketsCount > 0 ? 'text-amber-700' : 'text-gray-700' },
        { label: 'Open R&D Tasks', value: unfinishedRDTasksCount, tone: unfinishedRDTasksCount > 0 ? 'text-purple-700' : 'text-gray-700' },
        { label: 'No Follow-up Days', value: staleDays ?? '-', tone: staleDays !== null && staleDays > 7 ? 'text-red-700' : 'text-green-700' }
    ];
    const reminders = [
        customer.contacts?.length || !canEditCustomers ? null : { id: 'no-contact', text: 'No contact yet', action: 'Add Contact', onClick: handleAddContact },
        staleDays !== null && staleDays > 7 ? { id: 'stale', text: `No updates in ${staleDays} days`, action: 'Open Detail', onClick: () => updateParams({ editMode: 'true' }) } : null,
        unfinishedTicketsCount > 0 && canViewCustomerTab(user, 'TICKETS')
            ? { id: 'ticket-open', text: `${unfinishedTicketsCount} open tickets`, action: 'View Tickets', onClick: () => setActiveTab('TICKETS') }
            : null
    ].filter(Boolean) as Array<{ id: string; text: string; action: string; onClick: () => void }>;

    return (
        <div className="bg-white shadow-md overflow-hidden min-h-[600px] flex flex-col relative animate-fade-in [scrollbar-gutter:stable]">
            {/* Header */}
            <div className="p-5 border-b border-gray-100 flex items-center justify-between gap-4 bg-white">
                <div className="flex items-center gap-4">
                    <button
                        type="button"
                        onClick={handleBack}
                        className="p-2 hover:bg-gray-100 rounded-full transition-colors text-gray-500"
                    >
                        <ArrowLeft size={20} />
                    </button>
                    {customer.logo ? (
                        <img src={customer.logo} alt={customer.companyName} className="w-12 h-12 rounded-lg object-contain bg-white border border-gray-200 shadow-sm" />
                    ) : (
                        <div className="w-12 h-12 rounded-lg bg-indigo-100 text-indigo-600 flex items-center justify-center shadow-sm text-lg font-bold">
                            {(customer.companyName || '?').charAt(0).toUpperCase()}
                        </div>
                    )}
                    <div>
                        <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2">
                            {customer.companyName}
                            {activeTab ? (
                                <span className="text-gray-400 font-normal">/ {activeTabLabelMap[activeTab]}</span>
                            ) : null}
                        </h2>
                        <div className="flex flex-wrap items-center gap-4 mt-1 text-sm text-gray-500">
                            {customer.website ? <span className="flex items-center gap-1"><Globe size={14} /> {customer.website}</span> : null}
                            {customer.location ? <span className="flex items-center gap-1"><MapPin size={14} /> {customer.location}</span> : null}
                        </div>
                    </div>
                </div>
                <div className="flex items-center gap-3">
                    {activeTab === 'CONTACTS' && canEditCustomers && (
                        <button
                            onClick={handleAddContact}
                            className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-medium transition-colors shadow-sm"
                        >
                            <Plus size={16} aria-hidden />
                            <span className="hidden sm:inline">{t('detail.addContact')}</span>
                        </button>
                    )}
                    {activeTab === 'FOLLOW_UPS' && (
                        <button
                            onClick={handleAddFollowUp}
                            className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-medium transition-colors shadow-sm"
                        >
                            <Plus size={16} />
                            <span className="hidden sm:inline">{t('customer.followups.add')}</span>
                        </button>
                    )}
                    {activeTab === 'CONTRACTS' && canViewCustomerTab(user, 'CONTRACTS') && (
                        <button
                            onClick={handleAddContract}
                            disabled={isUploadingContract || isSavingContract}
                            className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-medium transition-colors shadow-sm"
                        >
                            {isUploadingContract ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
                            <span className="hidden sm:inline">
                                {isUploadingContract ? (t('common.uploading') || 'Uploading...') : (t('detail.addContract') || 'Add Contract')}
                            </span>
                        </button>
                    )}
                    {activeTab === 'SALES_MODULES' && canEditCustomers && (
                        <button
                            onClick={() => salesModulesRef.current?.openAddDrawer()}
                            className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-medium transition-colors shadow-sm"
                        >
                            <Plus size={16} />
                            <span className="hidden sm:inline">{t('customer.salesModule.add') || 'Add Sales Module'}</span>
                        </button>
                    )}
                    <button
                        onClick={() => updateParams({ editMode: 'true' })}
                        className="flex items-center gap-2 px-4 py-2 border border-gray-200 rounded-lg text-gray-600 hover:bg-gray-50 hover:text-gray-900 font-medium transition-colors shadow-sm"
                    >
                        <FileText size={16} />
                        <span className="hidden sm:inline">{t('common.detail')}</span>
                    </button>
                </div>
            </div>

            <div className="sticky top-0 z-20 border-b border-gray-100 bg-white/95 backdrop-blur">
                <div className="px-5 py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => updateParams({ editMode: 'true' })}
                            className="px-3 py-1.5 text-sm border border-gray-200 rounded-lg hover:bg-gray-50"
                        >
                            {t('detail.action.detail')}
                        </button>
                        {canEditCustomers && canViewCustomerTab(user, 'CONTACTS') && (
                            <button
                                type="button"
                                onClick={handleAddContact}
                                className="px-3 py-1.5 text-sm border border-gray-200 rounded-lg hover:bg-gray-50"
                            >
                                {t('detail.addContact')}
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={handleCreateTicket}
                            className="px-3 py-1.5 text-sm border border-gray-200 rounded-lg hover:bg-gray-50"
                        >
                            {t('detail.action.tickets')} ({unfinishedTicketsCount})
                        </button>
                        <button
                            type="button"
                            onClick={handleCreateRDTask}
                            className="px-3 py-1.5 text-sm border border-gray-200 rounded-lg hover:bg-gray-50"
                        >
                            {t('detail.action.rdTasks')} ({unfinishedRDTasksCount})
                        </button>
                        <button
                            type="button"
                            onClick={handleCreateRequirement}
                            className="px-3 py-1.5 text-sm border border-gray-200 rounded-lg hover:bg-gray-50"
                        >
                            {t('detail.action.requirements')}
                        </button>
                        {canViewCustomerTab(user, 'FOLLOW_UPS') && (
                            <button
                                type="button"
                                onClick={() => setActiveTab('FOLLOW_UPS')}
                                className="px-3 py-1.5 text-sm border border-gray-200 rounded-lg hover:bg-gray-50"
                            >
                                {t('detail.tab.followUps')}
                            </button>
                        )}
                    </div>
                    <FilterChipBar
                        chips={[
                            { id: 'all', label: t('common.all') },
                            { id: 'open', label: t('detail.quick.open') },
                            { id: 'overdue', label: t('detail.quick.overdue') },
                            { id: 'high', label: t('detail.quick.highPriority') },
                            { id: 'mine', label: t('customerList.quick.assignedToMe') }
                        ]}
                        activeChip={quickFilter}
                        onChange={(id) => setQuickFilter(id as 'all' | 'open' | 'overdue' | 'high' | 'mine')}
                    />
                </div>
                <div className="px-5 pb-3 grid grid-cols-2 md:grid-cols-4 gap-2">
                    {healthCards.map(card => (
                        <div key={card.label} className="border border-gray-200 rounded-lg px-3 py-2 bg-white">
                            <p className="text-[11px] uppercase text-gray-500">{card.label}</p>
                            <p className={`text-lg font-semibold ${card.tone}`}>{card.value}</p>
                        </div>
                    ))}
                </div>
                {reminders.length > 0 && (
                    <div className="px-5 pb-3 flex flex-wrap gap-2">
                        {reminders.map(reminder => (
                            <button
                                key={reminder.id}
                                type="button"
                                onClick={reminder.onClick}
                                className="inline-flex items-center gap-2 px-3 py-1.5 text-xs border border-amber-200 text-amber-700 rounded-full bg-amber-50 hover:bg-amber-100"
                            >
                                <span>{reminder.text}</span>
                                <span className="font-semibold">{reminder.action}</span>
                            </button>
                        ))}
                    </div>
                )}
            </div>

            {/* Content Tabs */}
            <div className="flex-1 flex flex-col min-h-[500px] bg-white">
                {/* Tab Headers */}
                <div className="flex border-b border-gray-200 px-2 overflow-x-auto">
                    {allowedDetailTabs.map((tabId) => {
                        const isActive = activeTab === tabId;
                        const tabBtnClass = `px-6 py-4 font-medium text-sm transition-colors border-b-2 whitespace-nowrap flex items-center gap-2 ${isActive ? 'border-blue-500 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`;
                        const label = activeTabLabelMap[tabId];
                        const countBadge =
                            tabId === 'SALES_PROJECTS' && unfinishedProjectsCount > 0 ? (
                                <span className="flex items-center justify-center min-w-[18px] h-4.5 px-1 text-[10px] font-bold text-white bg-red-500 rounded-full">
                                    {unfinishedProjectsCount}
                                </span>
                            ) : tabId === 'TICKETS' && unfinishedTicketsCount > 0 ? (
                                <span className="flex items-center justify-center min-w-[18px] h-4.5 px-1 text-[10px] font-bold text-white bg-red-500 rounded-full">
                                    {unfinishedTicketsCount}
                                </span>
                            ) : tabId === 'RD_TASKS' && unfinishedRDTasksCount > 0 ? (
                                <span className="flex items-center justify-center min-w-[18px] h-4.5 px-1 text-[10px] font-bold text-white bg-red-500 rounded-full">
                                    {unfinishedRDTasksCount}
                                </span>
                            ) : null;
                        return (
                            <button key={tabId} type="button" onClick={() => setActiveTab(tabId)} className={tabBtnClass}>
                                {renderCustomerDetailTabIcon(tabId)}
                                <span className="flex items-center gap-2">
                                    {label}
                                    {countBadge}
                                </span>
                            </button>
                        );
                    })}
                </div>

                {/* Tab Content */}
                <div className="flex-1 bg-gray-50/50">
                    {activeTab === null && (
                        <div className="p-10 text-center text-sm text-gray-500">
                            {t('customer.tab.noAccess')}
                        </div>
                    )}

                    {activeTab === 'CONTACTS' && canViewCustomerTab(user, 'CONTACTS') && (
                        <CustomerDetailContacts
                            contacts={customer.contacts}
                            viewMode="list"
                            onOpenDrawer={handleAddContact}
                            onEditContact={canEditCustomers ? handleEditContact : undefined}
                            onDeleteContact={canRemoveContactPerm ? handleDeleteContact : undefined}
                            hideAddButton
                            readOnly={!canEditCustomers}
                        />
                    )}

                    {activeTab === 'QUOTES' && canViewCustomerTab(user, 'QUOTES') && (
                        <CustomerDetailQuotes customerId={customer.id} onViewQuote={handleViewQuote} />
                    )}

                    {activeTab === 'ORDERS' && canViewCustomerTab(user, 'ORDERS') && (
                        <CustomerDetailOrders customerId={customer.id} />
                    )}

                    {activeTab === 'CONTRACTS' && canViewCustomerTab(user, 'CONTRACTS') && (
                        <CustomerDetailContracts orders={orders} onPreview={handlePreviewDocument} />
                    )}

                    {activeTab === 'SALES_PROJECTS' && canViewCustomerTab(user, 'SALES_PROJECTS') && (
                        <CustomerDetailProjects
                            customerId={customer.id}
                            onNavigateToProjects={onNavigateToProjects}
                            onProjectClick={handleProjectClick}
                            quickFilter={quickFilter}
                            currentUserId={user?.id}
                        />
                    )}

                    {activeTab === 'TICKETS' && canViewCustomerTab(user, 'TICKETS') && (
                        <CustomerDetailTickets
                            customerId={customer.id}
                            onTicketClick={handleTicketClick}
                            quickFilter={quickFilter}
                            currentUserId={user?.id}
                        />
                    )}

                    {activeTab === 'RD_TASKS' && canViewCustomerTab(user, 'RD_TASKS') && (
                        <CustomerDetailRDTasks
                            customerId={customer.id}
                            onTaskClick={handleRDTaskClick}
                            quickFilter={quickFilter}
                            currentUserId={user?.id}
                        />
                    )}

                    {activeTab === 'REQUIREMENTS' && canViewCustomerTab(user, 'REQUIREMENTS') && (
                        <CustomerDetailRequirements
                            customerId={customer.id}
                            quickFilter={quickFilter}
                            currentUserId={user?.id}
                        />
                    )}

                    {activeTab === 'FOLLOW_UPS' && canViewCustomerTab(user, 'FOLLOW_UPS') && (
                        <CustomerDetailFollowUps customerId={customer.id} />
                    )}

                    {activeTab === 'SALES_MODULES' && canViewCustomerTab(user, 'SALES_MODULES') && (
                        <CustomerDetailSalesModules
                            ref={salesModulesRef}
                            selectedIds={customer.salesModuleIds || []}
                            readOnly={!canEditCustomers}
                            onSave={handleSaveSalesModules}
                        />
                    )}

                    {activeTab === 'DEPLOY_LOGS' && canViewCustomerTab(user, 'DEPLOY_LOGS') && (
                        <CustomerDetailDeployLogs customerId={customer.id} />
                    )}
                </div>
            </div>

            {/* Edit Drawer */}
            <CustomerDrawer
                isOpen={isDrawerOpen}
                onClose={() => updateParams({ editMode: null })}
                initialCustomer={customer}
                initialEditMode={false}
                onSave={handleSaveCustomer}
                onUpdate={handleDrawerUpdate}
                onDelete={(id) => handleDeleteClick(id)}
                isSaving={isSaving}
            />

            <QuoteDrawer
                isOpen={isQuoteDrawerOpen}
                onClose={() => {
                    updateParams({ quoteId: null });
                    setTransientQuote(null);
                }}
                initialQuote={editingQuote}
                customers={[customer]} // Only this customer available
                onSave={handleSaveQuote}
                onDelete={handleDeleteQuote}
            />

            <StandardDrawer
                isOpen={isAddContractDrawerOpen}
                onClose={() => setIsAddContractDrawerOpen(false)}
                title={t('detail.addContract') || 'Add Contract'}
                subtitle={customer.companyName}
                widthClass="MiddleDrawerWidth"
                headerIcon={<FolderOpen size={18} />}
                footer={(
                    <>
                        <button
                            type="button"
                            onClick={() => setIsAddContractDrawerOpen(false)}
                            className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
                        >
                            {t('common.cancel')}
                        </button>
                        <button
                            type="button"
                            onClick={handleSaveContractFromDrawer}
                            disabled={isSavingContract || isUploadingContract}
                            className="px-4 py-2 text-sm font-medium text-white bg-indigo-600 border border-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors disabled:opacity-60"
                        >
                            {isSavingContract ? (t('common.saving') || 'Saving...') : (t('common.save') || 'Save')}
                        </button>
                    </>
                )}
            >
                <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="text-xs font-medium text-gray-500">{t('table.project') || 'Project'}</label>
                            <input
                                className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                                value={contractDraft.projectName}
                                onChange={(e) => setContractDraft(prev => ({ ...prev, projectName: e.target.value }))}
                            />
                        </div>
                        <div>
                            <label className="text-xs font-medium text-gray-500">{t('table.orderType') || 'Order Type'}</label>
                            <select
                                className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
                                value={contractDraft.orderType}
                                onChange={(e) => setContractDraft(prev => ({ ...prev, orderType: e.target.value as 'New' | 'Renew' | 'Upgrade' }))}
                            >
                                <option value="New">{t('order.type.new') || 'New'}</option>
                                <option value="Renew">{t('order.type.renew') || 'Renew'}</option>
                                <option value="Upgrade">{t('order.type.upgrade') || 'Upgrade'}</option>
                            </select>
                        </div>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="text-xs font-medium text-gray-500">{t('order.form.payMode.label') || 'Pay Mode'}</label>
                            <select
                                className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
                                value={contractDraft.payMode}
                                onChange={(e) => setContractDraft(prev => ({ ...prev, payMode: e.target.value as 'Annual' | 'OneTime' | 'Installment' }))}
                            >
                                <option value="Annual">{t('order.form.payMode.annual') || 'Annual'}</option>
                                <option value="OneTime">{t('order.form.payMode.onetime') || 'One Time'}</option>
                                <option value="Installment">{t('order.form.payMode.installment') || 'Installment'}</option>
                            </select>
                        </div>
                        <div />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="text-xs font-medium text-gray-500">{t('hr.field.startDate') || 'Start Date'}</label>
                            <input
                                type="date"
                                className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                                value={contractDraft.startDate}
                                onChange={(e) => setContractDraft(prev => ({ ...prev, startDate: e.target.value }))}
                            />
                        </div>
                        <div>
                            <label className="text-xs font-medium text-gray-500">{t('hr.field.endDate') || 'End Date'}</label>
                            <input
                                type="date"
                                className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                                value={contractDraft.endDate}
                                onChange={(e) => setContractDraft(prev => ({ ...prev, endDate: e.target.value }))}
                            />
                        </div>
                    </div>

                    <div className="rounded-xl border border-gray-200 bg-gradient-to-br from-white to-gray-50 p-4 space-y-3 shadow-sm">
                        <div>
                            <div className="text-sm font-semibold text-gray-800">{t('detail.tab.contracts') || 'Contract'}</div>
                            <div className="text-xs text-gray-500">Upload encrypted file and preview decrypted file.</div>
                        </div>
                        <input
                            type="file"
                            accept=".pdf,.doc,.docx,.txt"
                            onChange={handleAddContractFile}
                            disabled={isUploadingContract}
                            className="w-full text-sm text-gray-700 file:mr-3 file:px-3 file:py-1.5 file:rounded-lg file:border file:border-gray-300 file:bg-white file:text-gray-700 hover:file:bg-gray-50"
                        />
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={handlePreviewDraftContract}
                                disabled={!resolveContractUrl(contractDraft.contractUrl)}
                                className="inline-flex items-center px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 text-xs font-medium hover:bg-blue-100 disabled:opacity-50"
                            >
                                {t('order.action.preview') || 'Preview'}
                            </button>
                            {!resolveContractUrl(contractDraft.contractUrl) && (
                                <span className="text-xs text-gray-400">{t('customer.contract.empty') || 'No contract uploaded'}</span>
                            )}
                        </div>
                    </div>
                </div>
            </StandardDrawer>

            <ContactDrawer
                isOpen={isContactDrawerOpen && canEditCustomers}
                onClose={() => updateParams({ contactId: null })}
                customerId={customer.id}
                initialContact={editingContact}
                onSave={handleSaveContact}
            />

            {/* Project Drawer */}
            {editingProject && (
                <ProjectDrawer
                    isOpen={isProjectDrawerOpen}
                    onClose={() => {
                        updateParams({ editProjectId: null });
                        setEditingProject(null);
                    }}
                    initialProject={editingProject}
                    onSave={async (project) => {
                        // Refresh the project in the list
                        console.log('Project saved:', project);
                    }}
                    onDelete={async (id) => {
                        console.log('Project deleted:', id);
                        updateParams({ editProjectId: null });
                        setEditingProject(null);
                    }}
                    isSaving={false}
                />
            )}

            {/* Ticket Drawer */}
            {selectedTicket && (
                <TicketDrawer
                    ticket={selectedTicket}
                    customers={[customer]}
                    members={members as unknown as SalesMember[]}
                    productLines={productLines}
                    onClose={() => {
                        updateParams({ ticketId: null });
                    }}
                    onSave={async (partial) => {
                        if (!ticketId || ticketId === 'new' || !selectedTicket?.id) return;
                        const updated = await api.updateTicket({ ...partial, id: String(selectedTicket.id) });
                        setTickets((prev) =>
                            prev.map((x) => (String(x.id) === String(updated.id) ? { ...x, ...updated } : x))
                        );
                    }}
                    onDelete={(id) => {
                        console.log('Ticket deleted:', id);
                        updateParams({ ticketId: null });
                    }}
                />
            )}

            {/* RD Task Drawer */}
            {editingRDTask && rdProjects.length > 0 && (
                <RDTaskDrawer
                    isOpen={isRDTaskDrawerOpen}
                    onClose={() => {
                        updateParams({ rdTaskId: null });
                        setEditingRDTask(null);
                    }}
                    project={rdProjects.find(p => p.id === editingRDTask.projectId) || rdProjects[0]}
                    initialTask={editingRDTask}
                    members={members as unknown as SalesMember[]}
                    customers={[customer]}
                    tickets={tickets}
                    onSave={(task) => {
                        console.log('RD Task saved:', task);
                    }}
                    onDelete={(id) => {
                        console.log('RD Task deleted:', id);
                        updateParams({ rdTaskId: null });
                        setEditingRDTask(null);
                    }}
                />
            )}

            <ConfirmDialog
                isOpen={action === 'delete-contact'}
                title={t('dialog.confirmDelete.title')}
                message={t('dialog.confirmDelete.message')}
                onConfirm={confirmDeleteContact}
                onCancel={() => updateParams({ action: null, deleteContactId: null })}
            />

            <PDFPreviewModal
                isOpen={showPdfPreviewState}
                url={previewUrlState}
                onClose={() => setShowPdfPreviewState(false)}
                title={previewTitleState}
            />

            {/* Verification Modal */}
            {showVerification && (
                <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 animate-fade-in">
                    <div className="bg-white rounded-xl shadow-2xl w-full max-w-md overflow-hidden animate-scale-in">
                        <div className="p-6 border-b border-gray-100 bg-red-50">
                            <h3 className="text-lg font-bold text-red-700 flex items-center gap-2">
                                <Trash2 size={20} />
                                {t('customer.delete.verificationTitle') || 'Verify Deletion'}
                            </h3>
                            <p className="text-sm text-red-600 mt-1">
                                {t('customer.delete.verificationWarning') || 'This action cannot be undone. Please verify your identity.'}
                            </p>
                        </div>

                        <div className="p-6 space-y-4">
                            <div className="text-sm text-gray-600">
                                {t('customer.delete.verificationMessage') || 'To confirm deletion of customer'} <b>{customer.companyName}</b>, {t('customer.delete.enterCode') || 'please enter the verification code sent to'} <b>{user?.email}</b>.
                            </div>

                            <div className="flex gap-2">
                                <input
                                    type="text"
                                    placeholder={t('verification.codePlaceholder') || 'Enter 6-digit code'}
                                    className="flex-1 px-4 py-2 border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-red-500 font-mono text-center tracking-widest text-lg"
                                    value={verificationCode}
                                    onChange={(e) => setVerificationCode(e.target.value.replace(/[^0-9]/g, ''))}
                                    maxLength={6}
                                />
                                <button
                                    type="button"
                                    onClick={handleSendCode}
                                    className="px-4 py-2 bg-gray-100 text-gray-700 border border-gray-200 rounded-lg font-medium hover:bg-gray-200 transition-colors whitespace-nowrap"
                                >
                                    {t('verification.sendCode') || 'Send Code'}
                                </button>
                            </div>
                        </div>

                        <div className="p-6 border-t border-gray-100 bg-gray-50 flex justify-end gap-3">
                            <button
                                type="button"
                                onClick={() => {
                                    setPendingDeleteCustomerId(null);
                                    updateParams({ action: null });
                                }}
                                className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-100 transition-colors font-medium"
                                disabled={isVerifying}
                            >
                                {t('common.cancel')}
                            </button>
                            <button
                                type="button"
                                onClick={handleVerifyAndDelete}
                                disabled={!verificationCode || verificationCode.length !== 6 || isVerifying}
                                className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors font-medium shadow-sm disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                            >
                                {isVerifying ? (t('verification.verifying') || 'Verifying...') : (t('verification.confirmDelete') || 'Verify & Delete')}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default CustomerDetail;